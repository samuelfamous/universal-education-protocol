import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createSignedReceipt,
  generatePhase42PartnerHandoffPacket,
  signCanonicalPayload,
} from "../../scripts/generate-phase42-partner-handoff.mjs";
import {
  createTestKeyPairAndJwt,
  runPhase42LiveConnectivityCheck,
} from "../../scripts/verify-phase42-live-connectivity.mjs";
import { evaluatePhase42OperationalResilience } from "../../scripts/verify-phase42-operational-resilience.mjs";
import { evaluatePhase42Acceptance } from "../../scripts/verify-phase42-acceptance.mjs";

test("Phase 42.5–42.7 enforces the 5-level evidence ladder, preserves 15 domains / 12 capabilities, and holds fail-closed without real external evidence", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-phase42-roadmap-"));
  const nowMs = Date.parse("2026-12-14T04:00:00.000Z");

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
    const nonce = "nonce-42-5-001";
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

    // Stage 42.7: Build cryptographically signed institutional signoff packet
    const packetDir = path.join(tmpDir, "partner-acceptance");
    const generated = generatePhase42PartnerHandoffPacket({
      outDir: packetDir,
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionName: "Partner State University",
      institutionDomain: "partner-state.edu",
      oidcIssuerUrl: issuerUrl,
      generatedAt: new Date(nowMs).toISOString(),
    });

    const authorityKeys = crypto.generateKeyPairSync("ed25519", {
      publicKeyEncoding: { type: "spki", format: "pem" },
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
    });

    const receiptBase = {
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionDomain: "partner-state.edu",
      evidenceBundleDigest: generated.evidenceBundleDigest,
      challenge: generated.challenge,
      signerPrivateKeyPem: authorityKeys.privateKey,
      signedAt: new Date(nowMs - 30_000).toISOString(),
      expiresAt: new Date(nowMs + 15 * 60_000).toISOString(),
    };

    const signedAtt = {
      schemaVersion: "omnied.phase42-external-signoff.v2",
      status: "ATTESTED_EXTERNAL_INSTITUTION",
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionDomain: "partner-state.edu",
      challenge: generated.challenge,
      evidenceBundleDigest: generated.evidenceBundleDigest,
      selfApproved: false,
      internalAuthorSignoff: false,
      authorizedOfficerId: "registrar-officer-01",
      authorizedOfficerRole: "University Registrar & Compliance Officer",
      attestedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + 15 * 60_000).toISOString(),
      wave42VerificationReceipts: {
        wave42_1_cleanConfigVerified: createSignedReceipt({ ...receiptBase, wave: "42.1", claim: { ok: true } }),
        wave42_2_sqliteRehearsalVerified: createSignedReceipt({ ...receiptBase, wave: "42.2", claim: { ok: true } }),
        wave42_3_realDeviceAttestationReceipt: createSignedReceipt({ ...receiptBase, wave: "42.3", claim: { ok: true } }),
        wave42_4_externalOidcAndSisReceipt: createSignedReceipt({ ...receiptBase, wave: "42.4", claim: { ok: true } }),
        wave42_5_restoreDrillReceipt: createSignedReceipt({ ...receiptBase, wave: "42.5", claim: { ok: true } }),
      },
    };
    signedAtt.institutionalSignature = signCanonicalPayload(signedAtt, authorityKeys.privateKey, "registrar-key-1");

    const attPath = path.join(packetDir, "04-external-institutional-signoff-attestation.json");
    fs.writeFileSync(attPath, JSON.stringify(signedAtt, null, 2) + "\n", "utf8");

    const trustedAuthority = {
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      publicKeyPem: authorityKeys.publicKey,
      allowedRoles: ["University Registrar & Compliance Officer"],
    };

    // Hold fail-closed if simulated evidence is not excluded or domains < 15
    const heldAcceptance = await evaluatePhase42Acceptance({
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      engineeringVerified: true,
      deploymentVerified: true,
      liveConnectivityRecord: verifiedConn,
      operationalResilienceRecord: opResilience,
      handoffPacketDir: packetDir,
      handoffVerifyOptions: { trustedAuthority },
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
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      engineeringVerified: true,
      deploymentVerified: true,
      liveConnectivityRecord: verifiedConn,
      operationalResilienceRecord: opResilience,
      handoffPacketDir: packetDir,
      handoffVerifyOptions: { trustedAuthority },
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
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      engineeringVerified: true,
      deploymentVerified: true,
      liveConnectivityRecord: genuineLiveConnectivity,
      operationalResilienceRecord: opResilience,
      handoffPacketDir: packetDir,
      handoffVerifyOptions: { trustedAuthority },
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

    assert.equal(finalAcceptance.evidenceLadder.engineeringVerified, true);
    assert.equal(finalAcceptance.evidenceLadder.deploymentVerified, true);
    assert.equal(finalAcceptance.evidenceLadder.externalConnectivityVerified, true);
    assert.equal(finalAcceptance.evidenceLadder.operationallyVerified, true);
    assert.equal(finalAcceptance.evidenceLadder.independentlyAccepted, true);
    assert.equal(finalAcceptance.decision, "GO_CONTROLLED_PILOT");
    assert.equal(finalAcceptance.releaseClassification, "INDEPENDENTLY_ACCEPTED_CONTROLLED_PILOT");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});