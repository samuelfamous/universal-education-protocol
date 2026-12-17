import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createWave1SchoolOperationsSlice } from "../../src/domain/index.mjs";

// Stage 7.8 (item 26), parent and guardian communication (OM-D08): audience
// authorization, acknowledgement and one clear consent decision per scope.

function buildSlice({ deny = new Set(), resolveGuardianAuthority = null, dbPath = ":memory:" } = {}) {
  const sharedServices = {
    authorization: {
      async authorizeOperation({ action }) {
        if (deny.has(action)) return { permitted: false, decision: "DENY", reason: `denied:${action}` };
        return { permitted: true, decision: "PERMIT", evidence_ref: `ev-${action}` };
      },
    },
  };
  const offlineBridge = { async captureOfflineCommand() { return { authoritative_acceptance: false }; } };
  return createWave1SchoolOperationsSlice({ dbPath, sharedServices, offlineBridge, resolveGuardianAuthority });
}

const staff = { tenant_id: "t1", institution_id: "i1", actor_ref: "staff:teacher-1" };
const guardianCtx = { tenant_id: "t1", institution_id: "i1", actor_ref: "guardian:mother-1" };
const notice = { notice_ref: "n-1", learner_ref: "learner-1", guardian_ref: "guardian:mother-1", topic: "TRIP", summary: "Trip on Friday." };
const consent = { consent_id: "c-1", learner_ref: "learner-1", guardian_ref: "guardian:mother-1", consent_scope: "FIELD_TRIP", consent_status: "GRANTED" };
const authorityFor = (allowed) => async ({ guardian_ref, learner_ref }) => ({ authorized: allowed.has(`${guardian_ref}|${learner_ref}`) });

test("with a guardian resolver, notices and consents go only to guardians with authority", async () => {
  const slice = buildSlice({ resolveGuardianAuthority: authorityFor(new Set(["guardian:mother-1|learner-1"])) });
  const ok = await slice.recordFamilyNotice({ context: staff, notice });
  assert.equal(ok.guardian_verification, "VERIFIED");
  await assert.rejects(
    slice.recordFamilyNotice({ context: staff, notice: { ...notice, notice_ref: "n-2", guardian_ref: "guardian:stranger" } }),
    /GUARDIAN_AUTHORITY_REFUSED/
  );
  await assert.rejects(
    slice.recordParentalConsent({ context: staff, consent: { ...consent, guardian_ref: "guardian:stranger" } }),
    /GUARDIAN_AUTHORITY_REFUSED/
  );
  const failing = buildSlice({ resolveGuardianAuthority: async () => { throw new Error("directory down"); } });
  await assert.rejects(failing.recordFamilyNotice({ context: staff, notice }), /GUARDIAN_AUTHORITY_REFUSED/, "a resolver failure refuses");
});

test("without a resolver, records are labelled UNVERIFIED rather than presented as verified", async () => {
  const slice = buildSlice();
  const n = await slice.recordFamilyNotice({ context: staff, notice });
  assert.equal(n.guardian_verification, "UNVERIFIED");
  const c = await slice.recordParentalConsent({ context: staff, consent });
  assert.equal(c.guardian_verification, "UNVERIFIED");
});

test("only the addressed guardian can acknowledge a notice, and acknowledgement is not completion", async () => {
  const slice = buildSlice();
  await slice.recordFamilyNotice({ context: staff, notice });
  await assert.rejects(slice.acknowledgeFamilyNotice({ context: staff, noticeRef: "n-1" }), /FAMILY_NOTICE_ACK_NOT_RECIPIENT/);
  await assert.rejects(slice.acknowledgeFamilyNotice({ context: { ...guardianCtx, actor_ref: "guardian:father-1" }, noticeRef: "n-1" }), /FAMILY_NOTICE_ACK_NOT_RECIPIENT/);
  await assert.rejects(slice.acknowledgeFamilyNotice({ context: guardianCtx, noticeRef: "n-1", mode: "OFFLINE" }), /OFFLINE_ACKNOWLEDGEMENT_FORBIDDEN/);
  await assert.rejects(slice.acknowledgeFamilyNotice({ context: guardianCtx, noticeRef: "n-x" }), /FAMILY_NOTICE_NOT_FOUND/);
  const ack = await slice.acknowledgeFamilyNotice({ context: guardianCtx, noticeRef: "n-1" });
  assert.equal(ack.acknowledged, true);
  assert.equal(ack.underlying_action_completed, false);
  const again = await slice.acknowledgeFamilyNotice({ context: guardianCtx, noticeRef: "n-1" });
  assert.equal(again.replayed, true);
  assert.equal(again.acknowledged_at, ack.acknowledged_at);
  const [row] = await slice.listFamilyNotices({ context: staff, learnerRef: "learner-1" });
  assert.equal(row.acknowledged_by, "guardian:mother-1");

  const denied = buildSlice({ deny: new Set(["family.acknowledge_family_notice"]) });
  await denied.recordFamilyNotice({ context: staff, notice });
  await assert.rejects(denied.acknowledgeFamilyNotice({ context: guardianCtx, noticeRef: "n-1" }), /UEP_AUTHORIZATION_DENIED/);
});

test("a consent decision changes only by naming the current record it replaces", async () => {
  const slice = buildSlice();
  await slice.recordParentalConsent({ context: staff, consent });
  await assert.rejects(
    slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-2", consent_status: "REVOKED" } }),
    /CONSENT_SUPERSESSION_REQUIRED/
  );
  await assert.rejects(
    slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-2", consent_scope: "PHOTOS", supersedes_consent_id: "c-1" } }),
    /CONSENT_SUPERSESSION_INVALID/
  );
  await assert.rejects(
    slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-2", supersedes_consent_id: "c-missing" } }),
    /CONSENT_SUPERSESSION_INVALID/
  );
  await assert.rejects(
    slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-2", consent_status: "REVOKED", supersedes_consent_id: "c-1" }, mode: "OFFLINE" }),
    /OFFLINE_CONSENT_CHANGE_FORBIDDEN/
  );
  await slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-2", consent_status: "REVOKED", supersedes_consent_id: "c-1" } });
  await assert.rejects(
    slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-3", supersedes_consent_id: "c-1" } }),
    /CONSENT_ALREADY_SUPERSEDED: c-1 is not the current decision; the current one is c-2/
  );
  // A different scope or guardian has its own chain.
  await slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-photos", consent_scope: "PHOTOS" } });
});

test("consent is in effect only when the current record is an online-accepted GRANTED", async () => {
  const slice = buildSlice();
  const read = () => slice.getEffectiveConsent({ context: staff, learnerRef: "learner-1", guardianRef: "guardian:mother-1", consentScope: "FIELD_TRIP" });
  assert.equal((await read()).consent_effective, false);
  assert.equal((await read()).current_status, "NONE");
  await slice.recordParentalConsent({ context: staff, consent });
  assert.equal((await read()).consent_effective, true);
  await slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-2", consent_status: "REVOKED", supersedes_consent_id: "c-1" } });
  const revoked = await read();
  assert.equal(revoked.consent_effective, false);
  assert.equal(revoked.current_consent_id, "c-2");

  const offline = buildSlice();
  await offline.recordParentalConsent({ context: staff, consent, mode: "OFFLINE" });
  const provisional = await offline.getEffectiveConsent({ context: staff, learnerRef: "learner-1", guardianRef: "guardian:mother-1", consentScope: "FIELD_TRIP" });
  assert.equal(provisional.consent_effective, false, "a provisional offline grant is not yet consent");
  assert.equal(provisional.provisional, true);

  const pending = buildSlice();
  await pending.recordParentalConsent({ context: staff, consent: { ...consent, consent_status: "PENDING" } });
  assert.equal((await pending.getEffectiveConsent({ context: staff, learnerRef: "learner-1", guardianRef: "guardian:mother-1", consentScope: "FIELD_TRIP" })).consent_effective, false);

  const denied = buildSlice({ deny: new Set(["family.read_effective_consent"]) });
  await assert.rejects(denied.getEffectiveConsent({ context: staff, learnerRef: "learner-1", guardianRef: "guardian:mother-1", consentScope: "FIELD_TRIP" }), /UEP_AUTHORIZATION_DENIED/);
});

test("forked consent chains in older data read as ambiguous, never as consent", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "omd-consent-"));
  const dbPath = path.join(dir, "w1.sqlite");
  const first = buildSlice({ dbPath });
  first.close?.();
  const db = new DatabaseSync(dbPath);
  db.exec("DROP INDEX IF EXISTS idx_parental_consents_single_successor");
  const insert = db.prepare(`INSERT INTO parental_consents (tenant_id, institution_id, consent_id, learner_ref, guardian_ref, consent_scope, consent_status, supersedes_consent_id, authoritative_acceptance, recorded_by, recorded_at)
    VALUES ('t1', 'i1', ?, 'learner-1', 'guardian:mother-1', 'FIELD_TRIP', ?, ?, 1, 'legacy', ?)`);
  insert.run("old-1", "GRANTED", null, "2026-01-01T00:00:00Z");
  insert.run("old-2", "GRANTED", "old-1", "2026-01-02T00:00:00Z");
  insert.run("old-3", "REVOKED", "old-1", "2026-01-03T00:00:00Z");
  db.close();
  const slice = buildSlice({ dbPath });
  const result = await slice.getEffectiveConsent({ context: staff, learnerRef: "learner-1", guardianRef: "guardian:mother-1", consentScope: "FIELD_TRIP" });
  assert.equal(result.consent_effective, false);
  assert.equal(result.current_status, "AMBIGUOUS");
  assert.deepEqual([...result.ambiguous_consent_ids].sort(), ["old-2", "old-3"]);
  await assert.rejects(
    slice.recordParentalConsent({ context: staff, consent: { ...consent, consent_id: "c-new", supersedes_consent_id: "old-3" } }),
    /CONSENT_CHAIN_AMBIGUOUS/
  );
});
