import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { authorizeSliceRead } from "./slice-read-authorization.mjs";
import { createSafeguardingCaseManagement } from "./safeguarding-case-management.mjs";

export const SLICE_LOW_DATA_MAX_BYTES = 4096;

const PROHIBITED_PII_KEYS = new Set([
  "studentName",
  "student_name",
  "learnerName",
  "learner_name",
  "fullName",
  "full_name",
  "firstName",
  "first_name",
  "lastName",
  "last_name",
  "ssn",
  "socialSecurityNumber",
  "dateOfBirth",
  "date_of_birth",
  "dob",
  "email",
  "emailAddress",
  "phone",
  "phoneNumber",
]);

function assertNonEmptyString(value, fieldName) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`INVALID_FIELD: ${fieldName} must be a non-empty string.`);
  }
  return value.trim();
}

function assertLowDataBound(payload, label) {
  const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (bytes > SLICE_LOW_DATA_MAX_BYTES) {
    throw new Error(`LOW_DATA_BOUND_EXCEEDED: ${label} payload (${bytes}B) exceeds ${SLICE_LOW_DATA_MAX_BYTES}B limit.`);
  }
  return bytes;
}

function assertNoProhibitedPii(obj, pathPrefix = "") {
  if (!obj || typeof obj !== "object") return;
  for (const [k, v] of Object.entries(obj)) {
    if (PROHIBITED_PII_KEYS.has(k)) {
      throw new Error(`PROHIBITED_PII_FIELD: Field "${pathPrefix}${k}" is prohibited in safeguarding records.`);
    }
    if (v && typeof v === "object") {
      assertNoProhibitedPii(v, `${pathPrefix}${k}.`);
    }
  }
}

function assertHumanAccountableActor(context, operationLabel) {
  const actorRef = String(context?.actor_ref ?? "").trim().toLowerCase();
  const actorType = String(context?.actor_type ?? "HUMAN").trim().toUpperCase();
  if (
    actorType === "AI" ||
    actorType === "AI_MODEL" ||
    actorType === "AUTOMATED" ||
    actorRef.startsWith("ai:") ||
    actorRef.startsWith("model:") ||
    actorRef.startsWith("bot:")
  ) {
    throw new Error(`AI_SAFEGUARDING_DECISION_FORBIDDEN: AI or automated actors cannot perform ${operationLabel}.`);
  }
}

function openSliceDb(dbPath = ":memory:") {
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

async function authorizeAndGuardWrite({
  sharedServices,
  dataBoundary,
  domainId,
  namespace,
  action,
  resourceRef,
  context,
  mode = "ONLINE",
  payload = {},
}) {
  if (!context?.tenant_id || !context?.institution_id || !context?.actor_ref) {
    throw new Error("INVALID_AUTHORIZATION_CONTEXT: tenant_id, institution_id, and actor_ref are required.");
  }
  assertNoProhibitedPii(payload);
  const payloadBytes = assertLowDataBound(payload, `${domainId}.${action}`);

  if (context.authenticated === false) {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (UNAUTHENTICATED).`);
  }
  if (typeof sharedServices?.authorization?.authorizeOperation !== "function") {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied (AUTHORIZATION_SERVICE_UNAVAILABLE).`);
  }

  const actorContext = {
    actor_ref: context.actor_ref,
    tenant_id: context.tenant_id,
    institution_id: context.institution_id,
    roles: Array.isArray(context.roles) ? context.roles : [],
    authenticated: context.authenticated !== false,
  };

  const authz = await sharedServices.authorization.authorizeOperation({
    requesting_domain_id: domainId,
    action,
    resource_ref: resourceRef,
    actor_context: actorContext,
    execution_mode: mode,
  });

  if (!authz || authz.permitted !== true) {
    throw new Error(`UEP_AUTHORIZATION_DENIED: ${domainId} ${action} denied.`);
  }

  await dataBoundary.guardWrite({
    requesting_domain_id: domainId,
    namespace,
    scope: {
      tenant_id: context.tenant_id,
      institution_id: context.institution_id,
    },
    actor_context: actorContext,
  });

  if (sharedServices?.audit?.recordAuditEvent) {
    await sharedServices.audit.recordAuditEvent({
      domain_id: domainId,
      namespace,
      action,
      resource_ref: resourceRef,
      tenant_id: context.tenant_id,
      institution_id: context.institution_id,
      actor_ref: context.actor_ref,
      execution_mode: mode,
      payload_bytes: payloadBytes,
      evidence_ref: authz.evidence_ref ?? "uep-verified",
    });
  }

  return authz;
}

export function createSafeguardingAndTransportationSlice({
  dbPath = ":memory:",
  sharedServices,
  dataBoundary,
  offlineBridge = null,
} = {}) {
  if (!sharedServices || !dataBoundary) {
    throw new Error("SLICE_DEPENDENCY_MISSING: sharedServices and dataBoundary are required.");
  }
  const db = openSliceDb(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS authorized_custody_guardians (
      custody_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      guardian_ref TEXT NOT NULL,
      relationship TEXT NOT NULL,
      authority_role TEXT NOT NULL DEFAULT "CUSTODIAL_GUARDIAN",
      custody_restrictions TEXT NOT NULL DEFAULT "",
      status TEXT NOT NULL,
      authorized_by TEXT NOT NULL,
      authorized_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS safeguarding_pickup_passes (
      pass_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      collector_ref TEXT NOT NULL,
      pass_digest_sha256 TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT "ISSUED",
      consumed_by TEXT,
      consumed_at TEXT,
      issued_by TEXT NOT NULL,
      issued_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS safeguarding_welfare_holds (
      hold_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL,
      placed_by TEXT NOT NULL,
      placed_at TEXT NOT NULL,
      cleared_by_json TEXT
    );

    CREATE TABLE IF NOT EXISTS safeguarding_room_terminals (
      terminal_id TEXT NOT NULL,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      room_id TEXT NOT NULL,
      device_id TEXT NOT NULL,
      health_status TEXT NOT NULL DEFAULT "HEALTHY",
      last_heartbeat_at TEXT NOT NULL,
      enrolled_by TEXT NOT NULL,
      enrolled_at TEXT NOT NULL,
      PRIMARY KEY (tenant_id, institution_id, terminal_id)
    );

    CREATE TABLE IF NOT EXISTS safeguarding_alerts (
      alert_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT,
      room_id TEXT,
      terminal_id TEXT,
      alert_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT "ACTIVE_UNACKNOWLEDGED",
      acknowledged_by TEXT,
      acknowledged_at TEXT,
      raised_by TEXT NOT NULL,
      raised_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transport_manifests (
      manifest_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      route_id TEXT NOT NULL,
      vehicle_ref TEXT NOT NULL,
      service_date TEXT NOT NULL,
      learner_refs_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT "ACTIVE",
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transport_route_events (
      event_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      manifest_id TEXT,
      route_id TEXT NOT NULL,
      learner_ref TEXT,
      event_type TEXT NOT NULL,
      location_ref TEXT,
      notes TEXT,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transit_handover_events (
      handover_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      guardian_ref TEXT NOT NULL,
      checkpoint_type TEXT NOT NULL,
      disposition TEXT NOT NULL,
      pass_id TEXT,
      staff_acknowledged INTEGER NOT NULL DEFAULT 1,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS safeguarding_guardian_notifications (
      notification_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      guardian_ref TEXT NOT NULL,
      channel_intent TEXT NOT NULL,
      event_ref TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const insertCustody = db.prepare(`
    INSERT INTO authorized_custody_guardians (
      custody_id, tenant_id, institution_id, learner_ref, guardian_ref, relationship,
      authority_role, custody_restrictions, status, authorized_by, authorized_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(custody_id) DO UPDATE SET
      authority_role = excluded.authority_role,
      custody_restrictions = excluded.custody_restrictions,
      status = excluded.status,
      authorized_by = excluded.authorized_by,
      authorized_at = excluded.authorized_at
  `);

  const insertHandover = db.prepare(`
    INSERT INTO transit_handover_events (
      handover_id, tenant_id, institution_id, learner_ref, guardian_ref, checkpoint_type,
      disposition, pass_id, staff_acknowledged, recorded_by, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertNotification = db.prepare(`
    INSERT INTO safeguarding_guardian_notifications (
      notification_id, tenant_id, institution_id, learner_ref, guardian_ref,
      channel_intent, event_ref, summary, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  function emitGuardianNotificationsForLearner({ tenantId, institutionId, learnerRef, eventRef, channelIntent = "INSTITUTION_DISPATCH", summary, timestamp }) {
    const activeGuardians = db.prepare(`
      SELECT guardian_ref FROM authorized_custody_guardians
      WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND status = ?
    `).all(tenantId, institutionId, learnerRef, "ACTIVE");

    const created = [];
    for (let i = 0; i < activeGuardians.length; i++) {
      const g = activeGuardians[i];
      const notifId = `notif-${eventRef}-${i + 1}-${createHash("sha256").update(`${eventRef}:${g.guardian_ref}:${i}`).digest("hex").slice(0, 8)}`;
      insertNotification.run(
        notifId,
        tenantId,
        institutionId,
        learnerRef,
        g.guardian_ref,
        channelIntent,
        eventRef,
        summary,
        timestamp
      );
      created.push(Object.freeze({
        notification_id: notifId,
        learner_ref: learnerRef,
        guardian_ref: g.guardian_ref,
        channel_intent: channelIntent,
        event_ref: eventRef,
        summary,
        created_at: timestamp,
      }));
    }
    return Object.freeze(created);
  }

  // Stage 7.7: concerns, case ownership, restricted access, referral, escalation,
  // independent closure review and hash-chained case evidence.
  const caseManagement = createSafeguardingCaseManagement({
    db,
    sharedServices,
    dataBoundary,
    offlineBridge,
    guardWrite: (args) => authorizeAndGuardWrite({ sharedServices, dataBoundary, ...args }),
    assertHuman: assertHumanAccountableActor,
  });

  return Object.freeze({
    ...caseManagement,

    // 39.5.1 — Guardian Authority, Approved Collectors & Custody Restrictions
    async registerAuthorizedGuardian({ context, custody, mode = "ONLINE" }) {
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_CUSTODY_GRANT_FORBIDDEN: Authorizing child custody or collector access requires ONLINE UEP verification.");
      }
      assertHumanAccountableActor(context, "safeguarding.register_guardian");
      assertNonEmptyString(custody?.custody_id, "custody.custody_id");
      assertNonEmptyString(custody?.learner_ref, "custody.learner_ref");
      assertNonEmptyString(custody?.guardian_ref, "custody.guardian_ref");
      assertNonEmptyString(custody?.relationship, "custody.relationship");

      const authorityRole = custody.authority_role ?? "CUSTODIAL_GUARDIAN";
      const custodyRestrictions = custody.custody_restrictions ?? "";

      const payload = {
        custody_id: custody.custody_id,
        learner_ref: custody.learner_ref,
        guardian_ref: custody.guardian_ref,
        relationship: custody.relationship,
        authority_role: authorityRole,
        custody_restrictions: custodyRestrictions,
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.register_guardian",
        resourceRef: `custody:${custody.custody_id}`,
        context,
        mode: "ONLINE",
        payload,
      });

      const authorizedAt = custody.authorized_at ?? new Date().toISOString();
      insertCustody.run(
        custody.custody_id,
        context.tenant_id,
        context.institution_id,
        custody.learner_ref,
        custody.guardian_ref,
        custody.relationship,
        authorityRole,
        custodyRestrictions,
        "ACTIVE",
        context.actor_ref,
        authorizedAt
      );

      return Object.freeze({
        custody_id: custody.custody_id,
        learner_ref: custody.learner_ref,
        guardian_ref: custody.guardian_ref,
        authority_role: authorityRole,
        custody_restrictions: custodyRestrictions,
        status: "ACTIVE",
        authoritative_acceptance: true,
      });
    },

    // 39.5.2 — Single-Use Pickup Pass Issuance (Supporting Evidence Only; Never Standalone Release Authority)
    async issueSingleUsePickupPass({ context, pass, mode = "ONLINE" }) {
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_PASS_ISSUANCE_FORBIDDEN: Single-use pickup passes require ONLINE UEP verification.");
      }
      assertHumanAccountableActor(context, "safeguarding.issue_pickup_pass");
      assertNonEmptyString(pass?.pass_id, "pass.pass_id");
      assertNonEmptyString(pass?.learner_ref, "pass.learner_ref");
      assertNonEmptyString(pass?.collector_ref, "pass.collector_ref");
      assertNonEmptyString(pass?.expires_at, "pass.expires_at");

      const nonce = pass.nonce ?? randomBytes(12).toString("hex");
      const passDigestSha256 = createHash("sha256")
        .update(JSON.stringify({
          pass_id: pass.pass_id,
          tenant_id: context.tenant_id,
          institution_id: context.institution_id,
          learner_ref: pass.learner_ref,
          collector_ref: pass.collector_ref,
          expires_at: pass.expires_at,
          nonce,
        }))
        .digest("hex");

      const payload = {
        pass_id: pass.pass_id,
        learner_ref: pass.learner_ref,
        collector_ref: pass.collector_ref,
        expires_at: pass.expires_at,
        pass_digest_sha256: passDigestSha256,
      };

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.issue_pickup_pass",
        resourceRef: `pickup_pass:${pass.pass_id}`,
        context,
        mode: "ONLINE",
        payload,
      });

      const issuedAt = pass.issued_at ?? new Date().toISOString();
      db.prepare(`
        INSERT INTO safeguarding_pickup_passes (
          pass_id, tenant_id, institution_id, learner_ref, collector_ref,
          pass_digest_sha256, expires_at, status, consumed_by, consumed_at, issued_by, issued_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ISSUED', NULL, NULL, ?, ?)
      `).run(
        pass.pass_id,
        context.tenant_id,
        context.institution_id,
        pass.learner_ref,
        pass.collector_ref,
        passDigestSha256,
        pass.expires_at,
        context.actor_ref,
        issuedAt
      );

      return Object.freeze({
        pass_id: pass.pass_id,
        learner_ref: pass.learner_ref,
        collector_ref: pass.collector_ref,
        expires_at: pass.expires_at,
        pass_digest_sha256: passDigestSha256,
        status: "ISSUED",
        standalone_release_authority: false,
      });
    },

    // Welfare Holds & Dual-Reviewer Clearance
    async placeWelfareHold({ context, hold, mode = "ONLINE" }) {
      assertNonEmptyString(hold?.hold_id, "hold.hold_id");
      assertNonEmptyString(hold?.learner_ref, "hold.learner_ref");
      assertNonEmptyString(hold?.reason, "hold.reason");

      const payload = {
        hold_id: hold.hold_id,
        learner_ref: hold.learner_ref,
        reason: hold.reason,
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.place_welfare_hold",
        resourceRef: `hold:${hold.hold_id}`,
        context,
        mode,
        payload,
      });

      const placedAt = hold.placed_at ?? new Date().toISOString();
      db.prepare(`
        INSERT INTO safeguarding_welfare_holds (
          hold_id, tenant_id, institution_id, learner_ref, reason, status, placed_by, placed_at, cleared_by_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `).run(
        hold.hold_id,
        context.tenant_id,
        context.institution_id,
        hold.learner_ref,
        hold.reason,
        "ACTIVE",
        context.actor_ref,
        placedAt
      );

      if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({
          domain_id: "child_safeguarding",
          action: "safeguarding.place_welfare_hold",
          context,
          payload,
        });
      }

      return Object.freeze({
        hold_id: hold.hold_id,
        learner_ref: hold.learner_ref,
        status: "ACTIVE",
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    async clearWelfareHold({ context, holdId, reviewerIds = [] }) {
      assertHumanAccountableActor(context, "safeguarding.clear_welfare_hold");
      const distinctReviewers = [...new Set(reviewerIds.filter((r) => typeof r === "string" && r.length > 0))];
      if (distinctReviewers.length < 2) {
        throw new Error("DUAL_REVIEWER_SAFEGUARDING_REQUIRED: Clearing a welfare hold requires at least 2 distinct human reviewers.");
      }
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.clear_welfare_hold",
        resourceRef: `hold:${holdId}`,
        context,
        mode: "ONLINE",
        payload: { hold_id: holdId, reviewers: distinctReviewers },
      });

      const res = db.prepare(`
        UPDATE safeguarding_welfare_holds
        SET status = ?, cleared_by_json = ?
        WHERE hold_id = ? AND tenant_id = ? AND institution_id = ? AND status = ?
      `).run("CLEARED", JSON.stringify(distinctReviewers), holdId, context.tenant_id, context.institution_id, "ACTIVE");

      if (res.changes === 0) {
        throw new Error(`ACTIVE_WELFARE_HOLD_NOT_FOUND: ${holdId}`);
      }

      return Object.freeze({
        hold_id: holdId,
        status: "CLEARED",
        reviewers: Object.freeze(distinctReviewers),
      });
    },

    // 39.5.4 — Classroom Safeguarding Terminal (CST) Enrollment, Health & Persistent Alerts
    async enrollSafeguardingTerminal({ context, terminal, mode = "ONLINE" }) {
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_TERMINAL_ENROLLMENT_FORBIDDEN: CST enrollment requires ONLINE institutional verification.");
      }
      assertHumanAccountableActor(context, "safeguarding.enroll_terminal");
      assertNonEmptyString(terminal?.terminal_id, "terminal.terminal_id");
      assertNonEmptyString(terminal?.room_id, "terminal.room_id");
      assertNonEmptyString(terminal?.device_id, "terminal.device_id");

      const payload = {
        terminal_id: terminal.terminal_id,
        room_id: terminal.room_id,
        device_id: terminal.device_id,
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.enroll_terminal",
        resourceRef: `terminal:${terminal.terminal_id}`,
        context,
        mode: "ONLINE",
        payload,
      });

      const now = terminal.enrolled_at ?? new Date().toISOString();
      db.prepare(`
        INSERT INTO safeguarding_room_terminals (
          terminal_id, tenant_id, institution_id, room_id, device_id, health_status, last_heartbeat_at, enrolled_by, enrolled_at
        ) VALUES (?, ?, ?, ?, ?, 'HEALTHY', ?, ?, ?)
        ON CONFLICT(tenant_id, institution_id, terminal_id) DO UPDATE SET
          room_id = excluded.room_id,
          device_id = excluded.device_id,
          health_status = 'HEALTHY',
          last_heartbeat_at = excluded.last_heartbeat_at
      `).run(
        terminal.terminal_id,
        context.tenant_id,
        context.institution_id,
        terminal.room_id,
        terminal.device_id,
        now,
        context.actor_ref,
        now
      );

      return Object.freeze({
        terminal_id: terminal.terminal_id,
        room_id: terminal.room_id,
        device_id: terminal.device_id,
        health_status: "HEALTHY",
      });
    },

    async raiseSafeguardingAlert({ context, alert, mode = "ONLINE" }) {
      assertNonEmptyString(alert?.alert_id, "alert.alert_id");
      assertNonEmptyString(alert?.alert_type, "alert.alert_type");
      assertNonEmptyString(alert?.details, "alert.details");

      const severity = alert.severity ?? "HIGH";
      const payload = {
        alert_id: alert.alert_id,
        learner_ref: alert.learner_ref ?? null,
        room_id: alert.room_id ?? null,
        terminal_id: alert.terminal_id ?? null,
        alert_type: alert.alert_type,
        severity,
        details: alert.details,
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.raise_alert",
        resourceRef: `alert:${alert.alert_id}`,
        context,
        mode,
        payload,
      });

      const raisedAt = alert.raised_at ?? new Date().toISOString();
      db.prepare(`
        INSERT INTO safeguarding_alerts (
          alert_id, tenant_id, institution_id, learner_ref, room_id, terminal_id,
          alert_type, severity, details, status, acknowledged_by, acknowledged_at, raised_by, raised_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE_UNACKNOWLEDGED', NULL, NULL, ?, ?)
      `).run(
        alert.alert_id,
        context.tenant_id,
        context.institution_id,
        alert.learner_ref ?? null,
        alert.room_id ?? null,
        alert.terminal_id ?? null,
        alert.alert_type,
        severity,
        alert.details,
        context.actor_ref,
        raisedAt
      );

      if (alert.learner_ref) {
        emitGuardianNotificationsForLearner({
          tenantId: context.tenant_id,
          institutionId: context.institution_id,
          learnerRef: alert.learner_ref,
          eventRef: alert.alert_id,
          channelIntent: "SAFEGUARDING_PRIORITY_NOTICE",
          summary: `Safeguarding alert (${alert.alert_type}): ${alert.details}`,
          timestamp: raisedAt,
        });
      }

      if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({
          domain_id: "child_safeguarding",
          action: "safeguarding.raise_alert",
          context,
          payload,
        });
      }

      return Object.freeze({
        alert_id: alert.alert_id,
        alert_type: alert.alert_type,
        severity,
        status: "ACTIVE_UNACKNOWLEDGED",
        acknowledgment_is_completion: false,
      });
    },

    async acknowledgeSafeguardingAlert({ context, alertId, note = "", mode = "ONLINE" }) {
      assertHumanAccountableActor(context, "safeguarding.acknowledge_alert");
      assertNonEmptyString(alertId, "alertId");

      const existing = db.prepare(`
        SELECT alert_id, status FROM safeguarding_alerts
        WHERE tenant_id = ? AND institution_id = ? AND alert_id = ?
      `).get(context.tenant_id, context.institution_id, alertId);

      if (!existing) {
        throw new Error(`SAFEGUARDING_ALERT_NOT_FOUND: ${alertId}`);
      }

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.acknowledge_alert",
        resourceRef: `alert:${alertId}`,
        context,
        mode,
        payload: { alert_id: alertId, note },
      });

      const ackAt = new Date().toISOString();
      db.prepare(`
        UPDATE safeguarding_alerts
        SET status = 'ACKNOWLEDGED_IN_PROGRESS', acknowledged_by = ?, acknowledged_at = ?
        WHERE tenant_id = ? AND institution_id = ? AND alert_id = ?
      `).run(context.actor_ref, ackAt, context.tenant_id, context.institution_id, alertId);

      return Object.freeze({
        alert_id: alertId,
        status: "ACKNOWLEDGED_IN_PROGRESS",
        acknowledged_by: context.actor_ref,
        acknowledged_at: ackAt,
        acknowledgment_is_completion: false,
      });
    },

    // 39.5.3 — Transportation Manifests, Boarding/Disembarking & Route Events
    async createTransportManifest({ context, manifest, mode = "ONLINE" }) {
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_MANIFEST_CREATION_FORBIDDEN: Creating transport manifests requires ONLINE UEP verification.");
      }
      assertHumanAccountableActor(context, "safeguarding.create_manifest");
      assertNonEmptyString(manifest?.manifest_id, "manifest.manifest_id");
      assertNonEmptyString(manifest?.route_id, "manifest.route_id");
      assertNonEmptyString(manifest?.vehicle_ref, "manifest.vehicle_ref");
      assertNonEmptyString(manifest?.service_date, "manifest.service_date");

      const learnerRefs = Array.isArray(manifest.learner_refs) ? manifest.learner_refs : [];
      const payload = {
        manifest_id: manifest.manifest_id,
        route_id: manifest.route_id,
        vehicle_ref: manifest.vehicle_ref,
        service_date: manifest.service_date,
        learner_refs: learnerRefs,
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.create_manifest",
        resourceRef: `manifest:${manifest.manifest_id}`,
        context,
        mode: "ONLINE",
        payload,
      });

      const createdAt = manifest.created_at ?? new Date().toISOString();
      db.prepare(`
        INSERT INTO transport_manifests (
          manifest_id, tenant_id, institution_id, route_id, vehicle_ref, service_date,
          learner_refs_json, status, created_by, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
      `).run(
        manifest.manifest_id,
        context.tenant_id,
        context.institution_id,
        manifest.route_id,
        manifest.vehicle_ref,
        manifest.service_date,
        JSON.stringify(learnerRefs),
        context.actor_ref,
        createdAt
      );

      return Object.freeze({
        manifest_id: manifest.manifest_id,
        route_id: manifest.route_id,
        vehicle_ref: manifest.vehicle_ref,
        service_date: manifest.service_date,
        learner_count: learnerRefs.length,
        status: "ACTIVE",
      });
    },

    async recordTransportRouteEvent({ context, event, mode = "ONLINE" }) {
      assertNonEmptyString(event?.event_id, "event.event_id");
      assertNonEmptyString(event?.route_id, "event.route_id");
      assertNonEmptyString(event?.event_type, "event.event_type");

      const payload = {
        event_id: event.event_id,
        manifest_id: event.manifest_id ?? null,
        route_id: event.route_id,
        learner_ref: event.learner_ref ?? null,
        event_type: event.event_type,
        location_ref: event.location_ref ?? null,
        notes: event.notes ?? null,
      };

      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.record_route_event",
        resourceRef: `route_event:${event.event_id}`,
        context,
        mode,
        payload,
      });

      const recordedAt = event.recorded_at ?? new Date().toISOString();
      db.prepare(`
        INSERT INTO transport_route_events (
          event_id, tenant_id, institution_id, manifest_id, route_id, learner_ref,
          event_type, location_ref, notes, recorded_by, recorded_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        event.event_id,
        context.tenant_id,
        context.institution_id,
        event.manifest_id ?? null,
        event.route_id,
        event.learner_ref ?? null,
        event.event_type,
        event.location_ref ?? null,
        event.notes ?? null,
        context.actor_ref,
        recordedAt
      );

      if (event.learner_ref) {
        emitGuardianNotificationsForLearner({
          tenantId: context.tenant_id,
          institutionId: context.institution_id,
          learnerRef: event.learner_ref,
          eventRef: event.event_id,
          channelIntent: "TRANSPORT_ROUTE_UPDATE",
          summary: `Route ${event.route_id} event ${event.event_type}${event.location_ref ? ` at ${event.location_ref}` : ""}`,
          timestamp: recordedAt,
        });
      }

      if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({
          domain_id: "child_safeguarding",
          action: "safeguarding.record_route_event",
          context,
          payload,
        });
      }

      return Object.freeze({
        event_id: event.event_id,
        route_id: event.route_id,
        event_type: event.event_type,
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    // 39.5.2, 39.5.3 & 39.5.5 — Secure Pickup, Boarding/Disembarking & Handover Verification
    async verifyAndRecordHandover({ context, handover, mode = "ONLINE" }) {
      assertNonEmptyString(handover?.handover_id, "handover.handover_id");
      assertNonEmptyString(handover?.learner_ref, "handover.learner_ref");
      assertNonEmptyString(handover?.guardian_ref, "handover.guardian_ref");

      const checkpointType = handover.checkpoint_type ?? "DISMISSAL_PICKUP";
      const staffAcknowledged = handover.staff_acknowledged !== false;
      const presentedPassId = handover.pass_id ?? null;

      // Critical Rule: A pass/token/QR/scan alone never grants standalone authority to release a child.
      if (handover.standalone_token_release === true) {
        throw new Error(
          "TOKEN_NEVER_ESTABLISHES_RELEASE_AUTHORITY: A token, QR code, pass, or scan cannot independently authorize releasing a child."
        );
      }

      const payload = {
        handover_id: handover.handover_id,
        learner_ref: handover.learner_ref,
        guardian_ref: handover.guardian_ref,
        checkpoint_type: checkpointType,
        pass_id: presentedPassId,
        staff_acknowledged: staffAcknowledged,
      };
      await authorizeAndGuardWrite({
        sharedServices,
        dataBoundary,
        domainId: "child_safeguarding",
        namespace: "safeguarding.custody",
        action: "safeguarding.record_handover",
        resourceRef: `handover:${handover.handover_id}`,
        context,
        mode,
        payload,
      });

      const activeHolds = db.prepare(`
        SELECT hold_id, reason FROM safeguarding_welfare_holds
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND status = ?
      `).all(context.tenant_id, context.institution_id, handover.learner_ref, "ACTIVE");

      if (activeHolds.length > 0) {
        throw new Error(`SAFEGUARDING_WELFARE_HOLD_ACTIVE: Release blocked due to active hold ${activeHolds[0].hold_id}.`);
      }

      const custodyMatch = db.prepare(`
        SELECT custody_id, authority_role, status FROM authorized_custody_guardians
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND guardian_ref = ? AND status = ?
      `).get(context.tenant_id, context.institution_id, handover.learner_ref, handover.guardian_ref, "ACTIVE");

      if (!custodyMatch) {
        throw new Error(`UNAUTHORIZED_CUSTODY_GUARDIAN: ${handover.guardian_ref} is not an active authorized guardian or collector for ${handover.learner_ref}.`);
      }

      if (!staffAcknowledged) {
        throw new Error("STAFF_ACKNOWLEDGMENT_REQUIRED: Explicit staff acknowledgment is required before recording a child handover.");
      }

      let passConsumed = false;
      if (presentedPassId) {
        const passRow = db.prepare(`
          SELECT pass_id, learner_ref, collector_ref, expires_at, status FROM safeguarding_pickup_passes
          WHERE tenant_id = ? AND institution_id = ? AND pass_id = ?
        `).get(context.tenant_id, context.institution_id, presentedPassId);

        if (!passRow) {
          throw new Error(`INVALID_PICKUP_PASS: Pass ${presentedPassId} not found.`);
        }
        if (passRow.status !== "ISSUED") {
          throw new Error(`PICKUP_PASS_ALREADY_CONSUMED: Single-use pass ${presentedPassId} has status ${passRow.status}.`);
        }
        if (passRow.learner_ref !== handover.learner_ref || passRow.collector_ref !== handover.guardian_ref) {
          throw new Error("PICKUP_PASS_SUBJECT_MISMATCH: Pass does not match learner_ref and guardian_ref.");
        }
        if (Date.parse(passRow.expires_at) <= Date.now()) {
          throw new Error(`PICKUP_PASS_EXPIRED: Pass ${presentedPassId} expired at ${passRow.expires_at}.`);
        }
      }

      if (handover.manifest_id) {
        const manifestRow = db.prepare(`
          SELECT learner_refs_json, status FROM transport_manifests
          WHERE tenant_id = ? AND institution_id = ? AND manifest_id = ?
        `).get(context.tenant_id, context.institution_id, handover.manifest_id);
        if (!manifestRow || manifestRow.status !== "ACTIVE") {
          throw new Error(`INVALID_TRANSPORT_MANIFEST: Manifest ${handover.manifest_id} is missing or inactive.`);
        }
        const enrolledLearners = JSON.parse(manifestRow.learner_refs_json ?? "[]");
        if (!enrolledLearners.includes(handover.learner_ref)) {
          throw new Error(`LEARNER_NOT_ON_MANIFEST: ${handover.learner_ref} is not listed on manifest ${handover.manifest_id}.`);
        }
      }

      // AI actors cannot grant final release authorization
      const actorIsAi =
        String(context.actor_type ?? "HUMAN").trim().toUpperCase() === "AI_MODEL" ||
        String(context.actor_ref ?? "").trim().toLowerCase().startsWith("ai:");

      const disposition =
        mode === "ONLINE" && !actorIsAi
          ? "RELEASE_AUTHORIZED"
          : mode === "OFFLINE"
            ? "PENDING_INSTITUTIONAL_VERIFICATION"
            : "ESCALATED_HUMAN_REVIEW_REQUIRED";

      const releaseAuthorized = disposition === "RELEASE_AUTHORIZED";
      const recordedAt = handover.recorded_at ?? new Date().toISOString();

      if (releaseAuthorized && presentedPassId) {
        db.prepare(`
          UPDATE safeguarding_pickup_passes
          SET status = 'CONSUMED', consumed_by = ?, consumed_at = ?
          WHERE tenant_id = ? AND institution_id = ? AND pass_id = ?
        `).run(context.actor_ref, recordedAt, context.tenant_id, context.institution_id, presentedPassId);
        passConsumed = true;
      }

      insertHandover.run(
        handover.handover_id,
        context.tenant_id,
        context.institution_id,
        handover.learner_ref,
        handover.guardian_ref,
        checkpointType,
        disposition,
        presentedPassId,
        staffAcknowledged ? 1 : 0,
        context.actor_ref,
        recordedAt
      );

      emitGuardianNotificationsForLearner({
        tenantId: context.tenant_id,
        institutionId: context.institution_id,
        learnerRef: handover.learner_ref,
        eventRef: handover.handover_id,
        channelIntent: "HANDOVER_DISPOSITION_NOTICE",
        summary: `Checkpoint ${checkpointType} for ${handover.learner_ref}: ${disposition}`,
        timestamp: recordedAt,
      });

      if (mode === "OFFLINE" && offlineBridge?.captureOfflineCommand) {
        await offlineBridge.captureOfflineCommand({
          domain_id: "child_safeguarding",
          action: "safeguarding.record_handover",
          context,
          payload: { ...payload, disposition },
        });
      }

      return Object.freeze({
        handover_id: handover.handover_id,
        learner_ref: handover.learner_ref,
        guardian_ref: handover.guardian_ref,
        authority_role: custodyMatch.authority_role,
        checkpoint_type: checkpointType,
        disposition,
        pass_consumed: passConsumed,
        release_authorized: releaseAuthorized,
        authoritative_acceptance: releaseAuthorized,
      });
    },

    // Authorized read. Tenant and institution come from the caller's context.
    async listHandoverEvents({ context, learnerRef }) {
      if (typeof learnerRef !== "string" || learnerRef.trim().length === 0) {
        throw new Error("INVALID_SLICE_INPUT: learnerRef is required.");
      }
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeSliceRead({
        sharedServices,
        dataBoundary,
        context,
        action: "safeguarding.list_handover_events",
        resourceRef: `learner:${learnerRef}`,
        targets: [{ domainId: "child_safeguarding", namespace: "safeguarding.custody" }],
      });
      const rows = db.prepare(`
        SELECT handover_id, learner_ref, guardian_ref, checkpoint_type, disposition, pass_id, staff_acknowledged, recorded_by, recorded_at
        FROM transit_handover_events
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY recorded_at ASC
      `).all(tenantId, institutionId, learnerRef);
      return Object.freeze(rows.map((r) => Object.freeze({
        ...r,
        staff_acknowledged: Boolean(r.staff_acknowledged),
      })));
    },

    async listGuardianNotifications({ context, learnerRef }) {
      if (typeof learnerRef !== "string" || learnerRef.trim().length === 0) {
        throw new Error("INVALID_SLICE_INPUT: learnerRef is required.");
      }
      const { tenant_id: tenantId, institution_id: institutionId } = await authorizeSliceRead({
        sharedServices,
        dataBoundary,
        context,
        action: "safeguarding.list_guardian_notifications",
        resourceRef: `learner:${learnerRef}`,
        targets: [{ domainId: "child_safeguarding", namespace: "safeguarding.custody" }],
      });
      const rows = db.prepare(`
        SELECT notification_id, learner_ref, guardian_ref, channel_intent, event_ref, summary, created_at
        FROM safeguarding_guardian_notifications
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY created_at ASC
      `).all(tenantId, institutionId, learnerRef);
      return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
    },

    close() {
      db.close();
    },
  });
}
