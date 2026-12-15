import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import {
  createPhase42EvidenceAttestation,
  verifyPhase42EvidenceAttestation,
  PHASE42_EVIDENCE_SCHEMA,
  PHASE42_EVIDENCE_STAGES,
} from "../../scripts/phase42-evidence-attestation.mjs";
import { canonicalJson, sha256Hex } from "../../scripts/generate-phase42-partner-handoff.mjs";

const tenantId = "tenant-attestation-test";
const institutionId = "institution-attestation-test";
const nowMs = Date.parse("2026-12-14T15:00:00.000Z");
const issuedAt = new Date(nowMs - 10_000).toISOString();
const expiresAt = new Date(nowMs + 3_600_000).toISOString();
const artifactDigest = sha256Hex("attestation-artifact-bytes");

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const publicKeyPem = publicKey.export({ type: "spki", format: "pem" });
const privateKeyPem = privateKey.export({ type: "pkcs8", format: "pem" });

const keyId = "attestation-key-1";
const verifierId = "verifier-attestation-1";

function createTrustStore(overrides = {}, extraKeys = []) {
  return {
    keys: [
      {
        keyId,
        verifierId,
        publicKeyPem,
        allowedStages: [...PHASE42_EVIDENCE_STAGES],
        scopes: [{ tenantId, institutionId }],
        ...overrides,
      },
      ...extraKeys,
    ],
  };
}

function createValidRecord(overrides = {}) {
  return createPhase42EvidenceAttestation({
    stage: "DEPLOYMENT",
    tenantId,
    institutionId,
    verificationRunId: "run-valid-1",
    artifactDigest,
    issuedAt,
    expiresAt,
    verifierId,
    keyId,
    privateKeyPem,
    ...overrides,
  });
}

test("valid Ed25519 signing and verification succeeds", () => {
  const record = createValidRecord({
    claims: { stage: "DEPLOYMENT", suite: "clean-room", checks: [1, true, null, { nested: "ok" }] },
  });
  assert.equal(record.signatureAlgorithm, "Ed25519");

  const result = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.reasons, []);
});

test("rejects RSA, ECDSA, and malformed private keys during signing", () => {
  const { privateKey: rsaPriv } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const rsaPrivPem = rsaPriv.export({ type: "pkcs8", format: "pem" });
  assert.throws(() => createValidRecord({ privateKeyPem: rsaPrivPem }), /Ed25519/);

  const { privateKey: ecPriv } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const ecPrivPem = ecPriv.export({ type: "pkcs8", format: "pem" });
  assert.throws(() => createValidRecord({ privateKeyPem: ecPrivPem }), /Ed25519/);

  assert.throws(() => createValidRecord({ privateKeyPem: "not-a-pem" }), /PEM-encoded private key/);
  assert.throws(
    () => createValidRecord({ privateKeyPem: "-----BEGIN PRIVATE KEY-----\ninvalid\n-----END PRIVATE KEY-----\n" }),
    /valid private key/,
  );
});

test("rejects malformed, RSA, ECDSA, and private-key PEMs in trust store publicKeyPem", () => {
  const record = createValidRecord();

  const { publicKey: rsaPub } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const rsaPubPem = rsaPub.export({ type: "spki", format: "pem" });
  const rsaResult = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore({ publicKeyPem: rsaPubPem }),
  });
  assert.equal(rsaResult.valid, false);
  assert.ok(rsaResult.reasons.includes("evidence_trust_key_unsupported_algorithm"));

  const { publicKey: ecPub } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const ecPubPem = ecPub.export({ type: "spki", format: "pem" });
  const ecResult = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore({ publicKeyPem: ecPubPem }),
  });
  assert.equal(ecResult.valid, false);
  assert.ok(ecResult.reasons.includes("evidence_trust_key_unsupported_algorithm"));

  const privateKeyAsPublicResult = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore({ publicKeyPem: privateKeyPem }),
  });
  assert.equal(privateKeyAsPublicResult.valid, false);
  assert.ok(privateKeyAsPublicResult.reasons.includes("evidence_trust_key_malformed"));

  const malformedResult = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore({ publicKeyPem: "-----BEGIN PUBLIC KEY-----\nbad\n-----END PUBLIC KEY-----\n" }),
  });
  assert.equal(malformedResult.valid, false);
  assert.ok(malformedResult.reasons.includes("evidence_trust_key_malformed"));
});

test("rejects duplicate key IDs anywhere in the trust store", () => {
  const record = createValidRecord();
  const otherPair = crypto.generateKeyPairSync("ed25519");
  const otherPubPem = otherPair.publicKey.export({ type: "spki", format: "pem" });

  const duplicateElsewhereStore = createTrustStore({}, [
    {
      keyId: "unrelated-key",
      verifierId: "verifier-2",
      publicKeyPem: otherPubPem,
      allowedStages: ["DEPLOYMENT"],
      scopes: [{ tenantId, institutionId }],
    },
    {
      keyId: "unrelated-key",
      verifierId: "verifier-3",
      publicKeyPem: otherPubPem,
      allowedStages: ["DEPLOYMENT"],
      scopes: [{ tenantId, institutionId }],
    },
  ]);

  const result = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: duplicateElsewhereStore,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("evidence_trust_store_duplicate_key_id"));
});

test("rejects unknown or duplicate stages, malformed/duplicate/extra-field scopes, and unauthorized tenant/institution", () => {
  const record = createValidRecord();

  for (const allowedStages of [
    [],
    ["DEPLOYMENT", "DEPLOYMENT"],
    ["DEPLOYMENT", "UNKNOWN_STAGE"],
  ]) {
    const res = verifyPhase42EvidenceAttestation({
      record,
      expectedStage: "DEPLOYMENT",
      tenantId,
      institutionId,
      nowMs,
      expectedArtifactDigest: artifactDigest,
      trustStore: createTrustStore({ allowedStages }),
    });
    assert.equal(res.valid, false);
    assert.ok(res.reasons.includes("evidence_trust_key_stages_invalid"));
  }

  for (const scopes of [
    [],
    null,
    ["not-an-object"],
    [{ tenantId, institutionId, wildcard: true }],
    [{ tenantId, institutionId }, { tenantId, institutionId }],
  ]) {
    const res = verifyPhase42EvidenceAttestation({
      record,
      expectedStage: "DEPLOYMENT",
      tenantId,
      institutionId,
      nowMs,
      expectedArtifactDigest: artifactDigest,
      trustStore: createTrustStore({ scopes }),
    });
    assert.equal(res.valid, false);
    assert.ok(res.reasons.includes("evidence_trust_key_scopes_invalid"));
  }

  const wrongTenant = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore({ scopes: [{ tenantId: "other-tenant", institutionId }] }),
  });
  assert.equal(wrongTenant.valid, false);
  assert.ok(wrongTenant.reasons.includes("evidence_signer_scope_not_authorized"));
});

test("rejects unsupported signature algorithms, missing/malformed signatures, wrong byte lengths, and tampered records", () => {
  const record = createValidRecord();

  const wrongAlg = verifyPhase42EvidenceAttestation({
    record: { ...record, signatureAlgorithm: "RS256" },
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });
  assert.equal(wrongAlg.valid, false);
  assert.ok(wrongAlg.reasons.includes("evidence_signature_algorithm_invalid"));

  const missingSig = verifyPhase42EvidenceAttestation({
    record: { ...record, signature: undefined },
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });
  assert.equal(missingSig.valid, false);
  assert.ok(missingSig.reasons.includes("evidence_signature_missing"));

  const shortSig = Buffer.alloc(32, 7).toString("base64");
  for (const signature of ["bad-base64!!!", shortSig]) {
    const badSig = verifyPhase42EvidenceAttestation({
      record: { ...record, signature },
      expectedStage: "DEPLOYMENT",
      tenantId,
      institutionId,
      nowMs,
      expectedArtifactDigest: artifactDigest,
      trustStore: createTrustStore(),
    });
    assert.equal(badSig.valid, false);
    assert.ok(badSig.reasons.includes("evidence_signature_invalid"));
  }

  const tampered = verifyPhase42EvidenceAttestation({
    record: { ...record, claims: { tampered: true } },
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });
  assert.equal(tampered.valid, false);
  assert.ok(tampered.reasons.includes("evidence_signature_invalid"));
});

test("rejects reserved claims, nested unsupported values, circular references, non-enumerable properties, proxies, and accessors", () => {
  const circular = { label: "loop" };
  circular.self = circular;

  const enumerableGetter = {};
  Object.defineProperty(enumerableGetter, "getterProp", {
    enumerable: true,
    get() {
      return "dynamic";
    },
  });

  const nonEnumerableGetter = { ok: true };
  Object.defineProperty(nonEnumerableGetter, "hiddenGetter", {
    enumerable: false,
    get() {
      return "secret";
    },
  });

  const nonEnumerableBigInt = { ok: true };
  Object.defineProperty(nonEnumerableBigInt, "hiddenBigInt", {
    enumerable: false,
    value: BigInt(42),
  });

  const nonEnumerableSafeProp = { ok: true };
  Object.defineProperty(nonEnumerableSafeProp, "hiddenSafe", {
    enumerable: false,
    value: "ignored-by-json-stringify",
  });

  const nestedSymbolObj = { nested: { [Symbol("hidden")]: "val" } };

  const arrayWithSymbol = [1, 2];
  arrayWithSymbol[Symbol("arrSym")] = "bad";

  const arrayWithCustomProp = [1, 2];
  arrayWithCustomProp.extra = "bad";

  const arrayWithAccessor = [1, 2];
  Object.defineProperty(arrayWithAccessor, "1", {
    enumerable: true,
    get() {
      return 99;
    },
  });

  const throwingProxy = new Proxy({}, {
    ownKeys() {
      throw new Error("trap error");
    },
  });

  const badClaimFixtures = [
    { independentlyAccepted: true },
    { approved: true },
    { valid: true },
    new Date(),
    new Map(),
    { nested: { bad: BigInt(1) } },
    { nested: [Number.NaN] },
    { nested: [Number.POSITIVE_INFINITY] },
    { nested: { fn: () => {} } },
    { nested: new Map() },
    circular,
    enumerableGetter,
    nonEnumerableGetter,
    nonEnumerableBigInt,
    nonEnumerableSafeProp,
    nestedSymbolObj,
    { items: arrayWithSymbol },
    { items: arrayWithCustomProp },
    { items: arrayWithAccessor },
    throwingProxy,
  ];

  for (const badClaims of badClaimFixtures) {
    assert.throws(() => createValidRecord({ claims: badClaims }));
  }

  const record = createValidRecord();
  for (const badClaims of badClaimFixtures) {
    const res = verifyPhase42EvidenceAttestation({
      record: { ...record, claims: badClaims },
      expectedStage: "DEPLOYMENT",
      tenantId,
      institutionId,
      nowMs,
      expectedArtifactDigest: artifactDigest,
      trustStore: createTrustStore(),
    });
    assert.equal(res.valid, false);
    assert.ok(res.reasons.includes("evidence_claims_invalid"));
  }
});

test("rejects invalid/future/expired timestamps and invalid evaluation clock inputs", () => {
  const record = createValidRecord();

  const futureRecord = createValidRecord({
    issuedAt: new Date(nowMs + 120_000).toISOString(),
    expiresAt: new Date(nowMs + 3_600_000).toISOString(),
  });
  const futureResult = verifyPhase42EvidenceAttestation({
    record: futureRecord,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });
  assert.equal(futureResult.valid, false);
  assert.ok(futureResult.reasons.includes("evidence_issued_in_future"));

  const expiredResult = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs: Date.parse(expiresAt) + 1,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });
  assert.equal(expiredResult.valid, false);
  assert.ok(expiredResult.reasons.includes("evidence_expired"));

  const invalidNow = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs: Number.NaN,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });
  assert.equal(invalidNow.valid, false);
  assert.ok(invalidNow.reasons.includes("evidence_evaluation_time_invalid"));

  const invalidSkew = verifyPhase42EvidenceAttestation({
    record,
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    maxClockSkewMs: -1,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });
  assert.equal(invalidSkew.valid, false);
  assert.ok(invalidSkew.reasons.includes("evidence_clock_skew_tolerance_invalid"));
});

test("preserves backwards compatibility for previously signed v1 records without signatureAlgorithm", () => {
  const legacyUnsigned = {
    schemaVersion: PHASE42_EVIDENCE_SCHEMA,
    stage: "DEPLOYMENT",
    tenantId,
    institutionId,
    verificationRunId: "legacy-run-1",
    artifactDigest,
    issuedAt,
    expiresAt,
    verifierId,
    keyId,
    claims: { legacy: true },
  };
  const signature = crypto
    .sign(null, Buffer.from(canonicalJson(legacyUnsigned)), privateKey)
    .toString("base64");

  const result = verifyPhase42EvidenceAttestation({
    record: { ...legacyUnsigned, signature },
    expectedStage: "DEPLOYMENT",
    tenantId,
    institutionId,
    nowMs,
    expectedArtifactDigest: artifactDigest,
    trustStore: createTrustStore(),
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.reasons, []);
});
