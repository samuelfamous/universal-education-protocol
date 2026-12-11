import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import {
  evaluatePhase31Discovery,
  PHASE31_DECISION,
  REQUIRED_PHASE31_DOCS,
} from "../../src/discovery/phase31-institutional-discovery.mjs";

const docsDir = resolve("docs/phase-31-institutional-discovery");

describe("Phase 31 institutional discovery & incumbent capability package", () => {
  it("verifies all 7 repository deliverables exist and preserve IN_DISCOVERY by default", () => {
    assert.equal(REQUIRED_PHASE31_DOCS.length, 7);
    const result = evaluatePhase31Discovery({ docsDir });
    assert.equal(result.packageComplete, true);
    assert.equal(result.decision, PHASE31_DECISION.IN_DISCOVERY);
    assert.equal(result.blockingIssues.length, 0);
  });

  it("returns GO only when all 10 Phase 31 decision gate criteria are evidenced", () => {
    const result = evaluatePhase31Discovery({
      docsDir,
      evidence: {
        confirmedWorkflowProblem: "Cross-channel reconciliation between Parchment, direct institutional email, and sealed mail transcripts",
        evidenceIds: ["P31-008", "P31-009"],
        frequencyAndImpact: "~220 non-Parchment transcripts/month requiring 25 minutes manual reconciliation each",
        incumbentsAssessed: true,
        problemMateriallyUnresolved: true,
        workflowOwnerEmail: "registrar@ccbcmd.edu",
        workflowOwnerRole: "Associate Registrar, Transfer Evaluation",
        governanceAndSecurityIdentified: true,
        integrationBoundaryFeasible: true,
        successCriterion: "Reduce cross-channel provenance reconciliation time by >= 40% on synthetic test batch",
        nextStepAuthorized: true,
      },
    });
    assert.equal(result.decision, PHASE31_DECISION.GO);
    assert.equal(result.blockingIssues.length, 0);
  });

  it("returns CONDITIONAL_GO when problem and external workflow owner are confirmed but impact or governance remains pending", () => {
    const result = evaluatePhase31Discovery({
      docsDir,
      evidence: {
        confirmedWorkflowProblem: "Manual tracking of direct-email transcripts outside Parchment queue",
        evidenceIds: ["P31-008"],
        frequencyAndImpact: "",
        incumbentsAssessed: false,
        problemMateriallyUnresolved: true,
        workflowOwnerEmail: "records@ccbcmd.edu",
        workflowOwnerRole: "Student Records Coordinator",
        governanceAndSecurityIdentified: false,
        integrationBoundaryFeasible: false,
        successCriterion: "",
        nextStepAuthorized: false,
      },
    });
    assert.equal(result.decision, PHASE31_DECISION.CONDITIONAL_GO);
    assert.ok(result.blockingIssues.length > 0);
  });

  it("returns NO_GO when incumbent tools suffice or self-approval is attempted", () => {
    const incumbentResult = evaluatePhase31Discovery({
      docsDir,
      evidence: {
        incumbentSufficient: true,
      },
    });
    assert.equal(incumbentResult.decision, PHASE31_DECISION.NO_GO);

    const selfApprovalResult = evaluatePhase31Discovery({
      docsDir,
      evidence: {
        confirmedWorkflowProblem: "Internal claim",
        workflowOwnerEmail: "owner@omnied.io",
        workflowOwnerRole: "Founder",
      },
    });
    assert.equal(selfApprovalResult.decision, PHASE31_DECISION.NO_GO);
  });
});
