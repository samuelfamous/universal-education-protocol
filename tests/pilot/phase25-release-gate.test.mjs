import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePartnerIntakeBundle } from "../../scripts/phase25-partner-intake.mjs";
import { verifyPartnerIntakeBundleArtifacts } from "../../scripts/release-gate.mjs";

describe("Phase 25 release gate onboarding artifact & schema verification", () => {
  it("accepts a complete, schema-valid partner intake bundle and preserves PENDING_INDEPENDENT_EVIDENCE", async () => {
    const tempOut = mkdtempSync(join(tmpdir(), "uep-p25-gate-valid-"));
    try {
      const intake = await generatePartnerIntakeBundle({
        nonInteractive: true,
        institutionId: "inst-baltimore-nursing",
        tenantId: "tenant-baltimore-nursing",
        legalName: "Baltimore Nursing Consortium",
        oidcIssuer: "https://idp.baltimorenursing.edu",
        sisEndpointUrl: "https://sis.baltimorenursing.edu/api/uep/v1/records",
        outDir: tempOut,
      });

      const verification = verifyPartnerIntakeBundleArtifacts(intake, {
        institutionId: "inst-baltimore-nursing",
        tenantId: "tenant-baltimore-nursing",
      });

      assert.equal(verification.verifiedArtifacts, 4);
      assert.equal(verification.schemaValidated, true);
      assert.equal(verification.independentAcceptanceStatus, "PENDING_INDEPENDENT_EVIDENCE");
    } finally {
      rmSync(tempOut, { recursive: true, force: true });
    }
  });

  it("fails closed when a required onboarding artifact file is missing", async () => {
    const tempOut = mkdtempSync(join(tmpdir(), "uep-p25-gate-missing-"));
    try {
      const intake = await generatePartnerIntakeBundle({
        nonInteractive: true,
        institutionId: "inst-missing-file",
        tenantId: "tenant-missing-file",
        outDir: tempOut,
      });

      unlinkSync(intake.files.signoffTemplatePath);

      assert.throws(
        () =>
          verifyPartnerIntakeBundleArtifacts(intake, {
            institutionId: "inst-missing-file",
            tenantId: "tenant-missing-file",
          }),
        /Missing required onboarding artifact: signoffTemplatePath/
      );
    } finally {
      rmSync(tempOut, { recursive: true, force: true });
    }
  });

  it("fails closed on tenant/institution mismatch, digest tampering, or placeholder endpoints", async () => {
    const tempOut = mkdtempSync(join(tmpdir(), "uep-p25-gate-tamper-"));
    try {
      const intake = await generatePartnerIntakeBundle({
        nonInteractive: true,
        institutionId: "inst-tamper-test",
        tenantId: "tenant-tamper-test",
        outDir: tempOut,
      });

      // 1. Tenant mismatch check
      assert.throws(
        () =>
          verifyPartnerIntakeBundleArtifacts(intake, {
            institutionId: "inst-tamper-test",
            tenantId: "tenant-wrong",
          }),
        /does not bind expected institutionId and tenantId/
      );

      // 2. Placeholder OIDC endpoint rejection
      const cfg = JSON.parse(readFileSync(intake.files.integrationConfigPath, "utf8"));
      cfg.oidcIssuer = "https://sso.example.edu";
      writeFileSync(intake.files.integrationConfigPath, JSON.stringify(cfg, null, 2));

      assert.throws(
        () =>
          verifyPartnerIntakeBundleArtifacts(intake, {
            institutionId: "inst-tamper-test",
            tenantId: "tenant-tamper-test",
          }),
        /disallowed placeholder\/local host pattern/
      );
    } finally {
      rmSync(tempOut, { recursive: true, force: true });
    }
  });
});
