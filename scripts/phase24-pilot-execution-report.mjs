import { DatabaseSync } from "node:sqlite";
import {
  PHASE_24_CHARTER,
  evaluatePhase24AcceptanceScorecard,
} from "../src/pilot/phase24-pilot-package.mjs";
import {
  registerProvisionalInstitutionSqlite,
  advancePilotInstitutionOnboardingSqlite,
  bindInstitutionAdministratorSqlite,
  verifyInstitutionAdministratorScope,
} from "../src/pilot/phase24-institutional-onboarding.mjs";
import {
  SIS_INTEGRATION_CONTRACT_VERSION,
  translateSisPayloadToOmniEdEnvelope,
  runSisAdapterConformanceSuite,
} from "../src/pilot/phase24-sis-adapter.mjs";
import {
  authorizeInterInstitutionalVerificationSqlite,
  issueEducationalRecordSqlite,
  verifyEducationalRecordExchangeSqlite,
} from "../src/pilot/phase24-record-exchange.mjs";
import {
  collectPilotOperationalMetricsSqlite,
  suspendAndRestorePilotInstitutionSqlite,
} from "../src/pilot/phase24-pilot-operations.mjs";

export function runControlledInstitutionalPilotExecution() {
  const db = new DatabaseSync(":memory:");

  // 1. Onboarding: Independent institutions register provisionally, get verified, and activate
  registerProvisionalInstitutionSqlite(db, {
    institutionId: "inst-alpha",
    tenantId: "tenant-alpha",
    legalName: "Alpha Community College",
    requestedBy: "applicant-alpha",
    requestedAt: "2026-12-11T18:00:00.000Z",
  });
  advancePilotInstitutionOnboardingSqlite(db, "inst-alpha", {
    targetStatus: "VERIFIED",
    actorId: "reviewer-omnied",
    at: "2026-12-11T18:05:00.000Z",
    evidenceRef: "ev-onboard-verify-alpha",
  });
  const alphaActive = advancePilotInstitutionOnboardingSqlite(db, "inst-alpha", {
    targetStatus: "ACTIVE",
    actorId: "activator-omnied",
    at: "2026-12-11T18:10:00.000Z",
    evidenceRef: "ev-onboard-active-alpha",
    lawfulnessConfirmed: true,
  });

  registerProvisionalInstitutionSqlite(db, {
    institutionId: "inst-beta",
    tenantId: "tenant-beta",
    legalName: "Beta State University",
    requestedBy: "applicant-beta",
    requestedAt: "2026-12-11T18:00:00.000Z",
  });
  advancePilotInstitutionOnboardingSqlite(db, "inst-beta", {
    targetStatus: "VERIFIED",
    actorId: "reviewer-omnied",
    at: "2026-12-11T18:06:00.000Z",
    evidenceRef: "ev-onboard-verify-beta",
  });
  const betaActive = advancePilotInstitutionOnboardingSqlite(db, "inst-beta", {
    targetStatus: "ACTIVE",
    actorId: "activator-omnied",
    at: "2026-12-11T18:11:00.000Z",
    evidenceRef: "ev-onboard-active-beta",
    lawfulnessConfirmed: true,
  });

  // 2. Identity & Administrator Setup
  const alphaAdmin = bindInstitutionAdministratorSqlite(db, {
    institutionId: "inst-alpha",
    tenantId: "tenant-alpha",
    actorId: "registrar-alpha-01",
    oidcIssuer: "https://idp.alpha.edu",
    oidcSubject: "sub-registrar-alpha-01",
    permissions: ["institution.admin.configure", "record.issue"],
    boundBy: "activator-omnied",
    boundAt: "2026-12-11T18:15:00.000Z",
    evidenceRef: "ev-admin-bind-alpha",
  });

  const betaAdmin = bindInstitutionAdministratorSqlite(db, {
    institutionId: "inst-beta",
    tenantId: "tenant-beta",
    actorId: "admissions-beta-01",
    oidcIssuer: "https://idp.beta.edu",
    oidcSubject: "sub-admissions-beta-01",
    permissions: ["institution.admin.configure", "record.verify"],
    boundBy: "activator-omnied",
    boundAt: "2026-12-11T18:16:00.000Z",
    evidenceRef: "ev-admin-bind-beta",
  });

  const identityBound =
    verifyInstitutionAdministratorScope(db, {
      tenantId: "tenant-alpha",
      institutionId: "inst-alpha",
      oidcIssuer: "https://idp.alpha.edu",
      oidcSubject: "sub-registrar-alpha-01",
      requiredPermission: "record.issue",
    }).authorized &&
    verifyInstitutionAdministratorScope(db, {
      tenantId: "tenant-beta",
      institutionId: "inst-beta",
      oidcIssuer: "https://idp.beta.edu",
      oidcSubject: "sub-admissions-beta-01",
      requiredPermission: "record.verify",
    }).authorized;

  // 3. External Integration Conformance
  const conformance = runSisAdapterConformanceSuite(translateSisPayloadToOmniEdEnvelope);

  // 4. Controlled Institution-to-Institution Record Verification Exchange
  const issued = issueEducationalRecordSqlite(db, {
    oidcIssuer: "https://idp.alpha.edu",
    oidcSubject: "sub-registrar-alpha-01",
    recordedAt: "2026-12-11T18:20:00.000Z",
    sisPayload: {
      contractVersion: SIS_INTEGRATION_CONTRACT_VERSION,
      tenantId: "tenant-alpha",
      institutionId: "inst-alpha",
      recordId: "rec-pilot-2026-001",
      learnerPseudonym: "learner-pseudonym-pilot-001",
      credentialType: "TRANSCRIPT_SUMMARY",
      issuedAt: "2026-12-11T18:19:00.000Z",
      lawfulBasisRef: "consent-pilot-release-001",
      provenance: {
        sisSystemId: "alpha-banner-sis",
        extractionId: "pilot-extract-001",
      },
      claims: {
        program: "Nursing Prerequisites",
        creditsCompleted: 32,
        standing: "GOOD_STANDING",
      },
    },
  });

  // 5. Isolation Assurance: cross-institution verification rejected prior to explicit grant
  const rejectedWithoutGrant = verifyEducationalRecordExchangeSqlite(db, {
    verifierTenantId: "tenant-beta",
    verifierInstitutionId: "inst-beta",
    oidcIssuer: "https://idp.beta.edu",
    oidcSubject: "sub-admissions-beta-01",
    issuerInstitutionId: "inst-alpha",
    recordId: "rec-pilot-2026-001",
    verifiedAt: "2026-12-11T18:21:00.000Z",
  });

  const grant = authorizeInterInstitutionalVerificationSqlite(db, {
    issuerTenantId: "tenant-alpha",
    issuerInstitutionId: "inst-alpha",
    verifierTenantId: "tenant-beta",
    verifierInstitutionId: "inst-beta",
    grantedBy: "pilot-governance-board",
    grantedAt: "2026-12-11T18:22:00.000Z",
    evidenceRef: "ev-grant-alpha-to-beta",
  });

  const verifiedExchange = verifyEducationalRecordExchangeSqlite(db, {
    verifierTenantId: "tenant-beta",
    verifierInstitutionId: "inst-beta",
    oidcIssuer: "https://idp.beta.edu",
    oidcSubject: "sub-admissions-beta-01",
    issuerInstitutionId: "inst-alpha",
    recordId: "rec-pilot-2026-001",
    expectedDigest: issued.digest,
    verifiedAt: "2026-12-11T18:23:00.000Z",
  });

  // Cross-tenant spoofing attempt rejected
  const crossTenantAttack = verifyEducationalRecordExchangeSqlite(db, {
    verifierTenantId: "tenant-alpha",
    verifierInstitutionId: "inst-beta",
    oidcIssuer: "https://idp.beta.edu",
    oidcSubject: "sub-admissions-beta-01",
    issuerInstitutionId: "inst-alpha",
    recordId: "rec-pilot-2026-001",
    verifiedAt: "2026-12-11T18:24:00.000Z",
  });

  // 6. Operations: Incident suspension fails closed, then restores cleanly
  const suspensionCycle = suspendAndRestorePilotInstitutionSqlite(db, {
    institutionId: "inst-alpha",
    operatorId: "secops-omnied",
    suspendedAt: "2026-12-11T18:25:00.000Z",
    incidentRef: "inc-pilot-drill-001",
  });

  const blockedWhileSuspended = verifyEducationalRecordExchangeSqlite(db, {
    verifierTenantId: "tenant-beta",
    verifierInstitutionId: "inst-beta",
    oidcIssuer: "https://idp.beta.edu",
    oidcSubject: "sub-admissions-beta-01",
    issuerInstitutionId: "inst-alpha",
    recordId: "rec-pilot-2026-001",
    verifiedAt: "2026-12-11T18:26:00.000Z",
  });

  const restoredInst = advancePilotInstitutionOnboardingSqlite(db, "inst-alpha", {
    targetStatus: "ACTIVE",
    actorId: "secops-omnied",
    at: "2026-12-11T18:27:00.000Z",
    evidenceRef: "clr-pilot-drill-001",
  });
  const restoredCycle = {
    restoredStatus: restoredInst.status,
    restoredTrusted: restoredInst.trusted,
  };

  const metrics = collectPilotOperationalMetricsSqlite(db);

  // 7. Acceptance Scorecard
  const scorecard = evaluatePhase24AcceptanceScorecard({
    onboarding: {
      passed: alphaActive.status === "ACTIVE" && betaActive.status === "ACTIVE",
      evidenceRef: `${alphaActive.evidenceRef},${betaActive.evidenceRef}`,
      notes: "Both independent institutions completed provisional -> verified -> active lifecycle",
    },
    identity: {
      passed: identityBound,
      evidenceRef: `${alphaAdmin.bindingId},${betaAdmin.bindingId}`,
      notes: "OIDC issuer, subject, tenant, and institution memberships bound with scoped permissions",
    },
    integration: {
      passed: conformance.status === "CONFORMANT",
      evidenceRef: `conformance:${conformance.contractVersion}`,
      notes: "SIS reference adapter passed all contract conformance checks",
    },
    exchange: {
      passed: issued.accepted && verifiedExchange.verified,
      evidenceRef: verifiedExchange.evidenceRef,
      notes: `Grant ${grant.grantId}: Institution A issued record and Institution B verified bounded attestation`,
    },
    isolation: {
      passed:
        !rejectedWithoutGrant.verified &&
        !crossTenantAttack.verified &&
        !blockedWhileSuspended.verified,
      evidenceRef: `${rejectedWithoutGrant.exchangeId},${crossTenantAttack.exchangeId}`,
      notes: "Unpermitted cross-institution, cross-tenant, and suspended-issuer requests all failed closed",
    },
    audit: {
      passed: metrics.exchanges.totalAuditEvents >= 5,
      evidenceRef: `audit-events:${metrics.exchanges.totalAuditEvents}`,
      notes: "Append-only SQLite triggers enforced on onboarding and exchange audit tables",
    },
    operations: {
      passed:
        suspensionCycle.suspendedStatus === "SUSPENDED" &&
        !blockedWhileSuspended.verified &&
        restoredCycle.restoredStatus === "ACTIVE",
      evidenceRef: "inc-pilot-drill-001->clr-pilot-drill-001",
      notes: "Suspension, fail-closed verification, and controlled restoration verified",
    },
    value: {
      passed: metrics.operationalValue.measurableBenefitConfirmed,
      evidenceRef: `turnaround-reduction:${metrics.operationalValue.turnaroundReductionPercent}%`,
      notes: `Automated verification reduced turnaround from ${metrics.operationalValue.manualBaselineSeconds}s to ${metrics.operationalValue.automatedTurnaroundSeconds}s`,
    },
  });

  return Object.freeze({
    status: scorecard.decision === "GO_PRODUCTION_PILOT" ? "PASS" : "FAIL",
    phase: PHASE_24_CHARTER.phase,
    deploymentBoundary: PHASE_24_CHARTER.deploymentModel,
    primaryUseCase: PHASE_24_CHARTER.primaryUseCase,
    scorecard,
    metrics,
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const report = runControlledInstitutionalPilotExecution();
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== "PASS") {
    process.exitCode = 1;
  }
}
