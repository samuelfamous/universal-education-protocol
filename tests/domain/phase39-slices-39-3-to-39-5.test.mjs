import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createLearningAndTeachingSlice,
  createAssessmentAndRecordsSlice,
  createSafeguardingAndTransportationSlice,
} from "../../src/domain/index.mjs";

async function buildEnv({ permitUep = true } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const platform = createOmniEdDomainPlatform({
    availablePlatformServices: ["uep_trust", "local_journal", "offline_sync"],
    domainToOfflineTypeMap: catalog.offline_type_map,
    authorizeUepAction: async ({ domain_id, action }) => {
      if (!permitUep) {
        return { permitted: false, decision: "DENY", reason: "uep_policy_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-ev-${domain_id}-${action}`,
      };
    },
  });
  catalog.registerAllOnPlatform(platform);
  await platform.start();

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: async ({ domain_id, action }) => {
      if (!permitUep) {
        return { permitted: false, decision: "DENY", reason: "uep_policy_denied" };
      }
      return {
        permitted: true,
        decision: "PERMIT",
        evidence_ref: `uep-ev-${domain_id}-${action}`,
      };
    },
  });

  const offlineCaptured = [];
  const offlineBridge = {
    async captureOfflineCommand(entry) {
      offlineCaptured.push(entry);
      return { local_action_id: `local-act-${offlineCaptured.length}`, authoritative_acceptance: false };
    },
  };

  return { platform, sharedServices, dataBoundary: platform.dataBoundary, offlineBridge, offlineCaptured };
}

const ctx = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  actor_ref: "actor:educator-01",
};

test("Phase 39.3: Learning & Teaching slice persists lessons, attendance, and mastery across SQLite restarts and captures offline provisionally", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p39-3-"));
  const dbPath = path.join(tmpDir, "learning.sqlite");
  const env = await buildEnv({ permitUep: true });

  const slice1 = createLearningAndTeachingSlice({ dbPath, ...env });
  const lesson = await slice1.publishLessonPlan({
    context: ctx,
    lesson: {
      lesson_id: "les-bio-101",
      course_code: "BIO-101",
      title: "Cell Organelles & Homeostasis",
      objectives: ["Identify eukaryotic organelles", "Explain membrane transport"],
    },
  });
  assert.equal(lesson.authoritative_acceptance, true);

  const att = await slice1.recordAttendanceMark({
    context: ctx,
    mark: {
      mark_id: "att-001",
      session_id: "sess-2026-12-13-am",
      learner_ref: "learner:ada-01",
      status: "PRESENT",
    },
  });
  assert.equal(att.sync_status, "ACCEPTED");

  const offlineProg = await slice1.recordMasteryCheckpoint({
    context: ctx,
    mode: "OFFLINE",
    checkpoint: {
      checkpoint_id: "chk-001",
      learner_ref: "learner:ada-01",
      lesson_id: "les-bio-101",
      mastery_score: 0.92,
    },
  });
  assert.equal(offlineProg.authoritative_acceptance, false);
  assert.equal(offlineProg.sync_status, "PROVISIONAL_OFFLINE");
  assert.equal(env.offlineCaptured.length, 1);
  slice1.close();

  const slice2 = createLearningAndTeachingSlice({ dbPath, ...env });
  const progressRows = slice2.listLearnerProgress({
    tenantId: ctx.tenant_id,
    institutionId: ctx.institution_id,
    learnerRef: "learner:ada-01",
  });
  assert.equal(progressRows.length, 1);
  assert.equal(progressRows[0].mastery_score, 0.92);
  assert.equal(progressRows[0].sync_status, "PROVISIONAL_OFFLINE");
  slice2.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 39.4: Assessment, Academic Records & Credentials slice enforces online finalization, SHA-256 verification, and revocation", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p39-4-"));
  const dbPath = path.join(tmpDir, "records.sqlite");
  const env = await buildEnv({ permitUep: true });

  const slice1 = createAssessmentAndRecordsSlice({ dbPath, ...env });
  const evalRes = await slice1.recordAssessmentEvaluation({
    context: ctx,
    mode: "OFFLINE",
    evaluation: {
      evaluation_id: "eval-001",
      learner_ref: "learner:ada-01",
      course_code: "BIO-101",
      score: 94,
      max_score: 100,
    },
  });
  assert.equal(evalRes.authoritative_acceptance, false);

  await assert.rejects(
    () =>
      slice1.appendTranscriptEntry({
        context: ctx,
        mode: "OFFLINE",
        entry: {
          entry_id: "tr-001",
          learner_ref: "learner:ada-01",
          term_id: "2026-FALL",
          course_code: "BIO-101",
          grade: "A",
          credits: 4,
        },
      }),
    /OFFLINE_TRANSCRIPT_FINALIZATION_FORBIDDEN/
  );

  await slice1.appendTranscriptEntry({
    context: ctx,
    mode: "ONLINE",
    entry: {
      entry_id: "tr-001",
      learner_ref: "learner:ada-01",
      term_id: "2026-FALL",
      course_code: "BIO-101",
      grade: "A",
      credits: 4,
    },
  });

  const cred = await slice1.issueCredential({
    context: ctx,
    mode: "ONLINE",
    credential: {
      credential_id: "cred-stem-2026",
      learner_ref: "learner:ada-01",
      credential_type: "STEM_FOUNDATION_CERTIFICATE",
    },
  });
  assert.equal(cred.status, "ACTIVE");
  slice1.close();

  const slice2 = createAssessmentAndRecordsSlice({ dbPath, ...env });
  const verifiedBefore = slice2.verifyCredential({
    tenantId: ctx.tenant_id,
    institutionId: ctx.institution_id,
    credentialId: "cred-stem-2026",
  });
  assert.equal(verifiedBefore.verified, true);

  await slice2.revokeCredential({
    context: ctx,
    credentialId: "cred-stem-2026",
    reason: "Issued under superseded curriculum code",
  });
  const verifiedAfter = slice2.verifyCredential({
    tenantId: ctx.tenant_id,
    institutionId: ctx.institution_id,
    credentialId: "cred-stem-2026",
  });
  assert.equal(verifiedAfter.verified, false);
  assert.equal(verifiedAfter.reason, "CREDENTIAL_REVOKED");
  slice2.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 39.5: Child Safeguarding & Transportation slice enforces custody authorization, dual-reviewer welfare holds, and offline provisional handovers", async () => {
  const env = await buildEnv({ permitUep: true });
  const slice = createSafeguardingAndTransportationSlice({ dbPath: ":memory:", ...env });

  await assert.rejects(
    () =>
      slice.verifyAndRecordHandover({
        context: ctx,
        handover: {
          handover_id: "ho-unauth-01",
          learner_ref: "learner:ada-01",
          guardian_ref: "guardian:stranger-99",
        },
      }),
    /UNAUTHORIZED_CUSTODY_GUARDIAN/
  );

  await slice.registerAuthorizedGuardian({
    context: ctx,
    custody: {
      custody_id: "cust-001",
      learner_ref: "learner:ada-01",
      guardian_ref: "guardian:mother-01",
      relationship: "MOTHER",
    },
  });

  await slice.placeWelfareHold({
    context: ctx,
    hold: {
      hold_id: "hold-001",
      learner_ref: "learner:ada-01",
      reason: "Pending custody court order review",
    },
  });

  await assert.rejects(
    () =>
      slice.verifyAndRecordHandover({
        context: ctx,
        handover: {
          handover_id: "ho-blocked-01",
          learner_ref: "learner:ada-01",
          guardian_ref: "guardian:mother-01",
        },
      }),
    /SAFEGUARDING_WELFARE_HOLD_ACTIVE/
  );

  await assert.rejects(
    () =>
      slice.clearWelfareHold({
        context: ctx,
        holdId: "hold-001",
        reviewerIds: ["actor:educator-01"],
      }),
    /DUAL_REVIEWER_SAFEGUARDING_REQUIRED/
  );

  const cleared = await slice.clearWelfareHold({
    context: ctx,
    holdId: "hold-001",
    reviewerIds: ["actor:educator-01", "actor:safeguarding-lead-02"],
  });
  assert.equal(cleared.status, "CLEARED");

  const offlineHandover = await slice.verifyAndRecordHandover({
    context: ctx,
    mode: "OFFLINE",
    handover: {
      handover_id: "ho-offline-01",
      learner_ref: "learner:ada-01",
      guardian_ref: "guardian:mother-01",
    },
  });
  assert.equal(offlineHandover.disposition, "PENDING_INSTITUTIONAL_VERIFICATION");
  assert.equal(offlineHandover.release_authorized, false);
  assert.equal(offlineHandover.authoritative_acceptance, false);

  const onlineHandover = await slice.verifyAndRecordHandover({
    context: ctx,
    mode: "ONLINE",
    handover: {
      handover_id: "ho-online-01",
      learner_ref: "learner:ada-01",
      guardian_ref: "guardian:mother-01",
    },
  });
  assert.equal(onlineHandover.disposition, "RELEASE_AUTHORIZED");
  assert.equal(onlineHandover.release_authorized, true);
  slice.close();
});
