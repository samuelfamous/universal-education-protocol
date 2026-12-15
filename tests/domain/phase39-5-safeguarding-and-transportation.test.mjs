import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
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
      return { local_action_id: `local-39-5-${offlineCaptured.length}`, authoritative_acceptance: false };
    },
  };

  return {
    sharedServices,
    dataBoundary: platform.dataBoundary,
    offlineBridge,
    offlineCaptured,
  };
}

const leadCtx = {
  tenant_id: "tenant-ng-01",
  institution_id: "inst-lagos-01",
  actor_ref: "actor:safeguarding-lead-01",
  actor_type: "HUMAN",
};

test("Phase 39.5.1–39.5.5: Approved collectors, single-use pickup passes (never standalone), CST alerts, transport boarding/disembarking, and guardian notifications", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p39-5-"));
  const dbPath = path.join(tmpDir, "safeguarding.sqlite");
  const env = await buildEnv({ permitUep: true });

  const slice1 = createSafeguardingAndTransportationSlice({ dbPath, ...env });

  // Register primary guardian and delegated collector
  await slice1.registerAuthorizedGuardian({
    context: leadCtx,
    custody: {
      custody_id: "cust-mother-01",
      learner_ref: "learner:ada-01",
      guardian_ref: "guardian:mother-01",
      relationship: "MOTHER",
      authority_role: "CUSTODIAL_GUARDIAN",
    },
  });

  await slice1.registerAuthorizedGuardian({
    context: leadCtx,
    custody: {
      custody_id: "cust-aunt-02",
      learner_ref: "learner:ada-01",
      guardian_ref: "collector:aunt-02",
      relationship: "AUNT",
      authority_role: "APPROVED_COLLECTOR",
      custody_restrictions: "Afternoon pickup only; requires staff ID check",
    },
  });

  // Token/pass/QR alone can never establish release authority
  await assert.rejects(
    () =>
      slice1.verifyAndRecordHandover({
        context: leadCtx,
        handover: {
          handover_id: "ho-token-only",
          learner_ref: "learner:ada-01",
          guardian_ref: "collector:aunt-02",
          standalone_token_release: true,
        },
      }),
    /TOKEN_NEVER_ESTABLISHES_RELEASE_AUTHORITY/
  );

  // Issue single-use pickup pass and consume once on verified handover
  const futureExpiry = new Date(Date.now() + 3600_000).toISOString();
  const pass = await slice1.issueSingleUsePickupPass({
    context: leadCtx,
    pass: {
      pass_id: "pass-ada-001",
      learner_ref: "learner:ada-01",
      collector_ref: "collector:aunt-02",
      expires_at: futureExpiry,
    },
  });
  assert.equal(pass.standalone_release_authority, false);

  const pickupRes = await slice1.verifyAndRecordHandover({
    context: leadCtx,
    mode: "ONLINE",
    handover: {
      handover_id: "ho-pickup-001",
      learner_ref: "learner:ada-01",
      guardian_ref: "collector:aunt-02",
      checkpoint_type: "DISMISSAL_PICKUP",
      pass_id: "pass-ada-001",
      staff_acknowledged: true,
    },
  });
  assert.equal(pickupRes.release_authorized, true);
  assert.equal(pickupRes.pass_consumed, true);

  // Replaying an already-consumed single-use pass is rejected
  await assert.rejects(
    () =>
      slice1.verifyAndRecordHandover({
        context: leadCtx,
        mode: "ONLINE",
        handover: {
          handover_id: "ho-pickup-replay",
          learner_ref: "learner:ada-01",
          guardian_ref: "collector:aunt-02",
          checkpoint_type: "DISMISSAL_PICKUP",
          pass_id: "pass-ada-001",
          staff_acknowledged: true,
        },
      }),
    /PICKUP_PASS_ALREADY_CONSUMED/
  );

  // CST terminal enrollment + alert + acknowledgment (acknowledgment is not completion)
  const term = await slice1.enrollSafeguardingTerminal({
    context: leadCtx,
    terminal: {
      terminal_id: "cst-room-101",
      room_id: "room-bio-101",
      device_id: "dev-cst-101",
    },
  });
  assert.equal(term.health_status, "OPERATIONAL");

  const raisedAlert = await slice1.raiseSafeguardingAlert({
    context: leadCtx,
    alert: {
      alert_id: "alt-001",
      learner_ref: "learner:ada-01",
      room_id: "room-bio-101",
      terminal_id: "cst-room-101",
      alert_type: "UNSCHEDULED_ROOM_EXIT",
      severity: "HIGH",
      details: "Learner exited room during activity block",
    },
  });
  assert.equal(raisedAlert.acknowledgment_is_completion, false);
  assert.equal(raisedAlert.terminal_verified, true);

  const ackAlert = await slice1.acknowledgeSafeguardingAlert({
    context: leadCtx,
    alertId: "alt-001",
    note: "Staff verified learner presence in hallway with escort",
  });
  assert.equal(ackAlert.status, "ACKNOWLEDGED_IN_PROGRESS");
  assert.equal(ackAlert.acknowledgment_is_completion, false);

  // Transport manifest, route event, and boarding/disembarking
  await slice1.createTransportManifest({
    context: leadCtx,
    manifest: {
      manifest_id: "man-route-a-01",
      route_id: "route-a",
      vehicle_ref: "bus-07",
      service_date: "2026-12-13",
      learner_refs: ["learner:ada-01"],
    },
  });

  await slice1.recordTransportRouteEvent({
    context: leadCtx,
    event: {
      event_id: "rt-ev-001",
      manifest_id: "man-route-a-01",
      route_id: "route-a",
      learner_ref: "learner:ada-01",
      event_type: "STOP_DELAYED_10M",
      location_ref: "stop-ikeja-north",
    },
  });

  const boarded = await slice1.verifyAndRecordHandover({
    context: leadCtx,
    mode: "ONLINE",
    handover: {
      handover_id: "ho-board-001",
      learner_ref: "learner:ada-01",
      guardian_ref: "guardian:mother-01",
      manifest_id: "man-route-a-01",
      checkpoint_type: "TRANSPORT_BOARDING",
      staff_acknowledged: true,
    },
  });
  assert.equal(boarded.release_authorized, true);

  // Notifications emitted for active guardians
  const notifications = await slice1.listGuardianNotifications({
    context: leadCtx,
    learnerRef: "learner:ada-01",
  });
  assert.ok(notifications.length >= 3);

  // AI actor cannot approve custody grants
  await assert.rejects(
    () =>
      slice1.registerAuthorizedGuardian({
        context: {
          ...leadCtx,
          actor_ref: "ai:safeguarding-bot",
          actor_type: "AI_MODEL",
        },
        custody: {
          custody_id: "cust-ai-illegal",
          learner_ref: "learner:ada-01",
          guardian_ref: "guardian:ai-grant",
          relationship: "OTHER",
        },
      }),
    /AI_SAFEGUARDING_DECISION_FORBIDDEN/
  );

  slice1.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
