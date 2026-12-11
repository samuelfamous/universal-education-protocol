#!/usr/bin/env node
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../src/persistence/sqlite-migration-runner.mjs";
import {
  createInstitutionalOnboardingService,
  ONBOARDING_STATES
} from "../src/pilot/institutional-onboarding-service.mjs";
import { createInstitutionalIdentityFederationService } from "../src/pilot/institutional-identity-federation.mjs";
import { runIntegrationConformanceSuite } from "../src/pilot/integration-conformance-harness.mjs";
import { createInstitutionalDataGovernanceService } from "../src/pilot/institutional-data-governance.mjs";
import {
  authorizeOperationalAction,
  generateInstitutionalOperationalReport,
  OPERATIONAL_ACTOR_TYPES
} from "../src/pilot/institutional-operations-service.mjs";

async function runPilotReadinessGate() {
  const startedAt = Date.now();
  const dir = mkdtempSync(join(tmpdir(), "uep-pilot-gate-"));
  const dbPath = join(dir, "pilot-gate.sqlite");
  const db = new DatabaseSync(dbPath);

  try {
    db.exec("PRAGMA foreign_keys = ON");
    const mig = runSqliteMigrations(db, SQLITE_MIGRATIONS);
    assert.equal(mig.status, "ready");

    // Seed platform verifier & institutional admin actors
    db.exec(`
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES
        ('actor-reg-01', 'person', 'active', '2026-12-11T12:00:00.000Z', '2026-12-11T12:00:00.000Z'),
        ('actor-verifier-01', 'person', 'active', '2026-12-11T12:00:00.000Z', '2026-12-11T12:00:00.000Z'),
        ('actor-inst-admin-01', 'person', 'active', '2026-12-11T12:00:00.000Z', '2026-12-11T12:00:00.000Z');
    `);

    const onboarding = createInstitutionalOnboardingService(db);
    const federation = createInstitutionalIdentityFederationService(db);
    const governance = createInstitutionalDataGovernanceService(db);

    // 22.1 Onboarding lifecycle
    const reg = onboarding.registerInstitution({
      tenantId: "tenant-pilot-01",
      tenantDisplayName: "Pilot District Authority",
      institutionId: "inst-highschool-01",
      institutionDisplayName: "Northwood High School",
      institutionType: "school",
      jurisdictionCode: "US-MD",
      actorRef: "actor-reg-01",
      authorityRef: "auth:registration-intake",
      registrationEvidenceRef: "ev:reg-application-01"
    });
    assert.equal(reg.trusted, false);

    const ver = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      targetState: ONBOARDING_STATES.VERIFIED,
      actorRef: "actor-verifier-01",
      authorityRef: "auth:platform-trust-verifier",
      evidenceRef: "ev:accreditation-check-01",
      reason: "Accreditation and legal entity verified",
      expectedAuthorityRevision: reg.authorityRevision
    });

    const act = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      targetState: ONBOARDING_STATES.ACTIVE,
      actorRef: "actor-verifier-01",
      authorityRef: "auth:platform-trust-verifier",
      evidenceRef: "ev:pilot-charter-signed-01",
      reason: "Pilot charter executed",
      expectedAuthorityRevision: ver.authorityRevision
    });
    assert.equal(act.trusted, true);

    // 22.2 Identity federation & membership
    const oidc = federation.bindInstitutionalOidcIssuer({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      issuer: "https://idp.northwood.edu",
      audience: "omnied-pilot-api",
      jwksUri: "https://idp.northwood.edu/.well-known/jwks.json",
      actorRef: "actor-inst-admin-01",
      authorityRef: "auth:inst-admin",
      expectedAuthorityRevision: act.authorityRevision
    });

    const member = federation.provisionInstitutionalMember({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      actorRef: "actor-inst-admin-01",
      issuer: "https://idp.northwood.edu",
      subject: "sub-admin-001",
      roleKey: "institutional_admin",
      grantedByActorRef: "actor-verifier-01",
      authorityRef: "auth:inst-bootstrap",
      reason: "Initial institutional administrator",
      expectedAuthorityRevision: oidc.authorityRevision
    });
    assert.equal(member.platformAuthorityGranted, false);

    const fedCtx = federation.resolveFederatedContext({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      issuer: "https://idp.northwood.edu",
      subject: "sub-admin-001"
    });
    assert.equal(fedCtx.verified, true);
    assert.equal(fedCtx.platformSystemAuthority, false);

    // 22.3 Integration conformance
    const conformance = runIntegrationConformanceSuite({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01"
    });
    assert.equal(conformance.passed, true);

    // 22.4 Governance & portability
    const gov = governance.setInstitutionalGovernancePolicy({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      dataControllerName: "Northwood High School Board",
      retentionDays: 365,
      consentRequired: true,
      actorRef: "actor-inst-admin-01",
      authorityRef: "auth:inst-governance",
      expectedAuthorityRevision: member.authorityRevision
    });

    const exported = governance.exportInstitutionalPortabilityBundle({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      requestingActorRef: "actor-inst-admin-01",
      consentEvidenceRef: "ev:board-export-authorization-01"
    });
    assert.equal(exported.bundle.format_version, 'uep-export-v1');
    assert.match(exported.integrity.digest, /^[a-f0-9]{64}$/);

    // 22.5 Operational readiness & separation of duties
    const crossTenantOp = authorizeOperationalAction({
      actorType: OPERATIONAL_ACTOR_TYPES.INSTITUTIONAL_ADMIN,
      actorTenantId: "tenant-pilot-01",
      actorInstitutionId: "inst-highschool-01",
      targetTenantId: "tenant-pilot-02",
      targetInstitutionId: "inst-other-01",
      action: "institution.portability.export"
    });
    assert.equal(crossTenantOp.permitted, false);

    const readyReport = generateInstitutionalOperationalReport(db, {
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01"
    });
    assert.equal(readyReport.pilotReady, true);

    // 22.6 Rollback / suspension drill: suspending immediately revokes federated trust
    const susp = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      targetState: ONBOARDING_STATES.SUSPENDED,
      actorRef: "actor-verifier-01",
      authorityRef: "auth:platform-incident-containment",
      evidenceRef: "ev:pilot-pause-01",
      reason: "Controlled pilot rollback verification",
      expectedAuthorityRevision: gov.authorityRevision
    });
    assert.equal(susp.trusted, false);

    const postSuspendCtx = federation.resolveFederatedContext({
      tenantId: "tenant-pilot-01",
      institutionId: "inst-highschool-01",
      issuer: "https://idp.northwood.edu",
      subject: "sub-admin-001"
    });
    assert.equal(postSuspendCtx.verified, false);

    console.log(JSON.stringify({
      status: "PASS",
      phase: "22-institutional-pilot-readiness",
      evaluatedAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      checks: {
        onboardingLifecycle: "PASS",
        identityFederation: "PASS",
        integrationConformance: `${conformance.total}/${conformance.total}`,
        dataGovernanceAndPortability: "PASS",
        operationalBoundaries: "PASS",
        controlledRollbackSuspension: "PASS"
      }
    }, null, 2));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

runPilotReadinessGate().catch((error) => {
  console.error(JSON.stringify({ status: "FAIL", error: error?.message ?? String(error) }, null, 2));
  process.exit(1);
});
