import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS,
  createOmniEdDomainCatalog,
  createImplementationMaturityRegistry,
  createPhase40VerifiedMaturityRegistry,
  createOmniEdDomainPlatform,
  createWave4PlatformIntegrationSuite,
  createOmniEdSharedServices,
  createIdentityAndInstitutionsSlice,
  createLearningAndTeachingSlice,
  createAssessmentAndRecordsSlice,
  createSafeguardingAndTransportationSlice,
  createUniversalExperienceOrchestrator,
} from "../../src/domain/index.mjs";

function makeTempDir() {
  return mkdtempSync(join(tmpdir(), "omnied-w4-"));
}

test("Phase 40 Wave 4: Reconciles all 15 canonical domains against implementation maturity and runtime modules", () => {
  assert.equal(OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS.length, 15);

  const catalog = createOmniEdDomainCatalog();
  const canonicalDomains = catalog.listCanonicalProductDomains();
  assert.equal(canonicalDomains.length, 15);

  const maturity = createPhase40VerifiedMaturityRegistry();
  const report = maturity.generateHonestReadinessReport();
  assert.equal(report.summary.total_canonical_domains, 15);
  assert.equal(report.summary.any_pilot_ready, false, "No domain should claim pilot readiness without external_institution_signoff");

  for (const canonicalId of OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS) {
    const mappedRuntime = catalog.listRuntimeDomainsForCanonical(canonicalId);
    assert.ok(mappedRuntime.length >= 1, `Canonical domain ${canonicalId} must map to at least one runtime module`);
    const domainEval = maturity.evaluateCanonicalDomain(canonicalId);
    assert.equal(domainEval.achieved_maturity, "WORKFLOW_VERIFIED");
    assert.equal(domainEval.pilot_ready, false);
  }

  // Un-evidenced registry stays CONTRACT_ONLY without external evidence
  const baselineReg = createImplementationMaturityRegistry();
  const baselineReport = baselineReg.generateHonestReadinessReport();
  assert.equal(baselineReport.summary.total_canonical_domains, 15);
  assert.equal(baselineReport.summary.by_maturity.CONTRACT_ONLY, baselineReport.summary.total_runtime_modules);
});

test("Phase 40 Wave 4: Security & Trust acts as a shared platform foundation and Safeguarding/Transport integrates with runtime", async () => {
  const dir = makeTempDir();
  try {
    const catalog = createOmniEdDomainCatalog();
    const allPlatformServices = Array.from(
      new Set(catalog.listDomains().flatMap((d) => d.contract.dependencies.platform_services))
    );

    const platform = createOmniEdDomainPlatform({
      availablePlatformServices: allPlatformServices,
      authorizeUepAction: async ({ domain_id, command_name, actor_context }) => {
        if (actor_context?.roles?.includes("unauthorized_caller")) {
          throw new Error(`UEP_AUTHORIZATION_DENIED: ${domain_id}.${command_name} denied`);
        }
        return { permitted: true, authorization_evidence_ref: "uep-platform-ev-1" };
      },
    });

    catalog.registerAllOnPlatform(platform);
    await platform.start();

    const sharedServices = createOmniEdSharedServices({
      registry: platform.registry,
      dataBoundary: platform.dataBoundary,
      authorizeUepAction: async ({ requesting_domain_id, domain_id, action, actor_context }) => {
        const dom = requesting_domain_id ?? domain_id;
        if (!actor_context?.actor_ref) {
          return { permitted: false, decision: "DENY", reason: "UNAUTHENTICATED" };
        }
        return {
          permitted: true,
          decision: "PERMIT",
          evidence_ref: `ev-${dom}-${action}`,
        };
      },
    });

    const safeguardingSlice = createSafeguardingAndTransportationSlice({
      dbPath: join(dir, "safeguarding.sqlite"),
      sharedServices,
      dataBoundary: platform.dataBoundary,
    });

    const identitySlice = createIdentityAndInstitutionsSlice({
      dbPath: join(dir, "identity.sqlite"),
      sharedServices,
      dataBoundary: platform.dataBoundary,
    });

    const learningSlice = createLearningAndTeachingSlice({
      dbPath: join(dir, "learning.sqlite"),
      sharedServices,
      dataBoundary: platform.dataBoundary,
    });

    const assessmentSlice = createAssessmentAndRecordsSlice({
      dbPath: join(dir, "assessment.sqlite"),
      sharedServices,
      dataBoundary: platform.dataBoundary,
    });

    const experienceOrchestrator = createUniversalExperienceOrchestrator({
      identityAndInstitutions: identitySlice,
      learningAndTeaching: learningSlice,
      assessmentAndRecords: assessmentSlice,
      safeguardingAndTransportation: safeguardingSlice,
      sharedServices,
    });

    const suite = createWave4PlatformIntegrationSuite({
      platform,
      sharedServices,
      safeguardingSlice,
      experienceOrchestrator,
    });

    const secCheck = suite.verifySecurityAndTrustFoundation();
    assert.equal(secCheck.foundation_verified, true);
    assert.equal(secCheck.is_isolated_feature, false);

    const sgCheck = suite.verifySafeguardingAndTransportRuntimeWiring();
    assert.equal(sgCheck.registered_in_platform, true);
    assert.equal(sgCheck.canonical_domain_id, "child_safeguarding_and_transportation");
    assert.equal(sgCheck.human_authority_enforced, true);

    // Cross-domain data boundary blocks unauthorized namespace writes
    await assert.rejects(
      () =>
        platform.dataBoundary.guardWrite({
          requesting_domain_id: "teaching_and_curriculum",
          namespace: "safeguarding.handover",
          scope: { tenant_id: "t-1", institution_id: "inst-1" },
          actor_context: { actor_ref: "teacher-1", roles: ["EDUCATOR"], authenticated: true },
        }),
      /NAMESPACE_OWNERSHIP_VIOLATION|NOT_REGISTERED|DATA_BOUNDARY|UNOWNED_DATA_NAMESPACE/i
    );

    // Safeguarding workflow blocks unverified guardian and blocks AI actor
    const ctx = { tenant_id: "t-1", institution_id: "inst-1", actor_ref: "staff-1", roles: ["safeguarding_lead"], authenticated: true };
    await assert.rejects(
      () =>
        safeguardingSlice.verifyAndRecordHandover({
          context: ctx,
          handover: {
            handover_id: "ho-1",
            learner_ref: "learner-1",
            guardian_ref: "unverified-guardian-99",
            checkpoint_type: "DISMISSAL",
          },
        }),
      /UNAUTHORIZED_CUSTODY_GUARDIAN/i
    );

    await safeguardingSlice.registerAuthorizedGuardian({
      context: ctx,
      custody: {
        custody_id: "cust-1",
        learner_ref: "learner-1",
        guardian_ref: "guardian-1",
        relationship: "PARENT",
      },
    });

    await assert.rejects(
      () =>
        safeguardingSlice.registerAuthorizedGuardian({
          context: { ...ctx, actor_ref: "ai:companion-v1", actor_type: "AI" },
          custody: {
            custody_id: "cust-ai",
            learner_ref: "learner-1",
            guardian_ref: "guardian-ai",
            relationship: "PARENT",
          },
        }),
      /AI_SAFEGUARDING_DECISION_FORBIDDEN/i
    );

    safeguardingSlice.close();
    identitySlice.close();
    learningSlice.close();
    assessmentSlice.close();
    await platform.stop();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
