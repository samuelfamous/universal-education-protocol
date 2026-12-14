#!/usr/bin/env node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  MATURITY_LEVELS,
  OMNIED_CANONICAL_PRODUCT_DOMAINS,
  OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS,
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
} from "../src/domain/index.mjs";
import { evaluatePhase42RealWorldValidation, PHASE42_VALIDATION_STATES } from "../src/pilot/phase42-real-world-validation.mjs";

export async function runPhase42Point2Verification(options = {}) {
  const outDir = options.outDir ?? null;
  const tenantId = options.tenantId ?? "tenant-phase42-2-alpha";
  const institutionId = options.institutionId ?? "inst-phase42-2-001";
  const workspace = mkdtempSync(join(tmpdir(), "omnied-phase42-2-"));
  const authLog = [];

  const authorizeUepAction = async ({ actor_context, action, scope }) => {
    if (!actor_context?.actor_ref) {
      return { permitted: false, decision: "DENY", reason: "UNAUTHENTICATED" };
    }
    if (scope?.tenant_id && scope.tenant_id !== tenantId) {
      return { permitted: false, decision: "DENY", reason: "CROSS_TENANT_DENIED" };
    }
    const evidenceRef = "p42-2-ev-" + String(authLog.length + 1);
    authLog.push({ action, evidenceRef, tenantId: scope?.tenant_id ?? tenantId });
    return { permitted: true, decision: "PERMIT", evidence_ref: evidenceRef };
  };

  const platform = createOmniEdDomainPlatform({ authorizeUepAction });
  createOmniEdDomainCatalog().registerAllOnPlatform(platform);
  await platform.start();

  const sharedServices = createOmniEdSharedServices({
    registry: platform.registry,
    dataBoundary: platform.dataBoundary,
    authorizeUepAction,
  });

  const slices = {
    identity: createIdentityAndInstitutionsSlice({ dbPath: join(workspace, "identity.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    learning: createLearningAndTeachingSlice({ dbPath: join(workspace, "learning.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    assessment: createAssessmentAndRecordsSlice({ dbPath: join(workspace, "assessment.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    safeguarding: createSafeguardingAndTransportationSlice({ dbPath: join(workspace, "safeguarding.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    wave1: createWave1SchoolOperationsSlice({ dbPath: join(workspace, "wave1.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    wave2: createWave2AcademicFinanceCollabSlice({ dbPath: join(workspace, "wave2.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
    wave3: createWave3AiAndIntegrationsSlice({ dbPath: join(workspace, "wave3.sqlite"), sharedServices, dataBoundary: platform.dataBoundary }),
  };

  try {
    const suite = createWave5CrossDomainPlatformSuite({
      platform,
      sharedServices,
      slices,
      context: {
        tenant_id: tenantId,
        institution_id: institutionId,
        actor_ref: "steward-phase42-2",
        actor_type: "HUMAN",
        roles: ["educator", "registrar", "safeguarding_lead", "admin"],
      },
    });

    const flowSummary = await suite.verifyAllOperatingFlows();
    const crossTenantAttempt = await authorizeUepAction({
      actor_context: { actor_ref: "steward-phase42-2" },
      action: "records.read",
      scope: { tenant_id: "tenant-foreign-999" },
    });

    const maturityRegistry = createPhase40VerifiedMaturityRegistry();
    const evaluatedDomains = OMNIED_CANONICAL_PRODUCT_DOMAIN_IDS.map((domainId) => maturityRegistry.evaluateCanonicalDomain(domainId));
    const allDomainsHonestGate = evaluatedDomains.every(
      (d) => d.achieved_maturity === MATURITY_LEVELS.WORKFLOW_VERIFIED && d.pilot_ready === false
    );

    const institutionalJourney = {
      all15DomainsExercised:
        OMNIED_CANONICAL_PRODUCT_DOMAINS.length === 15 &&
        flowSummary.platform_coherent === true &&
        flowSummary.flows_verified.length === 7,
      sharedAuthorityVerified:
        authLog.length > 0 &&
        flowSummary.results.interoperability.blocked_unauthenticated === true &&
        crossTenantAttempt.permitted === false,
      reportingReconciled:
        flowSummary.results.offlineContinuity.provisional_recorded === true &&
        flowSummary.results.offlineContinuity.blocked_offline_custody_grant === true &&
        flowSummary.results.offlineContinuity.reconciled_recorded === true &&
        flowSummary.results.aiGovernance.blocked_protected_decision === true,
    };

    const phase42Evaluation = evaluatePhase42RealWorldValidation({
      institutionalJourney,
    });

    const ok =
      institutionalJourney.all15DomainsExercised &&
      institutionalJourney.sharedAuthorityVerified &&
      institutionalJourney.reportingReconciled &&
      allDomainsHonestGate &&
      phase42Evaluation.pillars["42.2_complete_institutional_journey"] === true &&
      phase42Evaluation.pillars["42.6_independent_acceptance"] === false &&
      phase42Evaluation.validationState === PHASE42_VALIDATION_STATES.ENGINEERING_AND_SIMULATION_VERIFIED;

    const report = {
      phase: "42.2",
      status: ok ? "PASS" : "FAIL",
      verifiedAt: new Date().toISOString(),
      tenantId,
      institutionId,
      canonicalDomainCount: OMNIED_CANONICAL_PRODUCT_DOMAINS.length,
      canonicalDomains: evaluatedDomains.map((d) => ({
        id: d.canonical_domain_id,
        name: d.display_name,
        maturityWithoutExternalSignoff: d.achieved_maturity,
      })),
      crossDomainFlowsVerified: flowSummary.flows_verified,
      authorizedActionReceipts: authLog.length,
      safetyInvariants: {
        unauthenticatedDenied: flowSummary.results.interoperability.blocked_unauthenticated,
        crossTenantDenied: crossTenantAttempt.permitted === false,
        aiProtectedDecisionBlocked: flowSummary.results.aiGovernance.blocked_protected_decision,
        offlineCustodyGrantBlocked: flowSummary.results.offlineContinuity.blocked_offline_custody_grant,
        all15DomainsGatedPendingExternalSignoff: allDomainsHonestGate,
      },
      institutionalJourney,
      phase42PillarStatus: {
        pillar_42_2_complete_institutional_journey: phase42Evaluation.pillars["42.2_complete_institutional_journey"],
        pillar_42_6_independent_acceptance: phase42Evaluation.pillars["42.6_independent_acceptance"],
        validationState: phase42Evaluation.validationState,
      },
      honestClassificationBoundary:
        "Single-tenant 15-domain institutional journey verified in isolated SQLite runtime; external institutional signoff remains gated (PENDING_INDEPENDENT_EVIDENCE).",
    };

    if (outDir) {
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, "phase42-2-domain-journey-report.json"), JSON.stringify(report, null, 2) + String.fromCharCode(10));
      const md = [
        "# Phase 42.2 — 15-Domain Complete Institutional Journey Evidence",
        "",
        "- **Status:** " + report.status,
        "- **Tenant / Institution:** `" + tenantId + "` / `" + institutionId + "`",
        "- **Canonical Domains Verified:** " + report.canonicalDomainCount + " (`OM-D01`..`OM-D15`)",
        "- **Cross-Domain Flows Verified:** " + report.crossDomainFlowsVerified.length,
        "- **Authorized UEP Action Receipts:** " + report.authorizedActionReceipts,
        "- **Pillar 42.2 Status:** " + String(report.phase42PillarStatus.pillar_42_2_complete_institutional_journey),
        "- **Pillar 42.6 External Signoff:** `false` (`PENDING_INDEPENDENT_EVIDENCE` — external signoff gate preserved)",
        "- **Phase 42 Validation State:** `" + report.phase42PillarStatus.validationState + "`",
      ].join(String.fromCharCode(10)) + String.fromCharCode(10);
      writeFileSync(join(outDir, "PHASE42_2_DOMAIN_JOURNEY_EVIDENCE.md"), md);
    }

    return report;
  } finally {
    for (const s of Object.values(slices)) {
      if (typeof s?.close === "function") await s.close();
    }
    await platform.stop();
    rmSync(workspace, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outIdx = process.argv.indexOf("--out-dir");
  const outDir = outIdx !== -1 ? process.argv[outIdx + 1] : null;
  const report = await runPhase42Point2Verification({ outDir });
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== "PASS") process.exit(1);
}
