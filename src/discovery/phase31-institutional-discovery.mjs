import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const REQUIRED_PHASE31_DOCS = Object.freeze([
  "README.md",
  "PUBLIC-SOURCE-REGISTER.md",
  "WORKFLOW-HYPOTHESES.md",
  "DISCOVERY-INTERVIEW-GUIDE.md",
  "EVIDENCE-REGISTER.md",
  "INCUMBENT-CAPABILITY-MATRIX.md",
  "DECISION-GATE.md",
]);

export const PHASE31_DECISION = Object.freeze({
  GO: "GO",
  CONDITIONAL_GO: "CONDITIONAL_GO",
  NO_GO: "NO_GO",
  IN_DISCOVERY: "IN_DISCOVERY",
});

function isExternalInstitutionalEmail(email) {
  if (typeof email !== "string" || !email.includes("@")) return false;
  const domain = email.split("@")[1].toLowerCase().trim();
  if (!domain || domain === "localhost" || domain.endsWith(".local") || domain.endsWith(".example")) {
    return false;
  }
  return !["omnied.local", "omnied.io", "uep.local", "platform.local"].includes(domain);
}

/**
 * Verifies the Phase 31 institutional discovery & incumbent-capability package
 * and evaluates optional external evidence across all 10 DECISION-GATE criteria.
 */
export function evaluatePhase31Discovery({ docsDir, evidence = null }) {
  const missingDocs = REQUIRED_PHASE31_DOCS.filter(
    (file) => !existsSync(join(docsDir, file))
  );

  if (missingDocs.length > 0) {
    return Object.freeze({
      phase: "31",
      decision: PHASE31_DECISION.NO_GO,
      packageComplete: false,
      missingDocs,
      blockingIssues: [`Missing required Phase 31 deliverables: ${missingDocs.join(", ")}`],
    });
  }

  const evidenceRegister = readFileSync(join(docsDir, "EVIDENCE-REGISTER.md"), "utf8");
  const decisionGate = readFileSync(join(docsDir, "DECISION-GATE.md"), "utf8");
  const hasHonestBaseline =
    evidenceRegister.includes("No external institutional evidence has yet been entered by this template") &&
    decisionGate.includes("Default decision: NO_GO");

  if (!evidence) {
    return Object.freeze({
      phase: "31",
      decision: hasHonestBaseline ? PHASE31_DECISION.IN_DISCOVERY : PHASE31_DECISION.NO_GO,
      packageComplete: true,
      missingDocs: [],
      blockingIssues: hasHonestBaseline
        ? []
        : ["Phase 31 registers must preserve fail-closed NO_GO / IN_DISCOVERY baseline until external evidence exists"],
    });
  }

  if (evidence.declined === true || evidence.incumbentSufficient === true) {
    return Object.freeze({
      phase: "31",
      decision: PHASE31_DECISION.NO_GO,
      packageComplete: true,
      missingDocs: [],
      blockingIssues: ["Institution declined engagement or confirmed incumbent tools already solve the workflow"],
    });
  }

  const blockingIssues = [];
  if (typeof evidence.confirmedWorkflowProblem !== "string" || evidence.confirmedWorkflowProblem.trim().length === 0) {
    blockingIssues.push("Criterion 1: Institution-confirmed workflow problem required");
  }
  if (!Array.isArray(evidence.evidenceIds) || evidence.evidenceIds.length === 0) {
    blockingIssues.push("Criterion 2: At least one concrete operational or interview evidence ID required");
  }
  if (typeof evidence.frequencyAndImpact !== "string" || evidence.frequencyAndImpact.trim().length === 0) {
    blockingIssues.push("Criterion 3: Measured or defensibly estimated frequency and impact required");
  }
  if (evidence.incumbentsAssessed !== true) {
    blockingIssues.push("Criterion 4: Existing provider capabilities (e.g., Parchment, NSC, SIS) must be assessed");
  }
  if (evidence.problemMateriallyUnresolved !== true) {
    blockingIssues.push("Criterion 5: Institution must confirm the problem remains materially unresolved");
  }
  if (!isExternalInstitutionalEmail(evidence.workflowOwnerEmail) || typeof evidence.workflowOwnerRole !== "string" || evidence.workflowOwnerRole.trim().length === 0) {
    blockingIssues.push("Criterion 6: Named external institutional workflow owner and institutional email required");
  }
  if (evidence.governanceAndSecurityIdentified !== true) {
    blockingIssues.push("Criterion 7: Privacy, records governance, security, and integration stakeholders required");
  }
  if (evidence.integrationBoundaryFeasible !== true) {
    blockingIssues.push("Criterion 8: Feasible integration boundary without replacing authoritative SIS required");
  }
  if (typeof evidence.successCriterion !== "string" || evidence.successCriterion.trim().length === 0) {
    blockingIssues.push("Criterion 9: Measurable success criterion must be agreed");
  }
  if (evidence.nextStepAuthorized !== true) {
    blockingIssues.push("Criterion 10: Explicit institutional authorization for next evaluation step required");
  }

  const hasCredibleProblemAndOwner =
    typeof evidence.confirmedWorkflowProblem === "string" &&
    evidence.confirmedWorkflowProblem.trim().length > 0 &&
    isExternalInstitutionalEmail(evidence.workflowOwnerEmail);

  let decision = PHASE31_DECISION.NO_GO;
  if (blockingIssues.length === 0) {
    decision = PHASE31_DECISION.GO;
  } else if (hasCredibleProblemAndOwner) {
    decision = PHASE31_DECISION.CONDITIONAL_GO;
  }

  return Object.freeze({
    phase: "31",
    decision,
    packageComplete: true,
    missingDocs: [],
    blockingIssues,
  });
}
