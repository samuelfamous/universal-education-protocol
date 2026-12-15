import test from "node:test";
import assert from "node:assert/strict";
import { createWave1SchoolOperationsSlice, CONTENT_DISTRIBUTION_SCOPE } from "../../src/domain/index.mjs";

// Item 78: recording a content licence decides whether material may be used
// and shared, and by whom. Stage 8.4 says AI and automated actors cannot
// independently make institutional decisions that need human authority.
// OM-D12 had no human-authority check (item 75's Part IV signals).

function buildSlice() {
  const sharedServices = {
    authorization: {
      async authorizeOperation({ action }) {
        return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` };
      },
    },
  };
  return createWave1SchoolOperationsSlice({ sharedServices, offlineBridge: { async captureOfflineCommand() { return { authoritative_acceptance: false }; } } });
}

const staff = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:librarian" };
const bundle = { bundle_id: "b1", subject_code: "SCI-101", title: "Cells", content_digest: "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08", size_bytes: 4 };
const license = {
  license_id: "CC-BY-4.0",
  rights_holder: "Open Science Collective",
  attribution_text: "Cells by Open Science Collective, CC BY 4.0",
  source_ref: "https://example.org/cells",
  distribution_scope: CONTENT_DISTRIBUTION_SCOPE.TENANT,
};

for (const [label, actor] of [
  ["an AI model by reference", { actor_ref: "ai:content-assistant" }],
  ["an AI model by declared type", { actor_ref: "staff:helper", actor_type: "AI_MODEL" }],
  ["a system process", { actor_ref: "system:importer" }],
  ["an extension", { actor_ref: "extension:oer-sync" }],
]) {
  test(`${label} cannot record a content licence, and no licence is stored`, async () => {
    const slice = buildSlice();
    await slice.registerContentBundle({ context: staff, bundle });
    await assert.rejects(
      slice.recordContentLicense({ context: { ...staff, ...actor }, bundleId: "b1", license }),
      /HUMAN_AUTHORITY_REQUIRED/
    );
    const stored = await slice.getContentBundle({ context: staff, bundleId: "b1" });
    assert.equal(stored.license_status, "UNLICENSED");
  });
}

test("an accountable person can record the licence", async () => {
  const slice = buildSlice();
  await slice.registerContentBundle({ context: staff, bundle });
  const recorded = await slice.recordContentLicense({ context: staff, bundleId: "b1", license });
  assert.equal(recorded.revision, 1);
  assert.equal(recorded.recorded_by, "staff:librarian");
});
