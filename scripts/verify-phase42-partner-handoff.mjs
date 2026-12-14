import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function sha256Hex(content) {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

export function verifyPhase42PartnerHandoffPacket(packetDir) {
  const file01 = path.join(packetDir, "01-institutional-onboarding-manifest.json");
  const file02 = path.join(packetDir, "02-canonical-sis-sample-payload.json");
  const file03 = path.join(packetDir, "03-phase42-pilot-deployment-checklist.md");
  const file04 = path.join(packetDir, "04-external-institutional-signoff-attestation.json");

  for (const f of [file01, file02, file03, file04]) {
    if (!fs.existsSync(f)) {
      return Object.freeze({
        valid: false,
        promoted: false,
        decision: "HOLD_MISSING_ARTIFACT",
        reasons: Object.freeze([`missing_file:${path.basename(f)}`]),
      });
    }
  }

  const raw01 = fs.readFileSync(file01, "utf8");
  const raw02 = fs.readFileSync(file02, "utf8");
  const raw03 = fs.readFileSync(file03, "utf8");
  const raw04 = fs.readFileSync(file04, "utf8");

  const manifest = JSON.parse(raw01);
  const attestation = JSON.parse(raw04);
  const expectedDigest = sha256Hex(raw01 + raw02 + raw03);
  const reasons = [];

  if (attestation.evidenceBundleDigest !== expectedDigest) reasons.push("evidence_bundle_digest_mismatch");
  if (
    attestation.tenantId !== manifest.institution?.tenantId ||
    attestation.institutionId !== manifest.institution?.institutionId ||
    attestation.institutionDomain !== manifest.institution?.institutionDomain
  ) {
    reasons.push("manifest_and_attestation_identity_mismatch");
  }
  if (attestation.selfApproved === true || attestation.internalAuthorSignoff === true) {
    reasons.push("internal_self_approval_prohibited");
  }
  if (attestation.status !== "ATTESTED_EXTERNAL_INSTITUTION") {
    reasons.push("pending_external_institutional_attestation");
  }
  if (typeof attestation.authorizedOfficerId !== "string" || !attestation.authorizedOfficerId.trim()) {
    reasons.push("missing_authorized_officer_id");
  }
  if (typeof attestation.attestedAt !== "string" || !attestation.attestedAt.trim()) {
    reasons.push("missing_attested_timestamp");
  }

  const receipts = attestation.wave42VerificationReceipts ?? {};
  if (receipts.wave42_1_cleanConfigVerified !== true) reasons.push("wave42_1_receipt_unverified");
  if (receipts.wave42_2_sqliteRehearsalVerified !== true) reasons.push("wave42_2_receipt_unverified");
  if (!receipts.wave42_3_realDeviceAttestationDigest) reasons.push("wave42_3_real_device_digest_missing");
  if (!receipts.wave42_4_externalOidcIssuerVerified) reasons.push("wave42_4_external_oidc_receipt_missing");
  if (receipts.wave42_5_restoreDrillVerified !== true) reasons.push("wave42_5_restore_drill_unverified");

  const promoted = reasons.length === 0;
  return Object.freeze({
    valid: attestation.evidenceBundleDigest === expectedDigest,
    promoted,
    decision: promoted ? "GO_INDEPENDENT_PILOT" : "HOLD_PENDING_EXTERNAL_EVIDENCE",
    evidenceBundleDigest: expectedDigest,
    reasons: Object.freeze(reasons),
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dirFlagIdx = process.argv.indexOf("--dir");
  const packetDir = dirFlagIdx !== -1 ? process.argv[dirFlagIdx + 1] : "artifacts/phase42-partner-handoff";
  const result = verifyPhase42PartnerHandoffPacket(packetDir);
  console.log(JSON.stringify(result, null, 2));
  if (!result.promoted && process.argv.includes("--require-promoted")) {
    process.exit(1);
  }
}