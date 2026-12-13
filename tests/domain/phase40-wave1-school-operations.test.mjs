import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createWave1SchoolOperationsSlice,
} from "../../src/domain/index.mjs";

async function buildEnv({ denyActions = new Set() } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async ({ requesting_domain_id, domain_id, action }) => {
    const dom = requesting_domain_id ?? domain_id;
    const key = `${dom}:${action}`;
    if (denyActions.has(key) || denyActions.has(action)) {
      return { permitted: false, decision: "DENY", reason: `uep_denied:${key}` };
    }
    return { permitted: true, decision: "PERMIT", evidence_ref: `ev-40-1-${dom}-${action}` };
  };

  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: authorize,
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: authorize,
  });

  const offlineQueue = [];
  const offlineBridge = {
    async captureOfflineCommand(entry) {
      offlineQueue.push(entry);
      return { local_action_id: `local-40-1-${offlineQueue.length}`, authoritative_acceptance: false };
    },
  };

  return { sharedServices, offlineBridge, offlineQueue };
}

test("Phase 40 Wave 1: Persists content bundles, operations tasks, and family notices/consents/conferences across SQLite restarts", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p40-w1-"));
  const dbPath = path.join(tmpDir, "wave1.sqlite");
  const env = await buildEnv();
  const slice = createWave1SchoolOperationsSlice({ dbPath, ...env });

  const ctx = {
    tenant_id: "tenant-ng-lagos",
    institution_id: "school-ikeja-01",
    actor_ref: "actor:ops-01",
  };

  const bundle = await slice.registerContentBundle({
    context: ctx,
    bundle: {
      bundle_id: "bnd-math-jhs1",
      subject_code: "MTH-101",
      title: "Foundations of Algebra Offline Pack",
      content_digest: "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      size_bytes: 2048,
    },
  });
  assert.equal(bundle.authoritative_acceptance, true);
  assert.equal(bundle.sync_state, "ACCEPTED_ONLINE");

  const opsTask = await slice.recordOperationsTask({
    context: ctx,
    task: {
      facility_ref: "block-a-lab",
      task_code: "POWER_BACKUP_CHECK",
      cycle_ref: "2026-W50",
      status_label: "VERIFIED_OK",
      notes: "Solar inverter load test passed",
    },
  });
  assert.equal(opsTask.authoritative_acceptance, true);

  await slice.recordFamilyNotice({
    context: ctx,
    notice: {
      notice_ref: "not-40-1",
      learner_ref: "learner:zainab-01",
      guardian_ref: "guardian:father-01",
      topic: "TERM_EXAM_SCHEDULE",
      summary: "Term 1 math exam starts Monday at 09:00",
    },
  });

  await slice.recordParentalConsent({
    context: ctx,
    consent: {
      consent_id: "con-40-1",
      learner_ref: "learner:zainab-01",
      guardian_ref: "guardian:father-01",
      consent_scope: "FIELD_TRIP_TRANSPORT",
      consent_status: "GRANTED",
    },
  });

  await slice.logCaregiverConference({
    context: ctx,
    conference: {
      conference_id: "cnf-40-1",
      learner_ref: "learner:zainab-01",
      guardian_ref: "guardian:father-01",
      educator_ref: "actor:teacher-01",
      topic: "MID_TERM_PROGRESS",
      summary: "Reviewed algebra mastery and homework plan",
    },
  });

  slice.close();

  // Reopen SQLite database and verify persistence
  const reopened = createWave1SchoolOperationsSlice({ dbPath, ...env });
  const loadedBundle = reopened.getContentBundle({
    tenantId: "tenant-ng-lagos",
    institutionId: "school-ikeja-01",
    bundleId: "bnd-math-jhs1",
  });
  assert.equal(loadedBundle.subject_code, "MTH-101");
  assert.equal(loadedBundle.authoritative_acceptance, true);

  assert.equal(reopened.listOperationsTasks({ tenantId: "tenant-ng-lagos", institutionId: "school-ikeja-01", facilityRef: "block-a-lab" }).length, 1);
  assert.equal(reopened.listFamilyNotices({ tenantId: "tenant-ng-lagos", institutionId: "school-ikeja-01", learnerRef: "learner:zainab-01" }).length, 1);
  assert.equal(reopened.listParentalConsents({ tenantId: "tenant-ng-lagos", institutionId: "school-ikeja-01", learnerRef: "learner:zainab-01" })[0].consent_status, "GRANTED");
  assert.equal(reopened.listCaregiverConferences({ tenantId: "tenant-ng-lagos", institutionId: "school-ikeja-01", learnerRef: "learner:zainab-01" }).length, 1);

  reopened.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 40 Wave 1: Offline mode records provisional items without authoritative acceptance and enforces UEP denial", async () => {
  const env = await buildEnv({
    denyActions: new Set(["institutional_operations:operations.record_operations_task"]),
  });
  const slice = createWave1SchoolOperationsSlice({ dbPath: ":memory:", ...env });
  const ctx = {
    tenant_id: "tenant-ng-lagos",
    institution_id: "school-ikeja-01",
    actor_ref: "actor:ops-01",
  };

  const offlineBundle = await slice.registerContentBundle({
    context: ctx,
    mode: "OFFLINE",
    bundle: {
      bundle_id: "bnd-sci-offline",
      subject_code: "SCI-101",
      content_digest: "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    },
  });
  assert.equal(offlineBundle.authoritative_acceptance, false);
  assert.equal(offlineBundle.sync_state, "PROVISIONAL_OFFLINE");
  assert.equal(env.offlineQueue.length, 1);

  await assert.rejects(
    () =>
      slice.recordOperationsTask({
        context: ctx,
        task: {
          facility_ref: "block-b",
          task_code: "DOOR_LOCK_CHECK",
          cycle_ref: "2026-W50",
          status_label: "PASSED",
        },
      }),
    /UEP_AUTHORIZATION_DENIED/
  );

  slice.close();
});
