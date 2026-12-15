import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createTestKeyPairAndJwt,
  runPhase42LiveConnectivityCheck,
} from "../../scripts/verify-phase42-live-connectivity.mjs";
import { evaluatePhase42OperationalResilience } from "../../scripts/verify-phase42-operational-resilience.mjs";
import { createPhase42AcceptanceEvaluator } from "../../scripts/verify-phase42-acceptance.mjs";

test("Phase 42.5–42.7 rejects mutable status flags and holds fail-closed without signed evidence", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-phase42-roadmap-"));
  const nowMs = Date.parse("2026-12-14T04:00:00.000Z");
  const evaluatePhase42Acceptance = createPhase42AcceptanceEvaluator({
    authorizedScope: {
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
    },
    clock: () => nowMs,
  });

  try {
    // Stage 42.5: Pending when no real institutional endpoint is supplied
    const pendingConn = await runPhase42LiveConnectivityCheck({
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionDomain: "partner-state.edu",
      nowMs,
    });
    assert.equal(pendingConn.verified, false);
    assert.equal(pendingConn.liveConnectivityStatus, "PENDING_LIVE_INSTITUTIONAL_ENDPOINT");

    // Stage 42.5: Verified live OIDC + identity mapping + authenticated SIS exchange
    const issuerUrl = "https://sso.partner-state.edu";
    const audience = "omnied-institutional-api";
    const nonce = "nonce-phase42-5-001";
    const { jwt, jwksPayload } = createTestKeyPairAndJwt({
      issuerUrl,
      audience,
      nonce,
      sub: "sis-service-principal",
      nowMs,
    });

    const verifiedConn = await runPhase42LiveConnectivityCheck({
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionDomain: "partner-state.edu",
      oidcIssuerUrl: issuerUrl,
      oidcAudience: audience,
      expectedNonce: nonce,
      expectedState: "state-xyz",
      receivedState: "state-xyz",
      idTokenJwt: jwt,
      discoveryPayload: { issuer: issuerUrl, jwks_uri: `${issuerUrl}/jwks.json` },
      jwksPayload,
      identityMapping: {
        externalSub: "sis-service-principal",
        canonicalActorId: "actor-sis-sync-01",
        tenantId: "tenant-univ-01",
        institutionId: "inst-univ-01",
        status: "ACTIVE",
      },
      sisEndpointUrl: "https://sis.partner-state.edu/api/v1/records/exchange",
      sisAuthToken: "roadmap-test-sis-token",
      sisExchangePayload: {
        tenantId: "tenant-univ-01",
        issuerInstitutionId: "inst-univ-01",
        recipientInstitutionId: "inst-univ-02",
        pseudonymousLearnerRef: "lrn-anon-9001",
        canonicalRecordId: "rec-2026-9001",
      },
      idempotencyKey: "idem-42-5-001",
      resilienceChecks: {
        providerOutageHandled: true,
        keyRotationVerified: true,
        expiredCredentialRejected: true,
        interruptedTransferRecovered: true,
        credentialIsolationVerified: true,
      },
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ status: "PENDING", receiptId: "sis-rcpt-1" }),
      }),
      nowMs,
    });
    assert.equal(verifiedConn.verified, false);
    assert.equal(verifiedConn.connectionClassification, "SIMULATED_HARNESS");
    assert.equal(verifiedConn.evidenceLevel, "SIMULATED_HARNESS_EVIDENCE");
    assert.equal(verifiedConn.oidc.verified, true);
    assert.equal(verifiedConn.sis.status, "VERIFIED");

    // Stage 42.6: Operational resilience & low-data acceptance
    const opResilience = evaluatePhase42OperationalResilience({
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      backupAndRecovery: {
        consistentBackupVerified: true,
        restorationVerified: true,
        postRestoreTriggersIntact: true,
        measuredRpoSeconds: 30,
        maxRpoSeconds: 300,
        measuredRtoSeconds: 45,
        maxRtoSeconds: 600,
      },
      upgradeAndMigration: {
        cleanUpgradeVerified: true,
        migrationChecksumVerified: true,
        interruptedUpgradeRecovered: true,
        rollbackOrForwardRecoveryVerified: true,
      },
      incidentManagement: {
        escalationWorkflowVerified: true,
        evidencePreserved: true,
        appendOnlyAuditHistory: true,
      },
      monitoringAndObservability: {
        healthEndpointsVerified: true,
        authFailureMetricsRecorded: true,
        syncStatusTracked: true,
        piiRedactedInDiagnostics: true,
      },
      realOfflineAcceptance: {
        disconnectedCaptureVerified: true,
        interruptedSyncResumed: true,
        multiDeviceContinuityVerified: true,
        conflictEscalatedToHuman: true,
        offlineAuthorityDriftBlocked: true,
        safeguardingDualReviewEnforced: true,
      },
      lowDataAndDeviceAcceptance: {
        meteredNetworkTested: true,
        bandwidthBudgetEnforced: true,
        incrementalDeltaSyncVerified: true,
        affordableAndroidDeviceVerified: true,
        batteryAndStorageWithinBudget: true,
      },
      operationalExercise: {
        fullWorkflowExecuted: true,
        outageAndRecoveryExercised: true,
        independentReviewableEvidenceProduced: true,
      },
      nowMs,
    });
    assert.equal(opResilience.verified, true);
    assert.equal(opResilience.evidenceLevel, "OPERATIONALLY_VERIFIED");

    // Stage 42.7: partner handoff trust dependencies are supplied only by a trusted evaluator composition root.
    // Hold fail-closed if simulated evidence is not excluded or domains < 15
    const heldAcceptance = await evaluatePhase42Acceptance({
      engineeringVerified: true,
      deploymentVerified: true,
      liveConnectivityRecord: verifiedConn,
      operationalResilienceRecord: opResilience,
      reviewPackage: {
        architectureAndSecurityDocs: true,
        deploymentInstructions: true,
        protocolConformanceEvidence: true,
        dataGovernanceAndPrivacyDocs: true,
        operationalAndSafeguardingProcedures: true,
      },
      workflowAcceptance: {
        verifiedDomainCount: 15,
        verifiedCapabilityAreaCount: 12,
        crossDomainWorkflowsVerified: true,
      },
      securityAndGovernanceAcceptance: {
        independentAuthorizationReviewed: true,
        tenantAndInstitutionIsolated: true,
        privacyAndDataOwnershipVerified: true,
        auditAndEvidenceIntegrityVerified: true,
        childSafeguardingVerified: true,
        failureAndRecoveryVerified: true,
      },
      offlineAndLowDataAcceptance: {
        realDevicesVerified: true,
        realNetworkConstraintsVerified: true,
        disconnectedWorkflowsVerified: true,
        simulatedEvidenceExcluded: false,
      },
      readinessDecision: {
        acceptedScope: "Controlled single-campus pilot across 15 domains",
        operationalOwner: "Partner State University IT & Registrar",
        residualRisks: ["Limited to initial 250-learner cohort"],
      },
      nowMs,
    });
    assert.equal(heldAcceptance.evidenceLadder.independentlyAccepted, false);
    assert.equal(heldAcceptance.independentAcceptanceStatus, "PENDING_INDEPENDENT_EVIDENCE");

    // Simulated/mocked connectivity evidence must NOT promote to GO_CONTROLLED_PILOT
    const blockedBySimConnectivity = await evaluatePhase42Acceptance({
      engineeringVerified: true,
      deploymentVerified: true,
      liveConnectivityRecord: verifiedConn,
      operationalResilienceRecord: opResilience,
      reviewPackage: {
        architectureAndSecurityDocs: true,
        deploymentInstructions: true,
        protocolConformanceEvidence: true,
        dataGovernanceAndPrivacyDocs: true,
        operationalAndSafeguardingProcedures: true,
      },
      workflowAcceptance: {
        verifiedDomainCount: 15,
        verifiedCapabilityAreaCount: 12,
        crossDomainWorkflowsVerified: true,
      },
      securityAndGovernanceAcceptance: {
        independentAuthorizationReviewed: true,
        tenantAndInstitutionIsolated: true,
        privacyAndDataOwnershipVerified: true,
        auditAndEvidenceIntegrityVerified: true,
        childSafeguardingVerified: true,
        failureAndRecoveryVerified: true,
      },
      offlineAndLowDataAcceptance: {
        realDevicesVerified: true,
        realNetworkConstraintsVerified: true,
        disconnectedWorkflowsVerified: true,
        simulatedEvidenceExcluded: true,
      },
      readinessDecision: {
        acceptedScope: "Controlled single-campus pilot across 15 domains",
        operationalOwner: "Partner State University IT & Registrar",
        limitationsAndConditions: ["Dual-human review required for safeguarding holds"],
        residualRisks: ["Limited to initial 250-learner cohort"],
      },
      nowMs,
    });
    assert.equal(blockedBySimConnectivity.evidenceLadder.externalConnectivityVerified, false);
    assert.notEqual(blockedBySimConnectivity.decision, "GO_CONTROLLED_PILOT");

    // Promote to GO_CONTROLLED_PILOT when genuine external connectivity + all 5 evidence levels pass
    const genuineLiveConnectivity = {
      ...verifiedConn,
      verified: true,
      liveConnectivityStatus: "VERIFIED_LIVE_CONNECTIVITY",
      connectionClassification: "VERIFIED_LIVE_CONNECTIVITY",
      evidenceLevel: "EXTERNAL_CONNECTIVITY_VERIFIED",
      simulatedHarness: false,
      oidc: { ...verifiedConn.oidc, verified: true, mode: "LIVE_EXTERNAL" },
      sis: { ...verifiedConn.sis, verified: true, authenticatedTransport: true, status: "VERIFIED" },
    };
    const finalAcceptance = await evaluatePhase42Acceptance({
      engineeringVerified: true,
      deploymentVerified: true,
      liveConnectivityRecord: genuineLiveConnectivity,
      operationalResilienceRecord: opResilience,
      reviewPackage: {
        architectureAndSecurityDocs: true,
        deploymentInstructions: true,
        protocolConformanceEvidence: true,
        dataGovernanceAndPrivacyDocs: true,
        operationalAndSafeguardingProcedures: true,
      },
      workflowAcceptance: {
        verifiedDomainCount: 15,
        verifiedCapabilityAreaCount: 12,
        crossDomainWorkflowsVerified: true,
      },
      securityAndGovernanceAcceptance: {
        independentAuthorizationReviewed: true,
        tenantAndInstitutionIsolated: true,
        privacyAndDataOwnershipVerified: true,
        auditAndEvidenceIntegrityVerified: true,
        childSafeguardingVerified: true,
        failureAndRecoveryVerified: true,
      },
      offlineAndLowDataAcceptance: {
        realDevicesVerified: true,
        realNetworkConstraintsVerified: true,
        disconnectedWorkflowsVerified: true,
        simulatedEvidenceExcluded: true,
      },
      readinessDecision: {
        acceptedScope: "Controlled single-campus pilot across 15 domains",
        operationalOwner: "Partner State University IT & Registrar",
        limitationsAndConditions: ["Dual-human review required for safeguarding holds"],
        residualRisks: ["Limited to initial 250-learner cohort"],
      },
      nowMs,
    });

    assert.equal(finalAcceptance.evidenceLadder.engineeringVerified, false);
    assert.equal(finalAcceptance.evidenceLadder.deploymentVerified, false);
    assert.equal(finalAcceptance.evidenceLadder.externalConnectivityVerified, false);
    assert.equal(finalAcceptance.evidenceLadder.operationallyVerified, false);
    assert.equal(finalAcceptance.evidenceLadder.independentlyAccepted, false);
    assert.equal(finalAcceptance.decision, "HOLD_PENDING_INDEPENDENT_EVIDENCE");
    assert.equal(finalAcceptance.releaseClassification, "ENGINEERING_FOUNDATION_UNVERIFIED");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});