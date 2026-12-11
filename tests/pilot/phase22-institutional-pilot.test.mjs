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
import {
  runIntegrationConformanceSuite,
  validateExternalIntegrationEnvelope
} from "../../src/pilot/integration-conformance-harness.mjs";
import { createInstitutionalDataGovernanceService } from "../../src/pilot/institutional-data-governance.mjs";
import {
  authorizeOperationalAction,
  generateInstitutionalOperationalReport,
  OPERATIONAL_ACTOR_TYPES
} from "../../src/pilot/institutional-operations-service.mjs";

function withPilotDb(fn) {
  const dir = mkdtempSync(join(tmpdir(), "uep-phase22-test-"));
  const db = new DatabaseSync(join(dir, "test.sqlite"));
  try {
    db.exec("PRAGMA foreign_keys = ON");
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    db.exec(`
      INSERT INTO actors (actor_ref, actor_type, status, created_at, updated_at) VALUES
        ('actor-reg', 'person', 'active', '2026-12-11T10:00:00.000Z', '2026-12-11T10:00:00.000Z'),
        ('actor-ver', 'person', 'active', '2026-12-11T10:00:00.000Z', '2026-12-11T10:00:00.000Z'),
        ('actor-admin-a', 'person', 'active', '2026-12-11T10:00:00.000Z', '2026-12-11T10:00:00.000Z'),
        ('actor-admin-b', 'person', 'active', '2026-12-11T10:00:00.000Z', '2026-12-11T10:00:00.000Z');
    `);
    return fn(db);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("22.1 Institutional onboarding enforces independent verification, append-only audit, and terminal closure", () => {
  withPilotDb((db) => {
    const onboarding = createInstitutionalOnboardingService(db);

    const reg = onboarding.registerInstitution({
      tenantId: "tenant-a",
      tenantDisplayName: "Tenant A",
      institutionId: "inst-a",
      institutionDisplayName: "Institution A",
      institutionType: "university",
      jurisdictionCode: "US-MD",
      actorRef: "actor-reg",
      authorityRef: "auth:intake",
      registrationEvidenceRef: "ev:reg-1"
    });
    assert.equal(reg.lifecycleState, ONBOARDING_STATES.REGISTERED);
    assert.equal(reg.trusted, false);

    // Self-verification is rejected
    assert.throws(() => {
      onboarding.transitionInstitutionLifecycle({
        tenantId: "tenant-a",
        institutionId: "inst-a",
        targetState: ONBOARDING_STATES.VERIFIED,
        actorRef: "actor-reg",
        authorityRef: "auth:verifier",
        evidenceRef: "ev:self",
        reason: "Self verify",
        expectedAuthorityRevision: reg.authorityRevision
      });
    }, /Self-verification prohibited/);

    // Direct activation without verification is rejected
    assert.throws(() => {
      onboarding.transitionInstitutionLifecycle({
        tenantId: "tenant-a",
        institutionId: "inst-a",
        targetState: ONBOARDING_STATES.ACTIVE,
        actorRef: "actor-ver",
        authorityRef: "auth:verifier",
        evidenceRef: "ev:skip",
        reason: "Skip verification",
        expectedAuthorityRevision: reg.authorityRevision
      });
    }, /Invalid institutional lifecycle transition/);

    const ver = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-a",
      institutionId: "inst-a",
      targetState: ONBOARDING_STATES.VERIFIED,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:ver-1",
      reason: "Independent verification passed",
      expectedAuthorityRevision: reg.authorityRevision
    });

    const act = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-a",
      institutionId: "inst-a",
      targetState: ONBOARDING_STATES.ACTIVE,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:act-1",
      reason: "Activated for pilot",
      expectedAuthorityRevision: ver.authorityRevision
    });
    assert.equal(act.trusted, true);

    // Audit trail is append-only
    assert.throws(() => {
      db.prepare("UPDATE institutional_lifecycle_events SET reason = 'tampered'").run();
    }, /append-only/);
    assert.throws(() => {
      db.prepare("DELETE FROM institutional_lifecycle_events").run();
    }, /append-only/);

    // Closure is terminal
    const closed = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-a",
      institutionId: "inst-a",
      targetState: ONBOARDING_STATES.CLOSED,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:close-1",
      reason: "Pilot concluded",
      expectedAuthorityRevision: act.authorityRevision
    });
    assert.throws(() => {
      onboarding.transitionInstitutionLifecycle({
        tenantId: "tenant-a",
        institutionId: "inst-a",
        targetState: ONBOARDING_STATES.ACTIVE,
        actorRef: "actor-ver",
        authorityRef: "auth:verifier",
        evidenceRef: "ev:reopen",
        reason: "Reopen closed",
        expectedAuthorityRevision: closed.authorityRevision
      });
    }, /Invalid institutional lifecycle transition/);
  });
});

test("22.2 & 22.3 Identity federation, cross-tenant isolation, and integration conformance", () => {
  withPilotDb((db) => {
    const onboarding = createInstitutionalOnboardingService(db);
    const federation = createInstitutionalIdentityFederationService(db);

    const regA = onboarding.registerInstitution({
      tenantId: "tenant-a",
      tenantDisplayName: "Tenant A",
      institutionId: "inst-a",
      institutionDisplayName: "Institution A",
      institutionType: "school",
      jurisdictionCode: "US-MD",
      actorRef: "actor-reg",
      authorityRef: "auth:intake",
      registrationEvidenceRef: "ev:reg-a"
    });
    const verA = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-a",
      institutionId: "inst-a",
      targetState: ONBOARDING_STATES.VERIFIED,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:ver-a",
      reason: "Verified A",
      expectedAuthorityRevision: regA.authorityRevision
    });
    const actA = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-a",
      institutionId: "inst-a",
      targetState: ONBOARDING_STATES.ACTIVE,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:act-a",
      reason: "Active A",
      expectedAuthorityRevision: verA.authorityRevision
    });

    const regB = onboarding.registerInstitution({
      tenantId: "tenant-b",
      tenantDisplayName: "Tenant B",
      institutionId: "inst-b",
      institutionDisplayName: "Institution B",
      institutionType: "school",
      jurisdictionCode: "US-VA",
      actorRef: "actor-reg",
      authorityRef: "auth:intake",
      registrationEvidenceRef: "ev:reg-b"
    });
    const verB = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-b",
      institutionId: "inst-b",
      targetState: ONBOARDING_STATES.VERIFIED,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:ver-b",
      reason: "Verified B",
      expectedAuthorityRevision: regB.authorityRevision
    });
    const actB = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-b",
      institutionId: "inst-b",
      targetState: ONBOARDING_STATES.ACTIVE,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:act-b",
      reason: "Active B",
      expectedAuthorityRevision: verB.authorityRevision
    });

    const bindA = federation.bindInstitutionalOidcIssuer({
      tenantId: "tenant-a",
      institutionId: "inst-a",
      issuer: "https://idp.inst-a.edu",
      audience: "uep-pilot",
      jwksUri: "https://idp.inst-a.edu/.well-known/jwks.json",
      actorRef: "actor-admin-a",
      authorityRef: "auth:inst-a",
      expectedAuthorityRevision: actA.authorityRevision
    });

    // Cross-tenant issuer reuse is blocked
    assert.throws(() => {
      federation.bindInstitutionalOidcIssuer({
        tenantId: "tenant-b",
        institutionId: "inst-b",
        issuer: "https://idp.inst-a.edu",
        audience: "uep-pilot",
        jwksUri: "https://idp.inst-a.edu/.well-known/jwks.json",
        actorRef: "actor-admin-b",
        authorityRef: "auth:inst-b",
        expectedAuthorityRevision: actB.authorityRevision
      });
    }, /already bound/);

    federation.provisionInstitutionalMember({
      tenantId: "tenant-a",
      institutionId: "inst-a",
      actorRef: "actor-admin-a",
      issuer: "https://idp.inst-a.edu",
      subject: "user-123",
      roleKey: "institutional_admin",
      grantedByActorRef: "actor-ver",
      authorityRef: "auth:inst-a",
      reason: "Admin bootstrap",
      expectedAuthorityRevision: bindA.authorityRevision
    });

    // Cross-tenant context resolution fails closed
    const crossTenant = federation.resolveFederatedContext({
      tenantId: "tenant-b",
      institutionId: "inst-b",
      issuer: "https://idp.inst-a.edu",
      subject: "user-123"
    });
    assert.equal(crossTenant.verified, false);

    // Conformance suite passes
    const suite = runIntegrationConformanceSuite({ tenantId: "tenant-a", institutionId: "inst-a" });
    assert.equal(suite.passed, true);

    // Cross-tenant event spoofing is rejected
    const spoofed = validateExternalIntegrationEnvelope({
      authenticatedTenantId: "tenant-a",
      authenticatedInstitutionId: "inst-a",
      institutionLifecycleState: "active",
      envelope: {
        contract_version: "1.0.0",
        event_id: "evt-spoof",
        event_type: "grade.posted",
        tenant_id: "tenant-b",
        institution_id: "inst-a",
        occurred_at: "2026-12-11T12:00:00.000Z",
        producer_system: "sis"
      }
    });
    assert.equal(spoofed.accepted, false);
    assert.equal(spoofed.code, "tenant_ownership_mismatch");
  });
});

test("22.4 & 22.5 Data governance, consent-gated portability export, and operational duty separation", () => {
  withPilotDb((db) => {
    const onboarding = createInstitutionalOnboardingService(db);
    const federation = createInstitutionalIdentityFederationService(db);
    const governance = createInstitutionalDataGovernanceService(db);

    const reg = onboarding.registerInstitution({
      tenantId: "tenant-gov",
      tenantDisplayName: "Gov Tenant",
      institutionId: "inst-gov",
      institutionDisplayName: "Gov Institution",
      institutionType: "education_authority",
      jurisdictionCode: "US-MD",
      actorRef: "actor-reg",
      authorityRef: "auth:intake",
      registrationEvidenceRef: "ev:reg"
    });
    const ver = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-gov",
      institutionId: "inst-gov",
      targetState: ONBOARDING_STATES.VERIFIED,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:ver",
      reason: "Verified",
      expectedAuthorityRevision: reg.authorityRevision
    });
    const act = onboarding.transitionInstitutionLifecycle({
      tenantId: "tenant-gov",
      institutionId: "inst-gov",
      targetState: ONBOARDING_STATES.ACTIVE,
      actorRef: "actor-ver",
      authorityRef: "auth:verifier",
      evidenceRef: "ev:act",
      reason: "Active",
      expectedAuthorityRevision: ver.authorityRevision
    });

    const oidc = federation.bindInstitutionalOidcIssuer({
      tenantId: "tenant-gov",
      institutionId: "inst-gov",
      issuer: "https://idp.gov.edu",
      audience: "uep-pilot",
      jwksUri: "https://idp.gov.edu/.well-known/jwks.json",
      actorRef: "actor-admin-a",
      authorityRef: "auth:inst",
      expectedAuthorityRevision: act.authorityRevision
    });

    const mem = federation.provisionInstitutionalMember({
      tenantId: "tenant-gov",
      institutionId: "inst-gov",
      actorRef: "actor-admin-a",
      issuer: "https://idp.gov.edu",
      subject: "gov-admin",
      roleKey: "institutional_admin",
      grantedByActorRef: "actor-ver",
      authorityRef: "auth:inst",
      reason: "Admin",
      expectedAuthorityRevision: oidc.authorityRevision
    });

    const gov = governance.setInstitutionalGovernancePolicy({
      tenantId: "tenant-gov",
      institutionId: "inst-gov",
      dataControllerName: "State Education Pilot Office",
      retentionDays: 730,
      consentRequired: true,
      actorRef: "actor-admin-a",
      authorityRef: "auth:gov",
      expectedAuthorityRevision: mem.authorityRevision
    });
    assert.equal(gov.portabilityFormatVersion, 'uep-export-v1');

    // Export without required consent fails closed
    assert.throws(() => {
      governance.exportInstitutionalPortabilityBundle({
        tenantId: "tenant-gov",
        institutionId: "inst-gov",
        requestingActorRef: "actor-admin-a"
      });
    }, /Consent evidence reference is required/);

    const bundle = governance.exportInstitutionalPortabilityBundle({
      tenantId: "tenant-gov",
      institutionId: "inst-gov",
      requestingActorRef: "actor-admin-a",
      consentEvidenceRef: "ev:consent-2026-01"
    });
    assert.equal(bundle.bundle.tenant_id, "tenant-gov");
    assert.equal(bundle.bundle.institution_id, "inst-gov");
    assert.equal(bundle.integrity.algorithm, "SHA-256");

    // Separation of duties
    assert.equal(
      authorizeOperationalAction({
        actorType: OPERATIONAL_ACTOR_TYPES.PLATFORM_OPERATOR,
        targetTenantId: "tenant-gov",
        targetInstitutionId: "inst-gov",
        action: "institution.portability.export"
      }).permitted,
      false
    );
    assert.equal(
      authorizeOperationalAction({
        actorType: OPERATIONAL_ACTOR_TYPES.INSTITUTIONAL_ADMIN,
        actorTenantId: "tenant-gov",
        actorInstitutionId: "inst-gov",
        targetTenantId: "tenant-gov",
        targetInstitutionId: "inst-gov",
        action: "institution.portability.export"
      }).permitted,
      true
    );

    const report = generateInstitutionalOperationalReport(db, {
      tenantId: "tenant-gov",
      institutionId: "inst-gov"
    });
    assert.equal(report.pilotReady, true);
  });
});
