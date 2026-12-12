import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { generateKeyPairSync } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { createSqliteKeyLifecycleRepository } from "../../src/persistence/sqlite-key-lifecycle.mjs";
import {
  createAssuredSqliteBackup,
  verifyAssuredSqliteBackup
} from "../../src/persistence/database-backup-assurance.mjs";
import {
  preserveIncidentDatabase,
  restoreAssuredSqliteBackup,
  validateRestoredDatabaseState
} from "../../src/persistence/database-restore-assurance.mjs";
import { createOperationalMonitor } from "../../src/runtime/operational-monitoring.mjs";
import { AUTHORIZATION_OUTCOME } from "../../src/authorization/policy-decision-point.mjs";
import { ENFORCEMENT_STATUS } from "../../src/authorization/policy-enforcement-point.mjs";
import {
  RECONCILIATION_DECISION_ACTIONS,
  RECONCILIATION_OUTCOMES
} from "../../src/records/records-reconciliation.mjs";
import { createSqliteRecordsReconciliationRepository } from "../../src/records/sqlite-records-reconciliation-repository.mjs";
import { createAuthorizedRecordsReconciliationService } from "../../src/records/records-reconciliation-service.mjs";
import { createInstitutionalConsoleServer } from "../../src/product/institutional-console-server.mjs";

const DIGEST_V1 = "a".repeat(64);
const DIGEST_V2 = "b".repeat(64);

function setupOperationalReconEnv() {
  const root = join(tmpdir(), `uep-phase32-6-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const liveDbPath = join(root, "live", "uep.sqlite");
  mkdirSync(dirname(liveDbPath), { recursive: true });
  const db = new DatabaseSync(liveDbPath);
  runSqliteMigrations(db, SQLITE_MIGRATIONS);

  const now = "2026-12-11T12:00:00.000Z";
  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?);")
    .run("tenant-326", "OmniEd Pilot Consortium", "active", now, now);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?);")
    .run("actor-registrar-326", "person", "active", now, now);

  const { publicKey } = generateKeyPairSync("ed25519");
  const keyRepo = createSqliteKeyLifecycleRepository(db);
  keyRepo.bootstrapSigningKey({
    keyId: "key-pub-326",
    authorityRef: "auth-root-326",
    ownerActorRef: "actor-registrar-326",
    actorRef: "actor-registrar-326",
    keyRole: "policy_publication",
    scopeType: "tenant",
    tenantId: "tenant-326",
    expectedAuthorityRevision: 1,
    algorithm: "EdDSA",
    publicJwk: publicKey.export({ format: "jwk" }),
    validFrom: now,
    validUntil: "2027-12-11T12:00:00.000Z",
    reason: "Bootstrap publication key",
    occurredAt: now
  });

  const rev = Number(
    db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get("tenant-326").revision
  );

  const reconRepo = createSqliteRecordsReconciliationRepository({
    db,
    resolveTenantAuthorityRevision: (tenantId) => {
      const r = db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get(tenantId);
      return r ? Number(r.revision) : null;
    }
  });

  return { root, liveDbPath, db, rev, reconRepo };
}

test("Phase 32.6 operational assurance: reconciliation cases, evidence, and human decisions survive assured backup, restore, and trigger checks", () => {
  const { root, liveDbPath, db, rev, reconRepo } = setupOperationalReconEnv();
  try {
    const first = reconRepo.recordEvaluation(
      {
        tenantId: "tenant-326",
        reviewingInstitutionId: "inst-b",
        issuerInstitutionId: "inst-a",
        exchangeId: "ex-326-1",
        channel: "DIRECT_API",
        recordReference: "TRANSCRIPT-2026-326",
        recordType: "ACADEMIC_TRANSCRIPT",
        contentDigest: DIGEST_V1,

        issuerEvidence: { verified: true, authorityStatus: "active", attestationRef: "att-326-1" },
        idempotencyKey: "idem-326-1"
      },
      { expectedAuthorityRevision: rev }
    );
    assert.equal(first.reconciliationCase.latestOutcome, RECONCILIATION_OUTCOMES.MATCHED_CANONICAL);

    const conflict = reconRepo.recordEvaluation(
      {
        tenantId: "tenant-326",
        reviewingInstitutionId: "inst-b",
        issuerInstitutionId: "inst-a",
        exchangeId: "ex-326-2",
        channel: "SIS_BATCH",
        recordReference: "TRANSCRIPT-2026-326",
        recordType: "ACADEMIC_TRANSCRIPT",
        contentDigest: DIGEST_V2,

        issuerEvidence: { verified: true, authorityStatus: "active", attestationRef: "att-326-2" },
        idempotencyKey: "idem-326-2"
      },
      { expectedAuthorityRevision: rev }
    );
    assert.equal(conflict.reconciliationCase.latestOutcome, RECONCILIATION_OUTCOMES.VERSION_CONFLICT);
    assert.equal(conflict.reconciliationCase.state, "OPEN");

    const resolved = reconRepo.resolveCase(
      {
        tenantId: "tenant-326",
        reviewingInstitutionId: "inst-b",
        caseId: first.reconciliationCase.caseId,
        expectedVersion: 2,
        decisionAction: RECONCILIATION_DECISION_ACTIONS.ACCEPT_CANONICAL,
        actorType: "person",
        rationale: "Registrar confirmed canonical V1 digest"
      },
      { actorRef: "actor-registrar-326", expectedAuthorityRevision: rev }
    );
    assert.equal(resolved.reconciliationCase.state, "RESOLVED");

    // 1. Assured backup + manifest verification
    const backupDir = join(root, "backups");
    const destinationPath = join(backupDir, "uep-phase32-6.sqlite");
    const backup = createAssuredSqliteBackup(db, destinationPath, {
      liveDatabasePath: liveDbPath
    });
    const verified = verifyAssuredSqliteBackup(backup.backupPath, {
      manifestPath: backup.manifestPath
    });
    assert.equal(verified.recoverable, true);
    assert.equal(verified.status, "verified");

    // 2. Operational monitor diagnostics over live DB + backup
    const monitor = createOperationalMonitor({
      database: db,
      backupDirectory: backupDir,
      storagePaths: [dirname(liveDbPath)]
    });
    const diagnostics = monitor.collectDiagnostics();
    assert.notEqual(diagnostics.status, "critical");

    // 3. Quarantine live DB & restore into clean target
    db.close();
    const incident = preserveIncidentDatabase(liveDbPath, join(root, "incident"));
    assert.equal(incident.status, "preserved");
    assert.ok(Array.isArray(incident.preservedFiles) && incident.preservedFiles.length >= 1);

    const restoredPath = join(root, "restored", "uep.sqlite");
    const restored = restoreAssuredSqliteBackup(backup.backupPath, restoredPath, {
      manifestPath: backup.manifestPath,
      minimumTenantRevisions: { "tenant-326": rev }
    });
    assert.equal(restored.status, "restored_verified");

    const stateCheck = validateRestoredDatabaseState(restoredPath, {
      minimumTenantRevisions: { "tenant-326": rev }
    });
    assert.ok(stateCheck && typeof stateCheck === "object");

    const restoredDb = new DatabaseSync(restoredPath);
    const restoredRepo = createSqliteRecordsReconciliationRepository({ db: restoredDb, autoMigrate: false });
    const restoredCase = restoredRepo.getCase(first.reconciliationCase.caseId, "tenant-326");
    assert.equal(restoredCase.state, "RESOLVED");
    assert.equal(restoredCase.canonicalDigest, first.reconciliationCase.canonicalDigest);
    assert.equal(restoredRepo.listEvidence(restoredCase.caseId, "tenant-326").length, 2);
    assert.equal(restoredRepo.listDecisions(restoredCase.caseId, "tenant-326").length, 1);

    // 4. Verify append-only triggers survived restore
    assert.throws(
      () => restoredDb.exec("DELETE FROM records_reconciliation_evidence;"),
      /append-only: deletes are forbidden/
    );
    assert.throws(
      () => restoredDb.exec("DELETE FROM records_reconciliation_decisions;"),
      /append-only: deletes are forbidden/
    );
    restoredDb.close();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("Phase 32.6 console integration: Institutional Console routes reconciliation operations through authorized PEP/PDP service without bypass", async () => {
  const { root, db, rev, reconRepo } = setupOperationalReconEnv();
  try {
    let decSeq = 0;
    const authorizedService = createAuthorizedRecordsReconciliationService({
      repository: reconRepo,
      resolveTenantAuthorityRevision: (tenantId) => {
        const r = db.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get(tenantId);
        return r ? Number(r.revision) : null;
      },
      resolveIssuerAuthority: ({ issuerInstitutionId }) => ({
        issuerInstitutionId,
        verified: true,
        status: "active"
      }),
      resolveTrustedContext: ({ authenticatedIdentity, tenantId, institutionId, resourceRef }) => ({
        resolved: true,
        trusted: true,
        actor: {
          actor_ref: authenticatedIdentity.actor_ref,
          actor_type: authenticatedIdentity.actor_type
        },
        tenant: { tenant_id: tenantId },
        institutional_membership: { institution_id: institutionId },
        resource: {
          record_scope: "institution_scoped",
          record_owner_institution_id: institutionId,
          resource_ref: resourceRef
        },
        authority_revision: {
          tenant_id: tenantId,
          revision: rev
        }
      }),
      evaluatePolicy: ({ trustedContext, operationContext, occurredAt }) => {
        const allowed = trustedContext.actor.actor_ref === "actor-registrar-326";
        const id = "dec-326-" + (++decSeq);
        return {
          decision_id: id,
          outcome: allowed ? AUTHORIZATION_OUTCOME.PERMIT : AUTHORIZATION_OUTCOME.DENY,
          reason: allowed ? "policy_allowed" : "policy_denied",
          decision_evidence: {
            evidence_schema_version: "0.4.0",
            decision_id: id,
            decision_request_id: operationContext.request_id,
            actor_ref: trustedContext.actor.actor_ref,
            action: operationContext.action,
            resource_ref: operationContext.resource_ref,
            tenant_scope: operationContext.tenant_id,
            outcome: allowed ? AUTHORIZATION_OUTCOME.PERMIT : AUTHORIZATION_OUTCOME.DENY,
            evaluated_at: occurredAt,
            policy_references: ["policy://records-reconciliation/default"],
            policy_version: "1.0.0",
            evidence_references: ["evidence://trusted-context/default"],
            enforcement_point_ref: "pep://records-reconciliation-service",
            obligations: [],
            validity: {
              valid_from: "2026-12-11T00:00:00Z",
              valid_until: "2026-12-12T00:00:00Z"
            },
            reason_code: allowed ? "POLICY_ALLOWED" : "POLICY_DENIED",
            dependencies: [],
            principal: { type: "person" },
            resource_scope: {
              type: "institution_scoped",
              requesting_institution_id: trustedContext.institutional_membership.institution_id,
              resource_owner_institution_id: trustedContext.resource.record_owner_institution_id
            },
            authority_revision: trustedContext.authority_revision
          }
        };
      },
      enforceDecision: async ({ decisionEvidence, execute }) => {
        if (decisionEvidence.outcome !== AUTHORIZATION_OUTCOME.PERMIT) {
          return { status: ENFORCEMENT_STATUS.DENIED, reason: "policy_denied" };
        }
        const value = await execute();
        return { status: ENFORCEMENT_STATUS.EXECUTED, executed: true, value };
      }
    });

    const { server } = createInstitutionalConsoleServer({
      reconciliationService: authorizedService,
      resolveActorFromToken: async (token) => {
        if (token === "registrar-token") {
          return {
            actorId: "actor-registrar-326",
            actorRef: "actor-registrar-326",
            actorType: "person",
            tenantId: "tenant-326",
            institutionId: "inst-b",
            role: "registrar"
          };
        }
        if (token === "unauthorized-token") {
          return {
            actorId: "actor-outsider",
            actorRef: "actor-outsider",
            actorType: "person",
            tenantId: "tenant-326",
            institutionId: "inst-b",
            role: "viewer"
          };
        }
        return null;
      }
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const base = `http://127.0.0.1:${port}`;

    try {
      const unauth = await fetch(`${base}/api/console/reconciliation/cases`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({})
      });
      assert.equal(unauth.status, 401);

      const denied = await fetch(`${base}/api/console/reconciliation/cases`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer unauthorized-token"
        },
        body: JSON.stringify({
          expectedAuthorityRevision: rev,
          candidate: {
            reviewingInstitutionId: "inst-b",
            issuerInstitutionId: "inst-a",
            exchangeId: "ex-console-1",
            channel: "CONSOLE_INTAKE",
            recordReference: "CONSOLE-REC-01",
            recordType: "ACADEMIC_TRANSCRIPT",
            contentDigest: DIGEST_V1,

            issuerEvidence: { verified: true, authorityStatus: "active", attestationRef: "att-c-1" },
            idempotencyKey: "idem-console-1"
          }
        })
      });
      assert.equal(denied.status, 403);

      const createdRes = await fetch(`${base}/api/console/reconciliation/cases`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer registrar-token"
        },
        body: JSON.stringify({
          expectedAuthorityRevision: rev,
          candidate: {
            reviewingInstitutionId: "inst-b",
            issuerInstitutionId: "inst-a",
            exchangeId: "ex-console-1",
            channel: "CONSOLE_INTAKE",
            recordReference: "CONSOLE-REC-01",
            recordType: "ACADEMIC_TRANSCRIPT",
            contentDigest: DIGEST_V1,

            issuerEvidence: { verified: true, authorityStatus: "active", attestationRef: "att-c-1" },
            idempotencyKey: "idem-console-1"
          }
        })
      });
      const createdRaw = await createdRes.text();
      assert.equal(createdRes.status, 201, "Expected 201, got " + createdRes.status + ": " + createdRaw);
      const createdBody = JSON.parse(createdRaw);
      const caseId = createdBody.reconciliationCase.caseId;

      const histRes = await fetch(
        `${base}/api/console/reconciliation/cases/${encodeURIComponent(caseId)}/history?tenantId=tenant-326&institutionId=inst-b`,
        { headers: { authorization: "Bearer registrar-token" } }
      );
      assert.equal(histRes.status, 200);
      const histBody = await histRes.json();
      assert.equal(histBody.evidence.length, 1);

      const htmlRes = await fetch(`${base}/`);
      const html = await htmlRes.text();
      assert.match(html, /OmniEd Institutional Console/);
      assert.match(html, /No real student PII permitted/i);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
