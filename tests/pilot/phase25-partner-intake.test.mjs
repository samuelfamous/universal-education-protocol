import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePartnerIntakeBundle } from "../../scripts/phase25-partner-intake.mjs";

describe("Phase 25 partner onboarding & evidence intake CLI", () => {
  it("generates a validated onboarding kit, canonical SIS sample payload, and signoff template", async () => {
    const tempOut = mkdtempSync(join(tmpdir(), "uep-partner-intake-"));
    try {
      const result = await generatePartnerIntakeBundle({
        nonInteractive: true,
        institutionId: "inst-harbor-cc",
        tenantId: "tenant-harbor-cc",
        legalName: "Harbor Community College",
        oidcIssuer: "https://idp.harborcc.edu",
        adminSubject: "registrar-harbor-01",
        sisEndpointUrl: "https://sis.harborcc.edu/api/uep/v1/records",
        sisSystemId: "harbor-banner-sis",
        outDir: tempOut,
        generatedAt: "2026-12-11T20:00:00.000Z",
      });

      assert.equal(result.status, "GENERATED");
      assert.equal(result.institutionId, "inst-harbor-cc");
      assert.match(result.canonicalDigest, /^[a-f0-9]{64}$/);

      const sampleFile = JSON.parse(readFileSync(result.files.samplePayloadPath, "utf8"));
      assert.equal(sampleFile.payload.contractVersion, "uep.sis.educational-record.v1");
      assert.equal(sampleFile.expectedCanonicalDigest, result.canonicalDigest);

      const signoffFile = JSON.parse(readFileSync(result.files.signoffTemplatePath, "utf8"));
      assert.equal(signoffFile.currentEvaluation.status, "PENDING_INDEPENDENT_EVIDENCE");

      const checklist = readFileSync(result.files.checklistPath, "utf8");
      assert.ok(checklist.includes("Harbor Community College"));
      assert.ok(checklist.includes("https://idp.harborcc.edu"));
    } finally {
      rmSync(tempOut, { recursive: true, force: true });
    }
  });

  it("rejects non-HTTPS OIDC issuer URLs", async () => {
    const tempOut = mkdtempSync(join(tmpdir(), "uep-partner-intake-err-"));
    try {
      await assert.rejects(
        () =>
          generatePartnerIntakeBundle({
            nonInteractive: true,
            oidcIssuer: "http://insecure.example.edu",
            outDir: tempOut,
          }),
        /must start with https:\/\//
      );
    } finally {
      rmSync(tempOut, { recursive: true, force: true });
    }
  });
});
