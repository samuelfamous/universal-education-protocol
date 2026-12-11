import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import {
  verifyPhase28Package,
  PHASE28_STATUS,
  REQUIRED_PHASE28_DOCS,
} from "../../src/acquisition/phase28-partner-acquisition.mjs";

const docsDir = resolve("docs/phase-28-partner-acquisition");

describe("Phase 28 institutional partner acquisition package", () => {
  it("verifies all 8 repository deliverables exist and preserve PENDING_PARTNER_ENGAGEMENT by default", () => {
    assert.equal(REQUIRED_PHASE28_DOCS.length, 8);
    const result = verifyPhase28Package({ docsDir });
    assert.equal(result.packageComplete, true);
    assert.equal(result.status, PHASE28_STATUS.PENDING_PARTNER_ENGAGEMENT);
    assert.equal(result.blockingIssues.length, 0);
  });

  it("approves pilot launch only when all 7 institutional acceptance criteria are satisfied by external contacts", () => {
    const result = verifyPhase28Package({
      docsDir,
      candidate: {
        institutionQualified: true,
        representativeAgreed: true,
        sponsorEmail: "provost@chesapeake.edu",
        operationalProblem: "Manual inbound transcript and transfer credit verification delays",
        technicalContactEmail: "sis-admin@chesapeake.edu",
        dataOwnerName: "Office of the Registrar",
        responsibilitiesAgreed: true,
        integrationFeasible: true,
        pilotAuthorized: true,
        authorizedByEmail: "registrar@chesapeake.edu",
      },
    });
    assert.equal(result.status, PHASE28_STATUS.LAUNCH_APPROVED);
    assert.equal(result.blockingIssues.length, 0);
  });

  it("blocks launch on internal self-approval or missing data owner", () => {
    const result = verifyPhase28Package({
      docsDir,
      candidate: {
        institutionQualified: true,
        representativeAgreed: true,
        sponsorEmail: "admin@omnied.io",
        operationalProblem: "Test",
        technicalContactEmail: "tech@chesapeake.edu",
        dataOwnerName: "",
        responsibilitiesAgreed: true,
        integrationFeasible: true,
        pilotAuthorized: true,
        authorizedByEmail: "admin@omnied.io",
      },
    });
    assert.equal(result.status, PHASE28_STATUS.LAUNCH_BLOCKED);
    assert.ok(result.blockingIssues.length >= 2);
  });
});
