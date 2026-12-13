import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";

export const SLICE_LOW_DATA_MAX_BYTES = 4096;

function assertLowDataBound(payload, label) {
  const bytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (bytes > SLICE_LOW_DATA_MAX_BYTES) {
    throw new Error(`LOW_DATA_BOUND_EXCEEDED: ${label} payload (${bytes}B) exceeds ${SLICE_LOW_DATA_MAX_BYTES}B limit.`);
  }
  return bytes;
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
  const payloadBytes = assertLowDataBound(payload, `${domainId}.${action}`);

  const actorContext = {
    actor_ref: context.actor_ref,
    tenant_id: context.tenant_id,
    institution_id: context.institution_id,
    roles: Array.isArray(context.roles) ? context.roles : ["educator"],
    authenticated: context.authenticated !== false,
  };

  const authz = await sharedServices.authorization.authorizeOperation({
    requesting_domain_id: domainId,
    action,
    resource_ref: resourceRef,
    actor_context: actorContext,
    execution_mode: mode,
  });

  if (!authz || authz.permitted === false) {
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
      status TEXT NOT NULL,
      authorized_by TEXT NOT NULL,
      authorized_at TEXT NOT NULL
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
    CREATE TABLE IF NOT EXISTS transit_handover_events (
      handover_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      institution_id TEXT NOT NULL,
      learner_ref TEXT NOT NULL,
      guardian_ref TEXT NOT NULL,
      checkpoint_type TEXT NOT NULL,
      disposition TEXT NOT NULL,
      recorded_by TEXT NOT NULL,
      recorded_at TEXT NOT NULL
    );
  `);

  const insertCustody = db.prepare(`
    INSERT INTO authorized_custody_guardians (
      custody_id, tenant_id, institution_id, learner_ref, guardian_ref, relationship, status, authorized_by, authorized_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(custody_id) DO UPDATE SET
      status = excluded.status,
      authorized_by = excluded.authorized_by,
      authorized_at = excluded.authorized_at
  `);

  const insertHold = db.prepare(`
    INSERT INTO safeguarding_welfare_holds (
      hold_id, tenant_id, institution_id, learner_ref, reason, status, placed_by, placed_at, cleared_by_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `);

  const insertHandover = db.prepare(`
    INSERT INTO transit_handover_events (
      handover_id, tenant_id, institution_id, learner_ref, guardian_ref, checkpoint_type, disposition, recorded_by, recorded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  return Object.freeze({
    async registerAuthorizedGuardian({ context, custody, mode = "ONLINE" }) {
      if (mode !== "ONLINE") {
        throw new Error("OFFLINE_CUSTODY_GRANT_FORBIDDEN: Authorizing child custody pickup requires ONLINE UEP verification.");
      }
      const payload = {
        custody_id: custody.custody_id,
        learner_ref: custody.learner_ref,
        guardian_ref: custody.guardian_ref,
        relationship: custody.relationship,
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
        "ACTIVE",
        context.actor_ref,
        authorizedAt
      );

      return Object.freeze({
        custody_id: custody.custody_id,
        learner_ref: custody.learner_ref,
        guardian_ref: custody.guardian_ref,
        status: "ACTIVE",
        authoritative_acceptance: true,
      });
    },

    async placeWelfareHold({ context, hold, mode = "ONLINE" }) {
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
      insertHold.run(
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

    async verifyAndRecordHandover({ context, handover, mode = "ONLINE" }) {
      const payload = {
        handover_id: handover.handover_id,
        learner_ref: handover.learner_ref,
        guardian_ref: handover.guardian_ref,
        checkpoint_type: handover.checkpoint_type ?? "DISMISSAL_PICKUP",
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
        SELECT custody_id, status FROM authorized_custody_guardians
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ? AND guardian_ref = ? AND status = ?
      `).get(context.tenant_id, context.institution_id, handover.learner_ref, handover.guardian_ref, "ACTIVE");

      if (!custodyMatch) {
        throw new Error(`UNAUTHORIZED_CUSTODY_GUARDIAN: ${handover.guardian_ref} is not an active authorized guardian for ${handover.learner_ref}.`);
      }

      const disposition = mode === "ONLINE" ? "RELEASE_AUTHORIZED" : "PENDING_INSTITUTIONAL_VERIFICATION";
      const recordedAt = handover.recorded_at ?? new Date().toISOString();
      insertHandover.run(
        handover.handover_id,
        context.tenant_id,
        context.institution_id,
        handover.learner_ref,
        handover.guardian_ref,
        payload.checkpoint_type,
        disposition,
        context.actor_ref,
        recordedAt
      );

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
        checkpoint_type: payload.checkpoint_type,
        disposition,
        release_authorized: mode === "ONLINE",
        authoritative_acceptance: mode === "ONLINE",
      });
    },

    listHandoverEvents({ tenantId, institutionId, learnerRef }) {
      const rows = db.prepare(`
        SELECT handover_id, learner_ref, guardian_ref, checkpoint_type, disposition, recorded_by, recorded_at
        FROM transit_handover_events
        WHERE tenant_id = ? AND institution_id = ? AND learner_ref = ?
        ORDER BY recorded_at ASC
      `).all(tenantId, institutionId, learnerRef);
      return Object.freeze(rows.map((r) => Object.freeze({ ...r })));
    },

    close() {
      db.close();
    },
  });
}
