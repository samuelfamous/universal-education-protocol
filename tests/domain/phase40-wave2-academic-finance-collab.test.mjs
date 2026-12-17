import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createWave2AcademicFinanceCollabSlice,
} from "../../src/domain/index.mjs";

async function buildEnv({ denyActions = new Set() } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async ({ requesting_domain_id, domain_id, action }) => {
    const dom = requesting_domain_id ?? domain_id;
    const key = `${dom}:${action}`;
    if (denyActions.has(key) || denyActions.has(action)) {
      return { permitted: false, decision: "DENY", reason: `uep_denied:${key}` };
    }
    return { permitted: true, decision: "PERMIT", evidence_ref: `ev-40-2-${dom}-${action}` };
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
      return { local_action_id: `local-40-2-${offlineQueue.length}`, authoritative_acceptance: false };
    },
  };

  return { sharedServices, offlineBridge, offlineQueue };
}

test("Phase 40 Wave 2: Labs, finance & bursary, collaboration, and analytics/reporting persist across SQLite restarts", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p40-w2-"));
  const dbPath = path.join(tmpDir, "wave2.sqlite");
  const env = await buildEnv();
  const slice = createWave2AcademicFinanceCollabSlice({ dbPath, ...env });

  const ctx = {
    tenant_id: "tenant-ng-lagos",
    institution_id: "school-ikeja-01",
    actor_ref: "actor:faculty-01",
  };

  // 1. Laboratories & practical learning
  const obs = await slice.recordLabObservation({
    context: ctx,
    observation: {
      lab_session_id: "lab-chem-101",
      learner_ref: "learner:zainab-01",
      safety_cleared: true,
      notes: "Goggles and lab coat verified prior to titration",
    },
  });
  assert.equal(obs.authoritative_acceptance, true);
  assert.equal(obs.safety_cleared, true);

  // 2. Finance & bursary
  await slice.configureLearnerFeeSchedule({
    context: ctx,
    schedule: {
      learner_ref: "learner:zainab-01",
      assessed_minor: 25000000,
      bursary_minor: 5000000,
      currency: "NGN",
    },
  });

  const receipt = await slice.recordFeeReceipt({
    context: ctx,
    receipt: {
      receipt_ref: "rcpt-40-2-01",
      learner_ref: "learner:zainab-01",
      amount_minor: 12000000,
      currency: "NGN",
    },
  });
  assert.equal(receipt.authoritative_acceptance, true);

  // 3. Collaboration
  await slice.postCollaborationNote({
    context: ctx,
    note: {
      thread_id: "thr-bio-coplan",
      contributor_ref: "actor:faculty-01",
      note_seq: 1,
      summary: "Aligned practical lab rubric for Term 1",
    },
  });
  await slice.postCollaborationNote({
    context: ctx,
    note: {
      thread_id: "thr-bio-coplan",
      contributor_ref: "actor:teacher-02",
      note_seq: 2,
      summary: "Added safety checklist sign-off step",
    },
  });

  // 4. Analytics & compliance reporting
  const report = await slice.generateComplianceReport({
    context: ctx,
    report: {
      report_code: "MINISTRY_TERM_SUMMARY",
      period_ref: "2026-T1",
    },
  });
  assert.equal(report.metrics.lab_observations_total, 1);
  assert.equal(report.metrics.fee_receipts_total, 1);
  assert.equal(report.metrics.collaboration_notes_total, 2);

  slice.close();

  const reopened = createWave2AcademicFinanceCollabSlice({ dbPath, ...env });
  const session = await reopened.getLabSession({
    context: ctx,
    labSessionId: "lab-chem-101",
  });
  assert.equal(session.all_safety_cleared, true);

  const balance = await reopened.getLearnerFeeBalance({
    context: ctx,
    learnerRef: "learner:zainab-01",
  });
  assert.equal(balance.balance_minor, 8000000);

  const notes = await reopened.listThreadNotes({
    context: ctx,
    threadId: "thr-bio-coplan",
  });
  assert.equal(notes.length, 2);
  assert.equal(notes[0].note_seq, 1);
  assert.equal(notes[1].note_seq, 2);

  const indicators = await reopened.getCohortIndicators({
    context: ctx,
    cohortId: "cohort-jhs1",
  });
  // Item 56: no disclosure-control policy is configured here, so the
  // indicators must not claim to be privacy-controlled.
  assert.equal(indicators.privacy_scoped, false);
  assert.equal(indicators.disclosure_control, "NOT_CONFIGURED");
  assert.equal(indicators.computed_over, "INSTITUTION");
  assert.equal(indicators.total_collected_minor, 12000000);

  reopened.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("Phase 40 Wave 2: Offline provisional recording and UEP denial enforcement", async () => {
  const env = await buildEnv({
    denyActions: new Set(["finance_and_bursary:finance.record_fee_receipt"]),
  });
  const slice = createWave2AcademicFinanceCollabSlice({ dbPath: ":memory:", ...env });
  const ctx = {
    tenant_id: "tenant-ng-lagos",
    institution_id: "school-ikeja-01",
    actor_ref: "actor:faculty-01",
  };

  const offlineNote = await slice.postCollaborationNote({
    context: ctx,
    mode: "OFFLINE",
    note: {
      thread_id: "thr-offline-01",
      contributor_ref: "actor:faculty-01",
      note_seq: 1,
      summary: "Offline field note draft",
    },
  });
  assert.equal(offlineNote.authoritative_acceptance, false);
  assert.equal(offlineNote.sync_state, "PROVISIONAL_OFFLINE");
  assert.equal(env.offlineQueue.length, 1);

  await assert.rejects(
    () =>
      slice.recordFeeReceipt({
        context: ctx,
        receipt: {
          receipt_ref: "rcpt-denied-01",
          learner_ref: "learner:zainab-01",
          amount_minor: 5000000,
          currency: "NGN",
        },
      }),
    /UEP_AUTHORIZATION_DENIED/
  );

  slice.close();
});
