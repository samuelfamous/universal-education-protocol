# OmniEd master plan: execution progress

Tracks work items executed against `OMNIED-MASTER-EXECUTION-001`. Each item lists its acceptance criteria, which were agreed before implementation, and the evidence that closed it. An item marked closed is an engineering result only. It does not approve any ADR, set any threshold, or stand as institutional evidence.

## Item 1: Universal workspace authorization boundary (Part VI §3)

Branch: `fix/universal-workspace-authorization-boundary`

Acceptance criteria:
- Authorization-service unavailability exposes no protected navigation or operations.
- Direct navigation cannot bypass server-side authorization.
- Unresolved institutional context fails closed.
- Visible navigation matches actual server authority.
- Focused regression tests pass, and the release gate passes.

Evidence: 10 regression tests, which fail on the prior code and pass after the change. Release gate PASS (`ENGINEERING_VALIDATION_PASSED_PENDING_SIGNED_EVIDENCE`).

Status: closed.

## Item 2: Domain slice fail-closed authorization (Principles 2.3 and 2.6)

Branch: `fix/domain-slice-fail-closed-authorization`

Acceptance criteria:
- No slice permits an action when no authorization service is configured.
- Only an explicit `permitted === true` decision allows a write.
- Omitted roles are never replaced with privileged defaults.
- An explicitly unauthenticated caller is denied.

Evidence: 24 regression tests across six slices. Release gate PASS.

Status: closed.

## Item 3: Institutional Console v1 (Stage 6.3)

Branch: `feat/institutional-console-v1`

Acceptance criteria:
1. Ten sections, following plan section 6.3.
2. One institution per request, with scope taken from the authenticated session only.
3. Every section is authorized server-side and can be opened directly. A section that is denied or unavailable shows nothing and states why.
4. Safeguarding returns counts only without the dedicated detail permission. Platform operators are excluded.
5. Sections without a real data source report `NOT_IMPLEMENTED`.
6. The records console is hardened: institution-scoped, role-checked snapshot; tenant taken from the session; no demo token and no token in the URL; all output escaped.
7. Read-only.
8. Regression tests pass, existing tests pass, and the release gate passes.

Evidence: 18 regression tests. Release gate PASS.

Status: closed. No section is connected to a production data source yet.

## Integration branch

`integration/master-plan` merges items 1 to 3 onto `main`. The three branches touch disjoint files. On the combined tree, every test directory passes. The one exception is `tests/offline/phase37-offline-http-console-integration.test.mjs`, which also hangs on unmodified `main`; the working-tree version of that test, part of uncommitted local work, passes on the combined tree.

## Item 4: Universal identity and context integration (Part VI §4, item 3)

Branch: `feat/identity-and-context`, based on `integration/master-plan`

Acceptance criteria:
1. The domain layer can verify identity through the trusted-context providers (authenticated actor, tenant context, institution membership) instead of trusting caller claims.
2. A verified identity must match the caller's claimed actor, tenant and institution exactly. A resolver that substitutes a different identity, fails, or returns anything unverified causes denial.
3. Roles used in policy decisions come from the server-resolved membership when a verifier is configured, never from the caller.
4. When verified identity is mandatory (default under `NODE_ENV=production`), shared services refuse to start without a verifier.
5. Identity without a verifier is labelled `CALLER_ASSERTED` in the identity record, the policy request and the audit trail. It is never presented as verified.
6. End to end, the universal workspace and the Institutional Console fail closed when the claimed institution is not the verified one.
7. Regression tests pass, existing tests pass, and the release gate passes.

Known limitation, deferred: test and development harnesses still run with `CALLER_ASSERTED` identity. The domain slices are not yet wired into the HTTP runtime, so a production composition root that supplies the trusted resolver is still outstanding.

Status: closed. Committed and verified on a clean checkout; release gate PASS.

## Item 5: Shared capability boundaries (Stage 5.4 and 5.5, Limits 3.1)

Branch: `feat/shared-capability-boundaries`, based on `feat/identity-and-context`

Acceptance criteria:
1. No search result reveals content outside the caller's tenant, or outside the caller's institution for institution-scoped hits. Unverifiable hits are suppressed. The suppressed count goes to the audit trail only and is never returned to the caller.
2. An actor without a resolved institution (for example a tenant administrator) does not implicitly read or write institution-scoped records, and neither does an actor from another institution.
3. File reads verify content against the SHA-256 digest recorded at upload. A mismatch is refused and audited as `INTEGRITY_VIOLATION`.
4. Audit review is tenant-scoped, with no cross-tenant listing.
5. Regression tests pass, existing tests pass, and the release gate passes.

Out of scope, recorded for later Stage 5 items: workflow orchestration (5.2), communication rules and safeguarding restrictions (5.3), document versioning, classification, licensing and retention (5.4), and reporting aggregation (5.6).

Status: closed. Committed and verified on a clean checkout; release gate PASS.

## Item 6: Cross-domain workflow orchestration safety (Stage 5.2, Principles 2.6)

Branch: `feat/workflow-orchestration-safety`, based on `feat/shared-capability-boundaries`

Acceptance criteria:
1. No false completion. A step whose effect is unknown (timeout, transport failure, handler failure) ends the run as `REQUIRES_RECONCILIATION`, with `authoritative_acceptance: false`, the uncertain step identified and the completed steps listed.
2. No blind retries. An uncertain step is never retried or automatically compensated; humans reconcile it.
3. Only a rejection known to occur before the handler runs counts as "no effect": authorization denial, authority-boundary violation, unknown domain or capability, a handler that isn't registered, or a domain that isn't running. A handler can also mark one explicitly with `definite_no_effect`. Completed steps are compensated only in those cases.
4. Timeouts are never invented. A step has a timeout only when its definition declares a positive integer `timeout_ms`.
5. Cancellation, through an `AbortSignal`, stops before the next step, compensates completed work, and ends as `CANCELLED`, or `COMPENSATION_FAILED` if compensation fails.
6. A failure while building a compensation payload is recorded in the run, never lost.
7. Regression tests pass, existing tests pass, and the release gate passes.

Out of scope, recorded for later: human approval steps, escalation, durable run state and recovery across restarts, and tenant-scoped run history.

Status: closed. Release gate PASS.

## Governance decision recorded

- 15 December 2026: Samuel selected **OM-D01 to OM-D13** as the official domain catalogue. The 15 canonical product domains are to be treated as accountability units mapped onto it. The ownership questions (safeguarding within OM-D10, the D02/D03 and D08/D09 pairs, and Security and Trust as cross-cutting) remain open for governance.

## Open governance decisions (not decided here)

- Domain catalogue: whether OM-D01 to OM-D13 or the 15 canonical product domains are authoritative, and the ownership questions for safeguarding, D02/D03, D08/D09 and Security and Trust. See `DOMAIN-CATALOGUE-13-VS-15-COMPARISON.md` in the project files.
