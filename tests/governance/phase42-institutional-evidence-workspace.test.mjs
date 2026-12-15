import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  generatePhase42InstitutionalEvidenceWorkspace,
  PHASE42_WORKSPACE_STAGE_INVENTORY,
  PHASE42_WORKSPACE_CROSS_CUTTING_ARTIFACTS,
} from "../../scripts/phase42-institutional-evidence-workspace.mjs";

function withTempDirectory(operation) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "phase42-workspace-test-"));
  try {
    operation(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function createWorkspace(root, overrides = {}) {
  return generatePhase42InstitutionalEvidenceWorkspace({
    tenantId: "tenant-university-001",
    institutionId: "institution-university-001",
    institutionName: "Example State University",
    outputDirectory: path.join(root, "submission"),
    nowMs: Date.parse("2026-12-14T12:00:00.000Z"),
    ...overrides,
  });
}

test("generates a scoped institutional evidence workspace without claiming acceptance", () => {
  withTempDirectory((root) => {
    const result = createWorkspace(root);
    assert.equal(result.status, "GENERATED");
    assert.equal(result.classification, "TEMPLATE_ONLY_NOT_EXECUTED_EVIDENCE");
    assert.equal(result.acceptanceEligible, false);
    assert.equal(result.independentAcceptanceStatus, "PENDING_INDEPENDENT_EVIDENCE");

    const request = JSON.parse(fs.readFileSync(path.join(result.outputDirectory, "request.json"), "utf8"));
    const submission = JSON.parse(fs.readFileSync(path.join(result.outputDirectory, "submission-template.json"), "utf8"));
    const manifest = JSON.parse(fs.readFileSync(path.join(result.outputDirectory, "workspace-manifest.json"), "utf8"));

    assert.equal(request.tenantId, "tenant-university-001");
    assert.equal(request.institutionId, "institution-university-001");
    assert.equal(request.acceptanceEligible, false);
    assert.equal(submission.decision.independentlyAccepted, false);
    assert.equal(submission.decision.decision, "HOLD_PENDING_INDEPENDENT_EVIDENCE");
    assert.equal(manifest.acceptanceEligible, false);
    assert.equal(manifest.artifacts.length, 4);
    assert.equal(request.requiredStages.length, 4);
    assert.equal(request.crossCuttingArtifacts[0], PHASE42_WORKSPACE_CROSS_CUTTING_ARTIFACTS[0]);
    assert.equal(
      request.requiredStages.reduce((count, stage) => count + stage.requiredArtifacts.length, 0),
      PHASE42_WORKSPACE_STAGE_INVENTORY.reduce((count, stage) => count + stage.requiredArtifacts.length, 0),
    );
  });
});

test("creates stage directories and an explicit evidence checklist", () => {
  withTempDirectory((root) => {
    const result = createWorkspace(root);
    for (const stage of PHASE42_WORKSPACE_STAGE_INVENTORY) {
      assert.equal(fs.statSync(path.join(result.outputDirectory, stage.key)).isDirectory(), true);
    }
    const checklist = fs.readFileSync(path.join(result.outputDirectory, "evidence-checklist.md"), "utf8");
    assert.match(checklist, /15 canonical domains/);
    assert.match(checklist, /12 capability areas/);
    assert.match(checklist, /at least 7 cross-domain workflows/);
    assert.match(checklist, /not evidence/);
    assert.match(checklist, /must not self-approve/);
  });
});

test("refuses to overwrite an existing output directory", () => {
  withTempDirectory((root) => {
    const outputDirectory = path.join(root, "submission");
    createWorkspace(root);
    assert.throws(
      () => createWorkspace(root),
      /output_directory_already_exists_refusing_overwrite/,
    );
    assert.equal(fs.existsSync(path.join(outputDirectory, "request.json")), true);
  });
});

test("rejects missing or unsafe tenant and institution identity", () => {
  withTempDirectory((root) => {
    assert.throws(() => createWorkspace(root, { tenantId: " " }), /invalid_tenant_id/);
    assert.throws(() => createWorkspace(root, { institutionId: "../other" }), /invalid_institution_id/);
    assert.throws(() => createWorkspace(root, { institutionName: "Bad\nName" }), /invalid_institution_name/);
  });
});

test("rejects invalid validity windows and generation clocks", () => {
  withTempDirectory((root) => {
    assert.throws(() => createWorkspace(root, { validityHours: 1 }), /validity_hours_must_be_between_24_and_168/);
    assert.throws(() => createWorkspace(root, { validityHours: 169 }), /validity_hours_must_be_between_24_and_168/);
    assert.throws(() => createWorkspace(root, { nowMs: Number.NaN }), /invalid_generation_time/);
  });
});

test("creates private files and a private workspace directory on POSIX systems", () => {
  if (process.platform === "win32") return;
  withTempDirectory((root) => {
    const result = createWorkspace(root);
    assert.equal(fs.statSync(result.outputDirectory).mode & 0o777, 0o700);
    assert.equal(fs.statSync(path.join(result.outputDirectory, "request.json")).mode & 0o777, 0o600);
  });
});
