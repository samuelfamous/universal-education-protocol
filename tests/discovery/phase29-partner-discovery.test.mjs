import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import {
  evaluatePhase29Discovery,
  PHASE29_OUTCOME,
  REQUIRED_PHASE29_DOCS,
} from "../../src/discovery/phase29-partner-discovery.mjs";

const docsDir = resolve("docs/phase-29-partner-discovery");

describe("Phase 29 institutional partner discovery package", () => {
  it("verifies all 7 repository deliverables exist and preserve IN_DISCOVERY by default", () => {
    assert.equal(REQUIRED_PHASE29_DOCS.length, 7);
    const result = evaluatePhase29Discovery({ docsDir });
    assert.equal(result.packageComplete, true);
    assert.equal(result.outcome, PHASE29_OUTCOME.IN_DISCOVERY);
    assert.equal(result.blockingIssues.length, 0);
  });

  it("returns GO only when all 10 Phase 29 acceptance criteria are backed by external institutional evidence", () => {
    const result = evaluatePhase29Discovery({
      docsDir,
      record: {
        institutionName: "Chesapeake Community College",
        authoritativeReference: "https://www.chesapeake.edu",
        operationalProblem: "Manual inbound transcript and transfer credit verification delays",
        problemImpact: "4.5 business days median turnaround across ~180 monthly transfer evaluations",
        sponsorEmail: "provost@chesapeake.edu",
        sponsorRole: "Vice President for Academic Affairs",
        technicalContactEmail: "sis-admin@chesapeake.edu",
        dataOwner: "Office of the Registrar",
        integrationFeasible: true,
        governanceIdentified: true,
        pilotInterestConfirmed: true,
        nextDecision: "Deliver scoped Phase 30 synthetic-data pilot proposal by 2026-12-20 (Owner: Registrar & OmniEd Lead)",
      },
    });
    assert.equal(result.outcome, PHASE29_OUTCOME.GO);
    assert.equal(result.blockingIssues.length, 0);
  });

  it("returns CONDITIONAL_GO when sponsor and problem are confirmed but integration or governance remains open", () => {
    const result = evaluatePhase29Discovery({
      docsDir,
      record: {
        institutionName: "Chesapeake Community College",
        authoritativeReference: "https://www.chesapeake.edu",
        operationalProblem: "Manual inbound transcript verification",
        problemImpact: "Estimated 3-5 days per request",
        sponsorEmail: "registrar@chesapeake.edu",
        sponsorRole: "Registrar",
        technicalContactEmail: "",
        dataOwner: "",
        integrationFeasible: false,
        governanceIdentified: false,
        pilotInterestConfirmed: false,
        nextDecision: "",
      },
    });
    assert.equal(result.outcome, PHASE29_OUTCOME.CONDITIONAL_GO);
    assert.ok(result.blockingIssues.length > 0);
  });

  it("returns NO_GO on self-approval or institutional decline", () => {
    const result = evaluatePhase29Discovery({
      docsDir,
      record: {
        institutionName: "Internal Test College",
        authoritativeReference: "https://example.edu",
        operationalProblem: "Test",
        sponsorEmail: "admin@omnied.io",
      },
    });
    assert.equal(result.outcome, PHASE29_OUTCOME.NO_GO);
  });
});
