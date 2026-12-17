import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  OMNIED_RECONCILED_LOGICAL_DOMAIN_IDS,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createPhase40VerifiedMaturityRegistry,
  createWave1SchoolOperationsSlice,
  createWave2AcademicFinanceCollabSlice,
  createWave3AiAndIntegrationsSlice,
} from "../../src/domain/index.mjs";

async function buildEnv({ denyActions = new Set() } = {}) {
  const catalog = createOmniEdDomainCatalog();
  const authorize = async ({ requesting_domain_id, domain_id, action }) => {
    const dom = requesting_domain_id ?? domain_id;
    const key = `${dom}:${action}`;
    if (denyActions.has(key) || denyActions.has(action)) {
      return { permitted: false, decision: "DENY", reason: `uep_denied:${key}` };
    }
    return { permitted: true, decision: "PERMIT", evidence_ref: `ev-40-3-${dom}-${action}` };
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
      return { local_action_id: `local-40-3-${offlineQueue.length}`, authoritative_acceptance: false };
    },
  };

  return { catalog, sharedServices, offlineBridge, offlineQueue };
}

test("Phase 40 Reconciliation: Catalog maps OM-D01..OM-D13 and Cross-Cutting Security & Trust without breaking existing runtime IDs", () => {
  const catalog = createOmniEdDomainCatalog();
  assert.equal(OMNIED_RECONCILED_LOGICAL_DOMAIN_IDS.length, 13);
  assert.equal(catalog.listLogicalDomains().length, 13);
  assert.equal(catalog.listDomains().length, 19);

  const sec = catalog.getDomain("security_and_trust");
  assert.equal(sec.logical_domain_id, "CROSS_CUTTING_SECURITY_AND_TRUST");

  const d10Modules = catalog.listRuntimeDomainsForLogicalDomain("OM-D10").map((m) => m.domain_id);
  assert.deepEqual(d10Modules, ["institutional_operations", "child_safeguarding"]);

  const registry = createPhase40VerifiedMaturityRegistry();
  const report = registry.generateHonestReadinessReport();
  assert.equal(report.summary.by_maturity.CONTRACT_ONLY, 19);
  assert.equal(report.summary.by_maturity.WORKFLOW_VERIFIED, 0);
  assert.equal(report.summary.by_maturity.PERSISTENCE_BACKED, 0);
  assert.equal(report.summary.by_maturity.INSTITUTION_PILOT_READY, 0);
  assert.equal(report.summary.any_pilot_ready, false);
});

test("Phase 40 Hardening (Waves 1 & 2): Blocks silent overwrites, enforces <4KB manifests, tracks inventory, and blocks un-cleared lab competency", async () => {
  const env = await buildEnv();
  const w1 = createWave1SchoolOperationsSlice({ dbPath: ":memory:", ...env });
  const w2 = createWave2AcademicFinanceCollabSlice({ dbPath: ":memory:", ...env });
  const ctx = {
    tenant_id: "tenant-ng-lagos",
    institution_id: "school-ikeja-01",
    actor_ref: "actor:admin-01",
  };

  // Wave 1: <4KB manifest enforcement & duplicate conflict protection
  await assert.rejects(
    () =>
      w1.registerContentBundle({
        context: ctx,
        bundle: {
          bundle_id: "bnd-huge",
          subject_code: "SCI-101",
          content_digest: "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
          size_bytes: 3,
          title: "X".repeat(4200),
        },
      }),
    /LOW_DATA_MANIFEST_EXCEEDED/
  );

  await w1.registerContentBundle({
    context: ctx,
    bundle: {
      bundle_id: "bnd-immutable-01",
      subject_code: "SCI-101",
      content_digest: "sha256:9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      size_bytes: 4,
    },
  });
  assert.equal(
    (await w1.getContentBundle({ context: ctx, bundleId: "bnd-immutable-01" })).manifest_verified,
    true
  );

  await assert.rejects(
    () =>
      w1.registerContentBundle({
        context: ctx,
        bundle: {
          bundle_id: "bnd-immutable-01",
          subject_code: "SCI-101",
          content_digest: "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
          size_bytes: 3,
        },
      }),
    /CONFLICT_ALREADY_EXISTS/
  );

  // Wave 1: Inventory tracking
  await w1.recordInventoryAsset({
    context: ctx,
    asset: {
      asset_id: "ast-cst-tab-01",
      facility_ref: "room-101",
      asset_category: "CST_TERMINAL",
      quantity: 1,
      condition_status: "OPERATIONAL",
    },
  });
  assert.equal(
    (await w1.listInventoryAssets({ context: ctx, facilityRef: "room-101" })).length,
    1
  );

  // Wave 2: Safety clearance required before bench competency observation
  await assert.rejects(
    () =>
      w2.recordLabObservation({
        context: ctx,
        observation: {
          lab_session_id: "lab-02",
          learner_ref: "learner:01",
          safety_cleared: false,
          bench_competency_recorded: true,
        },
      }),
    /LAB_SAFETY_CLEARANCE_REQUIRED/
  );

  // Wave 2: Duplicate receipt cannot overwrite existing receipt
  await w2.recordFeeReceipt({
    context: ctx,
    receipt: {
      receipt_ref: "rcpt-immutable-01",
      learner_ref: "learner:01",
      amount_minor: 500000,
      currency: "NGN",
    },
  });
  await assert.rejects(
    () =>
      w2.recordFeeReceipt({
        context: ctx,
        receipt: {
          receipt_ref: "rcpt-immutable-01",
          learner_ref: "learner:01",
          amount_minor: 100,
          currency: "NGN",
        },
      }),
    /FINANCE_RECEIPT_REF_CONFLICT/
  );

  w1.close();
  w2.close();
});

test("Phase 40 Wave 3: Guardrailed AI companion and external connector lifecycle persist across SQLite restarts and fail closed on boundary violations", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "omnied-p40-w3-"));
  const dbPath = path.join(tmpDir, "wave3.sqlite");
  const env = await buildEnv();
  const slice = createWave3AiAndIntegrationsSlice({ dbPath, ...env });

  const learnerCtx = {
    tenant_id: "tenant-ng-lagos",
    institution_id: "school-ikeja-01",
    actor_ref: "learner:zainab-01",
  };
  const adminCtx = {
    tenant_id: "tenant-ng-lagos",
    institution_id: "school-ikeja-01",
    actor_ref: "actor:admin-01",
  };

  // Valid tutoring hint
  const hint = await slice.recordAiInteraction({
    context: learnerCtx,
    interaction: {
      session_id: "ai-sess-01",
      actor_role: "LEARNER",
      interaction_type: "TUTORING_HINT",
      prompt_digest: "sha256:prompt-algebra-01",
      guidance_summary: "Factor out the common coefficient before solving for x.",
    },
  });
  assert.equal(hint.authoritative_academic_decision, false);
  assert.equal(hint.guardrail_status, "PASSED");

  // AI cannot finalize grades or override safeguarding
  await assert.rejects(
    () =>
      slice.recordAiInteraction({
        context: learnerCtx,
        interaction: {
          session_id: "ai-sess-01",
          interaction_type: "FINALIZE_GRADE",
          prompt_digest: "sha256:grade-attempt",
        },
      }),
    /AI_ACADEMIC_DECISION_PROHIBITED/
  );

  await assert.rejects(
    () =>
      slice.recordAiInteraction({
        context: learnerCtx,
        interaction: {
          session_id: "ai-sess-01",
          interaction_type: "CLEAR_WELFARE_HOLD",
          prompt_digest: "sha256:hold-bypass",
        },
      }),
    /AI_SAFEGUARDING_OVERRIDE_PROHIBITED/
  );

  // External connector registration & exchange
  await assert.rejects(
    () =>
      slice.registerExternalConnector({
        context: adminCtx,
        mode: "OFFLINE",
        connector: {
          connector_id: "conn-offline",
          vendor_ref: "vendor:sis-a",
          scope_digest: "sha256:d2a47c515d3dfdb29e5929c459c317d28dcae6c3c07fa7f78112441b6bacae1b",
          contract_id: "uep-sis-sync",
          contract_versions: ["1.0.0"],
        },
      }),
    /OFFLINE_NOT_SUPPORTED_FOR_EXTERNAL_CONNECTOR/
  );

  const conn = await slice.registerExternalConnector({
    context: adminCtx,
    connector: {
      connector_id: "conn-sis-lagos",
      vendor_ref: "vendor:open-sis",
      connector_type: "SIS_ADAPTER",
      scope_digest: "sha256:d2a47c515d3dfdb29e5929c459c317d28dcae6c3c07fa7f78112441b6bacae1b",
      contract_id: "uep-sis-sync",
      contract_versions: ["1.0.0"],
      credential_ref: "secret-store:conn-sis-lagos",
    },
  });
  assert.equal(conn.status, "ACTIVE");

  const exch = await slice.recordConnectorExchange({
    context: adminCtx,
    exchange: {
      connector_id: "conn-sis-lagos",
      exchange_id: "xch-batch-001",
      direction: "OUTBOUND",
      payload_digest: "sha256:b015cb4101d002d0ed078d98073b6d0ca619b9035ab394af2c75a5eaf70dc527",
      contract_version: "1.0.0",
      source_system_ref: "omnied:records",
    },
  });
  assert.equal(exch.direction, "OUTBOUND");

  await slice.suspendExternalConnector({
    context: adminCtx,
    connectorId: "conn-sis-lagos",
    reason: "Scheduled credential rotation",
  });

  await assert.rejects(
    () =>
      slice.recordConnectorExchange({
        context: adminCtx,
        exchange: {
          connector_id: "conn-sis-lagos",
          exchange_id: "xch-batch-002",
          direction: "OUTBOUND",
          payload_digest: "sha256:3fc47d55be7f25fa895427efc1181bfcc7040c4a837fd45b757ca6b3449a537d",
          contract_version: "1.0.0",
          source_system_ref: "omnied:records",
        },
      }),
    /CONNECTOR_NOT_ACTIVE/
  );

  slice.close();

  // Verify SQLite restart persistence
  const reopened = createWave3AiAndIntegrationsSlice({ dbPath, ...env });
  const summary = await reopened.getAiSessionSummary({
    context: adminCtx,
    sessionId: "ai-sess-01",
  });
  assert.equal(summary.interaction_count, 1);
  assert.equal(summary.guardrail_log_count, 3);
  assert.equal(summary.human_authority_preserved, true);

  const reloadedConn = await reopened.getExternalConnector({
    context: adminCtx,
    connectorId: "conn-sis-lagos",
  });
  assert.equal(reloadedConn.status, "SUSPENDED");

  reopened.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
