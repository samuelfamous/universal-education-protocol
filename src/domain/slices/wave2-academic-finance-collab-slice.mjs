import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { assertHumanAuthority } from "../../authorization/human-authority.mjs";
import { createExternalOperationLedger } from "../../runtime/external-operation-ledger.mjs";

function assertNonEmptyString(val, fieldName) {
  if (typeof val !== "string" || val.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${fieldName} must be a non-empty string.`);
  }
}

// Record times are the server's. A caller-supplied time could backdate a
// receipt, a licence or a consent, so it is refused rather than ignored.
function refuseCallerTimes(record, fields, label) {
  for (const field of fields) {
    if (record?.[field] !== undefined && record?.[field] !== null) {
      throw new Error(`CALLER_TIMESTAMP_REFUSED: ${label}.${field} is set by the server and cannot be supplied.`);
    }
  }
}

function assertScope(context) {
  assertNonEmptyString(context?.tenant_id, "context.tenant_id");
  assertNonEmptyString(context?.institution_id, "context.institution_id");
  assertNonEmptyString(context?.actor_ref, "context.actor_ref");
}

// Money is stored as integer minor units. Amounts must be JavaScript numbers that
// are safe integers, so no value is rounded or parsed from text.
function requireMinorUnits(value, field, { allowZero }) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0)) {
    throw new Error(`INVALID_FIELD: ${field} must be a ${allowZero ? "non-negative" : "positive"} safe integer in minor units.`);
  }
  return value;
}

// Format check only (three upper-case letters, as in ISO 4217). Which currencies
// an institution may use is configuration, not decided here.
function requireCurrencyCode(value, field) {
  if (typeof value !== "string" || !/^[A-Z]{3}$/.test(value)) {
    throw new Error(`INVALID_FIELD: ${field} must be a three-letter upper-case currency code.`);
  }
  return value;
}

function initSchema(db) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS lab_observations (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      observation_id TEXT NOT NULL,
      lab_session_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      safety_cleared INTEGER NOT NULL,
      notes TEXT NOT NULL,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, observation_id)
    );

    CREATE TABLE IF NOT EXISTS learner_fee_schedules (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      assessed_minor INTEGER NOT NULL,
      bursary_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revision INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (tenant_id, institution_id, learner_ref)
    );

    CREATE TABLE IF NOT EXISTS learner_fee_schedule_history (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      change_seq INTEGER NOT NULL,
      previous_assessed_minor INTEGER,
      previous_bursary_minor INTEGER,
      previous_currency TEXT,
      assessed_minor INTEGER NOT NULL,
      bursary_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      reason TEXT,
      changed_by TEXT NOT NULL,
      changed_at TEXT NOT NULL,
      evidence_ref TEXT,
      PRIMARY KEY (tenant_id, institution_id, learner_ref, change_seq)
    );

    CREATE TRIGGER IF NOT EXISTS trg_fee_schedule_history_no_update
    BEFORE UPDATE ON learner_fee_schedule_history
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: fee schedule history is immutable.");
    END;

    CREATE TRIGGER IF NOT EXISTS trg_fee_schedule_history_no_delete
    BEFORE DELETE ON learner_fee_schedule_history
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: fee schedule history cannot be deleted.");
    END;

    CREATE TABLE IF NOT EXISTS fee_receipts (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      receipt_ref TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      currency TEXT NOT NULL,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, receipt_ref)
    );

    CREATE TABLE IF NOT EXISTS collaboration_notes (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      thread_id TEXT NOT NULL,
      note_seq INTEGER NOT NULL,
      contributor_ref TEXT NOT NULL,
      summary TEXT NOT NULL,
      authoritative_acceptance INTEGER NOT NULL,
      recorded_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, thread_id, note_seq)
    );

    CREATE TRIGGER IF NOT EXISTS trg_fee_receipts_no_update
    BEFORE UPDATE ON fee_receipts
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: fee_receipts are immutable once recorded.");
    END;

    CREATE TRIGGER IF NOT EXISTS trg_fee_receipts_no_delete
    BEFORE DELETE ON fee_receipts
    BEGIN
      SELECT RAISE(ABORT, "APPEND_ONLY_VIOLATION: fee_receipts cannot be deleted.");
    END;

    CREATE TABLE IF NOT EXISTS compliance_reports (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      report_id TEXT NOT NULL,
      report_code TEXT NOT NULL,
      period_ref TEXT NOT NULL,
      report_digest TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      authoritative_acceptance INTEGER NOT NULL,
      generated_by TEXT NOT NULL,
      generated_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, report_id)
    );
  `);

  // Databases created before fee schedules had a revision lack the column.
  // Schedules stored then count as revision 1.
  const scheduleColumns = db.prepare("PRAGMA table_info(learner_fee_schedules)").all().map((c) => c.name);
  if (!scheduleColumns.includes("revision")) {
    db.exec("ALTER TABLE learner_fee_schedules ADD COLUMN revision INTEGER NOT NULL DEFAULT 1");
  }
}

export function createWave2AcademicFinanceCollabSlice({
  dbPath = ":memory:",
  sharedServices = null,
  offlineBridge = null,
  // Payment collection (UEP-ADR-015 scenario 1, proposed). The provider is
  // { provider_ref, charge, status }; the policy is { timeout_ms, max_attempts }
  // and comes from the institution. Without both, payments are refused.
  paymentProvider = null,
  paymentPolicy = null,
  // Disclosure control for reported counts (Stage 5.6 privacy-aware
  // aggregation): { minimum_cell_size, policy_ref } from the institution.
  // Counts below the minimum are suppressed. Without a policy, nothing is
  // suppressed and indicators say they are not privacy-controlled.
  reportingPolicy = null,
} = {}) {
  if (reportingPolicy !== null) {
    if (!Number.isInteger(reportingPolicy?.minimum_cell_size) || reportingPolicy.minimum_cell_size < 1) throw new Error("INVALID_FIELD: reportingPolicy.minimum_cell_size must be a positive whole number.");
    assertNonEmptyString(reportingPolicy.policy_ref, "reportingPolicy.policy_ref");
  }
  const db = new DatabaseSync(dbPath);
  initSchema(db);
  const paymentLedger = createExternalOperationLedger({ db });

  function paymentSetup() {
    if (typeof paymentProvider?.charge !== "function" || typeof paymentProvider?.status !== "function" || typeof paymentProvider?.provider_ref !== "string") {
      throw new Error("PAYMENT_PROVIDER_UNAVAILABLE: no payment provider is configured.");
    }
    if (!Number.isInteger(paymentPolicy?.timeout_ms) || paymentPolicy.timeout_ms <= 0 || !Number.isInteger(paymentPolicy?.max_attempts) || paymentPolicy.max_attempts <= 0) {
      throw new Error("PAYMENT_POLICY_MISSING: the institution has not set a payment timeout and attempt limit.");
    }
    return { provider: paymentProvider, policy: paymentPolicy };
  }

  const paymentScope = (context) => `${context.tenant_id}/${context.institution_id}`;

  // A receipt is recorded only once the provider has confirmed the payment.
  function recordConfirmedPayment(context, paymentId, op) {
    if (op.status !== "SUCCEEDED") return false;
    const exists = db.prepare("SELECT 1 FROM fee_receipts WHERE tenant_id = ? AND institution_id = ? AND receipt_ref = ?").get(context.tenant_id, context.institution_id, paymentId);
    if (exists) return true;
    const reqRow = db.prepare("SELECT request_json FROM external_operations WHERE tenant_id = ? AND operation_id = ?").get(paymentScope(context), paymentId);
    const req = JSON.parse(reqRow.request_json);
    db.prepare(`
      INSERT INTO fee_receipts (tenant_id, institution_id, receipt_ref, learner_ref, amount_minor, currency, authoritative_acceptance, recorded_by, recorded_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(context.tenant_id, context.institution_id, paymentId, req.learner_ref, req.amount_minor, req.currency, `payment-provider:${op.provider_result_ref}`, new Date().toISOString());
    return true;
  }

  function paymentView(paymentId, op, receiptRecorded) {
    return Object.freeze({
      payment_id: paymentId,
      status: op.status,
      attempts: op.attempts,
      max_attempts: op.max_attempts,
      provider_result_ref: op.provider_result_ref,
      receipt_recorded: receiptRecorded,
      next_step: op.status === "INDETERMINATE" ? "RECONCILE_BEFORE_RETRY" : op.status === "FAILED" ? (op.attempts < op.max_attempts ? "RETRY_ALLOWED" : "RETRY_LIMIT_REACHED") : "NONE",
    });
  }

  async function authorize({ domainId, action, resourceRef, context, mode }) {
    // Fail closed: no authorization service, an explicitly unauthenticated
    // caller, or any decision other than an explicit permit denies the action.
    if (context?.authenticated === false) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (UNAUTHENTICATED).`);
    }
    if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
    }
    const decision = await sharedServices.authorization.authorizeOperation({
      requesting_domain_id: domainId,
      action,
      resource_ref: resourceRef,
      actor_context: {
        actor_ref: context.actor_ref,
        tenant_id: context.tenant_id,
        institution_id: context.institution_id,
        roles: Array.isArray(context.roles) ? context.roles : [],
        authenticated: context.authenticated !== false,
      },
      execution_mode: mode === "OFFLINE" ? "OFFLINE" : "ONLINE",
    });
    if (!decision || decision.permitted !== true) {
      throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (${decision?.reason ?? "DENY"}).`);
    }
    return decision;
  }

  async function maybeQueueOffline({ domainId, action, payload, mode }) {
    if (String(mode).toUpperCase() !== "OFFLINE") {
      return { queued: false, authoritative_acceptance: true };
    }
    if (typeof offlineBridge?.captureOfflineCommand === "function") {
      await offlineBridge.captureOfflineCommand({ domain_id: domainId, action, payload });
    }
    return {
      queued: true,
      sync_state: "PROVISIONAL_OFFLINE",
      authoritative_acceptance: false,
    };
  }

  return Object.freeze({
    async recordLabObservation({ context, observation, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(observation, ["recorded_at"], "observation");
      assertNonEmptyString(observation?.lab_session_id, "observation.lab_session_id");
      assertNonEmptyString(observation?.learner_ref, "observation.learner_ref");
      if (typeof observation?.safety_cleared !== "boolean") {
        throw new Error("INVALID_FIELD: observation.safety_cleared must be a boolean.");
      }
      if (observation.bench_competency_recorded === true && observation.safety_cleared !== true) {
        throw new Error("LAB_SAFETY_CLEARANCE_REQUIRED: Cannot record bench competency without safety_cleared = true.");
      }

      const observationId =
        typeof observation.observation_id === "string" && observation.observation_id.trim()
          ? observation.observation_id.trim()
          : `obs-${observation.lab_session_id}-${observation.learner_ref}`;
      const notes = typeof observation.notes === "string" ? observation.notes : "";

      // An observation is never silently replaced: a second observation needs
      // its own id, so the record of an earlier one (for example a safety
      // clearance that was refused) survives. Re-sending identical content is
      // a replay.
      const checkExistingObservation = () => {
        const row = db.prepare(`
          SELECT lab_session_id, learner_ref, safety_cleared, notes, authoritative_acceptance, recorded_at
          FROM lab_observations WHERE tenant_id = ? AND institution_id = ? AND observation_id = ?
        `).get(context.tenant_id, context.institution_id, observationId);
        if (!row) return null;
        const same =
          row.lab_session_id === observation.lab_session_id &&
          row.learner_ref === observation.learner_ref &&
          Boolean(row.safety_cleared) === observation.safety_cleared &&
          row.notes === notes;
        if (!same) {
          throw new Error(`LAB_OBSERVATION_CONFLICT: Observation ${observationId} already exists with different content; record a new observation with its own observation_id.`);
        }
        return Object.freeze({
          observation_id: observationId,
          lab_session_id: row.lab_session_id,
          learner_ref: row.learner_ref,
          safety_cleared: Boolean(row.safety_cleared),
          notes: row.notes,
          authoritative_acceptance: Boolean(row.authoritative_acceptance),
          sync_state: row.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
          recorded_at: row.recorded_at,
          replayed: true,
        });
      };
      await authorize({
        domainId: "laboratories_and_practical_learning",
        action: "labs.record_lab_observation",
        resourceRef: `lab_session:${observation.lab_session_id}`,
        context,
        mode,
      });

      const preQueueReplay = checkExistingObservation();
      if (preQueueReplay) return preQueueReplay;
      const offlineMeta = await maybeQueueOffline({
        domainId: "laboratories_and_practical_learning",
        action: "labs.record_lab_observation",
        payload: { ...observation, observation_id: observationId },
        mode,
      });

      const lateReplay = checkExistingObservation();
      if (lateReplay) return lateReplay;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO lab_observations (
          tenant_id, institution_id, observation_id, lab_session_id, learner_ref,
          safety_cleared, notes, authoritative_acceptance, recorded_by, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        observationId,
        observation.lab_session_id,
        observation.learner_ref,
        observation.safety_cleared ? 1 : 0,
        notes,
        offlineMeta.authoritative_acceptance ? 1 : 0,
        context.actor_ref,
        now
      );

      return Object.freeze({
        observation_id: observationId,
        lab_session_id: observation.lab_session_id,
        learner_ref: observation.learner_ref,
        safety_cleared: observation.safety_cleared,
        notes,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
        replayed: false,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async getLabSession({ context, labSessionId }) {
      assertScope(context);
      assertNonEmptyString(labSessionId, "labSessionId");
      await authorize({ domainId: "laboratories_and_practical_learning", action: "labs.get_lab_session", resourceRef: `lab_session:${labSessionId}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(labSessionId, "labSessionId");
      const rows = db.prepare(`
        SELECT * FROM lab_observations
        WHERE tenant_id = ? AND institution_id = ? AND lab_session_id = ?
        ORDER BY recorded_at ASC, observation_id ASC
      `).all(tenantId, institutionId, labSessionId);

      const observations = rows.map((r) =>
        Object.freeze({
          ...r,
          safety_cleared: Boolean(r.safety_cleared),
          authoritative_acceptance: Boolean(r.authoritative_acceptance),
        })
      );

      return Object.freeze({
        lab_session_id: labSessionId,
        observation_count: observations.length,
        all_safety_cleared: observations.length > 0 && observations.every((o) => o.safety_cleared),
        observations: Object.freeze(observations),
      });
    },

    // Authorized, audited fee schedule changes. A change to an existing schedule
    // needs a reason, and every version is kept in append-only history. The
    // currency cannot change once receipts exist in the old currency.
    async configureLearnerFeeSchedule({ context, schedule }) {
      assertScope(context);
      refuseCallerTimes(schedule, ["updated_at", "changed_at"], "schedule");
      // What a learner is charged is a human financial decision (Stage 8.4).
      assertHumanAuthority(context, "finance.configure_fee_schedule");
      assertNonEmptyString(schedule?.learner_ref, "schedule.learner_ref");
      requireCurrencyCode(schedule?.currency, "schedule.currency");
      const assessedMinor = requireMinorUnits(schedule?.assessed_minor ?? 0, "schedule.assessed_minor", { allowZero: true });
      const bursaryMinor = requireMinorUnits(schedule?.bursary_minor ?? 0, "schedule.bursary_minor", { allowZero: true });
      if (bursaryMinor > assessedMinor) {
        throw new Error("FINANCE_BURSARY_EXCEEDS_ASSESSED: bursary_minor cannot exceed assessed_minor.");
      }

      const decision = await authorize({
        domainId: "finance_and_bursary",
        action: "finance.configure_fee_schedule",
        resourceRef: `learner:${schedule.learner_ref}`,
        context,
        mode: "ONLINE",
      });

      const previous = db.prepare(`
        SELECT assessed_minor, bursary_minor, currency FROM learner_fee_schedules
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
      `).get(context.tenant_id, context.institution_id, schedule.learner_ref);
      // A change names the revision it was based on, so a decision made on a
      // stale view of the schedule cannot silently replace a newer one.
      const expectedRevision = schedule.expected_revision ?? 0;
      if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
        throw new Error("INVALID_FIELD: schedule.expected_revision must be a non-negative integer.");
      }
      if (previous) {
        assertNonEmptyString(schedule.reason, "schedule.reason (required when changing an existing schedule)");
        if (previous.currency !== schedule.currency) {
          const other = db.prepare(`
            SELECT COUNT(*) AS cnt FROM fee_receipts
            WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND currency <> ?
          `).get(context.tenant_id, context.institution_id, schedule.learner_ref, schedule.currency).cnt;
          if (Number(other) > 0) {
            throw new Error("FINANCE_CURRENCY_MISMATCH: Receipts exist in another currency; the schedule currency cannot change.");
          }
        }
      }

      const now = new Date().toISOString();
      let newRevision;
      db.exec("BEGIN IMMEDIATE");
      try {
        // Re-read inside the transaction: authorization awaited, so another
        // change may have landed since the first read.
        const current = db.prepare(`
          SELECT assessed_minor, bursary_minor, currency, revision FROM learner_fee_schedules
          WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        `).get(context.tenant_id, context.institution_id, schedule.learner_ref);
        const currentRevision = current ? Number(current.revision) : 0;
        if (currentRevision !== expectedRevision || Boolean(current) !== Boolean(previous)) {
          throw new Error(
            `FEE_SCHEDULE_REVISION_CONFLICT: The schedule for ${schedule.learner_ref} is at revision ${currentRevision}, not ${expectedRevision}; read it again before changing it.`
          );
        }
        if (current && current.currency !== schedule.currency) {
          const other = db.prepare(`
            SELECT COUNT(*) AS cnt FROM fee_receipts
            WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND currency <> ?
          `).get(context.tenant_id, context.institution_id, schedule.learner_ref, schedule.currency).cnt;
          if (Number(other) > 0) {
            throw new Error("FINANCE_CURRENCY_MISMATCH: Receipts exist in another currency; the schedule currency cannot change.");
          }
        }
        newRevision = currentRevision + 1;
        const write = current
          ? db.prepare(`
              UPDATE learner_fee_schedules
              SET assessed_minor = ?, bursary_minor = ?, currency = ?, updated_at = ?, revision = ?
              WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND revision = ?
            `).run(assessedMinor, bursaryMinor, schedule.currency, now, newRevision, context.tenant_id, context.institution_id, schedule.learner_ref, currentRevision)
          : db.prepare(`
              INSERT INTO learner_fee_schedules (
                tenant_id, institution_id, learner_ref, assessed_minor, bursary_minor, currency, updated_at, revision
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 1)
            `).run(context.tenant_id, context.institution_id, schedule.learner_ref, assessedMinor, bursaryMinor, schedule.currency, now);
        if (write.changes !== 1) {
          throw new Error(`FEE_SCHEDULE_REVISION_CONFLICT: The schedule for ${schedule.learner_ref} changed while this change was being made.`);
        }
        const { seq } = db.prepare(`
          SELECT COALESCE(MAX(change_seq), 0) + 1 AS seq FROM learner_fee_schedule_history
          WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        `).get(context.tenant_id, context.institution_id, schedule.learner_ref);
        db.prepare(`
          INSERT INTO learner_fee_schedule_history (
            tenant_id, institution_id, learner_ref, change_seq, previous_assessed_minor, previous_bursary_minor,
            previous_currency, assessed_minor, bursary_minor, currency, reason, changed_by, changed_at, evidence_ref
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          context.tenant_id,
          context.institution_id,
          schedule.learner_ref,
          seq,
          current?.assessed_minor ?? null,
          current?.bursary_minor ?? null,
          current?.currency ?? null,
          assessedMinor,
          bursaryMinor,
          schedule.currency,
          schedule.reason ?? null,
          context.actor_ref,
          now,
          decision?.evidence_ref ?? null
        );
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      return Object.freeze({
        learner_ref: schedule.learner_ref,
        assessed_minor: assessedMinor,
        bursary_minor: bursaryMinor,
        currency: schedule.currency,
        updated_at: now,
        revision: newRevision,
      });
    },

    async recordFeeReceipt({ context, receipt, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(receipt, ["recorded_at"], "receipt");
      assertNonEmptyString(receipt?.learner_ref, "receipt.learner_ref");
      assertNonEmptyString(receipt?.receipt_ref, "receipt.receipt_ref");
      requireCurrencyCode(receipt?.currency, "receipt.currency");
      const amountMinor = requireMinorUnits(receipt.amount_minor, "receipt.amount_minor", { allowZero: false });

      // A receipt reference is recorded once. Re-sending the same receipt is a
      // replay; different figures under the same reference are refused, and
      // nothing is queued offline or written for them.
      // The check runs only after authorization, so an unauthorized caller
      // learns nothing about which receipts exist.
      const checkExistingReceipt = () => {
        const row = db.prepare(`
          SELECT learner_ref, amount_minor, currency, authoritative_acceptance, recorded_at FROM fee_receipts
          WHERE tenant_id = ? AND institution_id = ? AND receipt_ref = ?
        `).get(context.tenant_id, context.institution_id, receipt.receipt_ref);
        if (!row) return null;
        if (row.learner_ref !== receipt.learner_ref || Number(row.amount_minor) !== amountMinor || row.currency !== receipt.currency) {
          throw new Error(`FINANCE_RECEIPT_REF_CONFLICT: Receipt ${receipt.receipt_ref} is already recorded with different details.`);
        }
        return Object.freeze({
          receipt_ref: receipt.receipt_ref,
          learner_ref: row.learner_ref,
          amount_minor: Number(row.amount_minor),
          currency: row.currency,
          authoritative_acceptance: Boolean(row.authoritative_acceptance),
          sync_state: row.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
          recorded_at: row.recorded_at,
          replayed: true,
        });
      };
      await authorize({
        domainId: "finance_and_bursary",
        action: "finance.record_fee_receipt",
        resourceRef: `learner:${receipt.learner_ref}`,
        context,
        mode,
      });

      const schedule = db.prepare(`
        SELECT currency FROM learner_fee_schedules
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
      `).get(context.tenant_id, context.institution_id, receipt.learner_ref);
      if (schedule && schedule.currency !== receipt.currency) {
        throw new Error(
          `FINANCE_CURRENCY_MISMATCH: Receipt currency ${receipt.currency} does not match the fee schedule currency ${schedule.currency}.`
        );
      }

      const preQueueReceipt = checkExistingReceipt();
      if (preQueueReceipt) return preQueueReceipt;
      const offlineMeta = await maybeQueueOffline({
        domainId: "finance_and_bursary",
        action: "finance.record_fee_receipt",
        payload: receipt,
        mode,
      });

      const lateReceipt = checkExistingReceipt();
      if (lateReceipt) return lateReceipt;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO fee_receipts (
          tenant_id, institution_id, receipt_ref, learner_ref, amount_minor,
          currency, authoritative_acceptance, recorded_by, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        receipt.receipt_ref,
        receipt.learner_ref,
        amountMinor,
        receipt.currency,
        offlineMeta.authoritative_acceptance ? 1 : 0,
        context.actor_ref,
        now
      );

      return Object.freeze({
        receipt_ref: receipt.receipt_ref,
        learner_ref: receipt.learner_ref,
        amount_minor: amountMinor,
        currency: receipt.currency,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
        replayed: false,
      });
    },

    // Collects a payment through the provider. A timeout or cut-off call is
    // INDETERMINATE: no receipt, no retry until reconciled.
    async collectFeePayment({ context, payment, mode = "ONLINE" }) {
      assertScope(context);
      if (String(mode).toUpperCase() === "OFFLINE") throw new Error("PAYMENT_OFFLINE_FORBIDDEN: payments need the provider online.");
      assertNonEmptyString(payment?.payment_id, "payment.payment_id");
      assertNonEmptyString(payment?.learner_ref, "payment.learner_ref");
      requireCurrencyCode(payment?.currency, "payment.currency");
      const amountMinor = requireMinorUnits(payment.amount_minor, "payment.amount_minor", { allowZero: false });
      const { provider, policy } = paymentSetup();
      await authorize({ domainId: "finance_and_bursary", action: "finance.collect_fee_payment", resourceRef: `learner:${payment.learner_ref}`, context, mode: "ONLINE" });
      const schedule = db.prepare("SELECT currency FROM learner_fee_schedules WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?").get(context.tenant_id, context.institution_id, payment.learner_ref);
      if (schedule && schedule.currency !== payment.currency) {
        throw new Error(`FINANCE_CURRENCY_MISMATCH: Payment currency ${payment.currency} does not match the fee schedule currency ${schedule.currency}.`);
      }
      const request = { learner_ref: payment.learner_ref, amount_minor: amountMinor, currency: payment.currency };
      const op = await paymentLedger.submit({
        tenantId: paymentScope(context), operationId: payment.payment_id, providerRef: provider.provider_ref, request,
        call: (args) => provider.charge(args), timeoutMs: policy.timeout_ms, maxAttempts: policy.max_attempts,
      });
      return paymentView(payment.payment_id, op, recordConfirmedPayment(context, payment.payment_id, op));
    },

    async reconcileFeePayment({ context, paymentId }) {
      assertScope(context);
      assertNonEmptyString(paymentId, "paymentId");
      const { provider } = paymentSetup();
      await authorize({ domainId: "finance_and_bursary", action: "finance.reconcile_fee_payment", resourceRef: `payment:${paymentId}`, context, mode: "ONLINE" });
      const op = await paymentLedger.reconcile({ tenantId: paymentScope(context), operationId: paymentId, statusQuery: (args) => provider.status(args) });
      return paymentView(paymentId, op, recordConfirmedPayment(context, paymentId, op));
    },

    async retryFeePayment({ context, paymentId }) {
      assertScope(context);
      assertNonEmptyString(paymentId, "paymentId");
      const { provider, policy } = paymentSetup();
      await authorize({ domainId: "finance_and_bursary", action: "finance.retry_fee_payment", resourceRef: `payment:${paymentId}`, context, mode: "ONLINE" });
      const op = await paymentLedger.retry({ tenantId: paymentScope(context), operationId: paymentId, call: (args) => provider.charge(args), timeoutMs: policy.timeout_ms });
      return paymentView(paymentId, op, recordConfirmedPayment(context, paymentId, op));
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async getLearnerFeeBalance({ context, learnerRef }) {
      assertScope(context);
      assertNonEmptyString(learnerRef, "learnerRef");
      await authorize({ domainId: "finance_and_bursary", action: "finance.get_learner_fee_balance", resourceRef: `learner:${learnerRef}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(learnerRef, "learnerRef");

      const sched = db.prepare(`
        SELECT * FROM learner_fee_schedules
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
      `).get(tenantId, institutionId, learnerRef);

      const receipts = db.prepare(`
        SELECT * FROM fee_receipts
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY recorded_at ASC, receipt_ref ASC
      `).all(tenantId, institutionId, learnerRef);

      const assessedMinor = sched ? Number(sched.assessed_minor) : 0;
      const bursaryMinor = sched ? Number(sched.bursary_minor) : 0;
      // Only authoritatively accepted receipts reduce the balance. Receipts
      // captured offline are reported separately until they are accepted.
      const accepted = receipts.filter((r) => Number(r.authoritative_acceptance) === 1);
      const provisional = receipts.filter((r) => Number(r.authoritative_acceptance) !== 1);
      const paidMinor = accepted.reduce((sum, r) => sum + Number(r.amount_minor), 0);
      const provisionalMinor = provisional.reduce((sum, r) => sum + Number(r.amount_minor), 0);
      const netMinor = assessedMinor - bursaryMinor - paidMinor;
      const balanceMinor = Math.max(0, netMinor);
      const creditMinor = Math.max(0, -netMinor);
      const currencies = new Set([...(sched ? [sched.currency] : []), ...receipts.map((r) => r.currency)]);
      if (currencies.size > 1) {
        throw new Error("FINANCE_CURRENCY_MISMATCH: This learner's fee records use more than one currency; the balance cannot be computed.");
      }
      const currency = currencies.size === 1 ? [...currencies][0] : null;

      return Object.freeze({
        learner_ref: learnerRef,
        currency,
        assessed_minor: assessedMinor,
        bursary_minor: bursaryMinor,
        schedule_revision: sched ? Number(sched.revision) : 0,
        paid_minor: paidMinor,
        provisional_unaccepted_minor: provisionalMinor,
        balance_minor: balanceMinor,
        credit_minor: creditMinor,
        receipt_count: receipts.length,
        receipts: Object.freeze(
          receipts.map((r) => Object.freeze({ ...r, authoritative_acceptance: Boolean(r.authoritative_acceptance) }))
        ),
      });
    },

    async postCollaborationNote({ context, note, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(note, ["recorded_at"], "note");
      assertNonEmptyString(note?.thread_id, "note.thread_id");
      assertNonEmptyString(note?.contributor_ref, "note.contributor_ref");
      assertNonEmptyString(note?.summary, "note.summary");
      const noteSeq = Number(note.note_seq);
      if (!Number.isInteger(noteSeq) || noteSeq <= 0) {
        throw new Error("INVALID_FIELD: note.note_seq must be a positive integer.");
      }

      // A note's place in its thread is taken once. The same note again is a
      // replay; a different note at a taken position is refused.
      const checkExistingNote = () => {
        const row = db.prepare(`
          SELECT contributor_ref, summary, authoritative_acceptance, recorded_at FROM collaboration_notes
          WHERE tenant_id = ? AND institution_id = ? AND thread_id = ? AND note_seq = ?
        `).get(context.tenant_id, context.institution_id, note.thread_id, noteSeq);
        if (!row) return null;
        if (row.contributor_ref !== note.contributor_ref || row.summary !== note.summary) {
          throw new Error(`COLLABORATION_NOTE_SEQ_CONFLICT: Thread ${note.thread_id} already has a different note at position ${noteSeq}.`);
        }
        return Object.freeze({
          thread_id: note.thread_id,
          note_seq: noteSeq,
          contributor_ref: row.contributor_ref,
          summary: row.summary,
          authoritative_acceptance: Boolean(row.authoritative_acceptance),
          sync_state: row.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
          recorded_at: row.recorded_at,
          replayed: true,
        });
      };
      await authorize({
        domainId: "collaboration",
        action: "collaboration.post_collaboration_note",
        resourceRef: `thread:${note.thread_id}`,
        context,
        mode,
      });

      const preQueueNote = checkExistingNote();
      if (preQueueNote) return preQueueNote;
      const offlineMeta = await maybeQueueOffline({
        domainId: "collaboration",
        action: "collaboration.post_collaboration_note",
        payload: note,
        mode,
      });

      const lateNote = checkExistingNote();
      if (lateNote) return lateNote;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO collaboration_notes (
          tenant_id, institution_id, thread_id, note_seq, contributor_ref,
          summary, authoritative_acceptance, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        note.thread_id,
        noteSeq,
        note.contributor_ref,
        note.summary,
        offlineMeta.authoritative_acceptance ? 1 : 0,
        now
      );

      return Object.freeze({
        thread_id: note.thread_id,
        note_seq: noteSeq,
        contributor_ref: note.contributor_ref,
        summary: note.summary,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        recorded_at: now,
        replayed: false,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listThreadNotes({ context, threadId }) {
      assertScope(context);
      assertNonEmptyString(threadId, "threadId");
      await authorize({ domainId: "collaboration", action: "collaboration.list_thread_notes", resourceRef: `thread:${threadId}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(threadId, "threadId");
      const rows = db.prepare(`
        SELECT * FROM collaboration_notes
        WHERE tenant_id = ? AND institution_id = ? AND thread_id = ?
        ORDER BY note_seq ASC
      `).all(tenantId, institutionId, threadId);
      return Object.freeze(
        rows.map((r) => Object.freeze({ ...r, authoritative_acceptance: Boolean(r.authoritative_acceptance) }))
      );
    },

    async generateComplianceReport({ context, report, mode = "ONLINE" }) {
      assertScope(context);
      refuseCallerTimes(report, ["generated_at"], "report");
      assertNonEmptyString(report?.report_code, "report.report_code");
      assertNonEmptyString(report?.period_ref, "report.period_ref");

      await authorize({
        domainId: "analytics_and_reporting",
        action: "analytics.generate_compliance_report",
        resourceRef: `institution:${context.institution_id}`,
        context,
        mode,
      });

      const offlineMeta = await maybeQueueOffline({
        domainId: "analytics_and_reporting",
        action: "analytics.generate_compliance_report",
        payload: report,
        mode,
      });

      const labCount = db.prepare(`SELECT COUNT(*) AS cnt FROM lab_observations WHERE tenant_id = ? AND institution_id = ?`).get(context.tenant_id, context.institution_id).cnt;
      const labClearedCount = db.prepare(`SELECT COUNT(*) AS cnt FROM lab_observations WHERE tenant_id = ? AND institution_id = ? AND safety_cleared = 1`).get(context.tenant_id, context.institution_id).cnt;
      const receiptCount = db.prepare(`SELECT COUNT(*) AS cnt FROM fee_receipts WHERE tenant_id = ? AND institution_id = ?`).get(context.tenant_id, context.institution_id).cnt;
      const noteCount = db.prepare(`SELECT COUNT(*) AS cnt FROM collaboration_notes WHERE tenant_id = ? AND institution_id = ?`).get(context.tenant_id, context.institution_id).cnt;

      const metrics = Object.freeze({
        lab_observations_total: Number(labCount),
        lab_safety_cleared_total: Number(labClearedCount),
        fee_receipts_total: Number(receiptCount),
        collaboration_notes_total: Number(noteCount),
      });

      const reportId =
        typeof report.report_id === "string" && report.report_id.trim()
          ? report.report_id.trim()
          : `rpt-${report.report_code}-${report.period_ref}`;
      const now = new Date().toISOString();
      const metricsJson = JSON.stringify(metrics);
      const reportDigest = crypto
        .createHash("sha256")
        .update(`${context.tenant_id}|${context.institution_id}|${report.report_code}|${report.period_ref}|${metricsJson}`)
        .digest("hex");

      // A generated report is never overwritten. Generating it again with the
      // same figures is a replay; different figures need a new report id.
      const prior = db.prepare(`SELECT report_digest, generated_at FROM compliance_reports WHERE tenant_id = ? AND institution_id = ? AND report_id = ?`)
        .get(context.tenant_id, context.institution_id, reportId);
      if (prior) {
        if (prior.report_digest !== reportDigest) {
          throw new Error(`REPORT_ALREADY_GENERATED: ${reportId} was generated at ${prior.generated_at} with different figures; use a new report_id for a revision.`);
        }
        return Object.freeze({
          report_id: reportId, report_code: report.report_code, period_ref: report.period_ref, report_digest: reportDigest, metrics,
          authoritative_acceptance: offlineMeta.authoritative_acceptance, sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
          generated_at: prior.generated_at, replayed: true,
        });
      }
      db.prepare(`
        INSERT INTO compliance_reports (
          tenant_id, institution_id, report_id, report_code, period_ref,
          report_digest, metrics_json, authoritative_acceptance, generated_by, generated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        context.tenant_id,
        context.institution_id,
        reportId,
        report.report_code,
        report.period_ref,
        reportDigest,
        metricsJson,
        offlineMeta.authoritative_acceptance ? 1 : 0,
        context.actor_ref,
        now
      );

      return Object.freeze({
        report_id: reportId,
        report_code: report.report_code,
        period_ref: report.period_ref,
        report_digest: reportDigest,
        metrics,
        authoritative_acceptance: offlineMeta.authoritative_acceptance,
        sync_state: offlineMeta.authoritative_acceptance ? "ACCEPTED_ONLINE" : "PROVISIONAL_OFFLINE",
        generated_at: now,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async getCohortIndicators({ context, cohortId }) {
      assertScope(context);
      assertNonEmptyString(cohortId, "cohortId");
      await authorize({ domainId: "analytics_and_reporting", action: "analytics.get_cohort_indicators", resourceRef: `cohort:${cohortId}`, context, mode: "ONLINE" });
      const tenantId = context.tenant_id;
      const institutionId = context.institution_id;
      assertNonEmptyString(cohortId, "cohortId");

      const labRows = db.prepare(`
        SELECT safety_cleared FROM lab_observations
        WHERE tenant_id = ? AND institution_id = ?
      `).all(tenantId, institutionId);
      const receiptRows = db.prepare(`
        SELECT amount_minor FROM fee_receipts
        WHERE tenant_id = ? AND institution_id = ?
      `).all(tenantId, institutionId);
      const noteRows = db.prepare(`
        SELECT note_seq FROM collaboration_notes
        WHERE tenant_id = ? AND institution_id = ?
      `).all(tenantId, institutionId);

      // With no observations there is no clearance rate: it is reported as
      // missing, never as fully cleared.
      const labSafetyClearanceRate =
        labRows.length > 0
          ? Number((labRows.filter((r) => Number(r.safety_cleared) === 1).length / labRows.length).toFixed(4))
          : null;
      const totalCollectedMinor = receiptRows.reduce((acc, r) => acc + Number(r.amount_minor), 0);

      const min = reportingPolicy?.minimum_cell_size ?? null;
      const small = (n) => min !== null && n > 0 && n < min;
      const suppressed = [];
      const guard = (name, value, basisCount) => {
        if (small(basisCount)) { suppressed.push(name); return null; }
        return value;
      };
      return Object.freeze({
        cohort_id: cohortId,
        institution_id: institutionId,
        // No cohort membership is recorded, so figures cover the institution.
        computed_over: "INSTITUTION",
        privacy_scoped: min !== null,
        disclosure_control: min !== null ? Object.freeze({ policy_ref: reportingPolicy.policy_ref, minimum_cell_size: min }) : "NOT_CONFIGURED",
        lab_observations_count: guard("lab_observations_count", labRows.length, labRows.length),
        lab_safety_clearance_rate: guard("lab_safety_clearance_rate", labSafetyClearanceRate, labRows.length),
        total_fee_receipts_count: guard("total_fee_receipts_count", receiptRows.length, receiptRows.length),
        total_collected_minor: guard("total_collected_minor", totalCollectedMinor, receiptRows.length),
        collaboration_notes_count: guard("collaboration_notes_count", noteRows.length, noteRows.length),
        suppressed_fields: Object.freeze(suppressed),
      });
    },

    close() {
      db.close();
    },
  });
}
