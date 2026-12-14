
import test from "node:test";
import assert from "node:assert/strict";

import {
  createPhase42ArtifactManifest,
  verifyPhase42ArtifactManifest,
} from "../../scripts/phase42-artifact-manifest.mjs";

const scope = {
  stage: "ENGINEERING_FOUNDATION",
  tenantId: "tenant-test",
  institutionId: "institution-test",
  runId: "phase42-run-001",
};

const createdAt = "2026-12-14T12:00:00.000Z";

const expectedArtifactIds = [
  "architecture-report",
  "test-report",
];

function createFixture() {
  const artifactContents = {
    "architecture-report": Buffer.from("architecture evidence", "utf8"),
    "test-report": Buffer.from("verified test evidence", "utf8"),
  };

  const manifest = createPhase42ArtifactManifest({
    ...scope,
    createdAt,
    artifacts: [
      {
        artifactId: "test-report",
        mediaType: "text/plain",
        content: artifactContents["test-report"],
      },
      {
        artifactId: "architecture-report",
        mediaType: "text/plain",
        content: artifactContents["architecture-report"],
      },
    ],
  });

  return { manifest, artifactContents };
}

test("creates a deterministic manifest from actual artifact bytes", () => {
  const first = createFixture();
  const second = createFixture();

  assert.equal(first.manifest.manifestDigest, second.manifest.manifestDigest);
  assert.equal(first.manifest.artifactCount, 2);
  assert.deepEqual(
    first.manifest.artifacts.map((item) => item.artifactId),
    ["architecture-report", "test-report"]
  );
});

test("verifies artifact bytes and manifest integrity", () => {
  const { manifest, artifactContents } = createFixture();

  const result = verifyPhase42ArtifactManifest({
    manifest,
    artifactContents,
    expectedScope: scope,
    expectedArtifactIds,
  });

  assert.equal(result.valid, true);
  assert.deepEqual(result.reasons, []);
});

test("rejects an artifact modified after manifest creation", () => {
  const { manifest, artifactContents } = createFixture();

  artifactContents["test-report"] = Buffer.from(
    "modified test evidence",
    "utf8"
  );

  const result = verifyPhase42ArtifactManifest({
    manifest,
    artifactContents,
    expectedScope: scope,
    expectedArtifactIds,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.includes(
      "manifest_artifact_digest_mismatch:test-report"
    )
  );
});

test("rejects an artifact removed after manifest creation", () => {
  const { manifest, artifactContents } = createFixture();
  delete artifactContents["architecture-report"];

  const result = verifyPhase42ArtifactManifest({
    manifest,
    artifactContents,
    expectedScope: scope,
    expectedArtifactIds,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.includes(
      "manifest_artifact_content_unavailable:architecture-report"
    )
  );
});

test("rejects a manifest used for another institution", () => {
  const { manifest, artifactContents } = createFixture();

  const result = verifyPhase42ArtifactManifest({
    manifest,
    artifactContents,
    expectedScope: {
      ...scope,
      institutionId: "another-institution",
    },
    expectedArtifactIds,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.includes("manifest_institutionId_scope_mismatch")
  );
});

test("rejects a modified manifest digest", () => {
  const { manifest, artifactContents } = createFixture();

  const modifiedManifest = {
    ...manifest,
    manifestDigest: "0".repeat(64),
  };

  const result = verifyPhase42ArtifactManifest({
    manifest: modifiedManifest,
    artifactContents,
    expectedScope: scope,
    expectedArtifactIds,
  });

  assert.equal(result.valid, false);
  assert.ok(result.reasons.includes("manifest_digest_mismatch"));
});

test("rejects duplicate artifact identifiers", () => {
  assert.throws(
    () =>
      createPhase42ArtifactManifest({
        ...scope,
        createdAt,
        artifacts: [
          {
            artifactId: "duplicate",
            mediaType: "text/plain",
            content: Buffer.from("first"),
          },
          {
            artifactId: "duplicate",
            mediaType: "text/plain",
            content: Buffer.from("second"),
          },
        ],
      }),
    /manifest_artifact_id_duplicate/
  );
});

test("rejects missing verification identity and invalid timestamps", () => {
  assert.throws(
    () =>
      createPhase42ArtifactManifest({
        ...scope,
        tenantId: "",
        createdAt: "2026-02-30T12:00:00.000Z",
        artifacts: [
          {
            artifactId: "report",
            mediaType: "text/plain",
            content: Buffer.from("evidence"),
          },
        ],
      }),
    /manifest_tenant_id_missing/
  );
});

test("rejects a manifest that omits a verifier-required artifact", () => {
  const { manifest, artifactContents } = createFixture();

  const result = verifyPhase42ArtifactManifest({
    manifest,
    artifactContents,
    expectedScope: scope,
    expectedArtifactIds: [
      "architecture-report",
      "test-report",
      "operational-signoff",
    ],
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.includes(
      "manifest_required_artifact_inventory_mismatch"
    )
  );
});

test("rejects unexpected artifact content supplied alongside a manifest", () => {
  const { manifest, artifactContents } = createFixture();

  const result = verifyPhase42ArtifactManifest({
    manifest,
    artifactContents: {
      ...artifactContents,
      "unapproved-extra": Buffer.from("unexpected evidence"),
    },
    expectedScope: scope,
    expectedArtifactIds,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.includes(
      "manifest_supplied_artifact_inventory_mismatch"
    )
  );
});

test("rejects verification without independently supplied scope", () => {
  const { manifest, artifactContents } = createFixture();

  const result = verifyPhase42ArtifactManifest({
    manifest,
    artifactContents,
    expectedArtifactIds,
  });

  assert.equal(result.valid, false);
  assert.ok(
    result.reasons.includes("manifest_expected_scope_missing")
  );
});
