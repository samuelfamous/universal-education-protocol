import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PHASE_24_CHARTER,
  createProvisionalInstitutionRecord,
  transitionInstitutionOnboarding,
  evaluatePhase24AcceptanceScorecard,
} from "../../src/pilot/phase24-pilot-package.mjs";

describe("Phase 24.1 pilot governance and scorecard", () => {
  it("registers an institution as PROVISIONAL and untrusted", () => {
    const inst = createProvisionalInstitutionRecord({
      institutionId: "inst-alpha",
      tenantId: "tenant-alpha",
      legalName: "Alpha Community College",
      requestedBy: "applicant-01",
      requestedAt: "2026-12-11T18:00:00.000Z",
    });

    assert.equal(inst.status, "PROVISIONAL");
    assert.equal(inst.trusted, false);
    assert.equal(inst.auditTrail.length, 1);
  });

  it("enforces independent verification before activation and blocks self-approval", () => {
    const provisional = createProvisionalInstitutionRecord({
      institutionId: "inst-alpha",
      tenantId: "tenant-alpha",
      legalName: "Alpha Community College",
      requestedBy: "applicant-01",
      requestedAt: "2026-12-11T18:00:00.000Z",
    });

    assert.throws(() =>
      transitionInstitutionOnboarding(provisional, {
        targetStatus: "VERIFIED",
        actorId: "applicant-01",
        at: "2026-12-11T18:05:00.000Z",
        evidenceRef: "ev-doc-001",
      })
    );

    assert.throws(() =>
      transitionInstitutionOnboarding(provisional, {
        targetStatus: "ACTIVE",
        actorId: "reviewer-01",
        at: "2026-12-11T18:05:00.000Z",
        evidenceRef: "ev-doc-001",
      })
    );

    const verified = transitionInstitutionOnboarding(provisional, {
      targetStatus: "VERIFIED",
      actorId: "reviewer-01",
      at: "2026-12-11T18:05:00.000Z",
      evidenceRef: "ev-doc-001",
    });
    assert.equal(verified.status, "VERIFIED");
    assert.equal(verified.trusted, false);

    const active = transitionInstitutionOnboarding(verified, {
      targetStatus: "ACTIVE",
      actorId: "activator-01",
      at: "2026-12-11T18:10:00.000Z",
      evidenceRef: "ev-activate-001",
      lawfulnessConfirmed: true,
    });
    assert.equal(active.status, "ACTIVE");
    assert.equal(active.trusted, true);
    assert.equal(active.lawfulnessConfirmed, true);
    assert.equal(PHASE_24_CHARTER.deploymentModel, "single-authoritative-sqlite");
  });

  it("evaluates all 8 Phase 24 acceptance criteria deterministically", () => {
    const partial = evaluatePhase24AcceptanceScorecard({
      onboarding: { passed: true, evidenceRef: "ev-onboard" },
    });
    assert.equal(partial.decision, "HOLD_NOT_READY");
    assert.equal(partial.passedCount, 1);
    assert.equal(partial.totalCount, 8);

    const fullInput = Object.fromEntries(
      PHASE_24_CHARTER.requiredCriteria.map((key) => [
        key,
        { passed: true, evidenceRef: `ev-${key}` },
      ])
    );
    const ready = evaluatePhase24AcceptanceScorecard(fullInput);
    assert.equal(ready.decision, "GO_PRODUCTION_PILOT");
    assert.equal(ready.passedCount, 8);
  });
});
