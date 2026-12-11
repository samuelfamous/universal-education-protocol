import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { runControlledInstitutionalPilotExecution } from "../../scripts/phase24-pilot-execution-report.mjs";

describe("Phase 24.6 & 24.7 pilot operations & final acceptance scorecard", () => {
  it("completes end-to-end institutional pilot execution and achieves GO_PRODUCTION_PILOT across all 8 criteria", () => {
    const report = runControlledInstitutionalPilotExecution();

    assert.equal(report.status, "PASS");
    assert.equal(report.deploymentBoundary, "single-authoritative-sqlite");
    assert.equal(report.scorecard.decision, "GO_PRODUCTION_PILOT");
    assert.equal(report.scorecard.passedCount, 8);
    assert.equal(report.scorecard.totalCount, 8);
    assert.equal(report.metrics.exchanges.issuedCount, 1);
    assert.equal(report.metrics.exchanges.verifiedMatchCount, 1);
    assert.equal(report.metrics.exchanges.deniedCount, 3);
    assert.equal(report.metrics.operationalValue.measurableBenefitConfirmed, true);
  });
});
