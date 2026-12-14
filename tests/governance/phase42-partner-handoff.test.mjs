import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { generatePhase42PartnerHandoffPacket } from "../../scripts/generate-phase42-partner-handoff.mjs";
import { verifyPhase42PartnerHandoffPacket } from "../../scripts/verify-phase42-partner-handoff.mjs";

test("Partner handoff generator blocks placeholder/HTTP issuers and holds unattested bundles fail-closed", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-handoff-"));
  try {
    assert.throws(() =>
      generatePhase42PartnerHandoffPacket({
        outDir: path.join(tmpDir, "bad-http"),
        tenantId: "t-1",
        institutionId: "i-1",
        institutionName: "Test Univ",
        institutionDomain: "partner-univ.edu",
        oidcIssuerUrl: "http://sso.partner-univ.edu",
      })
    );

    assert.throws(() =>
      generatePhase42PartnerHandoffPacket({
        outDir: path.join(tmpDir, "bad-example"),
        tenantId: "t-1",
        institutionId: "i-1",
        institutionName: "Test Univ",
        institutionDomain: "example.com",
        oidcIssuerUrl: "https://sso.example.com",
      })
    );

    const packetDir = path.join(tmpDir, "valid-intake");
    const generated = generatePhase42PartnerHandoffPacket({
      outDir: packetDir,
      tenantId: "tenant-univ-01",
      institutionId: "inst-univ-01",
      institutionName: "Partner State University",
      institutionDomain: "partner-state.edu",
      oidcIssuerUrl: "https://sso.partner-state.edu",
    });

    assert.equal(generated.files.length, 4);

    // Unattested packet must hold fail-closed
    const initialVerify = verifyPhase42PartnerHandoffPacket(packetDir);
    assert.equal(initialVerify.valid, true);
    assert.equal(initialVerify.promoted, false);
    assert.equal(initialVerify.decision, "HOLD_PENDING_EXTERNAL_EVIDENCE");

    // Self-approval attempt must be rejected
    const attPath = path.join(packetDir, "04-external-institutional-signoff-attestation.json");
    const att = JSON.parse(fs.readFileSync(attPath, "utf8"));
    att.status = "ATTESTED_EXTERNAL_INSTITUTION";
    att.selfApproved = true;
    att.authorizedOfficerId = "internal-engineer";
    att.authorizedOfficerRole = "Developer";
    att.attestedAt = "2026-12-14T02:00:00.000Z";
    att.wave42VerificationReceipts = {
      wave42_1_cleanConfigVerified: true,
      wave42_2_sqliteRehearsalVerified: true,
      wave42_3_realDeviceAttestationDigest: "a".repeat(64),
      wave42_4_externalOidcIssuerVerified: "https://sso.partner-state.edu",
      wave42_5_restoreDrillVerified: true,
    };
    fs.writeFileSync(attPath, JSON.stringify(att, null, 2) + "\n", "utf8");

    const selfApprovedVerify = verifyPhase42PartnerHandoffPacket(packetDir);
    assert.equal(selfApprovedVerify.promoted, false);
    assert.ok(selfApprovedVerify.reasons.includes("internal_self_approval_prohibited"));

    // Genuine external officer attestation promotes to GO_INDEPENDENT_PILOT
    att.selfApproved = false;
    att.authorizedOfficerId = "provost-office-01";
    att.authorizedOfficerRole = "University Registrar & Compliance Officer";
    fs.writeFileSync(attPath, JSON.stringify(att, null, 2) + "\n", "utf8");

    const promotedVerify = verifyPhase42PartnerHandoffPacket(packetDir);
    assert.equal(promotedVerify.promoted, true);
    assert.equal(promotedVerify.decision, "GO_INDEPENDENT_PILOT");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
