import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const REQUIRED_PHASE29_DOCS = Object.freeze([
  "README.md",
  "ideal-partner-profile.md",
  "partner-qualification-framework.md",
  "discovery-interview-guide.md",
  "pilot-proposal-outline.md",
  "partner-evidence-register.md",
  "phase-29-acceptance-criteria.md",
]);

export const PHASE29_OUTCOME = Object.freeze({
  GO: "GO",
  CONDITIONAL_GO: "CONDITIONAL_GO",
  NO_GO: "NO_GO",
  IN_DISCOVERY: "IN_DISCOVERY",
});

function isExternalEmail(email) {
  if (typeof email !== "string" || !email.includes("@")) return false;
  const domain = email.split("@")[1].toLowerCase().trim();
  if (!domain || domain === "localhost" || domain.endsWith(".local") || domain.endsWith(".example")) {
    return false;
  }
  return !["omnied.local", "omnied.io", "uep.local", "platform.local"].includes(domain);
}

/**
 * Verifies the Phase 29 partner discovery package and evaluates optional
 * institutional discovery evidence across all 10 Phase 29 acceptance criteria.
 */
export function evaluatePhase29Discovery({ docsDir, record = null }) {
  const missingDocs = REQUIRED_PHASE29_DOCS.filter(
    (file) => !existsSync(join(docsDir, file))
  );

  if (missingDocs.length > 0) {
    return Object.freeze({
      phase: "29",
      outcome: PHASE29_OUTCOME.NO_GO,
      packageComplete: false,
      missingDocs,
      blockingIssues: [`Missing required Phase 29 deliverables: ${missingDocs.join(", ")}`],
    });
  }

  const registerContent = readFileSync(join(docsDir, "partner-evidence-register.md"), "utf8");
  const hasHonestBaseline =
    registerContent.includes("No partner is presumed qualified or approved") &&
    registerContent.includes("NOT_STARTED");

  if (!record) {
    return Object.freeze({
      phase: "29",
      outcome: hasHonestBaseline ? PHASE29_OUTCOME.IN_DISCOVERY : PHASE29_OUTCOME.NO_GO,
      packageComplete: true,
      missingDocs: [],
      blockingIssues: hasHonestBaseline
        ? []
        : ["partner-evidence-register.md must explicitly state that no partner is presumed qualified or approved"],
    });
  }

  if (record.declined === true || record.disqualified === true) {
    return Object.freeze({
      phase: "29",
      outcome: PHASE29_OUTCOME.NO_GO,
      packageComplete: true,
      missingDocs: [],
      blockingIssues: ["Institutional candidate declined or triggered a disqualifying condition"],
    });
  }

  const blockingIssues = [];
  if (typeof record.institutionName !== "string" || record.institutionName.trim().length === 0 || typeof record.authoritativeReference !== "string" || !record.authoritativeReference.startsWith("https://")) {
    blockingIssues.push("Criterion 1: Institution identity and authoritative https:// public reference required");
  }
  if (typeof record.operationalProblem !== "string" || record.operationalProblem.trim().length === 0) {
    blockingIssues.push("Criterion 2: Operational problem must be documented from institutional workflow evidence");
  }
  if (typeof record.problemImpact !== "string" || record.problemImpact.trim().length === 0) {
    blockingIssues.push("Criterion 3: Problem impact baseline or clearly labeled institutional estimate required");
  }
  if (!isExternalEmail(record.sponsorEmail) || typeof record.sponsorRole !== "string" || record.sponsorRole.trim().length === 0) {
    blockingIssues.push("Criterion 4: Authorized external sponsor role and institutional email required");
  }
  if (!isExternalEmail(record.technicalContactEmail)) {
    blockingIssues.push("Criterion 5: External technical contact confirmation required");
  }
  if (typeof record.dataOwner !== "string" || record.dataOwner.trim().length === 0) {
    blockingIssues.push("Criterion 6: Institutional data owner confirmation required");
  }
  if (record.integrationFeasible !== true) {
    blockingIssues.push("Criterion 7: SIS, identity, and interface feasibility assessment required");
  }
  if (record.governanceIdentified !== true) {
    blockingIssues.push("Criterion 8: Privacy, security, data ownership, and approval requirements must be identified");
  }
  if (record.pilotInterestConfirmed !== true) {
    blockingIssues.push("Criterion 9: Explicit institutional pilot interest confirmation required");
  }
  if (typeof record.nextDecision !== "string" || record.nextDecision.trim().length === 0) {
    blockingIssues.push("Criterion 10: Next decision with named owners and dated next steps required");
  }

  const hasCoreSponsorAndProblem =
    typeof record.institutionName === "string" &&
    record.institutionName.trim().length > 0 &&
    typeof record.operationalProblem === "string" &&
    record.operationalProblem.trim().length > 0 &&
    isExternalEmail(record.sponsorEmail);

  let outcome = PHASE29_OUTCOME.NO_GO;
  if (blockingIssues.length === 0) {
    outcome = PHASE29_OUTCOME.GO;
  } else if (hasCoreSponsorAndProblem) {
    outcome = PHASE29_OUTCOME.CONDITIONAL_GO;
  }

  return Object.freeze({
    phase: "29",
    outcome,
    packageComplete: true,
    missingDocs: [],
    blockingIssues,
  });
}
