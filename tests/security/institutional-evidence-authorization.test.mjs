import test from "node:test";
import assert from "node:assert/strict";
import { sign } from "node:crypto";
import { generateKeyPair, exportJWK, exportPKCS8, CompactSign } from "jose";
import canonicalize from "canonicalize";

import { openSqliteDatabase } from "../../src/persistence/sqlite-connection.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import {
  createSqliteKeyLifecycleRepository,
  KEY_ROLES,
  KEY_STATUS
} from "../../src/persistence/sqlite-key-lifecycle.mjs";
import { createSqliteInstitutionalEvidenceAuthorizationRepository } from "../../src/persistence/sqlite-institutional-evidence-authorization.mjs";
import {
  createInstitutionalEvidenceAuthorizationService,
  INSTITUTIONAL_EVIDENCE_ACTIONS
} from "../../src/security/institutional-evidence-authorization-service.mjs";
import { resolvePhase42InstitutionalEvidenceTrustStore } from "../../src/security/phase42-institutional-evidence-trust-store.mjs";
import { ENFORCEMENT_STATUS } from "../../src/authorization/policy-enforcement-point.mjs";
import { getProductionProvenance, PROVENANCE_KIND } from "../../src/security/production-provenance.mjs";
import {
  createPhase42EvidenceAttestation,
  verifyPhase42EvidenceAttestation
} from "../../scripts/phase42-evidence-attestation.mjs";
import {
  computeInstitutionalJourneyDigest,
  verifyPhase42InstitutionalJourneyEvidence
} from "../../scripts/verify-phase42-institutional-journey.mjs";
import {
  createPhase42InstitutionalAcceptanceEvaluator
} from "../../scripts/verify-phase42-acceptance.mjs";
import {
  createPhase42ArtifactManifest
} from "../../scripts/phase42-artifact-manifest.mjs";
import {
  getPhase42StageArtifactInventory
} from "../../scripts/phase42-stage-inventory.mjs";

async function makeEd25519Key(kid) {
  const { publicKey, privateKey } = await generateKeyPair("EdDSA", {
    crv: "Ed25519",
    extractable: true
  });
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = kid;
  return { publicJwk, privateKey };
}

async function signDetachedEnvelope({ privateKey, kid, authorityRef, signedAt, payload }) {
  const canonicalPayload = canonicalize(payload);
  const jws = await new CompactSign(new TextEncoder().encode(canonicalPayload))
    .setProtectedHeader({ alg: "EdDSA", kid })
    .sign(privateKey);
  const [header, , signature] = jws.split(".");
  return {
    key_id: kid,
    algorithm: "EdDSA",
    authority_ref: authorityRef,
    signed_at: signedAt,
    payload,
    detached_jws: `${header}..${signature}`
  };
}

function getRevision(db, tenantId) {
  return db.prepare(
    "SELECT revision FROM tenant_authority_revisions WHERE tenant_id = ?"
  ).get(tenantId).revision;
}

function setupHarness() {
  const db = openSqliteDatabase({
    driver: "sqlite",
    databasePath: ":memory:",
    busyTimeoutMs: 5000
  });
  runSqliteMigrations(db, SQLITE_MIGRATIONS);

  const ts = "2026-12-01T00:00:00.000Z";
  db.prepare(
    "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
  ).run("tenant-1", "Tenant One", ts, ts);
  db.prepare(
    "INSERT INTO tenants (tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
  ).run("tenant-2", "Tenant Two", ts, ts);
  const cols = db.prepare("PRAGMA table_info(institutions)").all().map((c) => c.name);
  if (cols.includes("tenant_id")) {
    db.prepare(
      "INSERT INTO institutions (institution_id, tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)"
    ).run("inst-1", "tenant-1", "Institution One", ts, ts);
    db.prepare(
      "INSERT INTO institutions (institution_id, tenant_id, display_name, status, created_at, updated_at) VALUES (?, ?, ?, 'active', ?, ?)"
    ).run("inst-2", "tenant-1", "Institution Two", ts, ts);
  } else {
    db.prepare(
      "INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
    ).run("inst-1", "Institution One", ts, ts);
    db.prepare(
      "INSERT INTO institutions (institution_id, display_name, status, created_at, updated_at) VALUES (?, ?, 'active', ?, ?)"
    ).run("inst-2", "Institution Two", ts, ts);
  }

  const keyRepo = createSqliteKeyLifecycleRepository(db);
  const authRepo = createSqliteInstitutionalEvidenceAuthorizationRepository(db);

  const service = createInstitutionalEvidenceAuthorizationService({
    authorizationRepository: authRepo,
    keyRepository: keyRepo,
    trustedClock: () => "2026-12-10T12:00:00.000Z",
    resolveTenantAuthorityRevision: async (tenantId) => getRevision(db, tenantId),
    resolveTrustedContext: async ({ authenticatedIdentity, tenantId, institutionId }) => ({
      resolved: true,
      actor: { actor_ref: authenticatedIdentity.actor_ref, type: "person" },
      tenant: { tenant_id: tenantId },
      institution: institutionId ? { institution_id: institutionId } : null
    }),
    evaluatePolicy: async ({ trustedContext, operationContext }) => ({
      outcome:
        trustedContext.actor.actor_ref === "actor:gov-steward" &&
        (operationContext.action === INSTITUTIONAL_EVIDENCE_ACTIONS.AUTHORIZE ||
          operationContext.action === INSTITUTIONAL_EVIDENCE_ACTIONS.REVOKE)
          ? "PERMIT"
          : "DENY",
      operationContext
    }),
    enforceDecision: async ({ decisionEvidence, execute }) => {
      if (decisionEvidence.outcome !== "PERMIT") {
        return { status: ENFORCEMENT_STATUS.DENIED, reason: "policy_denied", executed: false };
      }
      const value = await execute();
      return { status: ENFORCEMENT_STATUS.EXECUTED, executed: true, value };
    }
  });

  return { db, keyRepo, authRepo, service };
}

function buildSignedJourneyRecord({
  tenantId,
  institutionId,
  verifierId,
  verifierOrganization,
  keyId,
  privateKeyPem
}) {
  const base = {
    schemaVersion: "omnied.phase42-institutional-journey-evidence.v1",
    tenantId,
    institutionId,
    runId: "journey-run-001",
    issuedAt: "2026-12-15T00:00:00.000Z",
    expiresAt: "2026-12-16T00:00:00.000Z",
    verifier: {
      verifierId,
      organization: verifierOrganization,
      role: "Independent Assurance Lead",
      independence: "INDEPENDENT_EXTERNAL"
    },
    domains: Array.from({ length: 15 }, (_, i) => ({
      domainId: `OM-D${String(i + 1).padStart(2, "0")}`,
      verified: true,
      evidenceRef: `ref:dom-${i + 1}`,
      evidenceDigest: "a".repeat(64)
    })),
    capabilityAreas: Array.from({ length: 12 }, (_, i) => ({
      capabilityAreaId: `CAP-${i + 1}`,
      verified: true,
      evidenceRef: `ref:cap-${i + 1}`,
      evidenceDigest: "b".repeat(64)
    })),
    crossDomainWorkflows: Array.from({ length: 7 }, (_, i) => ({
      workflowId: `WF-${i + 1}`,
      sourceDomainId: `OM-D${String(i + 1).padStart(2, "0")}`,
      targetDomainId: `OM-D${String(i + 2).padStart(2, "0")}`,
      verified: true,
      evidenceRef: `ref:wf-${i + 1}`,
      evidenceDigest: "c".repeat(64)
    })),
    sharedAuthority: {
      verified: true,
      evidenceRef: "ref:shared-auth",
      evidenceDigest: "d".repeat(64),
      tenantAuthorityVerified: true,
      institutionAuthorityVerified: true
    },
    tenantInstitutionIsolation: {
      verified: true,
      evidenceRef: "ref:isolation",
      evidenceDigest: "e".repeat(64),
      crossTenantAccessDenied: true,
      crossInstitutionAccessDenied: true
    },
    reporting: {
      verified: true,
      evidenceRef: "ref:reporting",
      evidenceDigest: "f".repeat(64),
      reconciled: true,
      discrepancyCount: 0
    }
  };
  const payloadDigest = computeInstitutionalJourneyDigest(base);
  const sig = sign(null, Buffer.from(payloadDigest, "utf8"), privateKeyPem).toString("base64");
  return {
    ...base,
    payloadDigest,
    signature: {
      keyId,
      value: sig
    }
  };
}

test("ETP-3 end-to-end: binds verifier organization, builds trust store, verifies stage + journey evidence, and revokes", async () => {
  const { db, keyRepo, authRepo, service } = setupHarness();
  try {
    assert.equal(
      getProductionProvenance(service).kind,
      PROVENANCE_KIND.GOVERNANCE_ENVELOPE_AUTHORING_SERVICE
    );
    assert.equal(
      getProductionProvenance(authRepo).kind,
      PROVENANCE_KIND.KEY_LIFECYCLE_REPOSITORY
    );

    const govKey = await makeEd25519Key("key-gov-approval-1");
    const evKey = await makeEd25519Key("key-evidence-signer-1");

    keyRepo.bootstrapSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      authorityRef: "auth:inst-1",
      keyId: govKey.publicJwk.kid,
      ownerActorRef: "actor:gov-owner",
      keyRole: KEY_ROLES.POLICY_APPROVAL,
      scopeType: "institution",
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: govKey.publicJwk,
      validFrom: "2026-12-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z",
      actorRef: "actor:gov-owner",
      occurredAt: "2026-12-02T00:00:00.000Z"
    });

    keyRepo.registerSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      authorityRef: "auth:inst-1",
      keyId: evKey.publicJwk.kid,
      ownerActorRef: "actor:evidence-operator",
      keyRole: KEY_ROLES.DECISION_AUTHORITY,
      scopeType: "institution",
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: evKey.publicJwk,
      validFrom: "2026-12-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z",
      actorRef: "actor:evidence-operator",
      occurredAt: "2026-12-03T00:00:00.000Z"
    });
    keyRepo.transitionSigningKey({
      keyId: evKey.publicJwk.kid,
      tenantId: "tenant-1",
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:evidence-operator",
      authorityRef: "auth:inst-1",
      reason: "Activate evidence signing key",
      occurredAt: "2026-12-03T01:00:00.000Z",
      expectedAuthorityRevision: getRevision(db, "tenant-1")
    });

    const registeredEvKey = keyRepo.getSigningKey(evKey.publicJwk.kid);
    const notBefore = "2026-12-05T00:00:00.000Z";
    const notAfter = "2027-01-01T00:00:00.000Z";
    const verifierId = "verifier:westminster-phase42";
    const verifierOrganization = "Carroll Independent Assurance Partners";
    const allowedStages = ["DEPLOYMENT", "ENGINEERING_FOUNDATION", "INSTITUTIONAL_JOURNEY"];

    const envelope = await signDetachedEnvelope({
      privateKey: govKey.privateKey,
      kid: govKey.publicJwk.kid,
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-10T11:55:00.000Z",
      payload: {
        purpose: "institutional_evidence_signer_authorization",
        tenant_id: "tenant-1",
        institution_id: "inst-1",
        evidence_key_id: evKey.publicJwk.kid,
        evidence_key_thumbprint: registeredEvKey.public_key_thumbprint,
        verifier_id: verifierId,
        verifier_organization: verifierOrganization,
        allowed_stages: [...allowedStages].sort(),
        not_before: notBefore,
        not_after: notAfter
      }
    });

    const revBefore = getRevision(db, "tenant-1");
    const grant = await service.authorizeEvidenceSigner({
      authenticatedIdentity: { verified: true, actor_ref: "actor:gov-steward" },
      tenantId: "tenant-1",
      institutionId: "inst-1",
      evidenceKeyId: evKey.publicJwk.kid,
      verifierId,
      verifierOrganization,
      allowedStages,
      notBefore,
      notAfter,
      governanceEnvelope: envelope,
      expectedAuthorityRevision: revBefore,
      reason: "Authorize Westminster evidence verifier key"
    });

    assert.equal(grant.status, "active");
    assert.equal(grant.verifier_organization, verifierOrganization);
    assert.equal(getRevision(db, "tenant-1"), revBefore + 2);

    const trustStore = await resolvePhase42InstitutionalEvidenceTrustStore({
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorizationRepository: authRepo,
      keyRepository: keyRepo,
      now: () => new Date("2026-12-15T00:00:00.000Z")
    });
    assert.equal(trustStore.keys.length, 1);
    assert.equal(trustStore.keys[0].keyId, evKey.publicJwk.kid);
    assert.equal(trustStore.keys[0].organization, verifierOrganization);

    // ETP-3B adversarial checks: active grants must fail closed on
    // repository scope corruption and malformed validity metadata.
    const persistedAuthorizations = authRepo.listAuthorizations({
      tenantId: "tenant-1",
      institutionId: "inst-1"
    });
    assert.equal(persistedAuthorizations.length, 1);

    const resolveWithAuthorizations = (records) =>
      resolvePhase42InstitutionalEvidenceTrustStore({
        tenantId: "tenant-1",
        institutionId: "inst-1",
        authorizationRepository: {
          listAuthorizations: () => records
        },
        keyRepository: keyRepo,
        now: () => new Date("2026-12-15T00:00:00.000Z")
      });

    await assert.rejects(
      () => resolveWithAuthorizations(
        persistedAuthorizations.map((record) => ({
          ...record,
          tenant_id: "tenant-2"
        }))
      ),
      /authorization scope mismatch/
    );

    await assert.rejects(
      () => resolveWithAuthorizations(
        persistedAuthorizations.map((record) => ({
          ...record,
          institution_id: "inst-2"
        }))
      ),
      /authorization scope mismatch/
    );

    await assert.rejects(
      () => resolveWithAuthorizations(
        persistedAuthorizations.map((record) => ({
          ...record,
          not_before: "not-a-valid-date"
        }))
      ),
      /malformed validity dates/
    );

    await assert.rejects(
      () => resolveWithAuthorizations(
        persistedAuthorizations.map((record) => ({
          ...record,
          not_after: record.not_before
        }))
      ),
      /malformed validity dates/
    );

    // ETP-3C hardening checks: async listAuthorizations, unknown status,
    // invalid allowed_stages, and non-Ed25519 JWK rejected before conversion.
    const asyncStore = await resolvePhase42InstitutionalEvidenceTrustStore({
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorizationRepository: {
        listAuthorizations: async (query) => authRepo.listAuthorizations(query)
      },
      keyRepository: keyRepo,
      now: () => new Date("2026-12-15T00:00:00.000Z")
    });
    assert.equal(asyncStore.keys.length, 1);
    assert.equal(asyncStore.keys[0].keyId, evKey.publicJwk.kid);

    await assert.rejects(
      () => resolveWithAuthorizations(
        persistedAuthorizations.map((record) => ({
          ...record,
          status: "quarantined"
        }))
      ),
      /unsupported status/
    );

    for (const invalidStages of [
      [],
      ["ENGINEERING_FOUNDATION", "ENGINEERING_FOUNDATION"],
      ["NOT_A_REAL_STAGE"]
    ]) {
      await assert.rejects(
        () => resolveWithAuthorizations(
          persistedAuthorizations.map((record) => ({
            ...record,
            allowed_stages: invalidStages
          }))
        ),
        /invalid allowed stages/
      );
    }

    await assert.rejects(
      () => resolvePhase42InstitutionalEvidenceTrustStore({
        tenantId: "tenant-1",
        institutionId: "inst-1",
        authorizationRepository: authRepo,
        keyRepository: {
          getSigningKey: async (kid) => {
            const k = await keyRepo.getSigningKey(kid);
            return {
              ...k,
              public_jwk: {
                ...k.public_jwk,
                crv: "Ed448"
              }
            };
          }
        },
        now: () => new Date("2026-12-15T00:00:00.000Z")
      }),
      /Only public-only Ed25519 evidence signing keys are supported/
    );

    await assert.rejects(
      () => resolvePhase42InstitutionalEvidenceTrustStore({
        tenantId: "tenant-1",
        institutionId: "inst-1",
        authorizationRepository: authRepo,
        keyRepository: {
          getSigningKey: async (kid) => {
            const key = await keyRepo.getSigningKey(kid);
            return { ...key, key_id: "different-key-id" };
          }
        },
        now: () => new Date("2026-12-15T00:00:00.000Z")
      }),
      /incorrectly scoped/
    );

    await assert.rejects(
      () => resolvePhase42InstitutionalEvidenceTrustStore({
        tenantId: "tenant-1",
        institutionId: "inst-1",
        authorizationRepository: authRepo,
        keyRepository: {
          getSigningKey: async (kid) => {
            const key = await keyRepo.getSigningKey(kid);
            return {
              ...key,
              public_jwk: {
                ...key.public_jwk,
                d: "private-material-must-not-be-accepted"
              }
            };
          }
        },
        now: () => new Date("2026-12-15T00:00:00.000Z")
      }),
      /public-only Ed25519/
    );

    const evPrivateKeyPem = await exportPKCS8(evKey.privateKey);
    const artifactDigest = "0".repeat(64);
    const attestation = createPhase42EvidenceAttestation({
      stage: "ENGINEERING_FOUNDATION",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      verificationRunId: "run:westminster-phase42-001",
      artifactDigest,
      issuedAt: "2026-12-15T00:00:00.000Z",
      expiresAt: "2026-12-16T00:00:00.000Z",
      verifierId,
      keyId: evKey.publicJwk.kid,
      privateKeyPem: evPrivateKeyPem
    });

    const verified = verifyPhase42EvidenceAttestation({
      record: attestation,
      expectedStage: "ENGINEERING_FOUNDATION",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      nowMs: Date.parse("2026-12-15T00:00:00.000Z"),
      trustStore,
      expectedArtifactDigest: artifactDigest
    });
    assert.equal(verified.valid, true);

    const validJourney = buildSignedJourneyRecord({
      tenantId: "tenant-1",
      institutionId: "inst-1",
      verifierId,
      verifierOrganization,
      keyId: evKey.publicJwk.kid,
      privateKeyPem: evPrivateKeyPem
    });
    const journeyResult = verifyPhase42InstitutionalJourneyEvidence({
      record: validJourney,
      tenantId: "tenant-1",
      institutionId: "inst-1",
      trustStore,
      nowMs: Date.parse("2026-12-15T00:00:00.000Z")
    });
    assert.equal(journeyResult.valid, true);

    const wrongOrgJourney = buildSignedJourneyRecord({
      tenantId: "tenant-1",
      institutionId: "inst-1",
      verifierId,
      verifierOrganization: "Spoofed Assurance Org",
      keyId: evKey.publicJwk.kid,
      privateKeyPem: evPrivateKeyPem
    });
    const wrongOrgResult = verifyPhase42InstitutionalJourneyEvidence({
      record: wrongOrgJourney,
      tenantId: "tenant-1",
      institutionId: "inst-1",
      trustStore,
      nowMs: Date.parse("2026-12-15T00:00:00.000Z")
    });
    assert.equal(wrongOrgResult.valid, false);
    assert.ok(wrongOrgResult.reasons.includes("journey_trust_key_verifier_mismatch"));

    const revoked = await service.revokeEvidenceSigner({
      authenticatedIdentity: { verified: true, actor_ref: "actor:gov-steward" },
      tenantId: "tenant-1",
      authorizationRef: grant.authorization_ref,
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      reason: "Revoke evidence signer authorization"
    });
    assert.equal(revoked.status, "revoked");

    const storeAfterRevoke = await resolvePhase42InstitutionalEvidenceTrustStore({
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorizationRepository: authRepo,
      keyRepository: keyRepo,
      now: () => new Date("2026-12-15T00:00:00.000Z")
    });
    assert.equal(storeAfterRevoke.keys.length, 0);
  } finally {
    db.close();
  }
});

test("ETP-3 adversarial: rejects missing organization, altered signed organization, and legacy null-organization rows", async () => {
  const { db, keyRepo, authRepo, service } = setupHarness();
  try {
    const govKey = await makeEd25519Key("key-gov-adv-1");
    const evKey = await makeEd25519Key("key-ev-adv-1");

    keyRepo.bootstrapSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      authorityRef: "auth:inst-1",
      keyId: govKey.publicJwk.kid,
      ownerActorRef: "actor:gov-owner",
      keyRole: KEY_ROLES.POLICY_APPROVAL,
      scopeType: "institution",
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: govKey.publicJwk,
      validFrom: "2026-12-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z",
      actorRef: "actor:gov-owner",
      occurredAt: "2026-12-02T00:00:00.000Z"
    });

    keyRepo.registerSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      authorityRef: "auth:inst-1",
      keyId: evKey.publicJwk.kid,
      ownerActorRef: "actor:evidence-operator",
      keyRole: KEY_ROLES.DECISION_AUTHORITY,
      scopeType: "institution",
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: evKey.publicJwk,
      validFrom: "2026-12-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z",
      actorRef: "actor:evidence-operator",
      occurredAt: "2026-12-03T00:00:00.000Z"
    });
    keyRepo.transitionSigningKey({
      keyId: evKey.publicJwk.kid,
      tenantId: "tenant-1",
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:evidence-operator",
      authorityRef: "auth:inst-1",
      reason: "Activate key",
      occurredAt: "2026-12-04T00:00:00.000Z",
      expectedAuthorityRevision: getRevision(db, "tenant-1")
    });

    const regEv = keyRepo.getSigningKey(evKey.publicJwk.kid);
    const signedOrg = "Carroll Independent Assurance Partners";
    const payload = {
      purpose: "institutional_evidence_signer_authorization",
      tenant_id: "tenant-1",
      institution_id: "inst-1",
      evidence_key_id: evKey.publicJwk.kid,
      evidence_key_thumbprint: regEv.public_key_thumbprint,
      verifier_id: "verifier:inst-1",
      verifier_organization: signedOrg,
      allowed_stages: ["ENGINEERING_FOUNDATION"],
      not_before: "2026-12-05T00:00:00.000Z",
      not_after: "2027-01-01T00:00:00.000Z"
    };

    const envelope = await signDetachedEnvelope({
      privateKey: govKey.privateKey,
      kid: govKey.publicJwk.kid,
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-10T11:55:00.000Z",
      payload
    });

    await assert.rejects(
      () =>
        service.authorizeEvidenceSigner({
          authenticatedIdentity: { verified: true, actor_ref: "actor:gov-steward" },
          tenantId: "tenant-1",
          institutionId: "inst-1",
          evidenceKeyId: evKey.publicJwk.kid,
          verifierId: "verifier:inst-1",
          verifierOrganization: "   ",
          allowedStages: ["ENGINEERING_FOUNDATION"],
          notBefore: "2026-12-05T00:00:00.000Z",
          notAfter: "2027-01-01T00:00:00.000Z",
          governanceEnvelope: envelope,
          expectedAuthorityRevision: getRevision(db, "tenant-1"),
          reason: "Missing organization"
        }),
      /Complete evidence authorization metadata is required/
    );

    await assert.rejects(
      () =>
        service.authorizeEvidenceSigner({
          authenticatedIdentity: { verified: true, actor_ref: "actor:gov-steward" },
          tenantId: "tenant-1",
          institutionId: "inst-1",
          evidenceKeyId: evKey.publicJwk.kid,
          verifierId: "verifier:inst-1",
          verifierOrganization: "Different Unapproved Org",
          allowedStages: ["ENGINEERING_FOUNDATION"],
          notBefore: "2026-12-05T00:00:00.000Z",
          notAfter: "2027-01-01T00:00:00.000Z",
          governanceEnvelope: envelope,
          expectedAuthorityRevision: getRevision(db, "tenant-1"),
          reason: "Altered organization"
        }),
      /Governance signature payload does not match/
    );

    const legacyPayload = { ...payload };
    delete legacyPayload.verifier_organization;
    const legacyEnvelope = await signDetachedEnvelope({
      privateKey: govKey.privateKey,
      kid: govKey.publicJwk.kid,
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-10T11:55:00.000Z",
      payload: legacyPayload
    });
    db.exec("DROP TRIGGER IF EXISTS institutional_evidence_authorization_organization_insert_guard");
    db.prepare(`
      INSERT INTO institutional_evidence_authorizations (
        authorization_ref, tenant_id, institution_id, evidence_key_id,
        evidence_key_thumbprint, verifier_id, verifier_organization, allowed_stages_json,
        not_before, not_after, governance_key_id, authority_ref,
        authorization_envelope_json, created_by_actor_ref, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      "legacy-auth-001",
      "tenant-1",
      "inst-1",
      evKey.publicJwk.kid,
      regEv.public_key_thumbprint,
      "verifier:inst-1",
      JSON.stringify(["ENGINEERING_FOUNDATION"]),
      "2026-12-05T00:00:00.000Z",
      "2027-01-01T00:00:00.000Z",
      govKey.publicJwk.kid,
      "auth:inst-1",
      JSON.stringify(legacyEnvelope),
      "actor:gov-steward",
      "2026-12-10T12:00:00.000Z"
    );
    db.prepare(`
      INSERT INTO institutional_evidence_authorization_events (
        event_ref, authorization_ref, tenant_id, event_type, actor_ref, reason, occurred_at
      ) VALUES (?, ?, ?, 'authorized', ?, ?, ?)
    `).run(
      "legacy-evt-001",
      "legacy-auth-001",
      "tenant-1",
      "actor:gov-steward",
      "Legacy grant",
      "2026-12-10T12:00:00.000Z"
    );

    await assert.rejects(
      () =>
        resolvePhase42InstitutionalEvidenceTrustStore({
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorizationRepository: authRepo,
          keyRepository: keyRepo,
          now: () => new Date("2026-12-15T00:00:00.000Z")
        }),
      /lacks a governed verifier organization/
    );
  } finally {
    db.close();
  }
});

test("ETP-3B adversarial: rejects malformed/inverted validity dates and cross-scope authorization rows while skipping expired/future grants", async () => {
  const { db, keyRepo, authRepo, service } = setupHarness();
  try {
    const govKey = await makeEd25519Key("key-gov-3b-1");
    const evKey = await makeEd25519Key("key-ev-3b-1");

    keyRepo.bootstrapSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      authorityRef: "auth:inst-1",
      keyId: govKey.publicJwk.kid,
      ownerActorRef: "actor:gov-owner",
      keyRole: KEY_ROLES.POLICY_APPROVAL,
      scopeType: "institution",
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: govKey.publicJwk,
      validFrom: "2026-12-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z",
      actorRef: "actor:gov-owner",
      occurredAt: "2026-12-02T00:00:00.000Z"
    });

    keyRepo.registerSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      authorityRef: "auth:inst-1",
      keyId: evKey.publicJwk.kid,
      ownerActorRef: "actor:evidence-operator",
      keyRole: KEY_ROLES.DECISION_AUTHORITY,
      scopeType: "institution",
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: evKey.publicJwk,
      validFrom: "2026-12-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z",
      actorRef: "actor:evidence-operator",
      occurredAt: "2026-12-03T00:00:00.000Z"
    });
    keyRepo.transitionSigningKey({
      keyId: evKey.publicJwk.kid,
      tenantId: "tenant-1",
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:evidence-operator",
      authorityRef: "auth:inst-1",
      reason: "Activate key",
      occurredAt: "2026-12-04T00:00:00.000Z",
      expectedAuthorityRevision: getRevision(db, "tenant-1")
    });

    const regEv = keyRepo.getSigningKey(evKey.publicJwk.kid);
    const verifierOrganization = "Carroll Independent Assurance Partners";
    const notBefore = "2026-12-05T00:00:00.000Z";
    const notAfter = "2027-01-01T00:00:00.000Z";

    const envelope = await signDetachedEnvelope({
      privateKey: govKey.privateKey,
      kid: govKey.publicJwk.kid,
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-10T11:55:00.000Z",
      payload: {
        purpose: "institutional_evidence_signer_authorization",
        tenant_id: "tenant-1",
        institution_id: "inst-1",
        evidence_key_id: evKey.publicJwk.kid,
        evidence_key_thumbprint: regEv.public_key_thumbprint,
        verifier_id: "verifier:inst-1",
        verifier_organization: verifierOrganization,
        allowed_stages: ["ENGINEERING_FOUNDATION"],
        not_before: notBefore,
        not_after: notAfter
      }
    });

    await service.authorizeEvidenceSigner({
      authenticatedIdentity: { verified: true, actor_ref: "actor:gov-steward" },
      tenantId: "tenant-1",
      institutionId: "inst-1",
      evidenceKeyId: evKey.publicJwk.kid,
      verifierId: "verifier:inst-1",
      verifierOrganization,
      allowedStages: ["ENGINEERING_FOUNDATION"],
      notBefore,
      notAfter,
      governanceEnvelope: envelope,
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      reason: "Authorize key for ETP-3B tests"
    });

    // 1. Legitimately not-yet-valid and expired windows are excluded without throwing.
    const beforeGrant = await resolvePhase42InstitutionalEvidenceTrustStore({
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorizationRepository: authRepo,
      keyRepository: keyRepo,
      now: () => new Date("2026-12-04T23:59:59.000Z")
    });
    assert.equal(beforeGrant.keys.length, 0);

    const afterGrant = await resolvePhase42InstitutionalEvidenceTrustStore({
      tenantId: "tenant-1",
      institutionId: "inst-1",
      authorizationRepository: authRepo,
      keyRepository: keyRepo,
      now: () => new Date("2027-01-01T00:00:00.000Z")
    });
    assert.equal(afterGrant.keys.length, 0);

    // 2. Malformed and inverted validity dates fail closed.
    const baseRecords = authRepo.listAuthorizations({
      tenantId: "tenant-1",
      institutionId: "inst-1"
    });

    await assert.rejects(
      () =>
        resolvePhase42InstitutionalEvidenceTrustStore({
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorizationRepository: {
            listAuthorizations: () => [{ ...baseRecords[0], not_before: "not-a-timestamp" }]
          },
          keyRepository: keyRepo,
          now: () => new Date("2026-12-15T00:00:00.000Z")
        }),
      /malformed validity dates/
    );

    await assert.rejects(
      () =>
        resolvePhase42InstitutionalEvidenceTrustStore({
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorizationRepository: {
            listAuthorizations: () => [{
              ...baseRecords[0],
              not_before: "2027-01-01T00:00:00.000Z",
              not_after: "2026-12-05T00:00:00.000Z"
            }]
          },
          keyRepository: keyRepo,
          now: () => new Date("2026-12-15T00:00:00.000Z")
        }),
      /malformed validity dates/
    );

    // 3. Cross-tenant or cross-institution active rows returned by repository fail closed.
    await assert.rejects(
      () =>
        resolvePhase42InstitutionalEvidenceTrustStore({
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorizationRepository: {
            listAuthorizations: () => [{ ...baseRecords[0], institution_id: "inst-2" }]
          },
          keyRepository: keyRepo,
          now: () => new Date("2026-12-15T00:00:00.000Z")
        }),
      /scope mismatch/
    );

    await assert.rejects(
      () =>
        resolvePhase42InstitutionalEvidenceTrustStore({
          tenantId: "tenant-1",
          institutionId: "inst-1",
          authorizationRepository: {
            listAuthorizations: () => [{ ...baseRecords[0], tenant_id: "tenant-2" }]
          },
          keyRepository: keyRepo,
          now: () => new Date("2026-12-15T00:00:00.000Z")
        }),
      /scope mismatch/
    );
  } finally {
    db.close();
  }
});

test("ETP-3B evaluator regression: revocation takes effect on the very next acceptance evaluation", async () => {
  const { db, keyRepo, authRepo, service } = setupHarness();
  try {
    const govKey = await makeEd25519Key("key-gov-eval-1");
    const evKey = await makeEd25519Key("key-ev-eval-1");

    keyRepo.bootstrapSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      authorityRef: "auth:inst-1",
      keyId: govKey.publicJwk.kid,
      ownerActorRef: "actor:gov-owner",
      keyRole: KEY_ROLES.POLICY_APPROVAL,
      scopeType: "institution",
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: govKey.publicJwk,
      validFrom: "2026-12-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z",
      actorRef: "actor:gov-owner",
      occurredAt: "2026-12-02T00:00:00.000Z"
    });

    keyRepo.registerSigningKey({
      tenantId: "tenant-1",
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      authorityRef: "auth:inst-1",
      keyId: evKey.publicJwk.kid,
      ownerActorRef: "actor:evidence-operator",
      keyRole: KEY_ROLES.DECISION_AUTHORITY,
      scopeType: "institution",
      institutionId: "inst-1",
      algorithm: "EdDSA",
      publicJwk: evKey.publicJwk,
      validFrom: "2026-12-01T00:00:00.000Z",
      validUntil: "2027-06-01T00:00:00.000Z",
      actorRef: "actor:evidence-operator",
      occurredAt: "2026-12-03T00:00:00.000Z"
    });
    keyRepo.transitionSigningKey({
      keyId: evKey.publicJwk.kid,
      tenantId: "tenant-1",
      targetStatus: KEY_STATUS.ACTIVE,
      actorRef: "actor:evidence-operator",
      authorityRef: "auth:inst-1",
      reason: "Activate key",
      occurredAt: "2026-12-04T00:00:00.000Z",
      expectedAuthorityRevision: getRevision(db, "tenant-1")
    });

    const regEv = keyRepo.getSigningKey(evKey.publicJwk.kid);
    const verifierId = "verifier:eval-inst-1";
    const verifierOrganization = "Carroll Independent Assurance Partners";
    const notBefore = "2026-12-05T00:00:00.000Z";
    const notAfter = "2027-01-01T00:00:00.000Z";

    const envelope = await signDetachedEnvelope({
      privateKey: govKey.privateKey,
      kid: govKey.publicJwk.kid,
      authorityRef: "auth:inst-1",
      signedAt: "2026-12-10T11:55:00.000Z",
      payload: {
        purpose: "institutional_evidence_signer_authorization",
        tenant_id: "tenant-1",
        institution_id: "inst-1",
        evidence_key_id: evKey.publicJwk.kid,
        evidence_key_thumbprint: regEv.public_key_thumbprint,
        verifier_id: verifierId,
        verifier_organization: verifierOrganization,
        allowed_stages: ["ENGINEERING_FOUNDATION"],
        not_before: notBefore,
        not_after: notAfter
      }
    });

    const grant = await service.authorizeEvidenceSigner({
      authenticatedIdentity: { verified: true, actor_ref: "actor:gov-steward" },
      tenantId: "tenant-1",
      institutionId: "inst-1",
      evidenceKeyId: evKey.publicJwk.kid,
      verifierId,
      verifierOrganization,
      allowedStages: ["ENGINEERING_FOUNDATION"],
      notBefore,
      notAfter,
      governanceEnvelope: envelope,
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      reason: "Authorize evaluator regression key"
    });

    const evPrivateKeyPem = await exportPKCS8(evKey.privateKey);
    const verificationRunId = "run:eval-001";
    const artifactContents = Object.fromEntries(
      getPhase42StageArtifactInventory("ENGINEERING_FOUNDATION").map((artifactId) => [
        artifactId,
        Buffer.from(
          JSON.stringify({
            artifactId,
            stage: "ENGINEERING_FOUNDATION",
            tenantId: "tenant-1",
            institutionId: "inst-1",
            verificationRunId
          })
        )
      ])
    );

    const manifest = createPhase42ArtifactManifest({
      stage: "ENGINEERING_FOUNDATION",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      runId: verificationRunId,
      createdAt: "2026-12-14T23:59:58.000Z",
      artifacts: Object.entries(artifactContents).map(([artifactId, content]) => ({
        artifactId,
        mediaType: "application/json",
        content
      }))
    });

    const attestation = createPhase42EvidenceAttestation({
      stage: "ENGINEERING_FOUNDATION",
      tenantId: "tenant-1",
      institutionId: "inst-1",
      verificationRunId,
      artifactDigest: manifest.manifestDigest,
      issuedAt: "2026-12-15T00:00:00.000Z",
      expiresAt: "2026-12-16T00:00:00.000Z",
      verifierId,
      keyId: evKey.publicJwk.kid,
      privateKeyPem: evPrivateKeyPem
    });

    const evaluator = createPhase42InstitutionalAcceptanceEvaluator({
      authorizedScope: {
        tenantId: "tenant-1",
        institutionId: "inst-1"
      },
      authorizationRepository: authRepo,
      keyRepository: keyRepo,
      clock: () => Date.parse("2026-12-15T00:00:00.000Z")
    });

    const payload = {
      tenantId: "tenant-1",
      institutionId: "inst-1",
      stageArtifactBundles: {
        engineering: {
          manifest,
          artifactContents
        }
      },
      engineeringEvidenceRecord: attestation
    };

    const firstEval = await evaluator(payload);
    assert.equal(firstEval.evidenceLadder.engineeringVerified, true);

    await service.revokeEvidenceSigner({
      authenticatedIdentity: { verified: true, actor_ref: "actor:gov-steward" },
      tenantId: "tenant-1",
      authorizationRef: grant.authorization_ref,
      expectedAuthorityRevision: getRevision(db, "tenant-1"),
      reason: "Revoke before second evaluation"
    });

    const secondEval = await evaluator(payload);
    assert.equal(secondEval.evidenceLadder.engineeringVerified, false);
    assert.equal(secondEval.decision, "HOLD_PENDING_INDEPENDENT_EVIDENCE");
  } finally {
    db.close();
  }
});
