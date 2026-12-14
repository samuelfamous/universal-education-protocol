
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const script = "scripts/verify-phase42-acceptance.mjs";

test("incomplete Phase 42 acceptance exits nonzero", () => {
  const result = spawnSync(process.execPath, [script], {
    encoding: "utf8",
  });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /HOLD_PENDING_INDEPENDENT_EVIDENCE/);
});

test("invalid acceptance input exits nonzero", () => {
  const dir = fs.mkdtempSync(
    path.join(os.tmpdir(), "phase42-acceptance-cli-"),
  );

  try {
    const inputPath = path.join(dir, "invalid.json");
    fs.writeFileSync(inputPath, "{invalid-json");

    const result = spawnSync(
      process.execPath,
      [script, "--input", inputPath],
      { encoding: "utf8" },
    );

    assert.equal(result.status, 1);
    assert.match(result.stderr, /FAIL/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
