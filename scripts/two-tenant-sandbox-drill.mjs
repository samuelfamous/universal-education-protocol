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
import { createInstitutionalDataGovernanceService } from "../src/pilot/institutional-data-governance.mjs";
import { createMultiInstitutionTelemetryService } from "../src/pilot/multi-institution-telemetry-service.mjs";

async function runTwoTenantSandboxDrill() {
  const startedAt = Date.now();
  const dir = mkdtempSync(join(tmpdir(), "uep-two-tenant-drill-"));
  const db = new DatabaseSync(join(dir, "drill.sqlite"));

  try {
    db.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(db, SQLITE_MIGRATIONS);

    db.exec(`
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES
        ('act-intake', 'person', 'active', '2026-12-11T13:00:00.000Z', '2026-12-11T13:00:00.000Z'),
('act-verifier', 'person', 'active', '2026-12-11T13:00:00.000Z', '2026-12-11T13:00:00.000Z'),
('act-admin-1', 'person', 'active', '2026-12-11T13:00:00.000Z', '2026-12-11T13:00:00.000Z'),
('act-admin-2', 'person', 'active', '2026-12-11T13:00:00.000Z', '2026-12-11T13:00:00.000Z');
`);

const onboarding = createInstitutionalOnboardingService(db);
const federation = createInstitutionalIdentityFederationService(db);
const governance = createInstitutionalDataGovernanceService(db);
const telemetry = createMultiInstitutionTelemetryService(db);

// Activate Tenant 1 + Institution 1
const r1 = onboarding.registerInstitution({
tenantId: "tenant-alpha",
tenantDisplayName: "Alpha Education Authority",
institutionId: "inst-alpha-1",
institutionDisplayName: "Alpha STEM Academy",
institutionType: "school",
jurisdictionCode: "US-MD",
actorRef: "act-intake",
authorityRef: "auth:intake",
registrationEvidenceRef: "ev:reg-alpha-1"
});
const v1 = onboarding.transitionInstitutionLifecycle({
tenantId: "tenant-alpha",
institutionId: "inst-alpha-1",
targetState: ONBOARDING_STATES.VERIFIED,
actorRef: "act-verifier",
authorityRef: "auth:verifier",
evidenceRef: "ev:ver-alpha-1",
reason: "Verified Alpha STEM Academy",
expectedAuthorityRevision: r1.authorityRevision
});
const a1 = onboarding.transitionInstitutionLifecycle({
tenantId: "tenant-alpha",
institutionId: "inst-alpha-1",
targetState: ONBOARDING_STATES.ACTIVE,
actorRef: "act-verifier",
authorityRef: "auth:verifier",
evidenceRef: "ev:act-alpha-1",
reason: "Activated Alpha STEM Academy",
expectedAuthorityRevision: v1.authorityRevision
});
const b1 = federation.bindInstitutionalOidcIssuer({
tenantId: "tenant-alpha",
institutionId: "inst-alpha-1",
issuer: "https://idp.alpha.edu",
audience: "uep-pilot",
jwksUri: "https://idp.alpha.edu/.well-known/jwks.json",
actorRef: "act-admin-1",
authorityRef: "auth:admin-1",
expectedAuthorityRevision: a1.authorityRevision
});
const m1 = federation.provisionInstitutionalMember({
tenantId: "tenant-alpha",
institutionId: "inst-alpha-1",
actorRef: "act-admin-1",
issuer: "https://idp.alpha.edu",
subject: "alpha-admin",
roleKey: "institutional_admin",
grantedByActorRef: "act-verifier",
authorityRef: "auth:admin-1",
reason: "Alpha admin",
expectedAuthorityRevision: b1.authorityRevision
});
const g1 = governance.setInstitutionalGovernancePolicy({
tenantId: "tenant-alpha",
institutionId: "inst-alpha-1",
dataControllerName: "Alpha Board",
retentionDays: 365,
consentRequired: true,
actorRef: "act-admin-1",
authorityRef: "auth:gov-1",
expectedAuthorityRevision: m1.authorityRevision
});

// Activate Tenant 2 + Institution 2
const r2 = onboarding.registerInstitution({
tenantId: "tenant-beta",
tenantDisplayName: "Beta Regional District",
institutionId: "inst-beta-1",
institutionDisplayName: "Beta Polytechnic",
institutionType: "university",
jurisdictionCode: "US-MD",
actorRef: "act-intake",
authorityRef: "auth:intake",
registrationEvidenceRef: "ev:reg-beta-1"
});
const v2 = onboarding.transitionInstitutionLifecycle({
tenantId: "tenant-beta",
institutionId: "inst-beta-1",
targetState: ONBOARDING_STATES.VERIFIED,
actorRef: "act-verifier",
authorityRef: "auth:verifier",
evidenceRef: "ev:ver-beta-1",
reason: "Verified Beta Polytechnic",
expectedAuthorityRevision: r2.authorityRevision
});
const a2 = onboarding.transitionInstitutionLifecycle({
tenantId: "tenant-beta",
institutionId: "inst-beta-1",
targetState: ONBOARDING_STATES.ACTIVE,
actorRef: "act-verifier",
authorityRef: "auth:verifier",
evidenceRef: "ev:act-beta-1",
reason: "Activated Beta Polytechnic",
expectedAuthorityRevision: v2.authorityRevision
});
const b2 = federation.bindInstitutionalOidcIssuer({
tenantId: "tenant-beta",
institutionId: "inst-beta-1",
issuer: "https://idp.beta.edu",
audience: "uep-pilot",
jwksUri: "https://idp.beta.edu/.well-known/jwks.json",
actorRef: "act-admin-2",
authorityRef: "auth:admin-2",
expectedAuthorityRevision: a2.authorityRevision
});
const m2 = federation.provisionInstitutionalMember({
tenantId: "tenant-beta",
institutionId: "inst-beta-1",
actorRef: "act-admin-2",
issuer: "https://idp.beta.edu",
subject: "beta-admin",
roleKey: "institutional_admin",
grantedByActorRef: "act-verifier",
authorityRef: "auth:admin-2",
reason: "Beta admin",
expectedAuthorityRevision: b2.authorityRevision
});
governance.setInstitutionalGovernancePolicy({
tenantId: "tenant-beta",
institutionId: "inst-beta-1",
dataControllerName: "Beta Board",
retentionDays: 730,
consentRequired: true,
actorRef: "act-admin-2",
authorityRef: "auth:gov-2",
expectedAuthorityRevision: m2.authorityRevision
});

// Cross-tenant identity check fails closed
const crossCheck = federation.resolveFederatedContext({
tenantId: "tenant-beta",
institutionId: "inst-beta-1",
issuer: "https://idp.alpha.edu",
subject: "alpha-admin"
});
assert.equal(crossCheck.verified, false);

// Export Tenant 1 SHA-256 portability bundle
const export1 = governance.exportInstitutionalPortabilityBundle({
tenantId: "tenant-alpha",
institutionId: "inst-alpha-1",
requestingActorRef: "act-admin-1",
consentEvidenceRef: "ev:consent-alpha-01"
});
assert.match(export1.integrity.digest, /^[a-f0-9]{64}$/);

// Revoke / suspend Tenant 1 while leaving Tenant 2 active
onboarding.transitionInstitutionLifecycle({
tenantId: "tenant-alpha",
institutionId: "inst-alpha-1",
targetState: ONBOARDING_STATES.SUSPENDED,
actorRef: "act-verifier",
authorityRef: "auth:incident",
evidenceRef: "ev:suspend-alpha-01",
reason: "Simulated OIDC/tenant containment drill",
expectedAuthorityRevision: g1.authorityRevision
});

const alphaAfterSuspend = federation.resolveFederatedContext({
tenantId: "tenant-alpha",
institutionId: "inst-alpha-1",
issuer: "https://idp.alpha.edu",
subject: "alpha-admin"
});
const betaStillActive = federation.resolveFederatedContext({
tenantId: "tenant-beta",
institutionId: "inst-beta-1",
issuer: "https://idp.beta.edu",
subject: "beta-admin"
});
assert.equal(alphaAfterSuspend.verified, false);
assert.equal(betaStillActive.verified, true);

const cohortReport = telemetry.evaluateCohortReadiness({ cohortName: "phase23-two-tenant-drill" });
assert.equal(cohortReport.summary.totalInstitutions, 2);
assert.equal(cohortReport.summary.pilotReadyCount, 1);
assert.equal(cohortReport.summary.blockedOrSuspendedCount, 1);

console.log(JSON.stringify({
status: "PASS",
drill: "two-tenant-sandbox",
durationMs: Date.now() - startedAt,
cohortSummary: cohortReport.summary,
alphaExportDigest: export1.integrity.digest
}, null, 2));
} finally {
db.close();
rmSync(dir, { recursive: true, force: true });
}
}

runTwoTenantSandboxDrill().catch((error) => {
console.error(JSON.stringify({ status: "FAIL", error: error?.message ?? String(error) }, null, 2));
process.exit(1);
});
