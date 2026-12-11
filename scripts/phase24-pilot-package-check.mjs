import { PHASE_24_CHARTER, evaluatePhase24AcceptanceScorecard } from "../src/pilot/phase24-pilot-package.mjs";

const scorecard = evaluatePhase24AcceptanceScorecard({});
console.log(
  JSON.stringify(
    {
      status: "PASS",
      workstream: PHASE_24_CHARTER.workstream,
      deploymentModel: PHASE_24_CHARTER.deploymentModel,
      primaryUseCase: PHASE_24_CHARTER.primaryUseCase,
      nonNegotiableBoundaryCount: PHASE_24_CHARTER.nonNegotiableBoundaries.length,
      initialScorecardDecision: scorecard.decision,
      pendingCriteria: scorecard.missingOrFailedCriteria,
    },
    null,
    2
  )
);
