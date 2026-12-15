import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  PHASE42_INSTITUTIONAL_JOURNEY_SCHEMA,
  PHASE42_CANONICAL_DOMAIN_IDS,
  computeInstitutionalJourneyDigest,
  verifyPhase42InstitutionalJourneyEvidence,
} from "../../scripts/verify-phase42-institutional-journey.mjs";
import { createPhase42AcceptanceEvaluator } from "../../scripts/verify-phase42-acceptance.mjs";
import {
  createPhase42EvidenceAttestation,
  PHASE42_EVIDENCE_STAGES,
} from "../../scripts/phase42-evidence-attestation.mjs";
import { createPhase42ArtifactManifest } from "../../scripts/phase42-artifact-manifest.mjs";
import { getPhase42StageArtifactInventory } from "../../scripts/phase42-stage-inventory.mjs";
import { sha256Hex } from "../../scripts/generate-phase42-partner-handoff.mjs";

const tenantId = "tenant-journey-test";
const institutionId = "institution-journey-test";
const nowMs = Date.parse("2026-12-14T14:00:00.000Z");

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const publicKeyPem = publicKey.export({ type: "spki", format: "pem" });
const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" });

const keyId = "phase42-journey-verifier-key-1";
const verifierId = "verifier-independent-01";
const organization = "Independent Academic Assurance Partners";

function createTrustStore(overrides = {}) {
  return {
    keys: [
      {
        keyId,
        verifierId,
        organization,
        publicKeyPem,
        allowedStages: [...PHASE42_EVIDENCE_STAGES, "INSTITUTIONAL_JOURNEY"],
        scopes: [{ tenantId, institutionId }],
        ...overrides,
      },
    ],
  };
}

function signJourneyRecord(unsignedRecord, signingKeyPem = privateKeyPem, signingKeyId = keyId) {
  const record = structuredClone(unsignedRecord);
  delete record.payloadDigest;
  delete record.signature;
  const payloadDigest = computeInstitutionalJourneyDigest(record);
  const signatureValue = crypto
    .sign(null, Buffer.from(payloadDigest, "utf8"), signingKeyPem)
    .toString("base64");
  return {
    ...record,
    payloadDigest,
    signature: {
      algorithm: "Ed25519",
      keyId: signingKeyId,
      value: signatureValue,
    },
  };
}

function createValidUnsignedJourney() {
  return {
    schemaVersion: PHASE42_INSTITUTIONAL_JOURNEY_SCHEMA,
    tenantId,
    institutionId,
    runId: "journey-run-2026-12-14-01",
    issuedAt: new Date(nowMs - 60_000).toISOString(),
    expiresAt: new Date(nowMs + 3_600_000).toISOString(),
    verifier: {
      verifierId,
      organization,
      role: "Lead External Institutional Auditor",
      independence: "INDEPENDENT_EXTERNAL",
    },
    domains: PHASE42_CANONICAL_DOMAIN_IDS.map((domainId) => ({
      domainId,
      verified: true,
      evidenceRef: `evidence/domains/${domainId.toLowerCase()}.json`,
      evidenceDigest: sha256Hex(`domain-evidence:${domainId}`),
    })),
    capabilityAreas: Array.from({ length: 12 }, (_, idx) => {
      const capabilityAreaId = `CAP-${String(idx + 1).padStart(2, "0")}`;
      return {
        capabilityAreaId,
        verified: true,
        evidenceRef: `evidence/capabilities/${capabilityAreaId.toLowerCase()}.json`,
        evidenceDigest: sha256Hex(`capability-evidence:${capabilityAreaId}`),
      };
    }),
    crossDomainWorkflows: Array.from({ length: 7 }, (_, idx) => {
      const workflowId = `WF-${String(idx + 1).padStart(2, "0")}`;
      return {
        workflowId,
        sourceDomainId: PHASE42_CANONICAL_DOMAIN_IDS[idx],
        targetDomainId: PHASE42_CANONICAL_DOMAIN_IDS[idx + 1],
        verified: true,
        evidenceRef: `evidence/workflows/${workflowId.toLowerCase()}.json`,
        evidenceDigest: sha256Hex(`workflow-evidence:${workflowId}`),
      };
    }),
    sharedAuthority: {
      verified: true,
      tenantAuthorityVerified: true,
      institutionAuthorityVerified: true,
      evidenceRef: "evidence/shared-authority.json",
      evidenceDigest: sha256Hex("shared-authority-evidence"),
    },
    tenantInstitutionIsolation: {
      verified: true,
      crossTenantAccessDenied: true,
      crossInstitutionAccessDenied: true,
      evidenceRef: "evidence/isolation.json",
      evidenceDigest: sha256Hex("isolation-evidence"),
    },
    reporting: {
      verified: true,
      reconciled: true,
      discrepancyCount: 0,
      evidenceRef: "evidence/reporting-reconciliation.json",
      evidenceDigest: sha256Hex("reporting-evidence"),
    },
  };
}

test("accepts valid, independently signed institutional journey evidence", () => {
  const record = signJourneyRecord(createValidUnsignedJourney());
  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.reasons, []);
  assert.equal(result.verifiedDomainCount, 15);
  assert.equal(result.verifiedCapabilityAreaCount, 12);
  assert.equal(result.verifiedWorkflowCount, 7);
  assert.equal(result.signatureVerified, true);
});

test("rejects journey evidence missing one canonical domain", () => {
  const unsigned = createValidUnsignedJourney();
  unsigned.domains.pop();
  const record = signJourneyRecord(unsigned);

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("journey_domain_inventory_invalid"));
});

test("rejects journey evidence missing one capability area", () => {
  const unsigned = createValidUnsignedJourney();
  unsigned.capabilityAreas.pop();
  const record = signJourneyRecord(unsigned);

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("journey_capability_inventory_invalid"));
});

test("rejects duplicate domain or capability identifiers", () => {
  const unsignedDupDomain = createValidUnsignedJourney();
  unsignedDupDomain.domains[14] = { ...unsignedDupDomain.domains[0] };
  const resDomain = verifyPhase42InstitutionalJourneyEvidence({
    record: signJourneyRecord(unsignedDupDomain),
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });
  assert.equal(resDomain.valid, false);
  assert.ok(resDomain.reasons.includes("journey_domain_inventory_invalid"));

  const unsignedDupCap = createValidUnsignedJourney();
  unsignedDupCap.capabilityAreas[11] = { ...unsignedDupCap.capabilityAreas[0] };
  const resCap = verifyPhase42InstitutionalJourneyEvidence({
    record: signJourneyRecord(unsignedDupCap),
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });
  assert.equal(resCap.valid, false);
  assert.ok(resCap.reasons.includes("journey_capability_inventory_invalid"));
});

test("rejects fewer than seven verified cross-domain workflows", () => {
  const unsigned = createValidUnsignedJourney();
  unsigned.crossDomainWorkflows.pop();
  const record = signJourneyRecord(unsigned);

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("journey_cross_domain_workflow_inventory_invalid"));
});

test("rejects when cross-tenant or cross-institution access is not denied", () => {
  const unsigned = createValidUnsignedJourney();
  unsigned.tenantInstitutionIsolation.crossTenantAccessDenied = false;
  const record = signJourneyRecord(unsigned);

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("journey_tenant_institution_isolation_unverified"));
});

test("rejects unreconciled reporting or non-zero discrepancies", () => {
  const unsigned = createValidUnsignedJourney();
  unsigned.reporting.discrepancyCount = 2;
  const record = signJourneyRecord(unsigned);

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("journey_reporting_reconciliation_unverified"));
});

test("rejects wrong tenant or institution scope", () => {
  const record = signJourneyRecord(createValidUnsignedJourney());

  const wrongTenant = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId: "other-tenant",
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });
  assert.equal(wrongTenant.valid, false);
  assert.ok(wrongTenant.reasons.includes("journey_tenant_scope_mismatch"));

  const wrongInstitution = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId: "other-institution",
    trustStore: createTrustStore(),
    nowMs,
  });
  assert.equal(wrongInstitution.valid, false);
  assert.ok(wrongInstitution.reasons.includes("journey_institution_scope_mismatch"));
});

test("rejects expired institutional journey evidence", () => {
  const unsigned = createValidUnsignedJourney();
  unsigned.expiresAt = new Date(nowMs - 1000).toISOString();
  const record = signJourneyRecord(unsigned);

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("journey_expired_or_expiry_invalid"));
});

test("rejects missing, revoked, expired, or unauthorized trust keys", () => {
  const record = signJourneyRecord(createValidUnsignedJourney());

  const missingKey = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: { keys: [] },
    nowMs,
  });
  assert.equal(missingKey.valid, false);
  assert.ok(missingKey.reasons.includes("journey_trust_key_missing_or_ambiguous"));

  const revokedKey = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore({ revokedAt: new Date(nowMs - 5000).toISOString() }),
    nowMs,
  });
  assert.equal(revokedKey.valid, false);
  assert.ok(revokedKey.reasons.includes("journey_trust_key_revoked"));

  const expiredKey = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore({ notAfter: new Date(nowMs - 5000).toISOString() }),
    nowMs,
  });
  assert.equal(expiredKey.valid, false);
  assert.ok(expiredKey.reasons.includes("journey_trust_key_expired"));

  const wrongStageKey = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore({ allowedStages: ["ENGINEERING_FOUNDATION"] }),
    nowMs,
  });
  assert.equal(wrongStageKey.valid, false);
  assert.ok(wrongStageKey.reasons.includes("journey_trust_key_stage_not_authorized"));
});

test("rejects tampered payload and invalid signature", () => {
  const record = signJourneyRecord(createValidUnsignedJourney());
  record.reporting.discrepancyCount = 5;

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("journey_payload_digest_invalid"));
  assert.ok(result.reasons.includes("journey_signature_invalid"));
});

test("rejects platform self-approval", () => {
  const unsigned = createValidUnsignedJourney();
  unsigned.verifier.independence = "INTERNAL_PLATFORM";
  const record = signJourneyRecord(unsigned);

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore(),
    nowMs,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("journey_independent_verifier_invalid"));
});

test("evaluatePhase42Acceptance holds independent acceptance when institutionalJourneyEvidence is missing even if all 4 ladder stages pass", async () => {
  const trustStore = createTrustStore();
  const stageMap = [
    { stage: "ENGINEERING_FOUNDATION", bundleKey: "engineering", recordKey: "engineeringEvidenceRecord" },
    { stage: "DEPLOYMENT", bundleKey: "deployment", recordKey: "deploymentEvidenceRecord" },
    { stage: "EXTERNAL_CONNECTIVITY", bundleKey: "externalConnectivity", recordKey: "liveConnectivityRecord" },
    { stage: "OPERATIONAL_RESILIENCE", bundleKey: "operationalResilience", recordKey: "operationalResilienceRecord" },
  ];
  const stageArtifactBundles = {};
  const stageRecords = {};

  for (const { stage, bundleKey, recordKey } of stageMap) {
    const verificationRunId = `journey-acceptance-run-${bundleKey}`;
    const artifactContents = Object.fromEntries(
      getPhase42StageArtifactInventory(stage).map((artifactId) => [
        artifactId,
        Buffer.from(JSON.stringify({ artifactId, stage, tenantId, institutionId, verificationRunId })),
      ]),
    );
    const manifest = createPhase42ArtifactManifest({
      stage,
      tenantId,
      institutionId,
      runId: verificationRunId,
      createdAt: new Date(nowMs - 2000).toISOString(),
      artifacts: Object.entries(artifactContents).map(([artifactId, content]) => ({
        artifactId,
        mediaType: "application/json",
        content,
      })),
    });
    stageArtifactBundles[bundleKey] = { manifest, artifactContents };
    stageRecords[recordKey] = createPhase42EvidenceAttestation({
      stage,
      tenantId,
      institutionId,
      verificationRunId,
      artifactDigest: manifest.manifestDigest,
      issuedAt: new Date(nowMs - 1000).toISOString(),
      expiresAt: new Date(nowMs + 3_600_000).toISOString(),
      verifierId,
      keyId,
      privateKeyPem,
      claims: { testFixture: true, stage },
    });
  }

  const evaluate = createPhase42AcceptanceEvaluator({
    authorizedScope: { tenantId, institutionId },
    clock: () => nowMs,
    evidenceTrustStore: trustStore,
  });

  // Mutating the caller-owned trust store must not alter the evaluator snapshot.
  trustStore.keys[0].scopes[0].tenantId = "attacker-controlled-tenant";
  trustStore.keys[0].allowedStages.length = 0;
  trustStore.keys[0].publicKeyPem = "attacker-controlled-key";

  const decision = await evaluate({
    // Deliberate spoof attempts: these must not override the bound context.
    tenantId: "attacker-controlled-tenant",
    institutionId: "attacker-controlled-institution",
    nowMs: 0,
    stageArtifactBundles,
    ...stageRecords,
  });

  assert.equal(decision.tenantId, tenantId);
  assert.equal(decision.institutionId, institutionId);
  assert.equal(decision.evidenceLadder.operationallyVerified, true);
  assert.equal(decision.evidenceLadder.independentlyAccepted, false);
  assert.equal(decision.institutionalJourney.valid, false);
  assert.equal(decision.decision, "HOLD_PENDING_INDEPENDENT_EVIDENCE");
  assert.ok(
    decision.reasons.includes(
      "42_7_3_institutional_journey:journey_evidence_missing_or_invalid",
    ),
  );
});

test("rejects journey signing keys without exact tenant and institution authorization", () => {
  const record = signJourneyRecord(createValidUnsignedJourney());

  const cases = [
    {
      name: "missing scopes",
      scopes: undefined,
      reason: "journey_trust_key_scopes_invalid",
    },
    {
      name: "empty scopes",
      scopes: [],
      reason: "journey_trust_key_scopes_invalid",
    },
    {
      name: "null scopes",
      scopes: null,
      reason: "journey_trust_key_scopes_invalid",
    },
    {
      name: "malformed scope",
      scopes: [{ tenantId, institutionId, wildcard: true }],
      reason: "journey_trust_key_scopes_invalid",
    },
    {
      name: "missing institution",
      scopes: [{ tenantId }],
      reason: "journey_trust_key_scopes_invalid",
    },
    {
      name: "duplicate scopes",
      scopes: [
        { tenantId, institutionId },
        { tenantId, institutionId },
      ],
      reason: "journey_trust_key_scopes_invalid",
    },
    {
      name: "unauthorized tenant",
      scopes: [{ tenantId: "other-tenant", institutionId }],
      reason: "journey_trust_key_scope_not_authorized",
    },
    {
      name: "unauthorized institution",
      scopes: [{ tenantId, institutionId: "other-institution" }],
      reason: "journey_trust_key_scope_not_authorized",
    },
  ];

  for (const scenario of cases) {
    const trustStore = createTrustStore({ scopes: scenario.scopes });

    const result = verifyPhase42InstitutionalJourneyEvidence({
      record,
      tenantId,
      institutionId,
      trustStore,
      nowMs,
    });

    assert.equal(
      result.valid,
      false,
      `Expected rejection for ${scenario.name}`,
    );

    assert.ok(
      result.reasons.includes(scenario.reason),
      `Expected ${scenario.reason} for ${scenario.name}; got: ${result.reasons.join(", ")}`,
    );
  }
});

test("accepts a journey key explicitly scoped to the requested institution among multiple exact scopes", () => {
  const record = signJourneyRecord(createValidUnsignedJourney());

  const result = verifyPhase42InstitutionalJourneyEvidence({
    record,
    tenantId,
    institutionId,
    trustStore: createTrustStore({
      scopes: [
        { tenantId: "another-tenant", institutionId: "another-institution" },
        { tenantId, institutionId },
      ],
    }),
    nowMs,
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.reasons, []);
  assert.equal(result.signatureVerified, true);
});
