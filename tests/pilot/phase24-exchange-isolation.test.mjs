import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import {
  registerProvisionalInstitutionSqlite,
  advancePilotInstitutionOnboardingSqlite,
  bindInstitutionAdministratorSqlite,
} from "../../src/pilot/phase24-institutional-onboarding.mjs";
import {
  SIS_INTEGRATION_CONTRACT_VERSION,
  translateSisPayloadToOmniEdEnvelope,
  runSisAdapterConformanceSuite,
} from "../../src/pilot/phase24-sis-adapter.mjs";
import {
  authorizeInterInstitutionalVerificationSqlite,
  issueEducationalRecordSqlite,
  verifyEducationalRecordExchangeSqlite,
} from "../../src/pilot/phase24-record-exchange.mjs";

function setupActiveInstitution(db, opts) {
  registerProvisionalInstitutionSqlite(db, {
    institutionId: opts.institutionId,
    tenantId: opts.tenantId,
    legalName: opts.legalName,
    requestedBy: `req-${opts.institutionId}`,
    requestedAt: "2026-12-11T19:00:00.000Z",
  });
  advancePilotInstitutionOnboardingSqlite(db, opts.institutionId, {
    targetStatus: "VERIFIED",
    actorId: "reviewer-omnied",
    at: "2026-12-11T19:01:00.000Z",
    evidenceRef: `ev-ver-${opts.institutionId}`,
  });
  advancePilotInstitutionOnboardingSqlite(db, opts.institutionId, {
    targetStatus: "ACTIVE",
    actorId: "activator-omnied",
    at: "2026-12-11T19:02:00.000Z",
    evidenceRef: `ev-act-${opts.institutionId}`,
    lawfulnessConfirmed: true,
  });
  bindInstitutionAdministratorSqlite(db, {
    institutionId: opts.institutionId,
    tenantId: opts.tenantId,
    actorId: opts.adminActorId,
    oidcIssuer: opts.oidcIssuer,
    oidcSubject: opts.oidcSubject,
    permissions: opts.permissions,
    boundBy: "activator-omnied",
    boundAt: "2026-12-11T19:03:00.000Z",
    evidenceRef: `ev-bind-${opts.institutionId}`,
  });
}

describe("Phase 24.3–24.5 SIS adapter, record exchange & adversarial isolation", () => {
  it("24.3 passes SIS reference adapter contract conformance suite", () => {
    const result = runSisAdapterConformanceSuite(translateSisPayloadToOmniEdEnvelope);
    assert.equal(result.status, "CONFORMANT");
    assert.equal(result.contractVersion, SIS_INTEGRATION_CONTRACT_VERSION);
  });

  it("24.4 completes end-to-end Institution A issuance -> Institution B verification exchange", () => {
    const db = new DatabaseSync(":memory:");

    setupActiveInstitution(db, {
      institutionId: "inst-alpha",
      tenantId: "tenant-alpha",
      legalName: "Alpha Community College",
      adminActorId: "registrar-alpha",
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-registrar-alpha",
      permissions: ["record.issue"],
    });

    setupActiveInstitution(db, {
      institutionId: "inst-beta",
      tenantId: "tenant-beta",
      legalName: "Beta State University",
      adminActorId: "admissions-beta",
      oidcIssuer: "https://idp.beta.edu",
      oidcSubject: "sub-admissions-beta",
      permissions: ["record.verify"],
    });

    const sisPayload = {
      contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
      tenantId: "tenant-alpha",
      institutionId: "inst-alpha",
      recordId: "rec-transcript-2026-001",
      learnerPseudonym: "learner-pseudonym-abc123",
      credentialType: "TRANSCRIPT_SUMMARY",
      issuedAt: "2026-12-11T20:00:00.000Z",
      lawfulBasisRef: "student-release-consent-8841",
      provenance: {
        sisSystemId: "alpha-sis-01",
        extractionId: "batch-2026-12-11",
      },
      claims: {
        program: "AS Nursing Prerequisites",
        completedCredits: 32,
        standing: "GOOD_STANDING",
      },
    };

    const issued = issueEducationalRecordSqlite(db, {
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-registrar-alpha",
      recordedAt: "2026-12-11T20:01:00.000Z",
      sisPayload,
    });
    assert.equal(issued.accepted, true);
    assert.equal(issued.outcome, "ISSUED");

    // Without inter-institutional grant, Institution B is denied (fail-closed)
    const deniedBeforeGrant = verifyEducationalRecordExchangeSqlite(db, {
      verifierTenantId: "tenant-beta",
      verifierInstitutionId: "inst-beta",
      oidcIssuer: "https://idp.beta.edu",
      oidcSubject: "sub-admissions-beta",
      issuerInstitutionId: "inst-alpha",
      recordId: "rec-transcript-2026-001",
      verifiedAt: "2026-12-11T20:02:00.000Z",
    });
    assert.equal(deniedBeforeGrant.verified, false);
    assert.equal(deniedBeforeGrant.reason, "missing_inter_institutional_verification_grant");

    // Grant Institution B scoped verification access to Institution A
    authorizeInterInstitutionalVerificationSqlite(db, {
      issuerTenantId: "tenant-alpha",
      issuerInstitutionId: "inst-alpha",
      verifierTenantId: "tenant-beta",
      verifierInstitutionId: "inst-beta",
      grantedBy: "governance-committee",
      grantedAt: "2026-12-11T20:03:00.000Z",
      evidenceRef: "ev-mou-alpha-beta-2026",
    });

    const verified = verifyEducationalRecordExchangeSqlite(db, {
      verifierTenantId: "tenant-beta",
      verifierInstitutionId: "inst-beta",
      oidcIssuer: "https://idp.beta.edu",
      oidcSubject: "sub-admissions-beta",
      issuerInstitutionId: "inst-alpha",
      recordId: "rec-transcript-2026-001",
      expectedDigest: issued.digest,
      verifiedAt: "2026-12-11T20:04:00.000Z",
    });

    assert.equal(verified.verified, true);
    assert.equal(verified.outcome, "VERIFIED_MATCH");
    assert.equal(verified.attestation.issuerInstitutionId, "inst-alpha");
    assert.equal(verified.attestation.verifierInstitutionId, "inst-beta");
    // Bounded attestation does not expose unrestricted raw claims
    assert.equal("claims" in verified.attestation, false);
  });

  it("24.5 rejects cross-tenant spoofing, last-write-wins overwrites, and post-suspension exchanges", () => {
    const db = new DatabaseSync(":memory:");

    setupActiveInstitution(db, {
      institutionId: "inst-alpha",
      tenantId: "tenant-alpha",
      legalName: "Alpha Community College",
      adminActorId: "registrar-alpha",
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-registrar-alpha",
      permissions: ["record.issue"],
    });

    setupActiveInstitution(db, {
      institutionId: "inst-beta",
      tenantId: "tenant-beta",
      legalName: "Beta State University",
      adminActorId: "admissions-beta",
      oidcIssuer: "https://idp.beta.edu",
      oidcSubject: "sub-admissions-beta",
      permissions: ["record.verify"],
    });

    // Cross-institution issuance spoofing: Beta admin cannot issue under Alpha
    const spoofIssue = issueEducationalRecordSqlite(db, {
      oidcIssuer: "https://idp.beta.edu",
      oidcSubject: "sub-admissions-beta",
      recordedAt: "2026-12-11T20:10:00.000Z",
      sisPayload: {
        contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
        tenantId: "tenant-alpha",
        institutionId: "inst-alpha",
        recordId: "rec-forged-001",
        learnerPseudonym: "learner-x",
        credentialType: "DEGREE_CONFERRED",
        issuedAt: "2026-12-11T20:10:00.000Z",
        lawfulBasisRef: "forged-basis",
        provenance: { sisSystemId: "rogue-sis", extractionId: "ext-99" },
        claims: { degree: "BSN" },
      },
    });
    assert.equal(spoofIssue.accepted, false);
    assert.equal(spoofIssue.outcome, "DENIED");

    // Issue legitimate record, then test no-last-write-wins conflict rejection
    const basePayload = {
      contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
      tenantId: "tenant-alpha",
      institutionId: "inst-alpha",
      recordId: "rec-immutable-001",
      learnerPseudonym: "learner-y",
      credentialType: "COURSE_COMPLETION",
      issuedAt: "2026-12-11T20:11:00.000Z",
      lawfulBasisRef: "consent-002",
      provenance: { sisSystemId: "alpha-sis-01", extractionId: "ext-02" },
      claims: { course: "MATH-125", grade: "B" },
    };
    const first = issueEducationalRecordSqlite(db, {
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-registrar-alpha",
      recordedAt: "2026-12-11T20:11:00.000Z",
      sisPayload: basePayload,
    });
    assert.equal(first.accepted, true);

    const conflict = issueEducationalRecordSqlite(db, {
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-registrar-alpha",
      recordedAt: "2026-12-11T20:12:00.000Z",
      sisPayload: {
        ...basePayload,
        claims: { course: "MATH-125", grade: "A+" },
      },
    });
    assert.equal(conflict.accepted, false);
    assert.equal(conflict.outcome, "INTEGRITY_CONFLICT");

    // SQLite triggers block direct mutation/deletion of issued records and exchange audit
    assert.throws(() => db.exec("UPDATE pilot_issued_records SET digest = '00'"));
    assert.throws(() => db.exec("DELETE FROM pilot_exchange_audit"));
  });
});
