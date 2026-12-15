import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createExtensionGovernanceSlice, EXTENSION_VERSION_STATUS } from "../../src/domain/index.mjs";

// Stage 7.10 (item 28): extension governance, following the verification
// scenarios of UEP-ADR-014 (proposed, not approved).

function build({ permit = () => true, dbPath = ":memory:" } = {}) {
  const calls = [];
  const sharedServices = {
    authorization: {
      async authorizeOperation(req) {
        calls.push(req);
        return permit(req) ? { permitted: true, decision: "PERMIT", evidence_ref: `ev-${req.action}` } : { permitted: false, decision: "DENY", reason: "denied" };
      },
    },
  };
  return { slice: createExtensionGovernanceSlice({ dbPath, sharedServices }), calls };
}

const publisher = { tenant_id: "t1", actor_ref: "dev:acme-publisher" };
const reviewer = { tenant_id: "t1", actor_ref: "staff:security-reviewer" };
const admin = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:admin", roles: ["INSTITUTION_ADMIN"] };
const DIGEST = "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08";
const readAttendance = { action: "attendance.read_summary", resource_category: "attendance_summary", purpose: "Show weekly attendance to class teachers." };
const readTimetable = { action: "operations.list_resource_bookings", resource_category: "room_bookings", purpose: "Show room availability." };
const ext = {
  extension_id: "acme-attendance-widget",
  version: "1.0.0",
  publisher_ref: "dev:acme-publisher",
  purpose: "Attendance dashboard widget.",
  artifact_digest: DIGEST,
  permissions: [readAttendance, readTimetable],
  network_destinations: ["api.acme.example"],
};

async function approvedInstall(slice, granted = [readAttendance], destinations = []) {
  await slice.submitExtensionVersion({ context: publisher, extension: ext });
  await slice.reviewExtensionVersion({ context: reviewer, extensionId: ext.extension_id, version: "1.0.0", approve: true, note: "Security and privacy review passed." });
  return slice.installExtension({ context: admin, installationId: "inst-1", extensionId: ext.extension_id, version: "1.0.0", grantedPermissions: granted, grantedDestinations: destinations });
}

test("scenario 1: broad or protected permission requests are refused at submission", async () => {
  const { slice } = build();
  await assert.rejects(slice.submitExtensionVersion({ context: publisher, extension: { ...ext, permissions: [{ action: "records.*", resource_category: "learner_records", purpose: "x" }] } }), /EXTENSION_PERMISSION_TOO_BROAD/);
  await assert.rejects(slice.submitExtensionVersion({ context: publisher, extension: { ...ext, permissions: [{ action: "records.read_transcript", resource_category: "ALL", purpose: "x" }] } }), /EXTENSION_PERMISSION_TOO_BROAD/);
  await assert.rejects(slice.submitExtensionVersion({ context: publisher, extension: { ...ext, permissions: [{ action: "records.read_transcript", resource_category: "transcripts" }] } }), /INVALID_FIELD/, "every permission states a purpose");
  await assert.rejects(slice.submitExtensionVersion({ context: publisher, extension: { ...ext, network_destinations: ["*.acme.example"] } }), /EXTENSION_PERMISSION_TOO_BROAD/);
  await assert.rejects(slice.submitExtensionVersion({ context: publisher, extension: { ...ext, artifact_digest: "sha256:abc" } }), /INVALID_FIELD/);
});

test("scenario 5: an extension can never hold a protected human decision", async () => {
  const { slice } = build();
  for (const action of ["assessment.approve_result", "records.correct_transcript", "safeguarding.assign_case_owner", "safeguarding.read_case", "revoke_membership"]) {
    await assert.rejects(
      slice.submitExtensionVersion({ context: publisher, extension: { ...ext, permissions: [{ action, resource_category: "x", purpose: "automation" }] } }),
      /EXTENSION_PROTECTED_DECISION_FORBIDDEN/,
      action
    );
  }
  // Surfacing a safety signal is still allowed.
  await slice.submitExtensionVersion({ context: publisher, extension: { ...ext, permissions: [{ action: "safeguarding.raise_alert", resource_category: "room_alerts", purpose: "Door sensor alerts." }] } });
});

test("versions are immutable, owned by one publisher, and need independent human review before install", async () => {
  const { slice } = build();
  await slice.submitExtensionVersion({ context: publisher, extension: ext });
  await assert.rejects(slice.submitExtensionVersion({ context: publisher, extension: ext }), /EXTENSION_VERSION_EXISTS/);
  await assert.rejects(slice.submitExtensionVersion({ context: publisher, extension: { ...ext, version: "1.0.1", publisher_ref: "dev:someone-else" } }), /EXTENSION_PUBLISHER_MISMATCH/);
  await assert.rejects(slice.installExtension({ context: admin, installationId: "inst-1", extensionId: ext.extension_id, version: "1.0.0", grantedPermissions: [readAttendance] }), /EXTENSION_NOT_APPROVED/);
  await assert.rejects(slice.reviewExtensionVersion({ context: publisher, extensionId: ext.extension_id, version: "1.0.0", approve: true, note: "mine" }), /EXTENSION_INDEPENDENT_REVIEW_REQUIRED/);
  await assert.rejects(slice.reviewExtensionVersion({ context: { ...reviewer, actor_ref: "ai:reviewer" }, extensionId: ext.extension_id, version: "1.0.0", approve: true, note: "ok" }), /EXTENSION_HUMAN_DECISION_REQUIRED/);
  const reviewed = await slice.reviewExtensionVersion({ context: reviewer, extensionId: ext.extension_id, version: "1.0.0", approve: true, note: "Passed." });
  assert.equal(reviewed.status, EXTENSION_VERSION_STATUS.APPROVED);
  await assert.rejects(slice.reviewExtensionVersion({ context: reviewer, extensionId: ext.extension_id, version: "1.0.0", approve: false, note: "again" }), /EXTENSION_REVIEW_NOT_PENDING/);
});

test("scenario 2: an installation gets its own principal and only what was granted", async () => {
  const { slice, calls } = build();
  await assert.rejects(approvedInstall(slice, [{ action: "records.read_transcript", resource_category: "transcripts", purpose: "x" }]), /EXTENSION_PERMISSION_NOT_DECLARED/);
  const inst = await slice.installExtension({ context: admin, installationId: "inst-1", extensionId: ext.extension_id, version: "1.0.0", grantedPermissions: [readAttendance] });
  assert.equal(inst.principal_ref, "extension:acme-attendance-widget#inst-1");
  assert.deepEqual(inst.granted_permissions.map((p) => p.action), ["attendance.read_summary"]);

  const ok = await slice.authorizeExtensionAction({ context: admin, installationId: "inst-1", action: "attendance.read_summary", resourceCategory: "attendance_summary", resourceRef: "class:7a", delegatedActorRef: "staff:teacher-1" });
  assert.equal(ok.principal_ref, inst.principal_ref);
  const platformCall = calls.at(-1);
  assert.equal(platformCall.actor_context.actor_ref, inst.principal_ref, "the platform sees the extension, not the admin");
  assert.deepEqual(platformCall.actor_context.roles, [], "no roles are inherited from the installer");
  assert.equal(platformCall.actor_context.extension_version, "1.0.0");

  await assert.rejects(
    slice.authorizeExtensionAction({ context: admin, installationId: "inst-1", action: "operations.list_resource_bookings", resourceCategory: "room_bookings", resourceRef: "room:1" }),
    /EXTENSION_ACTION_DENIED: .*NOT_GRANTED/,
    "declared but not granted is denied"
  );
});

test("scenario 3: actions outside the grant, or refused by the platform, are blocked and recorded", async () => {
  const { slice } = build({ permit: (req) => !(req.action === "attendance.read_summary" && req.resource_ref === "class:other-school") });
  await approvedInstall(slice);
  await assert.rejects(
    slice.authorizeExtensionAction({ context: admin, installationId: "inst-1", action: "records.read_transcript", resourceCategory: "transcripts", resourceRef: "learner:1" }),
    /NOT_GRANTED/
  );
  await assert.rejects(
    slice.authorizeExtensionAction({ context: admin, installationId: "inst-1", action: "attendance.read_summary", resourceCategory: "attendance_summary", resourceRef: "class:other-school" }),
    /PLATFORM_AUTHORIZATION_DENIED/,
    "a sandbox grant is not a substitute for authorization"
  );
  const events = await slice.listExtensionAuditEvents({ context: admin, extensionId: ext.extension_id });
  const denied = events.filter((e) => e.event_type === "ACTION_DENIED");
  assert.deepEqual(denied.map((e) => e.outcome), ["NOT_GRANTED", "PLATFORM_AUTHORIZATION_DENIED"]);
  assert.equal(denied[0].version, "1.0.0");
  assert.equal(denied[0].actor_ref, "extension:acme-attendance-widget#inst-1");
});

test("scenario 4: a revoked installation is denied every protected call and network access", async () => {
  const { slice } = build();
  await approvedInstall(slice, [readAttendance], ["api.acme.example"]);
  await slice.authorizeExtensionNetwork({ context: admin, installationId: "inst-1", destination: "api.acme.example" });
  await assert.rejects(slice.authorizeExtensionNetwork({ context: admin, installationId: "inst-1", destination: "exfil.example" }), /EXTENSION_NETWORK_DENIED/);
  await assert.rejects(slice.revokeExtensionInstallation({ context: admin, installationId: "inst-1", reason: "" }), /INVALID_FIELD/);
  await slice.revokeExtensionInstallation({ context: admin, installationId: "inst-1", reason: "Vendor breach notice." });
  await assert.rejects(
    slice.authorizeExtensionAction({ context: admin, installationId: "inst-1", action: "attendance.read_summary", resourceCategory: "attendance_summary", resourceRef: "class:7a" }),
    /INSTALLATION_REVOKED/
  );
  await assert.rejects(slice.authorizeExtensionNetwork({ context: admin, installationId: "inst-1", destination: "api.acme.example" }), /EXTENSION_NETWORK_DENIED/);
  await assert.rejects(slice.upgradeExtensionInstallation({ context: admin, installationId: "inst-1", toVersion: "1.0.0" }), /EXTENSION_INSTALLATION_REVOKED/);
});

test("updates need an approved version and never widen grants on their own", async () => {
  const { slice } = build();
  await approvedInstall(slice, [readAttendance, readTimetable]);
  const v2 = { ...ext, version: "2.0.0", permissions: [readAttendance, { action: "learning.read_pathway", resource_category: "pathways", purpose: "Show pathways." }] };
  await slice.submitExtensionVersion({ context: publisher, extension: v2 });
  await assert.rejects(slice.upgradeExtensionInstallation({ context: admin, installationId: "inst-1", toVersion: "2.0.0" }), /EXTENSION_NOT_APPROVED/);
  await slice.reviewExtensionVersion({ context: reviewer, extensionId: ext.extension_id, version: "2.0.0", approve: true, note: "Passed." });
  const upgraded = await slice.upgradeExtensionInstallation({ context: admin, installationId: "inst-1", toVersion: "2.0.0" });
  assert.equal(upgraded.version, "2.0.0");
  assert.deepEqual(upgraded.granted_permissions.map((p) => p.action), ["attendance.read_summary"], "the dropped permission is gone");
  assert.deepEqual(upgraded.permissions_not_granted.map((p) => p.action), ["learning.read_pathway"], "new permissions are not granted automatically");
  await assert.rejects(
    slice.authorizeExtensionAction({ context: admin, installationId: "inst-1", action: "learning.read_pathway", resourceCategory: "pathways", resourceRef: "p:1" }),
    /NOT_GRANTED/
  );
});

test("governance actions are authorized, and the audit trail is append-only", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-ext-"));
  const dbPath = path.join(dir, "ext.sqlite");
  const { slice } = build({ dbPath });
  await approvedInstall(slice);
  const db = new DatabaseSync(dbPath);
  assert.throws(() => db.exec("DELETE FROM extension_audit_events"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec("UPDATE extension_audit_events SET outcome = 'x'"), /APPEND_ONLY_VIOLATION/);
  assert.throws(() => db.exec(`UPDATE extension_versions SET permissions_json = '[]'`), /APPEND_ONLY_VIOLATION/);
  db.close();

  const denied = build({ permit: (req) => req.action !== "integrations.install_extension" });
  await denied.slice.submitExtensionVersion({ context: publisher, extension: ext });
  await denied.slice.reviewExtensionVersion({ context: reviewer, extensionId: ext.extension_id, version: "1.0.0", approve: true, note: "ok" });
  await assert.rejects(
    denied.slice.installExtension({ context: admin, installationId: "inst-1", extensionId: ext.extension_id, version: "1.0.0", grantedPermissions: [readAttendance] }),
    /UEP_AUTHORIZATION_DENIED/
  );
  const none = createExtensionGovernanceSlice({});
  await assert.rejects(none.submitExtensionVersion({ context: publisher, extension: ext }), /AUTHORIZATION_SERVICE_UNAVAILABLE/);
});
