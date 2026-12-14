import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MATURITY_LEVELS,
  createPhase40VerifiedMaturityRegistry,
  createOmniEdDomainCatalog,
  createOmniEdDomainPlatform,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
  createLearningAndTeachingSlice,
  createAssessmentAndRecordsSlice,
  createSafeguardingAndTransportationSlice,
  createWave1SchoolOperationsSlice,
  createWave2AcademicFinanceCollabSlice,
  createWave3AiAndIntegrationsSlice,
  createWave5CrossDomainPlatformSuite,
} from "../../src/domain/index.mjs";

test("Phase 41 Wave 41.2: cross-domain institutional workflows, offline authority limits, and external signoff gate", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "omnied-p41-w2-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const authFn = async ({ actor_context }) =>
    actor_context?.actor_ref
      ? { permitted: true, decision: "PERMIT", evidence_ref: "p41-w2-ev" }
      : { permitted: false, decision: "DENY", reason: "UNAUTHENTICATED" };

  const platform = createOmniEdDomainPlatform({ authorizeUepAction: authFn });
  createOmniEdDomainCatalog().registerAllOnPlatform(platform);
  await platform.start();

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction: authFn,
  });

  const slices = {
    identity: createIdentityAndInstitutionsSlice({ dbPath: join(dir, "id.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    learning: createLearningAndTeachingSlice({ dbPath: join(dir, "learn.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    assessment: createAssessmentAndRecordsSlice({ dbPath: join(dir, "assess.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    safeguarding: createSafeguardingAndTransportationSlice({ dbPath: join(dir, "safe.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    wave1: createWave1SchoolOperationsSlice({ dbPath: join(dir, "w1.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    wave2: createWave2AcademicFinanceCollabSlice({ dbPath: join(dir, "w2.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    wave3: createWave3AiAndIntegrationsSlice({ dbPath: join(dir, "w3.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
  };

  t.after(async () => {
    for (const s of Object.values(slices)) {
      if (typeof s?.close === "function") await s.close();
    }
    await platform.stop();
  });

  // 1. Verify all 7 cross-domain journeys under institutional context
  const suite = createWave5CrossDomainPlatformSuite({
    platform,
    sharedServices,
    slices,
    context: {
      tenant_id: "tenant-inst-alpha",
      institution_id: "inst-alpha-001",
      actor_ref: "principal-alpha",
      actor_type: "HUMAN",
      roles: ["educator", "registrar", "safeguarding_lead", "admin"],
    },
  });

  const summary = await suite.verifyAllOperatingFlows();
  assert.equal(summary.platform_coherent, true);
  assert.equal(summary.flows_verified.length, 7);
  assert.equal(summary.results.aiGovernance.blocked_protected_decision, true);
  assert.equal(summary.results.interoperability.blocked_unauthenticated, true);
  assert.equal(summary.results.offlineContinuity.provisional_recorded, true);
  assert.equal(summary.results.offlineContinuity.blocked_offline_custody_grant, true);
  assert.equal(summary.results.offlineContinuity.reconciled_recorded, true);

  // 2. Verify maturity promotion only unlocks INSTITUTION_PILOT_READY when external_institution_signoff is explicitly recorded
  const registry = createPhase40VerifiedMaturityRegistry({
    externalSignoffs: {
      identity_and_access: ["external_institution_signoff"],
    },
  });
  const signedModule = registry.evaluateRuntimeModule("identity_and_access");
  assert.equal(signedModule.achieved_maturity, MATURITY_LEVELS.INSTITUTION_PILOT_READY);
  assert.equal(signedModule.pilot_ready, true);

  const unsignedDomain = registry.evaluateCanonicalDomain("child_safeguarding_and_transportation");
  assert.equal(unsignedDomain.achieved_maturity, MATURITY_LEVELS.WORKFLOW_VERIFIED);
  assert.equal(unsignedDomain.pilot_ready, false);
});
