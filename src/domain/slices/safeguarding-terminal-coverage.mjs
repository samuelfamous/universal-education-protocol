// Stage 7.7 Classroom Safeguarding Terminal (CST) lifecycle and coverage.
//
// Reference behaviour for UEP-ADR-011, which is PROPOSED and not approved. This
// module does not claim ADR-011 conformance. The ADR leaves heartbeat intervals,
// stale thresholds, escalation times and fallback procedures to governance
// (section 13), so none are set here: staleness is judged against a value the
// caller supplies from the institution's own profile.
import { authorizeSliceRead } from "./slice-read-authorization.mjs";

export const TERMINAL_STATUS = Object.freeze({
  OPERATIONAL: "OPERATIONAL",
  DEGRADED: "DEGRADED",
  DISCONNECTED: "DISCONNECTED",
  MAINTENANCE: "MAINTENANCE",
  REVIEW_REQUIRED: "REVIEW_REQUIRED",
  REVOKED: "REVOKED",
});

export const ROOM_COVERAGE_STATUS = Object.freeze({
  COVERED: "COVERED",
  NO_TERMINAL: "NO_TERMINAL",
  NOT_OPERATIONAL: "NOT_OPERATIONAL",
  STALE: "STALE",
});

const T = TERMINAL_STATUS;
const DOMAIN = "child_safeguarding";
const NAMESPACE = "safeguarding.custody";
const DEVICE_REPORTABLE = new Set([T.OPERATIONAL, T.DEGRADED, T.DISCONNECTED, T.MAINTENANCE]);
// Terminals that may submit authoritative room evidence.
const AUTHORITATIVE = new Set([T.OPERATIONAL, T.DEGRADED]);

function requireText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${field} must be a non-empty string.`);
  }
  return value.trim();
}

export function initTerminalSchema(db) {
  const cols = db.prepare("PRAGMA table_info(safeguarding_room_terminals)").all().map((c) => c.name);
  if (!cols.includes("review_requested_by")) db.exec("ALTER TABLE safeguarding_room_terminals ADD COLUMN review_requested_by TEXT");
  if (!cols.includes("status_changed_at")) db.exec("ALTER TABLE safeguarding_room_terminals ADD COLUMN status_changed_at TEXT");
  // Earlier versions called the operational state HEALTHY.
  db.exec("UPDATE safeguarding_room_terminals SET health_status = 'OPERATIONAL' WHERE health_status = 'HEALTHY'");
  const alertCols = db.prepare("PRAGMA table_info(safeguarding_alerts)").all().map((c) => c.name);
  if (!alertCols.includes("terminal_verified")) db.exec("ALTER TABLE safeguarding_alerts ADD COLUMN terminal_verified INTEGER");

  db.exec(`
    CREATE TABLE IF NOT EXISTS safeguarding_terminal_bindings (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      terminal_id TEXT NOT NULL,
      binding_seq INTEGER NOT NULL,
      room_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      bound_by TEXT NOT NULL,
      bound_at TEXT NOT NULL,
      bind_reason TEXT NOT NULL,
      unbound_by TEXT,
      unbound_at TEXT,
      PRIMARY KEY (tenant_id, institution_id, terminal_id, binding_seq)
    );

    CREATE TABLE IF NOT EXISTS safeguarding_terminal_events (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      terminal_id TEXT NOT NULL,
      event_seq INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      actor_ref TEXT NOT NULL,
      recorded_at TEXT NOT NULL,
      detail_json TEXT NOT NULL,
      evidence_ref TEXT,
      PRIMARY KEY (tenant_id, institution_id, terminal_id, event_seq)
    );

    CREATE TABLE IF NOT EXISTS safeguarding_room_fallbacks (
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      fallback_id TEXT NOT NULL,
      room_id TEXT NOT NULL,
      fallback_plan TEXT NOT NULL,
      reason TEXT NOT NULL,
      declared_by TEXT NOT NULL,
      declared_at TEXT NOT NULL,
      ended_by TEXT,
      ended_at TEXT,
      end_reason TEXT,
      PRIMARY KEY (tenant_id, institution_id, fallback_id)
    );

    CREATE TRIGGER IF NOT EXISTS trg_terminal_events_no_update
    BEFORE UPDATE ON safeguarding_terminal_events
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: terminal events are immutable.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_terminal_events_no_delete
    BEFORE DELETE ON safeguarding_terminal_events
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: terminal events cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_terminal_bindings_no_delete
    BEFORE DELETE ON safeguarding_terminal_bindings
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: binding history cannot be deleted.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_terminal_bindings_closed_once
    BEFORE UPDATE ON safeguarding_terminal_bindings
    WHEN OLD.unbound_at IS NOT NULL
      OR NEW.room_id IS NOT OLD.room_id OR NEW.device_id IS NOT OLD.device_id
      OR NEW.bound_by IS NOT OLD.bound_by OR NEW.bound_at IS NOT OLD.bound_at
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: a binding can only be closed, once.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_room_fallbacks_no_delete
    BEFORE DELETE ON safeguarding_room_fallbacks
    BEGIN
      SELECT RAISE(ABORT, 'APPEND_ONLY_VIOLATION: fallback records cannot be deleted.');
    END;
  `);
}

export function createSafeguardingTerminalCoverage({ db, sharedServices, dataBoundary, guardWrite, assertHuman, clock = () => Date.now() }) {
  const clockIso = () => new Date(clock()).toISOString();
  initTerminalSchema(db);

  const scope = (context) => [context.tenant_id, context.institution_id];

  function loadTerminal(context, terminalId) {
    const row = db.prepare("SELECT * FROM safeguarding_room_terminals WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?")
      .get(...scope(context), terminalId);
    if (!row) throw new Error(`TERMINAL_NOT_FOUND: ${terminalId}`);
    return row;
  }

  function currentBinding(context, terminalId) {
    return db.prepare(`
      SELECT * FROM safeguarding_terminal_bindings
      WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ? AND unbound_at IS NULL
      ORDER BY binding_seq DESC LIMIT 1
    `).get(...scope(context), terminalId);
  }

  function appendEvent(context, terminalId, eventType, fromStatus, toStatus, detail, evidenceRef, at) {
    const last = db.prepare(`
      SELECT MAX(event_seq) AS seq FROM safeguarding_terminal_events WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?
    `).get(...scope(context), terminalId);
    db.prepare(`
      INSERT INTO safeguarding_terminal_events (
        tenant_id, institution_id, terminal_id, event_seq, event_type, from_status, to_status, actor_ref, recorded_at, detail_json, evidence_ref
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(...scope(context), terminalId, (last?.seq ?? 0) + 1, eventType, fromStatus ?? null, toStatus ?? null,
      context.actor_ref, at, JSON.stringify(detail ?? {}), evidenceRef ?? null);
  }

  function openBinding(context, terminalId, roomId, deviceId, reason, at) {
    const last = db.prepare(`
      SELECT MAX(binding_seq) AS seq FROM safeguarding_terminal_bindings WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?
    `).get(...scope(context), terminalId);
    db.prepare(`
      INSERT INTO safeguarding_terminal_bindings (
        tenant_id, institution_id, terminal_id, binding_seq, room_id, device_id, bound_by, bound_at, bind_reason
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(...scope(context), terminalId, (last?.seq ?? 0) + 1, roomId, deviceId, context.actor_ref, at, reason);
  }

  function closeBinding(context, terminalId, at) {
    db.prepare(`
      UPDATE safeguarding_terminal_bindings SET unbound_by = ?, unbound_at = ?
      WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ? AND unbound_at IS NULL
    `).run(context.actor_ref, at, ...scope(context), terminalId);
  }

  function setStatus(context, terminalId, status, at, reviewRequestedBy = null) {
    db.prepare(`
      UPDATE safeguarding_room_terminals SET health_status = ?, status_changed_at = ?, review_requested_by = ?
      WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?
    `).run(status, at, reviewRequestedBy, ...scope(context), terminalId);
  }

  function inTransaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    let open = true;
    try {
      const result = fn();
      db.exec("COMMIT");
      open = false;
      return result;
    } catch (err) {
      if (open) db.exec("ROLLBACK");
      throw err;
    }
  }

  function requireOnline(mode, action) {
    if (String(mode).toUpperCase() !== "ONLINE") {
      throw new Error(`OFFLINE_TERMINAL_CHANGE_FORBIDDEN: ${action} requires ONLINE institutional verification.`);
    }
  }

  async function write(context, action, resourceRef, payload, mode = "ONLINE") {
    return guardWrite({ domainId: DOMAIN, namespace: NAMESPACE, action, resourceRef, context, mode, payload });
  }

  function view(context, terminalId) {
    const row = loadTerminal(context, terminalId);
    return Object.freeze({
      terminal_id: row.terminal_id,
      room_id: row.room_id,
      device_id: row.device_id,
      health_status: row.health_status,
      last_heartbeat_at: row.last_heartbeat_at,
      review_requested_by: row.review_requested_by ?? null,
    });
  }

  return {
    // Used by alerts: whether a terminal may submit authoritative room evidence.
    isTerminalAuthoritative(context, terminalId, roomId = null) {
      const row = db.prepare("SELECT * FROM safeguarding_room_terminals WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?")
        .get(...scope(context), terminalId);
      if (!row || !AUTHORITATIVE.has(row.health_status)) return false;
      return roomId === null || roomId === row.room_id;
    },

    methods: {
      // Enrolling a new terminal binds it to a room. Re-enrolling cannot move it
      // (that is a reassignment) and a new device or a revoked terminal needs review.
      async enrollSafeguardingTerminal({ context, terminal, mode = "ONLINE" }) {
        if (mode !== "ONLINE") {
          throw new Error("OFFLINE_TERMINAL_ENROLLMENT_FORBIDDEN: CST enrollment requires ONLINE institutional verification.");
        }
        assertHuman(context, "safeguarding.enroll_terminal");
        const terminalId = requireText(terminal?.terminal_id, "terminal.terminal_id");
        const roomId = requireText(terminal?.room_id, "terminal.room_id");
        const deviceId = requireText(terminal?.device_id, "terminal.device_id");
        const authz = await write(context, "safeguarding.enroll_terminal", `terminal:${terminalId}`, { terminal_id: terminalId, room_id: roomId, device_id: deviceId });
        if (terminal.enrolled_at !== undefined && terminal.enrolled_at !== null) {
          throw new Error("CALLER_TIMESTAMP_REFUSED: terminal.enrolled_at is set by the server.");
        }
        const now = clockIso();
        inTransaction(() => {
          const existing = db.prepare("SELECT * FROM safeguarding_room_terminals WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?")
            .get(...scope(context), terminalId);
          if (!existing) {
            db.prepare(`
              INSERT INTO safeguarding_room_terminals (
                terminal_id, tenant_id, institution_id, room_id, device_id, health_status, last_heartbeat_at, enrolled_by, enrolled_at, status_changed_at
              ) VALUES (?, ?, ?, ?, ?, 'OPERATIONAL', ?, ?, ?, ?)
            `).run(terminalId, ...scope(context), roomId, deviceId, now, context.actor_ref, now, now);
            openBinding(context, terminalId, roomId, deviceId, "initial enrollment", now);
            appendEvent(context, terminalId, "ENROLLED", null, T.OPERATIONAL, { room_id: roomId, device_id: deviceId }, authz?.evidence_ref, now);
            return;
          }
          if (existing.room_id !== roomId) {
            throw new Error(`TERMINAL_REASSIGNMENT_REQUIRED: ${terminalId} is bound to ${existing.room_id}; use reassignTerminal to move it.`);
          }
          if (existing.device_id === deviceId && existing.health_status !== T.REVOKED) return; // idempotent replay
          // A replacement device or a revoked terminal comes back only after review.
          closeBinding(context, terminalId, now);
          openBinding(context, terminalId, roomId, deviceId, existing.device_id !== deviceId ? "device replacement" : "re-enrollment after revocation", now);
          db.prepare(`UPDATE safeguarding_room_terminals SET device_id = ? WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?`)
            .run(deviceId, ...scope(context), terminalId);
          setStatus(context, terminalId, T.REVIEW_REQUIRED, now, context.actor_ref);
          appendEvent(context, terminalId, existing.device_id !== deviceId ? "DEVICE_REPLACED" : "RE_ENROLLED", existing.health_status, T.REVIEW_REQUIRED,
            { previous_device_id: existing.device_id, device_id: deviceId }, authz?.evidence_ref, now);
        });
        return view(context, terminalId);
      },

      // Moving a terminal closes the old binding, opens a new one, and needs review.
      async reassignTerminal({ context, terminalId, toRoomId, reason, mode = "ONLINE" }) {
        requireOnline(mode, "safeguarding.reassign_terminal");
        assertHuman(context, "safeguarding.reassign_terminal");
        requireText(terminalId, "terminalId");
        const room = requireText(toRoomId, "toRoomId");
        const why = requireText(reason, "reason");
        const existing = loadTerminal(context, terminalId);
        if (existing.health_status === T.REVOKED) throw new Error(`TERMINAL_REVOKED: ${terminalId} must be re-enrolled first.`);
        if (existing.room_id === room) throw new Error(`INVALID_FIELD: ${terminalId} is already bound to ${room}.`);
        const authz = await write(context, "safeguarding.reassign_terminal", `terminal:${terminalId}`, { terminal_id: terminalId, to_room_id: room, reason: why });
        const now = clockIso();
        inTransaction(() => {
          closeBinding(context, terminalId, now);
          openBinding(context, terminalId, room, existing.device_id, why, now);
          db.prepare(`UPDATE safeguarding_room_terminals SET room_id = ? WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?`)
            .run(room, ...scope(context), terminalId);
          setStatus(context, terminalId, T.REVIEW_REQUIRED, now, context.actor_ref);
          appendEvent(context, terminalId, "REASSIGNED", existing.health_status, T.REVIEW_REQUIRED, { from_room_id: existing.room_id, to_room_id: room, reason: why }, authz?.evidence_ref, now);
        });
        return view(context, terminalId);
      },

      // Controlled review before a terminal resumes authoritative operation. The
      // reviewer is not the person whose change triggered the review.
      async approveTerminalResumption({ context, terminalId, note, mode = "ONLINE" }) {
        requireOnline(mode, "safeguarding.approve_terminal_resumption");
        assertHuman(context, "safeguarding.approve_terminal_resumption");
        const existing = loadTerminal(context, requireText(terminalId, "terminalId"));
        if (existing.health_status !== T.REVIEW_REQUIRED) {
          throw new Error(`TERMINAL_REVIEW_NOT_PENDING: ${terminalId} is ${existing.health_status}.`);
        }
        if (existing.review_requested_by === context.actor_ref) {
          throw new Error("TERMINAL_INDEPENDENT_REVIEW_REQUIRED: the person whose change needs review cannot approve it.");
        }
        const text = requireText(note, "note");
        const authz = await write(context, "safeguarding.approve_terminal_resumption", `terminal:${terminalId}`, { terminal_id: terminalId, note: text });
        const now = clockIso();
        inTransaction(() => {
          setStatus(context, terminalId, T.OPERATIONAL, now, null);
          appendEvent(context, terminalId, "RESUMPTION_APPROVED", T.REVIEW_REQUIRED, T.OPERATIONAL, { note: text }, authz?.evidence_ref, now);
        });
        return view(context, terminalId);
      },

      async revokeTerminal({ context, terminalId, reason, mode = "ONLINE" }) {
        requireOnline(mode, "safeguarding.revoke_terminal");
        assertHuman(context, "safeguarding.revoke_terminal");
        const existing = loadTerminal(context, requireText(terminalId, "terminalId"));
        if (existing.health_status === T.REVOKED) throw new Error(`TERMINAL_REVOKED: ${terminalId} is already revoked.`);
        const why = requireText(reason, "reason");
        const authz = await write(context, "safeguarding.revoke_terminal", `terminal:${terminalId}`, { terminal_id: terminalId, reason: why });
        const now = clockIso();
        inTransaction(() => {
          setStatus(context, terminalId, T.REVOKED, now, null);
          appendEvent(context, terminalId, "REVOKED", existing.health_status, T.REVOKED, { reason: why }, authz?.evidence_ref, now);
        });
        return view(context, terminalId);
      },

      // Health report from the terminal itself. The device must be the bound one;
      // a mismatch is an integrity concern that sends the terminal to review.
      async reportTerminalHealth({ context, terminalId, deviceId, healthStatus, diagnostics = {}, mode = "ONLINE" }) {
        requireText(terminalId, "terminalId");
        const device = requireText(deviceId, "deviceId");
        if (!DEVICE_REPORTABLE.has(healthStatus)) {
          throw new Error(`INVALID_FIELD: healthStatus must be one of ${[...DEVICE_REPORTABLE].join(", ")}.`);
        }
        if (!diagnostics || typeof diagnostics !== "object" || Array.isArray(diagnostics)) {
          throw new Error("INVALID_FIELD: diagnostics must be an object.");
        }
        const existing = loadTerminal(context, terminalId);
        const authz = await write(context, "safeguarding.report_terminal_health", `terminal:${terminalId}`, { terminal_id: terminalId, device_id: device, health_status: healthStatus, diagnostics }, mode);
        const now = clockIso();
        if (existing.device_id !== device) {
          inTransaction(() => {
            if (existing.health_status !== T.REVOKED) setStatus(context, terminalId, T.REVIEW_REQUIRED, now, context.actor_ref);
            appendEvent(context, terminalId, "DEVICE_MISMATCH", existing.health_status,
              existing.health_status === T.REVOKED ? T.REVOKED : T.REVIEW_REQUIRED, { reported_device_id: device }, authz?.evidence_ref, now);
          });
          throw new Error(`TERMINAL_DEVICE_MISMATCH: ${terminalId} is bound to a different device; the terminal now needs review.`);
        }
        // A revoked terminal or one awaiting review keeps its status; the report is kept as evidence only.
        const accepted = existing.health_status !== T.REVOKED && existing.health_status !== T.REVIEW_REQUIRED;
        inTransaction(() => {
          db.prepare(`UPDATE safeguarding_room_terminals SET last_heartbeat_at = ? WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ?`)
            .run(now, ...scope(context), terminalId);
          if (accepted && existing.health_status !== healthStatus) setStatus(context, terminalId, healthStatus, now, null);
          appendEvent(context, terminalId, "HEALTH_REPORTED", existing.health_status, accepted ? healthStatus : existing.health_status,
            { reported_status: healthStatus, accepted, diagnostics }, authz?.evidence_ref, now);
        });
        return Object.freeze({ ...view(context, terminalId), report_accepted: accepted });
      },

      // An accountable fallback for a room without working coverage. It does not
      // make the room covered; it records who is responsible and how.
      async declareRoomFallback({ context, fallbackId, roomId, fallbackPlan, reason, mode = "ONLINE" }) {
        requireOnline(mode, "safeguarding.declare_room_fallback");
        assertHuman(context, "safeguarding.declare_room_fallback");
        const id = requireText(fallbackId, "fallbackId");
        const room = requireText(roomId, "roomId");
        const plan = requireText(fallbackPlan, "fallbackPlan");
        const why = requireText(reason, "reason");
        const authz = await write(context, "safeguarding.declare_room_fallback", `room:${room}`, { fallback_id: id, room_id: room, fallback_plan: plan, reason: why });
        const now = clockIso();
        inTransaction(() => {
          const exists = db.prepare("SELECT 1 FROM safeguarding_room_fallbacks WHERE tenant_id = ? AND institution_id = ? AND fallback_id = ?").get(...scope(context), id);
          if (exists) throw new Error(`FALLBACK_ID_CONFLICT: ${id} already exists.`);
          db.prepare(`
            INSERT INTO safeguarding_room_fallbacks (tenant_id, institution_id, fallback_id, room_id, fallback_plan, reason, declared_by, declared_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(...scope(context), id, room, plan, why, context.actor_ref, now);
        });
        return Object.freeze({ fallback_id: id, room_id: room, declared_by: context.actor_ref, declared_at: now, evidence_ref: authz?.evidence_ref ?? null });
      },

      async endRoomFallback({ context, fallbackId, reason, mode = "ONLINE" }) {
        requireOnline(mode, "safeguarding.end_room_fallback");
        assertHuman(context, "safeguarding.end_room_fallback");
        const id = requireText(fallbackId, "fallbackId");
        const why = requireText(reason, "reason");
        await write(context, "safeguarding.end_room_fallback", `fallback:${id}`, { fallback_id: id, reason: why });
        const now = clockIso();
        const res = db.prepare(`
          UPDATE safeguarding_room_fallbacks SET ended_by = ?, ended_at = ?, end_reason = ?
          WHERE tenant_id = ? AND institution_id = ? AND fallback_id = ? AND ended_at IS NULL
        `).run(context.actor_ref, now, why, ...scope(context), id);
        if (res.changes !== 1) throw new Error(`FALLBACK_NOT_ACTIVE: ${id}`);
        return Object.freeze({ fallback_id: id, ended_by: context.actor_ref, ended_at: now });
      },

      // Coverage for the rooms the institution names as in scope. A room is covered
      // only by an operational or degraded terminal whose last report is newer
      // than staleAfterMs, a value from the institution's own profile.
      async getSafeguardingCoverage({ context, roomIds, staleAfterMs, asOf = null }) {
        if (!Array.isArray(roomIds) || roomIds.length === 0 || roomIds.some((r) => typeof r !== "string" || !r.trim())) {
          throw new Error("INVALID_FIELD: roomIds must list the in-scope rooms.");
        }
        if (!Number.isSafeInteger(staleAfterMs) || staleAfterMs <= 0) {
          throw new Error("INVALID_FIELD: staleAfterMs is required from the institution's profile; no default is assumed.");
        }
        const now = asOf === null ? clock() : Date.parse(asOf);
        if (Number.isNaN(now)) throw new Error("INVALID_FIELD: asOf must be a timestamp.");
        await authorizeSliceRead({
          sharedServices, dataBoundary, context,
          action: "safeguarding.read_terminal_coverage",
          resourceRef: "institution:safeguarding_coverage",
          targets: [{ domainId: DOMAIN, namespace: NAMESPACE }],
        });
        const rooms = [...new Set(roomIds)].map((roomId) => {
          const terminals = db.prepare(`
            SELECT terminal_id, device_id, health_status, last_heartbeat_at FROM safeguarding_room_terminals
            WHERE tenant_id = ? AND institution_id = ? AND room_id = ? ORDER BY terminal_id
          `).all(...scope(context), roomId).map((t) => {
            const stale = now - Date.parse(t.last_heartbeat_at) > staleAfterMs;
            return Object.freeze({ ...t, stale });
          });
          const fallbacks = db.prepare(`
            SELECT fallback_id, fallback_plan, reason, declared_by, declared_at FROM safeguarding_room_fallbacks
            WHERE tenant_id = ? AND institution_id = ? AND room_id = ? AND ended_at IS NULL ORDER BY declared_at
          `).all(...scope(context), roomId).map((f) => Object.freeze({ ...f }));
          let status;
          if (terminals.length === 0) status = ROOM_COVERAGE_STATUS.NO_TERMINAL;
          else if (terminals.some((t) => AUTHORITATIVE.has(t.health_status) && !t.stale)) status = ROOM_COVERAGE_STATUS.COVERED;
          else if (terminals.some((t) => AUTHORITATIVE.has(t.health_status))) status = ROOM_COVERAGE_STATUS.STALE;
          else status = ROOM_COVERAGE_STATUS.NOT_OPERATIONAL;
          const covered = status === ROOM_COVERAGE_STATUS.COVERED;
          return Object.freeze({
            room_id: roomId,
            status,
            covered,
            terminals: Object.freeze(terminals),
            active_fallbacks: Object.freeze(fallbacks),
            needs_action: !covered && fallbacks.length === 0,
          });
        });
        return Object.freeze({
          as_of: new Date(now).toISOString(),
          stale_after_ms: staleAfterMs,
          coverage_complete: rooms.every((r) => r.covered),
          rooms: Object.freeze(rooms),
          rooms_without_coverage: Object.freeze(rooms.filter((r) => !r.covered).map((r) => r.room_id)),
          rooms_needing_action: Object.freeze(rooms.filter((r) => r.needs_action).map((r) => r.room_id)),
        });
      },

      async listTerminalHistory({ context, terminalId }) {
        requireText(terminalId, "terminalId");
        await authorizeSliceRead({
          sharedServices, dataBoundary, context,
          action: "safeguarding.read_terminal_history",
          resourceRef: `terminal:${terminalId}`,
          targets: [{ domainId: DOMAIN, namespace: NAMESPACE }],
        });
        loadTerminal(context, terminalId);
        const bindings = db.prepare(`
          SELECT binding_seq, room_id, device_id, bound_by, bound_at, bind_reason, unbound_by, unbound_at
          FROM safeguarding_terminal_bindings WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ? ORDER BY binding_seq
        `).all(...scope(context), terminalId);
        const events = db.prepare(`
          SELECT event_seq, event_type, from_status, to_status, actor_ref, recorded_at, detail_json, evidence_ref
          FROM safeguarding_terminal_events WHERE tenant_id = ? AND institution_id = ? AND terminal_id = ? ORDER BY event_seq
        `).all(...scope(context), terminalId);
        return Object.freeze({
          terminal_id: terminalId,
          bindings: Object.freeze(bindings.map((b) => Object.freeze({ ...b }))),
          events: Object.freeze(events.map(({ detail_json, ...e }) => Object.freeze({ ...e, detail: JSON.parse(detail_json) }))),
        });
      },
    },
  };
}
