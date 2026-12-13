import { randomUUID } from "node:crypto";

export const DEVICE_REGISTRATION_STATE = Object.freeze({
  UNREGISTERED: "UNREGISTERED",
  PROVISIONING: "PROVISIONING",
  ACTIVE: "ACTIVE",
  RESTRICTED: "RESTRICTED",
  REVOCATION_PENDING: "REVOCATION_PENDING",
  REVOKED: "REVOKED",
  RETIRED: "RETIRED"
});

const TERMINAL_STATES = new Set([
  DEVICE_REGISTRATION_STATE.REVOKED,
  DEVICE_REGISTRATION_STATE.RETIRED
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  [DEVICE_REGISTRATION_STATE.UNREGISTERED]: new Set([
    DEVICE_REGISTRATION_STATE.PROVISIONING
  ]),
  [DEVICE_REGISTRATION_STATE.PROVISIONING]: new Set([
    DEVICE_REGISTRATION_STATE.ACTIVE,
    DEVICE_REGISTRATION_STATE.RESTRICTED,
    DEVICE_REGISTRATION_STATE.REVOKED,
    DEVICE_REGISTRATION_STATE.RETIRED
  ]),
  [DEVICE_REGISTRATION_STATE.ACTIVE]: new Set([
    DEVICE_REGISTRATION_STATE.RESTRICTED,
    DEVICE_REGISTRATION_STATE.REVOCATION_PENDING,
    DEVICE_REGISTRATION_STATE.REVOKED,
    DEVICE_REGISTRATION_STATE.RETIRED
  ]),
  [DEVICE_REGISTRATION_STATE.RESTRICTED]: new Set([
    DEVICE_REGISTRATION_STATE.ACTIVE,
    DEVICE_REGISTRATION_STATE.REVOCATION_PENDING,
    DEVICE_REGISTRATION_STATE.REVOKED,
    DEVICE_REGISTRATION_STATE.RETIRED
  ]),
  [DEVICE_REGISTRATION_STATE.REVOCATION_PENDING]: new Set([
    DEVICE_REGISTRATION_STATE.REVOKED,
    DEVICE_REGISTRATION_STATE.RETIRED
  ]),
  [DEVICE_REGISTRATION_STATE.REVOKED]: new Set(),
  [DEVICE_REGISTRATION_STATE.RETIRED]: new Set()
});

function requireNonEmpty(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new TypeError(`${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function requireIso(value, fieldName) {
  const text = requireNonEmpty(value, fieldName);
  if (!Number.isFinite(Date.parse(text))) {
    throw new TypeError(`${fieldName} must be a valid ISO-8601 timestamp.`);
  }
  return text;
}

function scopeKey(tenantId, deviceId) {
  return `${tenantId}::${deviceId}`;
}

export function isTerminalDeviceRegistrationState(state) {
  return TERMINAL_STATES.has(state);
}

/**
 * Manages server-recognized device registration records, scoped institutional
 * assignments, credential version tracking, revocation, and reassignment.
 */
export function createSqliteDeviceRegistrationStore(db) {
  if (!db || typeof db.exec !== "function" || typeof db.prepare !== "function") {
    throw new TypeError("A valid SQLite database instance is required.");
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS offline_device_registrations (
      scope_key TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      record_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS offline_device_registration_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope_key TEXT NOT NULL,
      event_json TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
  `);
  const selectAllRegs = db.prepare("SELECT scope_key, record_json FROM offline_device_registrations");
  const upsertReg = db.prepare(`
    INSERT INTO offline_device_registrations (scope_key, tenant_id, device_id, record_json, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(scope_key) DO UPDATE SET
      record_json = excluded.record_json,
      updated_at = excluded.updated_at
  `);
  const selectAllAudit = db.prepare("SELECT scope_key, event_json FROM offline_device_registration_audit ORDER BY id ASC");
  const insertAudit = db.prepare(
    "INSERT INTO offline_device_registration_audit (scope_key, event_json, recorded_at) VALUES (?, ?, ?)"
  );

  return Object.freeze({
    loadRegistrations() {
      const map = new Map();
      for (const row of selectAllRegs.all()) {
        map.set(row.scope_key, JSON.parse(row.record_json));
      }
      return map;
    },
    saveRegistration(key, record) {
      upsertReg.run(key, record.tenant_id, record.device_id, JSON.stringify(record), record.updated_at);
    },
    loadAuditHistory() {
      const map = new Map();
      for (const row of selectAllAudit.all()) {
        const list = map.get(row.scope_key) ?? [];
        list.push(Object.freeze(JSON.parse(row.event_json)));
        map.set(row.scope_key, list);
      }
      return map;
    },
    appendAuditEvent(key, eventObj) {
      insertAudit.run(key, JSON.stringify(eventObj), eventObj.occurred_at);
    }
  });
}

export function createDeviceRegistrationService({
  nowFn = () => new Date().toISOString(),
  registrationStore = null
} = {}) {
  if (typeof nowFn !== "function") {
    throw new TypeError("nowFn must be a function.");
  }

  const registry = registrationStore?.loadRegistrations?.() ?? new Map();
  const auditHistory = registrationStore?.loadAuditHistory?.() ?? new Map();

  function persistState(key, rec, auditEntry = null) {
    if (registrationStore?.saveRegistration) {
      registrationStore.saveRegistration(key, rec);
    }
    if (auditEntry && registrationStore?.appendAuditEvent) {
      registrationStore.appendAuditEvent(key, auditEntry);
    }
  }

  function appendAudit(key, entry) {
    const list = auditHistory.get(key) ?? [];
    const frozen = Object.freeze({ ...entry });
    list.push(frozen);
    auditHistory.set(key, list);
    const currentRec = registry.get(key);
    if (currentRec) {
      persistState(key, currentRec, frozen);
    }
  }

  function snapshotRecord(rec) {
    if (!rec) return null;
    return Object.freeze({
      ...rec,
      permitted_operations: Object.freeze([...rec.permitted_operations])
    });
  }

  function transitionState(key, nextState, { actor_ref, reason, evidence_ref = null, occurred_at = nowFn() }) {
    const current = registry.get(key);
    if (!current) {
      throw new Error("Device registration record not found.");
    }
    const allowed = ALLOWED_TRANSITIONS[current.state];
    if (!allowed || !allowed.has(nextState)) {
      throw new Error(
        `Illegal device registration transition from ${current.state} to ${nextState}.`
      );
    }
    const actor = requireNonEmpty(actor_ref, "actor_ref");
    const why = requireNonEmpty(reason, "reason");
    const ts = requireIso(occurred_at, "occurred_at");

    const updated = {
      ...current,
      state: nextState,
      updated_at: ts,
      ...(nextState === DEVICE_REGISTRATION_STATE.REVOKED || nextState === DEVICE_REGISTRATION_STATE.RETIRED
        ? {
            terminated_at: ts,
            termination_reason: why,
            termination_evidence_ref: evidence_ref ? requireNonEmpty(evidence_ref, "evidence_ref") : null
          }
        : {})
    };

    registry.set(key, updated);
    appendAudit(key, {
      audit_id: `dev-aud-${randomUUID()}`,
      tenant_id: updated.tenant_id,
      institution_id: updated.institution_id,
      device_id: updated.device_id,
      from_state: current.state,
      to_state: nextState,
      credential_version: updated.credential_version,
      actor_ref: actor,
      reason: why,
      evidence_ref: evidence_ref ? requireNonEmpty(evidence_ref, "evidence_ref") : null,
      occurred_at: ts
    });

    return snapshotRecord(updated);
  }

  function beginProvisioning({
    tenant_id,
    institution_id,
    device_id,
    credential_key_id,
    permitted_operations = [],
    registration_evidence_ref,
    actor_ref,
    occurred_at = nowFn()
  }) {
    const tenantId = requireNonEmpty(tenant_id, "tenant_id");
    const institutionId = requireNonEmpty(institution_id, "institution_id");
    const deviceId = requireNonEmpty(device_id, "device_id");
    const keyId = requireNonEmpty(credential_key_id, "credential_key_id");
    const evidenceRef = requireNonEmpty(registration_evidence_ref, "registration_evidence_ref");
    const actor = requireNonEmpty(actor_ref, "actor_ref");
    const ts = requireIso(occurred_at, "occurred_at");

    if (!Array.isArray(permitted_operations) || permitted_operations.length === 0) {
      throw new TypeError("permitted_operations must be a non-empty array.");
    }
    const normalizedOps = [...new Set(permitted_operations.map((op) => requireNonEmpty(op, "operation")))].sort();

    const key = scopeKey(tenantId, deviceId);
    const existing = registry.get(key);
    if (existing && !TERMINAL_STATES.has(existing.state)) {
      throw new Error(
        `Device ${deviceId} is already registered in state ${existing.state}; retire or revoke before re-provisioning.`
      );
    }

    const nextVersion = existing ? existing.credential_version + 1 : 1;
    const record = {
      registration_id: `dev-reg-${randomUUID()}`,
      tenant_id: tenantId,
      institution_id: institutionId,
      device_id: deviceId,
      state: DEVICE_REGISTRATION_STATE.PROVISIONING,
      credential_key_id: keyId,
      credential_version: nextVersion,
      permitted_operations: normalizedOps,
      registration_evidence_ref: evidenceRef,
      registered_at: ts,
      last_verified_authority_at: null,
      updated_at: ts,
      terminated_at: null,
      termination_reason: null,
      termination_evidence_ref: null
    };

    registry.set(key, record);
    appendAudit(key, {
      audit_id: `dev-aud-${randomUUID()}`,
      tenant_id: tenantId,
      institution_id: institutionId,
      device_id: deviceId,
      from_state: existing ? existing.state : DEVICE_REGISTRATION_STATE.UNREGISTERED,
      to_state: DEVICE_REGISTRATION_STATE.PROVISIONING,
      credential_version: nextVersion,
      actor_ref: actor,
      reason: "Device provisioning initiated",
      evidence_ref: evidenceRef,
      occurred_at: ts
    });

    return snapshotRecord(record);
  }

  function activateDevice({
    tenant_id,
    device_id,
    actor_ref,
    authority_verified_at = nowFn(),
    reason = "Device provisioning verified and activated"
  }) {
    const tenantId = requireNonEmpty(tenant_id, "tenant_id");
    const deviceId = requireNonEmpty(device_id, "device_id");
    const verifiedAt = requireIso(authority_verified_at, "authority_verified_at");
    const key = scopeKey(tenantId, deviceId);

    const transitioned = transitionState(key, DEVICE_REGISTRATION_STATE.ACTIVE, {
      actor_ref,
      reason,
      occurred_at: verifiedAt
    });

    const current = registry.get(key);
    const updated = {
      ...current,
      last_verified_authority_at: verifiedAt
    };
    registry.set(key, updated);
    return snapshotRecord(updated) ?? transitioned;
  }

  function restrictDevice({
    tenant_id,
    device_id,
    actor_ref,
    reason,
    occurred_at = nowFn()
  }) {
    const key = scopeKey(requireNonEmpty(tenant_id, "tenant_id"), requireNonEmpty(device_id, "device_id"));
    return transitionState(key, DEVICE_REGISTRATION_STATE.RESTRICTED, {
      actor_ref,
      reason,
      occurred_at
    });
  }

  function initiateRevocation({
    tenant_id,
    device_id,
    actor_ref,
    reason,
    evidence_ref = null,
    occurred_at = nowFn()
  }) {
    const key = scopeKey(requireNonEmpty(tenant_id, "tenant_id"), requireNonEmpty(device_id, "device_id"));
    return transitionState(key, DEVICE_REGISTRATION_STATE.REVOCATION_PENDING, {
      actor_ref,
      reason,
      evidence_ref,
      occurred_at
    });
  }

  function revokeDevice({
    tenant_id,
    device_id,
    actor_ref,
    reason,
    evidence_ref,
    occurred_at = nowFn()
  }) {
    const key = scopeKey(requireNonEmpty(tenant_id, "tenant_id"), requireNonEmpty(device_id, "device_id"));
    return transitionState(key, DEVICE_REGISTRATION_STATE.REVOKED, {
      actor_ref,
      reason,
      evidence_ref: requireNonEmpty(evidence_ref, "evidence_ref"),
      occurred_at
    });
  }

  function retireDevice({
    tenant_id,
    device_id,
    actor_ref,
    reason,
    evidence_ref = null,
    occurred_at = nowFn()
  }) {
    const key = scopeKey(requireNonEmpty(tenant_id, "tenant_id"), requireNonEmpty(device_id, "device_id"));
    return transitionState(key, DEVICE_REGISTRATION_STATE.RETIRED, {
      actor_ref,
      reason,
      evidence_ref,
      occurred_at
    });
  }

  /**
   * Reassigns a device to a new institution by retiring its prior institutional
   * context and provisioning a fresh registration with incremented credential_version.
   */
  function reassignInstitution({
    tenant_id,
    device_id,
    new_institution_id,
    new_credential_key_id,
    permitted_operations,
    reassignment_evidence_ref,
    actor_ref,
    occurred_at = nowFn()
  }) {
    const tenantId = requireNonEmpty(tenant_id, "tenant_id");
    const deviceId = requireNonEmpty(device_id, "device_id");
    const nextInstitution = requireNonEmpty(new_institution_id, "new_institution_id");
    const evidenceRef = requireNonEmpty(reassignment_evidence_ref, "reassignment_evidence_ref");
    const ts = requireIso(occurred_at, "occurred_at");

    const key = scopeKey(tenantId, deviceId);
    const current = registry.get(key);
    if (!current) {
      throw new Error(`Cannot reassign unregistered device ${deviceId}.`);
    }
    if (current.state === DEVICE_REGISTRATION_STATE.REVOKED) {
      throw new Error(`Cannot reassign REVOKED device ${deviceId}; compromised credentials must remain terminated.`);
    }
    if (current.institution_id === nextInstitution) {
      throw new TypeError("new_institution_id must differ from current institution_id.");
    }

    if (!TERMINAL_STATES.has(current.state)) {
      retireDevice({
        tenant_id: tenantId,
        device_id: deviceId,
        actor_ref,
        reason: `Reassigned from ${current.institution_id} to ${nextInstitution}`,
        evidence_ref: evidenceRef,
        occurred_at: ts
      });
    }

    return beginProvisioning({
      tenant_id: tenantId,
      institution_id: nextInstitution,
      device_id: deviceId,
      credential_key_id: new_credential_key_id,
      permitted_operations,
      registration_evidence_ref: evidenceRef,
      actor_ref,
      occurred_at: ts
    });
  }

  function getDeviceRegistration({ tenant_id, device_id }) {
    const tenantId = requireNonEmpty(tenant_id, "tenant_id");
    const deviceId = requireNonEmpty(device_id, "device_id");
    const rec = registry.get(scopeKey(tenantId, deviceId));
    if (!rec) {
      return Object.freeze({
        tenant_id: tenantId,
        device_id: deviceId,
        state: DEVICE_REGISTRATION_STATE.UNREGISTERED
      });
    }
    return snapshotRecord(rec);
  }

  function getAuditTrail({ tenant_id, device_id }) {
    const key = scopeKey(requireNonEmpty(tenant_id, "tenant_id"), requireNonEmpty(device_id, "device_id"));
    return Object.freeze([...(auditHistory.get(key) ?? [])]);
  }

  /**
   * Fail-closed check ensuring a device registration is currently ACTIVE (or explicitly
   * allowed in RESTRICTED mode), matches the expected institution and credential version,
   * and has not been revoked, retired, or rolled back via an old database backup.
   */
  function assertDeviceAuthorized({
    tenant_id,
    institution_id,
    device_id,
    expected_credential_version,
    required_operation,
    allow_restricted = false
  }) {
    const reg = getDeviceRegistration({ tenant_id, device_id });
    const expectedInst = requireNonEmpty(institution_id, "institution_id");

    if (reg.state === DEVICE_REGISTRATION_STATE.UNREGISTERED) {
      throw new Error(`Device ${device_id} is UNREGISTERED.`);
    }
    if (reg.institution_id !== expectedInst) {
      throw new Error(
        `Device ${device_id} is registered to institution ${reg.institution_id}, not ${expectedInst}.`
      );
    }
    if (
      typeof expected_credential_version === "number" &&
      reg.credential_version !== expected_credential_version
    ) {
      throw new Error(
        `Device ${device_id} credential_version mismatch: active=${reg.credential_version}, presented=${expected_credential_version} (possible backup rollback or superseded assignment).`
      );
    }

    const permittedStates = allow_restricted
      ? new Set([DEVICE_REGISTRATION_STATE.ACTIVE, DEVICE_REGISTRATION_STATE.RESTRICTED])
      : new Set([DEVICE_REGISTRATION_STATE.ACTIVE]);

    if (!permittedStates.has(reg.state)) {
      throw new Error(
        `Device ${device_id} is in state ${reg.state} and is not authorized for operation.`
      );
    }

    if (
      required_operation &&
      !reg.permitted_operations.includes(required_operation)
    ) {
      throw new Error(
        `Device ${device_id} is not authorized for operation "${required_operation}".`
      );
    }

    return reg;
  }


  function replaceDevice({
    tenant_id,
    institution_id,
    previous_device_id,
    replacement_device_id,
    new_credential_key_id,
    permitted_operations,
    replacement_evidence_ref,
    actor_ref,
    occurred_at = nowFn()
  }) {
    const prevId = requireNonEmpty(previous_device_id, "previous_device_id");
    const nextId = requireNonEmpty(replacement_device_id, "replacement_device_id");
    const prevReg = getDeviceRegistration({ tenant_id, device_id: prevId });
    if (prevReg.state === DEVICE_REGISTRATION_STATE.ACTIVE || prevReg.state === DEVICE_REGISTRATION_STATE.RESTRICTED || prevReg.state === DEVICE_REGISTRATION_STATE.PROVISIONING) {
      retireDevice({
        tenant_id,
        device_id: prevId,
        reason: `Replaced by device ${nextId}`,
        actor_ref,
        occurred_at
      });
    }
    const provisioned = beginProvisioning({
      tenant_id,
      institution_id,
      device_id: nextId,
      credential_key_id: new_credential_key_id,
      permitted_operations,
      registration_evidence_ref: replacement_evidence_ref,
      actor_ref,
      occurred_at
    });
    return activateDevice({
      tenant_id,
      device_id: nextId,
      credential_key_id: new_credential_key_id,
      actor_ref,
      occurred_at
    });
  }

  function recoverDeviceRegistration({
    tenant_id,
    device_id,
    expected_min_credential_version = 1,
    actor_ref,
    occurred_at = nowFn()
  }) {
    const reg = getDeviceRegistration({ tenant_id, device_id });
    if (reg.state === DEVICE_REGISTRATION_STATE.UNREGISTERED) {
      throw new Error(`Cannot recover unregistered device ${device_id}.`);
    }
    if (reg.state === DEVICE_REGISTRATION_STATE.REVOKED || reg.state === DEVICE_REGISTRATION_STATE.RETIRED) {
      throw new Error(`Device ${device_id} is in terminal state ${reg.state} and cannot be recovered.`);
    }
    if (Number(reg.credential_version ?? 0) < Number(expected_min_credential_version)) {
      throw new Error(`Device ${device_id} credential_version ${reg.credential_version} is behind expected floor ${expected_min_credential_version}.`);
    }
    return reg;
  }

  return Object.freeze({
    beginProvisioning,
    activateDevice,
    restrictDevice,
    initiateRevocation,
    revokeDevice,
    retireDevice,
    reassignInstitution,
    replaceDevice,
    recoverDeviceRegistration,
    getDeviceRegistration,
    getAuditTrail,
    assertDeviceAuthorized
  });
}
