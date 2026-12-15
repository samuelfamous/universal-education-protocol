import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { createLocalJWKSet } from "jose";
import { createServerRuntime } from "../../src/runtime/server-runtime.mjs";
import { createSqlitePolicyInformationProviders } from "../../src/authorization/sqlite-policy-information-point.mjs";
import { AUTHORIZATION_OUTCOME } from "../../src/authorization/policy-decision-point.mjs";
import { createSqliteRecordsReconciliationRepository } from "../../src/records/sqlite-records-reconciliation-repository.mjs";
import { RECONCILIATION_DECISION_ACTIONS } from "../../src/records/records-reconciliation.mjs";

const FIXED_NOW_ISO = "2026-12-11T18:00:00.000Z";
const FIXED_NOW = () => new Date(FIXED_NOW_ISO);
const ISSUER = "https://identity.example.test";
const AUDIENCE = "uep-api";
const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);

function createSignedJwt(privateKey, payload) {
  const header = { alg: "RS256", typ: "JWT", kid: "test-key-1" };
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString("base64url");
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signature = sign("RSA-SHA256", Buffer.from(signingInput), privateKey).toString("base64url");
  return `${signingInput}.${signature}`;
}

function seedReconciliationAuthority(db) {
  const ts = "2026-01-01T00:00:00.000Z";
  const future = "2027-01-01T00:00:00.000Z";
  db.prepare("INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)").run("tenant-rec-001", "Reconciliation Tenant", ts, ts);
  db.prepare("INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)").run("inst-recipient-b", "Recipient Institution B", ts, ts);
  db.prepare("INSERT INTO tenant_institutions (tenant_id, institution_id, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)").run("tenant-rec-001", "inst-recipient-b", ts, ts);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)").run("actor-rec-human", ts, ts);
  db.prepare("INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES (?, 'person', 'active', ?, ?)").run("actor-reviewer-1", ts, ts);
  db.prepare("INSERT INTO actor_identities (identity_ref, actor_ref, issuer, subject, status, created_at) VALUES (?, ?, ?, ?, 'active', ?)").run("id-rec-human", "actor-rec-human", ISSUER, "subject-rec-human", ts);
  db.prepare("INSERT INTO tenant_memberships (tenant_membership_ref, tenant_id, actor_ref, status, valid_from, valid_until, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, NULL, ?, ?)").run("tmem-rec-1", "tenant-rec-001", "actor-rec-human", ts, ts, ts);
  db.prepare("INSERT INTO institution_memberships (membership_ref, tenant_id, institution_id, actor_ref, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'active', ?, ?)").run("imem-rec-1", "tenant-rec-001", "inst-recipient-b", "actor-rec-human", ts, ts);
  for (const idem of ["recon-http-idem-001", "recon-http-idem-002"]) {
    const resRef = `records-reconciliation:tenant-rec-001:inst-recipient-b:${idem}`;
    db.prepare("INSERT INTO resource_ownership (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at) VALUES (?, ?, 'records', 'institution_scoped', ?, NULL, 'active', ?, ?)").run("tenant-rec-001", resRef, "inst-recipient-b", ts, ts);
  }
  for (const action of ["records.reconciliation.evaluate", "records.reconciliation.read", "records.reconciliation.resolve"]) {
    const permKey = `${action}.default`;
    db.prepare("INSERT OR IGNORE INTO authorization_permissions (permission_key, resource_type, action, status, created_at, updated_at) VALUES (?, 'records', ?, 'active', ?, ?)").run(permKey, action, ts, ts);
    db.prepare("INSERT INTO authorization_permission_assignments (assignment_ref, permission_key, tenant_id, actor_ref, scope_type, institution_id, platform_system_scope, resource_ref, purpose, status, valid_from, valid_until, granted_by_actor_ref, authority_ref, reason, created_at, updated_at) VALUES (?, ?, ?, ?, 'institution', ?, NULL, NULL, 'records_reconciliation', 'active', ?, ?, ?, ?, 'Reconciliation assurance', ?, ?)").run(`assign-${action}`, permKey, "tenant-rec-001", "actor-rec-human", "inst-recipient-b", ts, future, "actor-reviewer-1", "auth-rec-1", ts, ts);
  }
  const policyDocJson = JSON.stringify({ rules: [{ action: "records.reconciliation.evaluate", effect: "permit" }, { action: "records.reconciliation.read", effect: "permit" }, { action: "records.reconciliation.resolve", effect: "permit" }] });
  const contentDigest = `sha256:${createHash("sha256").update(policyDocJson, "utf8").digest("hex")}`;
  db.prepare("INSERT INTO authorization_policy_sets (policy_set_ref, tenant_id, scope_type, institution_id, platform_system_scope, policy_key, display_name, status, created_at, updated_at) VALUES (?, ?, 'institution', ?, NULL, ?, ?, 'active', ?, ?)").run("pset-rec-001", "tenant-rec-001", "inst-recipient-b", "records-reconciliation-policy", "Records Reconciliation Policy", ts, ts);
  db.prepare("INSERT INTO authorization_policy_versions (policy_version_ref, policy_set_ref, version_number, policy_document_json, content_digest, created_by_actor_ref, created_at) VALUES (?, ?, 1, ?, ?, ?, ?)").run("pver-rec-001", "pset-rec-001", policyDocJson, contentDigest, "actor-rec-human", ts);
  db.prepare("INSERT INTO authorization_policy_approvals (approval_ref, policy_version_ref, reviewer_actor_ref, decision, authority_ref, reason, decided_at, provenance_ref) VALUES (?, ?, ?, 'approved', ?, ?, ?, ?)").run("app-rec-001", "pver-rec-001", "actor-reviewer-1", "gov-auth-1", "Quorum approved", ts, "prov-app-rec-1");
  db.prepare("INSERT INTO authorization_policy_references (policy_version_ref, reference_type, reference_ref, created_at) VALUES (?, 'policy', ?, ?)").run("pver-rec-001", "policy-ref-rec-001", ts);
  db.prepare("INSERT INTO authorization_policy_publication_events (publication_event_ref, policy_set_ref, policy_version_ref, event_type, actor_ref, authority_ref, provenance_ref, reason, occurred_at) VALUES (?, ?, ?, 'published', ?, ?, ?, ?, ?)").run("pub-rec-001", "pset-rec-001", "pver-rec-001", "actor-reviewer-1", "gov-auth-1", "prov-pub-rec-1", "Initial publication", ts);
  db.prepare("INSERT OR IGNORE INTO tenant_authority_revisions (tenant_id, revision, updated_at) VALUES (?, 1, ?)").run("tenant-rec-001", ts);
}

test("Phase 32.5 HTTP-to-SQLite reconciliation end-to-end workflow and controls", async (t) => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "test-key-1", use: "sig", alg: "RS256" };
  const tmpDir = mkdtempSync(join(tmpdir(), "uep-recon-http-"));
  t.after(() => rmSync(tmpDir, { recursive: true, force: true }));

  let dbHandle;
  const getCurrentAuthorityRevision = () => Number(dbHandle.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get("tenant-rec-001")?.revision ?? 1);
  const runtime = createServerRuntime({
    env: {
      NODE_ENV: "test",
      HOST: "127.0.0.1",
      PORT: "41125",
      DATABASE_PATH: ":memory:",
      UEP_DATABASE_PATH: join(tmpDir, "uep.sqlite"),
      UEP_SQLITE_PATH: ":memory:"
    },
    applicationCompositionOptions: ({ database }) => {
      dbHandle = database;
      seedReconciliationAuthority(database);
      const recordsReconciliationRepository = createSqliteRecordsReconciliationRepository({
        db: database,
        resolveTenantAuthorityRevision: (tenantId) => {
          const row = database.prepare("SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?").get(tenantId);
          return row ? Number(row.revision) : 1;
        },
        clock: () => FIXED_NOW_ISO
      });
      return {
        now: FIXED_NOW,
        recordsReconciliationRepository,
        oidcOptions: {
          issuer: ISSUER,
          audience: AUDIENCE,
          jwksUri: `${ISSUER}/.well-known/jwks.json`,
          now: FIXED_NOW,
          keySet: createLocalJWKSet({ keys: [jwk] })
        },
        policyInformationProviders: createSqlitePolicyInformationProviders(database, { now: FIXED_NOW }),
        policyAuthorityOptions: {
          resolvePolicyKey: () => "records-reconciliation-policy",
          verifyPublicationEvent: ({ publicationEvents }) => {
            const latest = publicationEvents.at(-1);
            return { verified: true, history_complete: true, authoritative_order: true, current_event_ref: latest.publication_event_ref, current_event_type: latest.event_type, current_policy_version_ref: latest.policy_version_ref, history_revision: `rev-${publicationEvents.length}` };
          },
          verifyApprovals: ({ approvals }) => ({ verified: true, approved: true, governance_policy_ref: "gov-policy-001", governance_policy_version: "1.0", reviewed_approval_refs: approvals.map((a) => a.approval_ref), reviewer_authority_verified: true, quorum_satisfied: true, separation_of_duties_satisfied: true, rejections_evaluated: true, provenance_verified: true, revocation_status_current: true }),
          checkPolicyRevocation: async () => ({ verified: true, revoked: false })
        },
        resolveSubmissionContext: async () => ({ resource_ref: "resource-001", tenant_context: "tenant-rec-001", institution_context: "inst-recipient-b", purpose: "records_reconciliation", enforcement_context: "records_reconciliation_workflow" }),
        policyEvaluator: async ({ policy_information, request, trusted_context }) => {
          const requestedAction = request?.action ?? "";
          const perms = policy_information.facts.permissions.facts ?? policy_information.facts.permissions.value ?? policy_information.facts.permissions ?? [];
          const matched = Array.isArray(perms) ? perms.find((p) => p.action === requestedAction || p.permission_key === requestedAction || p.permission_key === `${requestedAction}.default` || JSON.stringify(p).includes(requestedAction)) : undefined;
          const validity = { valid_from: FIXED_NOW_ISO, valid_until: "2026-12-11T18:05:00.000Z" };
          const outcome = matched ? AUTHORIZATION_OUTCOME.PERMIT : AUTHORIZATION_OUTCOME.DENY;
          const decisionId = `dec-${request?.decision_request_id ?? "001"}`;
          const resourceScope = { type: "institution_scoped", requesting_institution_id: "inst-recipient-b", resource_owner_institution_id: "inst-recipient-b" };
          const principal = { type: "person" };
          const authorityRevision = trusted_context?.authority_revision ?? { tenant_id: "tenant-rec-001", revision: 1 };
          return {
            decision_id: decisionId,
            outcome,
            reason_code: matched ? "authorized_reconciliation_operation" : "policy_denied",
            obligations: [],
            evidence_references: [matched?.assignment_ref ?? "assign-records.reconciliation.evaluate"],
            enforcement_point_ref: "records_reconciliation_workflow",
            policy_references: [...policy_information.policy_authority.policy_references],
            policy_version: policy_information.policy_authority.policy_version,
            validity,
            decision_evidence: {
              evidence_schema_version: "0.4.0",
              decision_id: decisionId,
              decision_request_id: request?.decision_request_id ?? "req-001",
              actor_ref: "actor-rec-human",
              action: requestedAction,
              resource_ref: request?.resource_ref ?? "",
              tenant_scope: "tenant-rec-001",
              outcome,
              evaluated_at: FIXED_NOW_ISO,
              policy_references: [...policy_information.policy_authority.policy_references],
              policy_version: policy_information.policy_authority.policy_version,
              evidence_references: [matched?.assignment_ref ?? "assign-records.reconciliation.evaluate"],
              enforcement_point_ref: "records_reconciliation_workflow",
              obligations: [],
              validity,
              resource_scope: resourceScope,
              principal,
              authority_revision: authorityRevision
            }
          };
        },
        verifyAuthenticity: async () => true,
        checkRevocation: async () => ({ verified: true, revoked: false }),
        verifyDependencySnapshot: async () => ({ verified: true, current: true }),
        verifyObligations: async () => ({ verified: true, satisfied: true })
      };
    }
  });

  const address = await runtime.start();
  t.after(() => runtime.stop());
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const token = createSignedJwt(privateKey, {
    iss: ISSUER,
    aud: AUDIENCE,
    sub: "subject-rec-human",
    iat: Math.floor(Date.parse(FIXED_NOW_ISO) / 1000) - 60,
    exp: Math.floor(Date.parse(FIXED_NOW_ISO) / 1000) + 3600
  });

  const unauthRes = await fetch(`${baseUrl}/api/v1/records/reconciliation/cases`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
  assert.equal(unauthRes.status, 401);

  const createRes = await fetch(`${baseUrl}/api/v1/records/reconciliation/cases`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      expectedAuthorityRevision: getCurrentAuthorityRevision(),
      candidate: {
        tenantId: "tenant-rec-001",
        reviewingInstitutionId: "inst-recipient-b",
        issuerInstitutionId: "inst-recipient-b",
        exchangeId: "exch-http-001",
        channel: "SIS_API_V1",
        recordReference: "opaque-transcript-http-001",
        recordType: "OFFICIAL_TRANSCRIPT",
        idempotencyKey: "recon-http-idem-001",
        contentDigest: DIGEST_A,
        issuerEvidence: { verified: true, authorityStatus: "active", attestationRef: "att-rec-001" }
      }
    })
  });
  const createBody = await createRes.json();
  assert.equal(createRes.status, 201, JSON.stringify(createBody));
  const caseId = createBody.data.reconciliationCase.caseId;
  assert.ok(caseId);

  const ts = "2026-01-01T00:00:00.000Z";
  dbHandle.prepare("INSERT OR IGNORE INTO resource_ownership (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at) VALUES (?, ?, 'records', 'institution_scoped', ?, NULL, 'active', ?, ?)").run("tenant-rec-001", `records-reconciliation:tenant-rec-001:${caseId}`, "inst-recipient-b", ts, ts);

  const getRes = await fetch(`${baseUrl}/api/v1/records/reconciliation/cases/${caseId}?tenantId=tenant-rec-001&institutionId=inst-recipient-b`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(getRes.status, 200);

  const histRes = await fetch(`${baseUrl}/api/v1/records/reconciliation/cases/${caseId}/history?tenantId=tenant-rec-001&institutionId=inst-recipient-b`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(histRes.status, 200);

  const overwriteBlockedRes = await fetch(`${baseUrl}/api/v1/records/reconciliation/cases`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      expectedAuthorityRevision: getCurrentAuthorityRevision(),
      candidate: {
        tenantId: "tenant-rec-001",
        reviewingInstitutionId: "inst-recipient-b",
        issuerInstitutionId: "inst-recipient-b",
        exchangeId: "exch-http-002",
        channel: "SFTP_BATCH_BRIDGE",
        recordReference: "opaque-transcript-http-001",
        recordType: "OFFICIAL_TRANSCRIPT",
        idempotencyKey: "opaque-transcript-http-open-001",
        contentDigest: DIGEST_B,
        issuerEvidence: { verified: true, authorityStatus: "active", attestationRef: "att-rec-001" }
      }
    })
  });
  assert.equal(overwriteBlockedRes.status, 403);

  dbHandle.prepare("INSERT OR IGNORE INTO resource_ownership (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at) VALUES (?, ?, 'records', 'institution_scoped', ?, NULL, 'active', ?, ?)").run("tenant-rec-001", "records-reconciliation:tenant-rec-001:inst-recipient-b:recon-http-idem-003", "inst-recipient-b", ts, ts);

  const openCaseRes = await fetch(`${baseUrl}/api/v1/records/reconciliation/cases`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      expectedAuthorityRevision: getCurrentAuthorityRevision(),
      candidate: {
        tenantId: "tenant-rec-001",
        reviewingInstitutionId: "inst-recipient-b",
        issuerInstitutionId: "inst-recipient-b",
        exchangeId: "exch-http-003",
        channel: "SFTP_BATCH_BRIDGE",
        recordReference: "opaque-transcript-http-open-001",
        recordType: "OFFICIAL_TRANSCRIPT",
        idempotencyKey: "recon-http-idem-003",
        contentDigest: DIGEST_B,
        issuerEvidence: { verified: false, authorityStatus: "unverified" }
      }
    })
  });
  const conflictBody = await openCaseRes.json();
  assert.equal(openCaseRes.status, 201, JSON.stringify(conflictBody));
  const conflictCaseId = conflictBody.data.reconciliationCase.caseId;
  dbHandle.prepare("INSERT OR IGNORE INTO resource_ownership (tenant_id, resource_ref, resource_type, record_scope, record_owner_institution_id, platform_system_scope, status, created_at, updated_at) VALUES (?, ?, 'records', 'institution_scoped', ?, NULL, 'active', ?, ?)").run("tenant-rec-001", `records-reconciliation:tenant-rec-001:${conflictCaseId}`, "inst-recipient-b", ts, ts);

  const staleRes = await fetch(`${baseUrl}/api/v1/records/reconciliation/cases/${conflictCaseId}/decisions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      expectedAuthorityRevision: 99,
      resolution: { tenantId: "tenant-rec-001", reviewingInstitutionId: "inst-recipient-b", decisionAction: RECONCILIATION_DECISION_ACTIONS.ACCEPT_CANONICAL, actorType: "person", expectedVersion: 1, rationale: "Stale check" }
    })
  });
  assert.equal(staleRes.status, 409);

  const decRes = await fetch(`${baseUrl}/api/v1/records/reconciliation/cases/${conflictCaseId}/decisions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      expectedAuthorityRevision: getCurrentAuthorityRevision(),
      resolution: { tenantId: "tenant-rec-001", reviewingInstitutionId: "inst-recipient-b", decisionAction: RECONCILIATION_DECISION_ACTIONS.ACCEPT_CANONICAL, actorType: "person", expectedVersion: 1, rationale: "Accepted canonical digest" }
    })
  });
  assert.equal(decRes.status, 200);
});
