import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const REQUIRED_PHASE28_DOCS = Object.freeze([
  "README.md",
  "institutional-value-proposition.md",
  "ideal-partner-profile.md",
  "partner-qualification-framework.md",
  "outreach-and-discovery.md",
  "pilot-proposal.md",
  "pilot-agreement-checklist.md",
  "partner-evidence-register.md",
  "phase-28-acceptance-criteria.md",
]);

export const PHASE28_STATUS = Object.freeze({
  LAUNCH_APPROVED: "LAUNCH_APPROVED",
  PENDING_PARTNER_ENGAGEMENT: "PENDING_PARTNER_ENGAGEMENT",
  LAUNCH_BLOCKED: "LAUNCH_BLOCKED",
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
 * Verifies the Phase 28 repository deliverable package and evaluates optional
 * partner launch readiness without ever fabricating external partner agreement.
 */
export function verifyPhase28Package({ docsDir, candidate = null }) {
  const missingDocs = REQUIRED_PHASE28_DOCS.filter(
    (file) => !existsSync(join(docsDir, file))
  );

  if (missingDocs.length > 0) {
    return Object.freeze({
      phase: "28",
      status: PHASE28_STATUS.LAUNCH_BLOCKED,
      packageComplete: false,
      missingDocs,
      blockingIssues: [`Missing required Phase 28 deliverables: ${missingDocs.join(", ")}`],
    });
  }

  const registerContent = readFileSync(join(docsDir, "partner-evidence-register.md"), "utf8");
  const hasHonestBaseline =
    registerContent.includes("No institutional partner is asserted as secured") &&
    registerContent.includes("NOT_STARTED");

  if (!candidate) {
    return Object.freeze({
      phase: "28",
      status: hasHonestBaseline
        ? PHASE28_STATUS.PENDING_PARTNER_ENGAGEMENT
        : PHASE28_STATUS.LAUNCH_BLOCKED,
      packageComplete: true,
      missingDocs: [],
      blockingIssues: hasHonestBaseline
        ? []
        : ["partner-evidence-register.md must explicitly reflect an unasserted NOT_STARTED baseline until a real partner signs off"],
    });
  }

  const blockingIssues = [];
  if (candidate.institutionQualified !== true) {
    blockingIssues.push("Criterion 1: Institution must be independently qualified");
  }
  if (candidate.representativeAgreed !== true || !isExternalEmail(candidate.sponsorEmail)) {
    blockingIssues.push("Criterion 2: Authorized external institutional representative agreement required");
  }
  if (typeof candidate.operationalProblem !== "string" || candidate.operationalProblem.trim().length === 0) {
    blockingIssues.push("Criterion 3: Genuine operational problem must be documented");
  }
  if (!isExternalEmail(candidate.technicalContactEmail) || typeof candidate.dataOwnerName !== "string" || candidate.dataOwnerName.trim().length === 0) {
    blockingIssues.push("Criterion 4: External technical contact and institutional data owner required");
  }
  if (candidate.responsibilitiesAgreed !== true) {
    blockingIssues.push("Criterion 5: Pilot responsibilities and boundaries must be agreed");
  }
  if (candidate.integrationFeasible !== true) {
    blockingIssues.push("Criterion 6: Integration feasibility must be established");
  }
  if (candidate.pilotAuthorized !== true || !isExternalEmail(candidate.authorizedByEmail)) {
    blockingIssues.push("Criterion 7: External institutional authorization required");
  }

  return Object.freeze({
    phase: "28",
    status: blockingIssues.length === 0 ? PHASE28_STATUS.LAUNCH_APPROVED : PHASE28_STATUS.LAUNCH_BLOCKED,
    packageComplete: true,
    missingDocs: [],
    blockingIssues,
  });
}
