import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createWave1SchoolOperationsSlice, CONTENT_DISTRIBUTION_SCOPE } from "../../src/domain/index.mjs";

// Stage 7.9 (item 27): content integrity, licensing, attribution, versioning
// and distribution restrictions.

function buildSlice({ deny = new Set(), dbPath = ":memory:" } = {}) {
  const sharedServices = {
    authorization: {
      async authorizeOperation({ action }) {
        if (deny.has(action)) return { permitted: false, decision: "DENY", reason: `denied:${action}` };
        return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` };
      },
    },
  };
  return createWave1SchoolOperationsSlice({ dbPath, sharedServices, offlineBridge: { async captureOfflineCommand() { return { authoritative_acceptance: false }; } } });
}

const ctx = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:librarian" };
const D1 = "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
const D2 = "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
const bundle = { bundle_id: "b1", subject_code: "SCI-101", title: "Cells", content_digest: D1, size_bytes: 4 };
const license = {
  license_id: "CC-BY-4.0",
  rights_holder: "Open Science Collective",
  attribution_text: "Cells by Open Science Collective, CC BY 4.0",
  source_ref: "https://example.org/cells",
  distribution_scope: CONTENT_DISTRIBUTION_SCOPE.TENANT,
};
const check = (slice, recipientTenantId = "t1", recipientInstitutionId = "i2", asOf = null) =>
  slice.checkContentDistribution({ context: ctx, bundleId: "b1", recipientTenantId, recipientInstitutionId, asOf });

test("a bundle needs a real SHA-256 digest and its real size; no size is assumed", async () => {
  const slice = buildSlice();
  await assert.rejects(slice.registerContentBundle({ context: ctx, bundle: { ...bundle, content_digest: "sha256:abc" } }), /INVALID_FIELD: bundle.content_digest/);
  await assert.rejects(slice.registerContentBundle({ context: ctx, bundle: { ...bundle, content_digest: D1.toUpperCase() } }), /INVALID_FIELD: bundle.content_digest/);
  const { size_bytes, ...noSize } = bundle;
  await assert.rejects(slice.registerContentBundle({ context: ctx, bundle: noSize }), /INVALID_FIELD: bundle.size_bytes/);
  await assert.rejects(slice.registerContentBundle({ context: ctx, bundle: { ...bundle, size_bytes: "4" } }), /INVALID_FIELD: bundle.size_bytes/);
  const ok = await slice.registerContentBundle({ context: ctx, bundle });
  assert.equal(ok.size_bytes, 4);
  assert.equal(ok.license_status, "UNLICENSED");
});

test("unlicensed content cannot be distributed; a licence carries attribution and provenance", async () => {
  const slice = buildSlice();
  await slice.registerContentBundle({ context: ctx, bundle });
  const before = await check(slice);
  assert.equal(before.distribution_permitted, false);
  assert.deepEqual([...before.refusal_reasons], ["LICENSE_REQUIRED"]);

  await assert.rejects(slice.recordContentLicense({ context: ctx, bundleId: "b1", license: { ...license, attribution_text: "" } }), /INVALID_FIELD/);
  await assert.rejects(slice.recordContentLicense({ context: ctx, bundleId: "b1", license: { ...license, distribution_scope: "WORLDWIDE" } }), /INVALID_FIELD/);
  await assert.rejects(slice.recordContentLicense({ context: ctx, bundleId: "nope", license }), /CONTENT_BUNDLE_NOT_FOUND/);
  await assert.rejects(slice.recordContentLicense({ context: ctx, bundleId: "b1", license, mode: "OFFLINE" }), /OFFLINE_LICENSE_CHANGE_FORBIDDEN/);
  const recorded = await slice.recordContentLicense({ context: ctx, bundleId: "b1", license });
  assert.equal(recorded.revision, 1);

  const after = await check(slice);
  assert.equal(after.distribution_permitted, true);
  assert.equal(after.attribution_text, license.attribution_text);
  const read = await slice.getContentBundle({ context: ctx, bundleId: "b1" });
  assert.equal(read.license_status, "LICENSED");
  assert.equal(read.license.source_ref, license.source_ref);
});

test("distribution follows the licensed scope and expiry", async () => {
  const slice = buildSlice();
  await slice.registerContentBundle({ context: ctx, bundle });
  await slice.recordContentLicense({ context: ctx, bundleId: "b1", license: { ...license, distribution_scope: "INSTITUTION_ONLY", valid_until: "2030-01-01T00:00:00Z" } });
  assert.equal((await check(slice, "t1", "i1")).distribution_permitted, true);
  assert.deepEqual([...(await check(slice, "t1", "i2")).refusal_reasons], ["OUTSIDE_LICENSED_SCOPE"]);
  assert.deepEqual([...(await check(slice, "t1", "i1", "2030-01-01T00:00:00Z")).refusal_reasons], ["LICENSE_EXPIRED"]);

  await assert.rejects(
    slice.recordContentLicense({ context: ctx, bundleId: "b1", license: { ...license, distribution_scope: "OPEN" } }),
    /CONTENT_LICENSE_REVISION_CONFLICT/
  );
  await assert.rejects(
    slice.recordContentLicense({ context: ctx, bundleId: "b1", license: { ...license, distribution_scope: "OPEN", expected_revision: 1 } }),
    /INVALID_FIELD: license.change_reason/
  );
  await slice.recordContentLicense({ context: ctx, bundleId: "b1", license: { ...license, distribution_scope: "TENANT", expected_revision: 1, change_reason: "District-wide licence agreed." } });
  assert.equal((await check(slice, "t1", "i2")).distribution_permitted, true);
  assert.deepEqual([...(await check(slice, "t2", "x")).refusal_reasons], ["OUTSIDE_LICENSED_SCOPE"]);
});

test("a new version replaces only the current version of the same subject, and old versions stop distributing", async () => {
  const slice = buildSlice();
  await slice.registerContentBundle({ context: ctx, bundle });
  await slice.recordContentLicense({ context: ctx, bundleId: "b1", license });
  await assert.rejects(
    slice.registerContentBundle({ context: ctx, bundle: { ...bundle, bundle_id: "b2", subject_code: "MTH-101", content_digest: D2, size_bytes: 3, supersedes_bundle_id: "b1" } }),
    /CONTENT_VERSION_INVALID/
  );
  await slice.registerContentBundle({ context: ctx, bundle: { ...bundle, bundle_id: "b2", content_digest: D2, size_bytes: 3, supersedes_bundle_id: "b1" } });
  await assert.rejects(
    slice.registerContentBundle({ context: ctx, bundle: { ...bundle, bundle_id: "b3", content_digest: D2, size_bytes: 3, supersedes_bundle_id: "b1" } }),
    /CONTENT_VERSION_ALREADY_SUPERSEDED: b1 was already replaced by b2/
  );
  const old = await check(slice);
  assert.equal(old.distribution_permitted, false);
  assert.equal(old.superseded_by, "b2");
  assert.deepEqual([...old.refusal_reasons], ["SUPERSEDED"]);
  assert.equal((await slice.getContentBundle({ context: ctx, bundleId: "b1" })).superseded_by, "b2");
});

test("provisional or tampered bundles are not distributed, and licence history is append-only", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-content-"));
  const dbPath = path.join(dir, "c.sqlite");
  const slice = buildSlice({ dbPath });
  await slice.registerContentBundle({ context: ctx, bundle, mode: "OFFLINE" });
  await slice.recordContentLicense({ context: ctx, bundleId: "b1", license });
  assert.deepEqual([...(await check(slice)).refusal_reasons], ["BUNDLE_PROVISIONAL"]);

  const db = new DatabaseSync(dbPath);
  db.exec("UPDATE content_bundles SET authoritative_acceptance = 1, size_bytes = 999 WHERE bundle_id = 'b1'");
  assert.throws(() => db.exec("UPDATE content_licenses SET distribution_scope = 'OPEN'"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("DELETE FROM content_licenses"), /APPEND_ONLY_VIOLATION/);
  db.close();
  assert.deepEqual([...(await check(slice)).refusal_reasons], ["MANIFEST_NOT_VERIFIED"]);
});

test("licensing and distribution checks are authorized", async () => {
  const denyLicense = buildSlice({ deny: new Set(["resources.record_content_license"]) });
  await denyLicense.registerContentBundle({ context: ctx, bundle });
  await assert.rejects(denyLicense.recordContentLicense({ context: ctx, bundleId: "b1", license }), /UEP_AUTHORIZATION_DENIED/);
  const denyCheck = buildSlice({ deny: new Set(["resources.check_content_distribution"]) });
  await denyCheck.registerContentBundle({ context: ctx, bundle });
  await assert.rejects(check(denyCheck), /UEP_AUTHORIZATION_DENIED/);
});
