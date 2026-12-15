// External operations whose outcome can be uncertain: a request sent to a
// provider (for example a payment) that may time out or be cut off after the
// provider received it.
//
// Reference behaviour for UEP-ADR-015 5.4, 5.7 and scenario 1, which is
// PROPOSED and not approved; no conformance is claimed:
// - a request accepted for processing is not a completed outcome;
// - a timeout or interrupted call is INDETERMINATE, never success or failure;
// - an indeterminate operation cannot be retried until its status has been
//   reconciled with the provider;
// - every attempt reuses the same idempotency key, and retries are bounded by
//   a limit the caller supplies. The timeout is also supplied by the caller;
//   no default is assumed.
export const EXTERNAL_OPERATION_STATUS = Object.freeze({
  SUCCEEDED: "SUCCEEDED",
  FAILED: "FAILED",
  INDETERMINATE: "INDETERMINATE",
});

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  return value.trim();
}

function requirePositiveInteger(value, field) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`EXTERNAL_OPERATION_POLICY_MISSING: ${field} must be a positive whole number set by policy.`);
  return value;
}

export function initExternalOperationSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS external_operations (
      tenant_id TEXT NOT NULL, operation_id TEXT NOT NULL, provider_ref TEXT NOT NULL, idempotency_key TEXT NOT NULL,
      request_json TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER NOT NULL, max_attempts INTEGER NOT NULL,
      provider_result_ref TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, operation_id)
    );
    CREATE TABLE IF NOT EXISTS external_operation_attempts (
      tenant_id TEXT NOT NULL, operation_id TEXT NOT NULL, sequence INTEGER NOT NULL, kind TEXT NOT NULL,
      outcome TEXT NOT NULL, detail TEXT, at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, operation_id, sequence)
    );
    CREATE TRIGGER IF NOT EXISTS trg_external_operation_attempts_immutable BEFORE UPDATE ON external_operation_attempts
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: operation attempts are immutable.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_external_operation_attempts_no_delete BEFORE DELETE ON external_operation_attempts
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: operation attempts cannot be deleted.'); END;
    CREATE TRIGGER IF NOT EXISTS trg_external_operations_terms_fixed
    BEFORE UPDATE OF provider_ref, idempotency_key, request_json, max_attempts ON external_operations
    BEGIN SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: an operation''s request cannot be changed.'); END;
  `);
}

export function createExternalOperationLedger({ db, now = () => Date.now() }) {
  initExternalOperationSchema(db);
  const iso = () => new Date(now()).toISOString();

  function load(tenantId, operationId) {
    const row = db.prepare("SELECT * FROM external_operations WHERE tenant_id = ? AND operation_id = ?").get(tenantId, operationId);
    if (!row) throw new Error(`EXTERNAL_OPERATION_NOT_FOUND: ${operationId}`);
    return row;
  }

  function log(tenantId, operationId, kind, outcome, detail) {
    const last = db.prepare("SELECT MAX(sequence) AS n FROM external_operation_attempts WHERE tenant_id = ? AND operation_id = ?").get(tenantId, operationId);
    db.prepare("INSERT INTO external_operation_attempts (tenant_id, operation_id, sequence, kind, outcome, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(tenantId, operationId, (last?.n ?? 0) + 1, kind, outcome, detail ?? null, iso());
  }

  function setStatus(tenantId, operationId, status, resultRef, attemptsDelta) {
    db.prepare("UPDATE external_operations SET status = ?, provider_result_ref = COALESCE(?, provider_result_ref), attempts = attempts + ?, updated_at = ? WHERE tenant_id = ? AND operation_id = ?")
      .run(status, resultRef ?? null, attemptsDelta, iso(), tenantId, operationId);
  }

  async function attempt(row, call, timeoutMs) {
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), timeoutMs); });
    try {
      const res = await Promise.race([call({ idempotency_key: row.idempotency_key, request: JSON.parse(row.request_json) }), timeout]);
      if (res?.status === "SUCCEEDED") return { status: "SUCCEEDED", ref: requireText(res.provider_ref, "provider_ref"), detail: null };
      if (res?.status === "FAILED") return { status: "FAILED", ref: res.provider_ref ?? null, detail: res.reason ?? "provider declined" };
      return { status: "INDETERMINATE", ref: null, detail: "provider gave no definite outcome" };
    } catch (err) {
      return { status: "INDETERMINATE", ref: null, detail: err instanceof Error ? err.message : "call interrupted" };
    } finally {
      clearTimeout(timer);
    }
  }

  function view(row) {
    return Object.freeze({
      operation_id: row.operation_id, status: row.status, attempts: row.attempts, max_attempts: row.max_attempts,
      provider_result_ref: row.provider_result_ref, idempotency_key: row.idempotency_key,
    });
  }

  return Object.freeze({
    async submit({ tenantId, operationId, providerRef, request, call, timeoutMs, maxAttempts }) {
      const t = requireText(tenantId, "tenantId");
      const id = requireText(operationId, "operationId");
      requirePositiveInteger(timeoutMs, "timeoutMs");
      requirePositiveInteger(maxAttempts, "maxAttempts");
      if (typeof call !== "function") throw new Error("EXTERNAL_PROVIDER_UNAVAILABLE: no provider call was supplied.");
      if (db.prepare("SELECT 1 FROM external_operations WHERE tenant_id = ? AND operation_id = ?").get(t, id)) throw new Error(`EXTERNAL_OPERATION_EXISTS: ${id}; use retry or reconcile.`);
      const idempotencyKey = `${t}:${id}`;
      db.prepare("INSERT INTO external_operations (tenant_id, operation_id, provider_ref, idempotency_key, request_json, status, attempts, max_attempts, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'INDETERMINATE', 0, ?, ?, ?)")
        .run(t, id, requireText(providerRef, "providerRef"), idempotencyKey, JSON.stringify(request ?? {}), maxAttempts, iso(), iso());
      // Recorded as INDETERMINATE before the call, so a crash mid-call never
      // leaves a request that looks unsent.
      const r = await attempt(load(t, id), call, timeoutMs);
      setStatus(t, id, r.status, r.ref, 1);
      log(t, id, "SUBMIT", r.status, r.detail);
      return view(load(t, id));
    },

    // Only after a definite failure, and within the limit.
    async retry({ tenantId, operationId, call, timeoutMs }) {
      const row = load(requireText(tenantId, "tenantId"), requireText(operationId, "operationId"));
      requirePositiveInteger(timeoutMs, "timeoutMs");
      if (row.status === "INDETERMINATE") throw new Error(`EXTERNAL_OUTCOME_INDETERMINATE: ${operationId} must be reconciled with the provider before any retry.`);
      if (row.status === "SUCCEEDED") throw new Error(`EXTERNAL_OPERATION_ALREADY_SUCCEEDED: ${operationId}`);
      if (row.attempts >= row.max_attempts) throw new Error(`EXTERNAL_RETRY_LIMIT_REACHED: ${operationId} used ${row.attempts} of ${row.max_attempts} attempts.`);
      const r = await attempt(row, call, timeoutMs);
      setStatus(tenantId, operationId, r.status, r.ref, 1);
      log(tenantId, operationId, "RETRY", r.status, r.detail);
      return view(load(tenantId, operationId));
    },

    // Asks the provider what happened, by idempotency key. NOT_FOUND means the
    // provider never received it, so it is a definite failure. Anything else
    // unclear stays INDETERMINATE.
    async reconcile({ tenantId, operationId, statusQuery }) {
      const row = load(requireText(tenantId, "tenantId"), requireText(operationId, "operationId"));
      if (row.status !== "INDETERMINATE") return view(row);
      if (typeof statusQuery !== "function") throw new Error("EXTERNAL_PROVIDER_UNAVAILABLE: no status query was supplied.");
      let res;
      try {
        res = await statusQuery({ idempotency_key: row.idempotency_key });
      } catch (err) {
        log(tenantId, operationId, "RECONCILE", "INDETERMINATE", err instanceof Error ? err.message : "status query failed");
        return view(row);
      }
      let status = "INDETERMINATE";
      if (res?.status === "SUCCEEDED") status = "SUCCEEDED";
      else if (res?.status === "FAILED" || res?.status === "NOT_FOUND") status = "FAILED";
      setStatus(tenantId, operationId, status, status === "SUCCEEDED" ? requireText(res.provider_ref, "provider_ref") : null, 0);
      log(tenantId, operationId, "RECONCILE", status, res?.status ?? "no answer");
      return view(load(tenantId, operationId));
    },

    get({ tenantId, operationId }) {
      return view(load(tenantId, operationId));
    },

    history({ tenantId, operationId }) {
      return db.prepare("SELECT sequence, kind, outcome, detail, at FROM external_operation_attempts WHERE tenant_id = ? AND operation_id = ? ORDER BY sequence")
        .all(tenantId, operationId).map((r) => Object.freeze({ ...r }));
    },
  });
}
