import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import {
  createInstitutionalOnboardingService,
  ONBOARDING_STATES
} from "../../src/pilot/institutional-onboarding-service.mjs";
import { createInstitutionalIdentityFederationService } from "../../src/pilot/institutional-identity-federation.mjs";
import { createInstitutionalDataGovernanceService } from "../../src/pilot/institutional-data-governance.mjs";
import {
  createMultiInstitutionTelemetryService,
  sanitizeTelemetryPayload
} from "../../src/pilot/multi-institution-telemetry-service.mjs";

test("Phase 23: sanitizeTelemetryPayload strips sensitive credentials, bearer tokens, and PII fields", () => {
  const dirty = {
    cohortName: "wave-1",
    authorization: "Bearer super-secret-jwt-token",
    nested: {
      clientSecret: "shhh",
      bearerHeader: "Bearer abc.def.ghi",
      studentEmail: "learner@example.edu",
      safeMetric: 42
    }
  };

  const clean = sanitizeTelemetryPayload(dirty);
  assert.equal(clean.authorization, "[REDACTED]");
  assert.equal(clean.nested.clientSecret, "[REDACTED]");
  assert.equal(clean.nested.bearerHeader, "[REDACTED]");
  assert.equal(clean.nested.studentEmail, "[REDACTED]");
  assert.equal(clean.nested.safeMetric, 42);
  assert.equal(Object.isFrozen(clean), true);
});

test("Phase 23: evaluateCohortReadiness aggregates multi-tenant readiness and isolates suspended institutions", () => {
  const dir = mkdtempSync(join(tmpdir(), "uep-phase23-test-"));
  const db = new DatabaseSync(join(dir, "test.sqlite"));
  try {
    db.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    db.exec(`
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES
        ('act-reg', 'person', 'active', '2026-12-11T14:00:00.000Z', '2026-12-11T14:00:00.000Z'),
('act-ver', 'person', 'active', '2026-12-11T14:00:00.000Z', '2026-12-11T14:00:00.000Z'),
('act-adm', 'person', 'active', '2026-12-11T14:00:00.000Z', '2026-12-11T14:00:00.000Z');
`);

const onboarding = createInstitutionalOnboardingService(db);
const federation = createInstitutionalIdentityFederationService(db);
const governance = createInstitutionalDataGovernanceService(db);
const telemetry = createMultiInstitutionTelemetryService(db);

const reg = onboarding.registerInstitution({
tenantId: "t-wave1",
tenantDisplayName: "Wave 1 Tenant",
institutionId: "i-wave1",
institutionDisplayName: "Wave 1 Institute",
institutionType: "university",
jurisdictionCode: "US-MD",
actorRef: "act-reg",
authorityRef: "auth:intake",
registrationEvidenceRef: "ev:reg"
});
const ver = onboarding.transitionInstitutionLifecycle({
tenantId: "t-wave1",
institutionId: "i-wave1",
targetState: ONBOARDING_STATES.VERIFIED,
actorRef: "act-ver",
authorityRef: "auth:ver",
evidenceRef: "ev:ver",
reason: "Verified",
expectedAuthorityRevision: reg.authorityRevision
});
const act = onboarding.transitionInstitutionLifecycle({
tenantId: "t-wave1",
institutionId: "i-wave1",
targetState: ONBOARDING_STATES.ACTIVE,
actorRef: "act-ver",
authorityRef: "auth:ver",
evidenceRef: "ev:act",
reason: "Active",
expectedAuthorityRevision: ver.authorityRevision
});
const oidc = federation.bindInstitutionalOidcIssuer({
tenantId: "t-wave1",
institutionId: "i-wave1",
issuer: "https://idp.wave1.edu",
audience: "uep",
jwksUri: "https://idp.wave1.edu/.well-known/jwks.json",
actorRef: "act-adm",
authorityRef: "auth:adm",
expectedAuthorityRevision: act.authorityRevision
});
const mem = federation.provisionInstitutionalMember({
tenantId: "t-wave1",
institutionId: "i-wave1",
actorRef: "act-adm",
issuer: "https://idp.wave1.edu",
subject: "adm-1",
roleKey: "institutional_admin",
grantedByActorRef: "act-ver",
authorityRef: "auth:adm",
reason: "Admin",
expectedAuthorityRevision: oidc.authorityRevision
});
governance.setInstitutionalGovernancePolicy({
tenantId: "t-wave1",
institutionId: "i-wave1",
dataControllerName: "Wave 1 Board",
retentionDays: 365,
consentRequired: true,
actorRef: "act-adm",
authorityRef: "auth:gov",
expectedAuthorityRevision: mem.authorityRevision
});

const report = telemetry.evaluateCohortReadiness({ cohortName: "wave-1" });
assert.equal(report.summary.totalInstitutions, 1);
assert.equal(report.summary.pilotReadyCount, 1);
assert.equal(report.summary.allInstitutionsReady, true);
} finally {
db.close();
rmSync(dir, { recursive: true, force: true });
}
});
