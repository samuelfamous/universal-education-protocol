# Partner Qualification Framework

## Qualification principle

A candidate is qualified only when there is evidence of a real institutional problem, an accountable sponsor, a feasible technical path, and willingness to evaluate a bounded pilot.

## Qualification dimensions

Score each dimension from 0 to 3:

- `0` — unknown or no evidence.
- `1` — plausible, based on an unverified statement.
- `2` — supported by a named contact or documented discovery.
- `3` — independently confirmed or documented by an authorized institutional representative.

| Dimension | Evidence required |
|---|---|
| Problem significance | Workflow, frequency, impact, and current workaround |
| Business ownership | Named accountable department and workflow owner |
| Sponsor authority | Person\x27s role and authority to sponsor evaluation |
| Technical feasibility | SIS/interface details and technical contact |
| Identity feasibility | Identity provider and administrator pathway |
| Data governance | Data owner/controller, permitted purpose, and constraints identified |
| Pilot willingness | Explicit interest in a bounded evaluation |
| Measurement | Baseline and measurable outcome agreed in principle |

Maximum score: 24.

## Suggested qualification threshold

A candidate may be marked `QUALIFIED` when:
- total score is at least 18/24;
- problem significance, sponsor authority, technical feasibility, and data governance each score at least 2;
- no disqualifying condition exists;
- evidence references are recorded for every score above zero.

This is an internal discovery threshold, not a claim of institutional approval.

## Discovery questions

### Workflow and problem
1. How does your institution currently issue or verify this type of record?
2. Which external parties request or provide the information?
3. Where do manual checks, delays, repeated requests, or exceptions occur?
4. How frequently does this workflow happen?
5. What is the current average staff effort or turnaround time?
6. What happens when the information cannot be verified?

### Authority and governance
1. Which department owns this workflow?
2. Who is authorized to approve a technical pilot?
3. Who controls the relevant records and may authorize their use?
4. What privacy, security, retention, and contractual reviews are required?
5. Which data may be used in a test environment?

### Technology
1. Which SIS or records platform is currently used?
2. Does it expose a supported API, export, event feed, or test interface?
3. Which identity provider is used for staff authentication?
4. Who administers the integration and identity configuration?
5. Is a non-production environment available?

### Adoption
1. What result would make the evaluation worthwhile?
2. What would prevent the institution from proceeding?
3. Who must review the results?
4. What would be required for a later, broader deployment?

## Exit outcomes

- `QUALIFIED` — evidence threshold met.
- `PILOT_PROPOSED` — scoped written proposal delivered.
- `ON_HOLD` — specific blocker and review date recorded.
- `DECLINED` — institution declines or no longer wishes to engage.
- `NOT_QUALIFIED` — problem, authority, feasibility, or value is insufficient.

Do not inflate scores to reach a desired result.
