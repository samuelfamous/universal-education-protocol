import { createPublicKey } from "node:crypto";
import {
  computePublicJwkThumbprint,
  KEY_ROLES,
  KEY_STATUS
} from "../persistence/sqlite-key-lifecycle.mjs";
import { verifySignedArtifact } from "./cryptographic-trust-verifier.mjs";
import { PHASE42_EVIDENCE_STAGES } from "../../scripts/phase42-evidence-attestation.mjs";

function nonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export async function resolvePhase42InstitutionalEvidenceTrustStore({
  tenantId,
  institutionId,
  authorizationRepository,
  keyRepository,
  now = () => new Date()
} = {}) {
  if (
    !nonEmptyString(tenantId) ||
    !nonEmptyString(institutionId) ||
    !authorizationRepository ||
    typeof authorizationRepository.listAuthorizations !== "function" ||
    !keyRepository ||
    typeof keyRepository.getSigningKey !== "function" ||
    typeof now !== "function"
  ) {
    throw new TypeError("Tenant, institution, authorization repository, key repository, and clock are required");
  }

  const instant = now();
  const nowMs = instant instanceof Date ? instant.getTime() : Date.parse(instant);

  if (!Number.isFinite(nowMs)) {
    throw new TypeError("Trust-store clock returned an invalid time");
  }

  const authorizations = await authorizationRepository.listAuthorizations({
    tenantId,
    institutionId
  });

  if (!Array.isArray(authorizations)) { throw new Error("Institutional evidence authorization repository returned an invalid result"); }
    const allowedStageSet = new Set([...PHASE42_EVIDENCE_STAGES, "INSTITUTIONAL_JOURNEY"]);
    const keys = [];
  const seenKeyIds = new Set();

  for (const authorization of authorizations) {
    if (!authorization || typeof authorization !== "object") { throw new Error("Institutional evidence authorization repository returned a malformed record"); }
      if (authorization.status === "revoked") { continue; }
      if (authorization.status !== "active") { throw new Error(`Institutional evidence authorization has an unsupported status: ${authorization.authorization_ref}`); }

    if (
      authorization.tenant_id !== tenantId ||
      authorization.institution_id !== institutionId
    ) {
      throw new Error(
        `Institutional evidence authorization scope mismatch for ${authorization.authorization_ref}`
      );
    }

    const notBefore = Date.parse(authorization.not_before);
    const notAfter = Date.parse(authorization.not_after);

    if (
      !Number.isFinite(notBefore) ||
      !Number.isFinite(notAfter) ||
      notBefore >= notAfter
    ) {
      throw new Error(
        `Institutional evidence authorization has malformed validity dates: ${authorization.authorization_ref}`
      );
    }

    if (nowMs < notBefore || nowMs >= notAfter) {
      continue;
    }

    if (!Array.isArray(authorization.allowed_stages) || authorization.allowed_stages.length === 0 || new Set(authorization.allowed_stages).size !== authorization.allowed_stages.length || authorization.allowed_stages.some((st) => typeof st !== "string" || !allowedStageSet.has(st))) { throw new Error(`Institutional evidence authorization has invalid allowed stages: ${authorization.authorization_ref}`); }
      const evidenceKey = await keyRepository.getSigningKey(
      authorization.evidence_key_id
    );

    if (!evidenceKey) {
      throw new Error(
        `Authorized evidence signing key is missing: ${authorization.evidence_key_id}`
      );
    }

    const keyNotBefore = Date.parse(evidenceKey.valid_from);
    const keyNotAfter = Date.parse(evidenceKey.valid_until);

    if (
      evidenceKey.key_id !== authorization.evidence_key_id ||
        evidenceKey.tenant_id !== tenantId ||
      evidenceKey.scope_type !== "institution" ||
      evidenceKey.institution_id !== institutionId ||
      evidenceKey.algorithm !== "EdDSA" ||
      evidenceKey.status !== KEY_STATUS.ACTIVE ||
      evidenceKey.compromise_revoked === true ||
      !Number.isFinite(keyNotBefore) ||
      !Number.isFinite(keyNotAfter) ||
      keyNotBefore >= keyNotAfter ||
      keyNotBefore > nowMs ||
      keyNotAfter <= nowMs
    ) {
      throw new Error(
        `Authorized evidence signing key is inactive, compromised, expired, or incorrectly scoped: ${authorization.evidence_key_id}`
      );
    }
      const publicJwk = evidenceKey.public_jwk;

      if (
        !publicJwk ||
        publicJwk.kty !== "OKP" ||
        publicJwk.crv !== "Ed25519" ||
        Object.hasOwn(publicJwk, "d")
      ) {
        throw new Error(
          "Only public-only Ed25519 evidence signing keys are supported"
        );
      }

      if (
        computePublicJwkThumbprint(publicJwk) !==
        authorization.evidence_key_thumbprint
      ) {
        throw new Error(
          `Evidence key thumbprint mismatch for ${authorization.evidence_key_id}`
        );
      }

    if (seenKeyIds.has(evidenceKey.key_id)) {
      throw new Error(
        `Ambiguous duplicate evidence authorization for key ${evidenceKey.key_id}`
      );
    }

    const governanceKey = await keyRepository.getSigningKey(
      authorization.governance_key_id
    );

    if (
      !governanceKey ||
      governanceKey.key_role !== KEY_ROLES.POLICY_APPROVAL ||
      governanceKey.tenant_id !== tenantId ||
      governanceKey.authority_ref !== authorization.authority_ref
    ) {
      throw new Error(
        `Governance authorization key is missing or invalid: ${authorization.governance_key_id}`
      );
    }

    const signatureResult = await verifySignedArtifact({
      envelope: authorization.authorization_envelope,
      expectedRole: KEY_ROLES.POLICY_APPROVAL,
      expectedScope: {
        tenantId,
        scopeType: "institution",
        institutionId
      },
      expectedAuthorityRef: authorization.authority_ref,
      keyRepository,
      now: () => new Date(nowMs),
      historicalVerification: false
    });

    if (!signatureResult?.verified) {
      throw new Error(
        `Persisted evidence authorization signature is invalid: ${signatureResult?.reason ?? "verification_failed"}`
      );
    }

    if (
      typeof authorization.verifier_organization !== "string" ||
      authorization.verifier_organization.trim().length === 0
    ) {
      throw new Error(
        `Institutional evidence authorization lacks a governed verifier organization: ${authorization.authorization_ref}`
      );
    }

    const expectedPayload = {
      purpose: "institutional_evidence_signer_authorization",
      tenant_id: tenantId,
      institution_id: institutionId,
      evidence_key_id: authorization.evidence_key_id,
      evidence_key_thumbprint: authorization.evidence_key_thumbprint,
      verifier_id: authorization.verifier_id,
      verifier_organization: authorization.verifier_organization,
      allowed_stages: authorization.allowed_stages,
      not_before: authorization.not_before,
      not_after: authorization.not_after
    };

    const payload = authorization.authorization_envelope.payload;

    if (
      !payload ||
      Object.keys(expectedPayload).length !== Object.keys(payload).length ||
      Object.keys(expectedPayload).some(
        (field) =>
          JSON.stringify(payload[field]) !==
          JSON.stringify(expectedPayload[field])
      )
    ) {
      throw new Error("Persisted evidence authorization payload has been altered");
    }

    let publicKeyPem;

    try {
      publicKeyPem = createPublicKey({
        key: evidenceKey.public_jwk,
        format: "jwk"
      }).export({
        format: "pem",
        type: "spki"
      }).toString();
    } catch {
      throw new Error("Unable to convert authorized Ed25519 public key to PEM");
    }

    seenKeyIds.add(evidenceKey.key_id);

    keys.push({
      keyId: evidenceKey.key_id,
      verifierId: authorization.verifier_id,
      organization: authorization.verifier_organization,
      publicKeyPem,
      allowedStages: [...authorization.allowed_stages],
      scopes: [{
        tenantId,
        institutionId
      }],
      notBefore: authorization.not_before,
      notAfter: authorization.not_after
    });
  }

  return Object.freeze({
    keys: Object.freeze(keys.map((key) => Object.freeze({
      ...key,
      allowedStages: Object.freeze(key.allowedStages),
      scopes: Object.freeze(key.scopes.map((scope) => Object.freeze(scope)))
    })))
  });
}
