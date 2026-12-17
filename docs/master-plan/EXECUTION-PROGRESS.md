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

## Item 7: Domain registry reconciliation on OM-D01 to OM-D13 (Stage 4.1)

Branch: `feat/domain-catalogue-reconciliation`, based on `feat/workflow-orchestration-safety`

Acceptance criteria:
1. The code records OM-D01 to OM-D13 as the authoritative catalogue and the 15 canonical product domains as accountability units, citing the governance decision.
2. Existing identifiers are preserved. No OM-D identifier, runtime module or ownership assignment is changed.
3. Each accountability unit's OM-D mapping is derived from its runtime modules, so the layers cannot drift apart.
4. A unit that spans several OM-D domains, or that is cross-cutting, is never marked as settled.
5. The open ownership questions are recorded as `OPEN` in code (`OPEN_DOMAIN_OWNERSHIP_QUESTIONS`): DOMAIN-OWN-01 safeguarding within OM-D10, DOMAIN-OWN-02 the D02/D03 split, DOMAIN-OWN-03 the D08/D09 split with no runtime module for D09, and DOMAIN-OWN-04 Security and Trust as cross-cutting.
6. Every OM-D domain is covered by a unit or by an open question.
7. Regression tests pass, existing tests pass, and the release gate passes.

Not changed, by design: `docs/acceptance/MATURITY_CLASSIFICATION_LEDGER.md` and `src/domain/omnied-implementation-maturity.mjs`. The maturity module has uncommitted local changes, and acceptance documents are being edited in parallel for Phase 42. Restating the ledger and release evidence against OM-D01 to OM-D13 is a follow-up item.

Status: closed. Release gate PASS.

## Item 8: Communication infrastructure safeguards (Stage 5.3)

Branch: `feat/communication-safeguards`, based on `feat/domain-catalogue-reconciliation`

Acceptance criteria:
1. Delivery status is reported as it actually is. A notification is `QUEUED` when no channel adapter is configured, `DELIVERED_TO_CHANNEL` when the adapter accepts it, and `DELIVERY_FAILED` when it does not. Previously every send was audited as `DISPATCHED`, and a failing adapter lost the message and its audit record.
2. No blind retries. A failed delivery is recorded with `automatic_retry: false`.
3. Recipient resolution. With a configured `resolveRecipient`, a recipient that is unverified or outside the sender's tenant or institution is refused and audited as `RECIPIENT_REFUSED`. A resolver failure also refuses. Without a resolver, the recipient is labelled `UNVERIFIED`.
4. The outbox can be reviewed per tenant.
5. Regression tests pass, existing tests pass, and the release gate passes.

Not decided here, because it needs governance: safeguarding-specific communication rules (which channels may carry safeguarding content, quiet hours, retention periods). Section 3.4 says these must not be invented.

Status: closed. Release gate PASS.

## Item 9: Institutional Console real data sources (Stage 6.3)

Branch: `feat/console-data-sources`, based on `feat/communication-safeguards`

Acceptance criteria:
1. Console sections with a real source in the codebase show real data. People and membership come from identity memberships, organizational structure from academic terms, and security and audit from the shared audit trail.
2. Each provider reads through the owning domain's own authorized API, using the session actor, so the domain's authorization still applies. A domain denial makes the section `UNAVAILABLE` with no data.
3. Data is limited to the session's tenant and institution. Other institutions' members and audit entries never appear.
4. Sections without a real source stay `NOT_IMPLEMENTED`: overview, governance and policy, domain configuration, operational status, reporting, integrations, and safeguarding.
5. Regression tests pass, existing tests pass, and the release gate passes.

Status: closed. Release gate PASS.

## Item 10: Domain conformance baseline (Stage 7, Part IV)

Branch: `feat/domain-conformance-report`, based on `feat/console-data-sources`

Acceptance criteria:
1. `node scripts/omd-domain-conformance-report.mjs --write` measures each of OM-D01 to OM-D13 against the Part IV universal domain requirements, using only what the code declares, and writes `docs/master-plan/DOMAIN-CONFORMANCE-REPORT.md`.
2. Each domain appears exactly once, with its runtime modules, slices, capabilities, offline declaration, test references and gaps.
3. No domain is classified as complete. Accountable owner, data classification and retention are reported as `NOT_DECLARED` governance inputs and are never inferred. Open ownership questions are listed as governance inputs.
4. A domain with no runtime module (currently OM-D09) is reported as a gap.
5. Regression tests pass, existing tests pass, and the release gate passes.

Baseline gaps it found: most institution-owned commands do not require `institution_id` (OM-D02 to OM-D08, OM-D10 to OM-D13); OM-D09 has no runtime module or slice; OM-D13 does not declare an OFFLINE execution mode. These drive the next items.

Also fixed on this branch: `tests/domain/phase37-6-omnied-domain-platform.test.mjs` used a fixed offline authority expiry of 2026-12-15T12:00:00Z, while capture checks expiry against the wall clock. The test started failing at that time on `main` too, which failed the release gate. The fixture now sets the expiry one day after the current time. No product code changed.

Status: closed. Release gate PASS.

## Item 11: Dispatcher tenant and institution binding (Principles 2.3, Limits 3.1)

Branch: `feat/dispatcher-scope-binding`, based on `feat/domain-conformance-report`

Gap found while working on item 10: the domain dispatcher passed the payload's `tenant_id` and `institution_id` to the authorization provider without checking them against the actor's context. Isolation therefore depended entirely on each provider.

Acceptance criteria:
1. Before the authorization provider is consulted, every command, query and event that requires authorization checks scope. An actor with no tenant context is denied (`TENANT_CONTEXT_REQUIRED`). A payload `tenant_id` that differs from the actor's tenant is denied (`TENANT_SCOPE_MISMATCH`).
2. A payload that names an `institution_id` is denied if the actor has no institution (`INSTITUTION_CONTEXT_REQUIRED`) or a different one (`INSTITUTION_SCOPE_MISMATCH`).
3. Denials use the `UEP_AUTHORIZATION_DENIED` prefix, so the workflow orchestrator treats them as definite no-effect failures. Neither the provider nor the handler runs.
4. Matching scope dispatches as before.
5. Regression tests fail on the old dispatcher (4 of 5) and pass on the new one. Existing tests pass, and the release gate passes.

Status: closed. Release gate PASS.

## Item 12: Institution-scoped commands across OM-D02 to OM-D13 (Part IV, Limits 3.1)

Branch: `feat/institution-scoped-commands`, based on `feat/dispatcher-scope-binding`

Closes the main gap from the item 10 baseline: 18 commands of institution-owned domains did not require `institution_id`, so a record could be written without saying which institution owns it.

Acceptance criteria:
1. Every command of a domain whose `decision_owner` is `institution` requires `tenant_id` and `institution_id`. Together with item 11, the institution must match the actor's.
2. Platform-owned commands (device trust attestation) stay tenant-scoped only.
3. Commands that gained the field move to capability version `2.0.0`, since callers sending the old payload are now rejected. This is the compatibility treatment the plan asks for on breaking changes (§0.5 Change control). Offline actions captured before this change keep their journaled payload; this change does not re-validate them at sync.
4. The conformance report no longer lists any missing `institution_id` gap. It still lists OM-D09 (no runtime module) and OM-D13 (no OFFLINE mode).
5. Regression tests fail on the old catalogue (2 of 3) and pass on the new one. The Phase 38.6 conformance fixture was updated to send `institution_id`. Existing tests pass, and the release gate passes.

Status: closed. Release gate PASS.

## Item 13: Governance policy integrity for OM-D01 (Stage 7.1)

Branch: `feat/governance-policy-integrity`, based on `feat/institution-scoped-commands`

Stage 7.1 asks for explicit authority, effective dates, approvals and audit on institutional policies. Before this item, the existing two-approval quorum could be met by listing the same approver twice or by the publisher approving their own revision, and a newly published revision took effect immediately with no effective date.

Acceptance criteria:
1. Each quorum approval must be a non-empty approver reference, and approvers must be distinct (`GOVERNANCE_QUORUM_DUPLICATE_APPROVER`). The existing minimum of two approvals is unchanged.
2. The publisher cannot be one of the approvers (`GOVERNANCE_SELF_APPROVAL_FORBIDDEN`).
3. A revision can carry `effective_from`, which defaults to `published_at`. `getActivePolicyRevision` returns the newest revision in effect at `as_of` (default now), so a future-dated revision does not replace the current one early. The audit entry records `effective_from`.
4. Databases created before this change gain the column on startup. Their existing revisions are treated as effective from publication.
5. Regression tests fail on the old slice (5 of 5) and pass on the new one. Existing tests pass, including both the committed and the uncommitted local version of the Phase 39 slice test. The release gate passes.

Not done here, needs a decision: which roles may approve a policy revision, and whether approvers must be verified members of the institution. The code does not check approver identity beyond distinctness.

Status: closed. Release gate PASS.

## Item 14: Attendance integrity and corrections (Stage 7.2, OM-D03)

Branch: `feat/attendance-integrity`, based on `feat/governance-policy-integrity`

Stage 7.2 asks for provenance and reconciliation on attendance. Before this item, the online attendance slice accepted any status text, a learner could get two conflicting marks for one session, re-sending a mark failed with a raw database error, and there was no way to correct a mark with history.

Acceptance criteria:
1. Online attendance accepts only the statuses the offline attendance workflow already enforces (present, absent, late, excused; case-insensitive). No new vocabulary was introduced.
2. Re-sending an identical mark returns the stored result with `replayed: true`. The same mark id with different content is refused (`ATTENDANCE_MARK_ID_CONFLICT`).
3. A second mark for the same learner and session is refused (`ATTENDANCE_ALREADY_RECORDED`). Changes go through corrections.
4. `correctAttendanceMark` is authorized (`attendance.correct_mark`), requires a reason and the status it expects to replace, refuses a stale expectation (`ATTENDANCE_CORRECTION_CONFLICT`, no last-write-wins), and writes the correction, the new status and the audit entry in one transaction. Marks are only found inside the caller's tenant and institution.
5. `listAttendanceCorrections` returns the correction history (previous status, new status, reason, who, when, evidence) and is itself authorized (`attendance.list_corrections`) and scope-guarded.
6. Regression tests fail on the old slice (7 of 7) and pass on the new one. Existing tests pass, and the release gate passes.

Not covered yet: reconciling a provisional offline mark against an online mark for the same learner and session when the device syncs. Today the second one is refused, which fails closed, but there is no reconciliation queue for a person to resolve it.

Status: closed. Release gate PASS.

## Item 15: Membership transitions with provenance (Stage 7.2, OM-D01)

Branch: `feat/membership-transitions`, based on `feat/attendance-integrity`

Stage 7.2 lists institutional membership transitions and provenance. Before this item, changing a membership overwrote the row with no record of what it was before, and the catalogue's `revoke_membership` command had no implementation.

Acceptance criteria:
1. Every membership change writes an append-only history entry in the same transaction: change type (`REGISTERED`, `UPDATED`, `REVOKED`), previous role and status, new role and status, who changed it, when, and the authorization evidence.
2. `revokeMembership` implements the declared `revoke_membership` command. It is authorized, requires a reason, keeps the role, sets the status to `REVOKED`, and is audited.
3. Revocation fails closed: an unknown membership (`MEMBERSHIP_NOT_FOUND`), an already revoked one (`MEMBERSHIP_ALREADY_REVOKED`), or an offline request (`OFFLINE_REVOCATION_FORBIDDEN`) is refused.
4. `listMembershipHistory` is an authorized, scope-guarded read.
5. Regression tests fail on the old slice (4 of 4) and pass on the new one. Existing tests pass, and the release gate passes.

Not decided here: the full membership status lifecycle (for example suspension, and whether re-registering a revoked member is allowed or needs approval). Re-registering currently works and is recorded in history as `UPDATED`.

Status: closed. Release gate PASS.

## Item 16: Academic record integrity (Stage 7.4, OM-D04)

Branch: `feat/academic-record-integrity`, based on `feat/membership-transitions`

Stage 7.4 asks for academic authority, immutable history, attributable corrections and controlled publication. Problems found before this item:
- A transcript correction marked the old entry superseded before inserting the replacement, outside a transaction. If the insert failed (for example a reused entry id), the learner was left with no active entry for the course. The regression test reproduces this on the old code.
- Approving an already approved result re-stamped the approver and time.
- An approval was not tied to the revision the approver reviewed, so a score changed between review and approval was approved unseen.
- Approval and correction looked records up before authorization, so an unauthorized caller could tell which ids exist.

Acceptance criteria:
1. A correction supersedes the old entry and inserts the new one in one transaction. On any failure the old entry stays `ACTIVE`, and a concurrent correction cannot supersede the same entry twice.
2. Approving an approved result is refused (`RESULT_ALREADY_APPROVED`). The original approver and time are kept.
3. `approveAssessmentResult` accepts `expectedRevision`. If given, it must match the current revision (`ASSESSMENT_REVISION_CONFLICT`). The update itself also checks the revision, so a change in between is refused.
4. Approval and correction authorize before reading any record.
5. Correction credits, when given, must be a non-negative number.
6. Regression tests fail on the old slice (5 of 5) and pass on the new one. Existing tests pass, and the release gate passes.

Found and not changed here: `getTranscript` reads a learner's transcript with no actor and no authorization check. Callers, including existing tests, use it that way, so it needs a signature change. It is next.

Not decided here: whether the person who graded a result may also approve it (moderation separation). That is institutional policy.

Status: closed. Release gate PASS.

## Item 17: Authorized domain reads (Principles 2.3 and 2.6, Limits 3.1)

Branch: `feat/authorized-domain-reads`, based on `feat/academic-record-integrity`

Found while working on item 16: 26 read functions across the domain slices returned learner, family, safeguarding, finance or institutional data with no actor and no authorization check. The caller passed `tenantId` and `institutionId` as plain arguments.

Acceptance criteria:
1. A shared helper (`src/domain/slices/slice-read-authorization.mjs`) authorizes each read through the UEP authorization service and the data boundary, per domain namespace the read touches. It fails closed with no context, an unauthenticated caller, no authorization service, no data boundary, or anything other than an explicit permit.
2. 17 reads now take `{ context, ... }`, are async and authorized, and take tenant and institution only from the context: `getLearnerAcademicHistory`, `buildRecordsExchangePackage`, `listLearnerSubmissions`, `buildAssessmentHandoffEnvelope`, `buildFamilyProgressDigest`, `listCurriculumUnits`, `listLessonPlans`, `listGuardianNotifications`, `listContentBundles`, `listOperationsTasks`, `listFamilyNotices`, `listParentalConsents`, `listCaregiverConferences`, `getLabSession`, `getLearnerFeeBalance`, `listThreadNotes`, `getCohortIndicators`. The wave slices use their existing authorization (they have no data boundary).
3. Internal callers (domain platform flows, universal experience orchestrator) and committed tests were updated to pass a context.
4. Regression tests fail on the old code (3 of 3) and pass on the new one. Existing tests pass, and the release gate passes.

Still open, waiting on Samuel: 9 reads stay unauthorized because test files with uncommitted local edits call them (`phase39-experience-integration`, `phase40-reconciliation-and-wave3`). They are `getTranscript`, `listLearnerProgress`, `listHandoverEvents`, `verifyCredential`, `getLearnerUnifiedSummary`, `getContentBundle`, `listInventoryAssets`, `getAiSessionSummary` and `getExternalConnector`. Each is marked in the code. Samuel chose to commit his local edits first (decision card, 2026-12-15 14:40Z); they get converted after that.

Status: closed for the 17. Release gate PASS.

## Main after Samuel's WIP commit (2026-12-15)

Samuel committed his local work on `main` as `2d03600` ("WIP: local test edits", not pushed). Because the working tree also held the latest versions of every file from the stacked branches, that commit contains items 1 to 17 as well. Checked: all 50 files the stacked chain changed are identical between `main` and `feat/authorized-domain-reads`. The chain's base is `6e35d8f`, the commit before the WIP commit. Nothing on `main` was rewritten. Whether to split the WIP commit is Samuel's call.

## Item 18: Remaining 9 domain reads authorized (Principles 2.3 and 2.6)

Branch: `feat/authorized-domain-reads-remaining`, based on `main` (`2d03600`)

Acceptance criteria:
1. `getTranscript`, `verifyCredential`, `listLearnerProgress`, `listHandoverEvents`, `getContentBundle`, `listInventoryAssets`, `getAiSessionSummary` and `getExternalConnector` take `{ context, ... }`, are async and authorized, and take tenant and institution from the context only.
2. The orchestrator's `getLearnerUnifiedSummary` takes a context and reads each part through that domain's authorized read. Any denial fails the call. `getRoleScopedExperienceView` passes its context through.
3. Internal connector lookups in the integrations slice use a private helper, so the public read is not used to bypass authorization.
4. No unauthorized `{ tenantId, institutionId }` read remains in the domain slices.
5. Callers in the experience, Phase 39 and Phase 40 tests were updated. Regression tests fail on the old code (4 of 4) and pass on the new one. Existing tests pass, and the release gate passes.

Status: closed. Release gate PASS.

## Item 19: Finance integrity (Stage 7.5, OM-D11)

Branch: `feat/finance-integrity`, based on `feat/authorized-domain-reads-remaining`

Stage 7.5 asks for exact monetary representation, auditable corrections, reconciliation and segregation of duties. Problems found before this item:
- `configureLearnerFeeSchedule` had no authorization at all and silently overwrote the previous fee and bursary.
- Amounts were parsed with `Number()`, so text such as `"5000"` was accepted.
- Receipt currency was never compared with the schedule currency.
- The balance counted offline receipts that had not been accepted.
- Overpayment was hidden by clamping to zero.
- A learner with no records defaulted to the currency `NGN`.

Acceptance criteria:
1. Fee schedule changes are authorized (`finance.configure_fee_schedule`) and recorded in an append-only history (triggers refuse update and delete) with previous values, who, when and evidence. Changing an existing schedule requires a reason.
2. Money must be a JavaScript safe integer in minor units. The bursary cannot exceed the assessed fee.
3. Currency codes must be three upper-case letters (format only; which currencies are allowed is configuration). A receipt must match the schedule currency, and the schedule currency cannot change while receipts exist in another currency. Mixed currencies make the balance fail rather than add up.
4. Only accepted receipts reduce the balance. Offline receipts are reported as `provisional_unaccepted_minor`. Overpayment is reported as `credit_minor`. No currency is invented.
5. Regression tests fail on the old slice (6 of 6) and pass on the new one. Existing tests pass, and the release gate passes.

Not covered: invoices, double-entry ledgers, refunds and payment orchestration. The plan says no payment custody or authority is assumed, so these need an institutional finance owner before they are built.

Status: closed. Release gate PASS.

## Governance decisions recorded (Samuel, 2026-12-15)

Samuel approved the recommendations for the open items ("do all", 2026-12-15 14:52Z):

- **Policy approvers.** Each institution names its approver roles in its own `governance.policy_approvers` policy. That policy is bootstrapped once, signed by the institution head and a governor. Approvers must be active, verified members. A safeguarding policy needs the designated safeguarding lead among its approvers. The two-approval minimum and the no-self-approval rule stay.
- **DOMAIN-OWN-01, safeguarding.** It stays inside OM-D10 as its own accountability unit. Its accountable owner is the designated safeguarding lead, and its data classification and retention are separate from operations.
- **DOMAIN-OWN-02, learning and teaching.** The existing split is confirmed. OM-D02 covers curriculum, objectives, learning paths and progress. OM-D03 covers lesson delivery and attendance.
- **DOMAIN-OWN-03, family and communication.** OM-D08 covers guardian-facing notices, consents and conferences. OM-D09 covers school-wide announcements and community messaging on the shared notification service, and stays unbuilt until a pilot needs it.
- **DOMAIN-OWN-04, security.** Security and Trust is confirmed as a cross-cutting shared capability, reported separately in release evidence.

Classification and retention values are still governance inputs. These answers do not set them.

## Item 20: Record the ownership decisions and enforce the policy approver rules (Stage 4.2, Stage 7.1)

Branch: `feat/governance-decisions`, based on `feat/finance-integrity`

Acceptance criteria:
1. `DOMAIN_OWNERSHIP_DECISIONS` records all four questions as `DECIDED`, each with its resolution, who decided and when. `OPEN_DOMAIN_OWNERSHIP_QUESTIONS` is now the still-open subset, which is empty. Safeguarding's accountable owner role is recorded. OM-D09 is recorded as deferred.
2. Accountability mappings use decision statuses (`MAPPED_BY_DECISION`, `SPANS_MULTIPLE_LOGICAL_DOMAINS_BY_DECISION`, `CROSS_CUTTING_CONFIRMED`). A unit spanning domains or running across all of them still can never be plain `MAPPED`.
3. The conformance report shows each domain's decisions, and shows OM-D09's missing module as deferred by DOMAIN-OWN-03.
4. Publishing a policy enforces the following:
   - every approver is an active member (`GOVERNANCE_APPROVER_NOT_ACTIVE_MEMBER`);
   - no other policy can be published before `governance.policy_approvers` (`GOVERNANCE_APPROVER_POLICY_REQUIRED`);
   - approvers hold a role the approver policy names (`GOVERNANCE_APPROVER_ROLE_NOT_PERMITTED`);
   - `safeguarding.*` policies have a safeguarding-lead approver (`GOVERNANCE_SAFEGUARDING_LEAD_APPROVAL_REQUIRED`).
   Role names come from the institution, never from the code. That the bootstrap is signed by the head and a governor is an operating rule, because the code cannot know the institution's role names.
5. The Phase 39 identity test and the item 13 tests now register approvers and the approver policy first. Regression tests fail on the old code and pass on the new one. Existing tests pass, and the release gate passes.

Status: closed. Release gate PASS.

## Item 21: Result moderation and membership lifecycle (Stage 7.2, Stage 7.4)

Branch: `feat/moderation-and-membership-lifecycle`, based on `feat/governance-decisions`

Decided by Samuel (2026-12-15, relayed by the coordinator, his "yes" at 14:58Z):
- A teacher may not approve results they graded. A second person approves. Institutions decide who that is, for example a head of department or a deputy, through their authorization policy for `assessment.approve_result`.
- Memberships have five statuses:
  - INVITED;
  - ACTIVE;
  - SUSPENDED (temporary, reversible);
  - ENDED (normal departure, history kept);
  - REVOKED (removed for cause).

Acceptance criteria:
1. `approveAssessmentResult` refuses when the approver graded the current revision (`RESULT_SELF_APPROVAL_FORBIDDEN`). The demo platform flow now approves as a separate moderator.
2. `MEMBERSHIP_STATUS` defines the five statuses. Allowed transitions:
   - INVITED to ACTIVE, ENDED or REVOKED;
   - ACTIVE to SUSPENDED, ENDED or REVOKED;
   - SUSPENDED to ACTIVE, ENDED or REVOKED;
   - ENDED to INVITED, ACTIVE (re-admission) or REVOKED.
   REVOKED is terminal. Anything else is refused (`MEMBERSHIP_TRANSITION_FORBIDDEN`), including on the offline capture path.
3. `registerMembership` only sets INVITED or ACTIVE. `suspendMembership`, `reinstateMembership` and `endMembership` are authorized, online only, require a reason, are audited, and write history. `revokeMembership` follows the same transition rules.
4. Only ACTIVE members can approve policy, so suspended, ended and revoked members cannot.
5. Regression tests fail on the old code and pass on the new one. Existing tests pass, and the release gate passes.

Status: closed. Release gate PASS.

## Item 22: Accountable operations tasks and inventory (Stage 7.6, OM-D10)

Branch: `feat/operations-integrity`, based on `feat/moderation-and-membership-lifecycle`

Acceptance criteria:
1. Operations tasks and inventory assets carry a `revision`. The first record is revision 1. Tables created before this change are migrated, and their existing rows count as revision 1.
2. Changing an existing task or asset requires `expected_revision` equal to the current revision. A missing or stale revision is refused (`OPERATIONS_REVISION_CONFLICT`). Last-write-wins is prohibited.
3. Offline capture can create new tasks and assets, which stay provisional. It cannot change existing ones (`OFFLINE_OVERWRITE_FORBIDDEN`).
4. Every version is written, in the same transaction as the change, to the append-only `operations_change_history` table. Each entry holds the previous and current values, who made the change, when, and the authorization evidence. The table refuses updates and deletes.
5. `listOperationsChangeHistory` is authorized (`operations.list_change_history`) and institution-scoped. It accepts only `operations_task` or `inventory_asset`.
6. Inventory quantity must be a non-negative safe integer. Strings, fractions and negative numbers are refused.
7. Regression tests (`tests/domain/operations-integrity.test.mjs`): 4 of 5 fail on the old code, and all pass on the new one. Existing tests pass, and the release gate passes.

Not built here (needs an operations owner): approval workflows for operations tasks, stock movement ledgers, and asset disposal rules.

Status: closed. Release gate PASS.

## Item 23: Room and equipment bookings with conflict detection (Stage 7.6, OM-D10)

Branch: `feat/resource-bookings`, based on `feat/operations-integrity`

Acceptance criteria:
1. `bookResource` books a room or piece of equipment (`resource_ref`) for a time slot. A resource can hold only one confirmed booking at a time. An overlapping booking is refused (`RESOURCE_BOOKING_CONFLICT`), and the error names the booking it clashes with. The check and the insert happen in one transaction.
2. Slots are half-open, so a booking that ends at 10:00 does not clash with one that starts at 10:00. Different resources and different institutions never clash.
3. Times must be ISO 8601 with an explicit offset (`Z` or `+hh:mm`). They are stored in UTC, so devices in different time zones agree on overlaps. The end must be after the start. No maximum length or booking window is set, because the plan gives no value for either.
4. Booking and cancelling are online only (`OFFLINE_BOOKING_FORBIDDEN`), because only the authoritative store can see every other booking.
5. Replaying the same booking returns it unchanged. Reusing a booking id with different details, or the id of a cancelled booking, is refused (`BOOKING_ID_CONFLICT`).
6. `cancelResourceBooking` requires a reason and frees the slot. The record stays, with who cancelled it, when, and why. Bookings cannot be deleted.
7. Booking (`operations.book_resource`), cancelling (`operations.cancel_resource_booking`) and listing (`operations.list_resource_bookings`) are authorized and fail closed. Listing is institution-scoped and can be limited to a time window.
8. Regression tests (`tests/domain/resource-bookings.test.mjs`): all 8 fail on the old code and pass on the new one. Existing tests pass, and the release gate passes.

Not built here: timetable generation, recurring bookings, room capacity, and booking approval rules. These need values and rules from an operations owner.

Status: closed. Release gate PASS.

## Item 24: Safeguarding concerns and case lifecycle (Stage 7.7, OM-D10 safeguarding unit)

Branch: `feat/safeguarding-cases`, based on `feat/resource-bookings`

Builds on decision DOMAIN-OWN-01: safeguarding is its own accountability unit inside OM-D10, and the institution's designated safeguarding lead owns it. The code lives in `src/domain/slices/safeguarding-case-management.mjs` and is part of the safeguarding slice. It writes to the `safeguarding.incidents` namespace.

Acceptance criteria:
1. Concerns and reports:
   - Any authorized person can report a concern (`reportConcern`).
   - Reporting also works offline, so a concern is never lost. An offline report is queued for sync.
   - The reporter gets no further access to the case.
   - A case id cannot be reused.
2. Case ownership and lifecycle. Statuses are REPORTED, ASSIGNED, INVESTIGATING, REFERRED, CLOSURE_REQUESTED and CLOSED.
   - Assigning an owner moves a case from REPORTED to ASSIGNED.
   - Handing a case over to a new owner requires a reason and is recorded.
   - Only the owner can start an investigation, record a risk assessment, record a referral, add a member, or request closure.
   - Any other move is refused (`SAFEGUARDING_CASE_TRANSITION_FORBIDDEN`).
   - Every decision is online only (`OFFLINE_SAFEGUARDING_DECISION_FORBIDDEN`).
3. Risk assessment records the institution's own risk label and a written rationale. No risk scale is assumed, because the plan does not give one.
4. Restricted records:
   - A case can be read only with `safeguarding.read_case` authorization and by one of these people:
     - the owner;
     - a member the owner added for a stated purpose;
     - the person an escalation went to;
     - while closure is pending, someone authorized to review closures who is not the reporter.
   - Anyone else is refused (`SAFEGUARDING_CASE_ACCESS_RESTRICTED`).
   - Every read is recorded on the case.
5. Non-retaliation and conflict of interest:
   - Someone named in the concern can never assign, own, join, receive, review, reopen or read the case (`SAFEGUARDING_CONFLICT_OF_INTEREST`).
   - Only the owner sees who reported the concern. Everyone else sees `WITHHELD`.
6. Escalation: the owner or a case member can escalate. A reason is required, and the person the case is escalated to gains access.
7. Independent review:
   - Closure is two steps. The owner requests closure with an outcome. Then someone who is not the owner and is not named in the concern approves it or sends it back (`SAFEGUARDING_INDEPENDENT_REVIEW_REQUIRED`).
   - A closed case can be reopened, with a reason, for follow-up.
8. Accountable human authority: AI and automated actors cannot make any case decision (`AI_SAFEGUARDING_DECISION_FORBIDDEN`).
9. Evidence integrity:
   - Every step is an append-only case event, chained by SHA-256 hashes.
   - Cases, events and access grants cannot be deleted, and events cannot be edited.
   - `verifySafeguardingCaseEvidence` recomputes the chain. It reports the first broken event, even if someone bypassed the database triggers.
10. Regression tests (`tests/domain/safeguarding-cases.test.mjs`, 10 tests):
    - The test file fails to load on the old code, because the case module and its statuses do not exist there. All 10 tests pass on the new code.
    - Existing tests pass, and the release gate passes.

Not built here:
- Emergency authority.
- Safeguarding policy configuration.
- Classroom Safeguarding Terminal outage and recovery rules.
- Data classification and retention for safeguarding records. These are still open governance decisions.

Status: closed. Release gate PASS.

## Item 25: Classroom Safeguarding Terminal lifecycle and coverage (Stage 7.7)

Branch: `feat/safeguarding-terminals`, based on `feat/safeguarding-cases`

This follows the verification scenarios of UEP-ADR-011. That ADR is still **proposed and not approved**, so this is a reference implementation. It does not claim ADR-011 conformance.

ADR-011 section 13 leaves these values to governance:
- heartbeat intervals;
- the stale threshold;
- escalation times;
- fallback procedures.

None of them are set here. The coverage check takes the stale threshold from the caller, which means from the institution's own profile. There is no default.

The code lives in `src/domain/slices/safeguarding-terminal-coverage.mjs`.

Acceptance criteria:
1. Terminal states follow ADR-011 5.5, with one addition: OPERATIONAL, DEGRADED, DISCONNECTED, MAINTENANCE, REVIEW_REQUIRED and REVOKED. Existing HEALTHY rows are migrated to OPERATIONAL.
2. Room binding (5.3):
   - Enrollment opens a binding. Before this change, re-enrolling a terminal with a different room silently moved it. Now that is refused (`TERMINAL_REASSIGNMENT_REQUIRED`).
   - `reassignTerminal` requires a reason. It closes the old binding and opens a new one, and binding history can never be deleted or rewritten.
3. Controlled review (5.13):
   - Reassignment, a replacement device, re-enrolment after revocation, or a health report from the wrong device all put the terminal in REVIEW_REQUIRED.
   - `approveTerminalResumption` returns it to OPERATIONAL. It must be approved by someone other than the person whose change triggered the review (`TERMINAL_INDEPENDENT_REVIEW_REQUIRED`).
4. Device identity (5.4):
   - Health reports must come from the bound device. Anything else is refused (`TERMINAL_DEVICE_MISMATCH`) and recorded.
   - A terminal cannot report itself REVOKED. A terminal that is revoked or under review cannot clear itself.
5. Revocation (scenario 6): a revoked terminal's reports are kept as evidence only, and its alerts are not terminal-verified until it is re-enrolled and reviewed.
6. Alerts (scenario 3):
   - An alert is always recorded, so a safety signal is never dropped.
   - `terminal_verified` is false for a terminal that is unknown, revoked, awaiting review, out of service, or bound to a different room.
   - Acknowledging an alert is still not completion.
7. Coverage (5.12, scenarios 1 and 5):
   - `getSafeguardingCoverage` takes the in-scope rooms and the institution's stale threshold.
   - A room is covered only by an OPERATIONAL or DEGRADED terminal whose last report is within that threshold.
   - Rooms with no terminal, a terminal that isn't working, or a stale terminal are listed as gaps.
8. Fallbacks (5.10):
   - `declareRoomFallback` records who is responsible for an uncovered room, what the plan is, and why.
   - A fallback never counts as coverage. It only takes the room off the list of rooms that still need action.
   - Ending a fallback requires a reason.
9. Every terminal change is made online, by a human, and with authorization. The event log is append-only and readable through `listTerminalHistory`.
10. Regression tests (`tests/domain/safeguarding-terminals.test.mjs`, 7 tests):
    - The file fails to load on item 24's code. All 7 tests pass on the new code.
    - `phase39-5` now expects OPERATIONAL and checks that the alert is terminal-verified.
    - Existing tests pass, and the release gate passes.
11. Fix to item 24: the trigger messages in the case module now use SQL single quotes. With double quotes, SQLite can read a message as a column name.

Not built here:
- Handover lifecycle states (5.7) beyond the existing pickup and handover flow.
- Offline recovery reconciliation for terminal evidence (5.11).
- Physical alert behaviour.

The first two need the ADR's open profiles.

Status: closed. Release gate PASS.

## Item 26: Parent and guardian communication integrity (Stage 7.8, OM-D08)

Branch: `feat/family-communication-integrity`, based on `feat/safeguarding-terminals`

Scope note: Stage 7.8 also lists announcements, group and community messaging, and moderation. Those belong to OM-D09. Samuel's ownership decision DOMAIN-OWN-03 keeps OM-D09 unbuilt until a pilot needs it, so this item covers only the parent and guardian part, which OM-D08 owns.

Acceptance criteria:
1. Audience authorization:
   - The slice accepts an optional `resolveGuardianAuthority`. When it is configured, a notice or consent for a guardian without verified authority over the learner is refused (`GUARDIAN_AUTHORITY_REFUSED`). A resolver failure is also refused.
   - Without a resolver, records are labelled `UNVERIFIED` and are never presented as verified. Existing records are migrated as `UNVERIFIED`.
2. Acknowledgement:
   - `acknowledgeFamilyNotice` can only be done by the guardian the notice was addressed to (`FAMILY_NOTICE_ACK_NOT_RECIPIENT`).
   - It is online only and authorized, and replaying it is idempotent.
   - Acknowledging a notice does not complete whatever the notice asked for.
3. One consent decision per learner, guardian and scope:
   - Recording a new decision when one already exists requires naming that record in `supersedes_consent_id` (`CONSENT_SUPERSESSION_REQUIRED`).
   - The named record must be for the same learner, guardian and scope (`CONSENT_SUPERSESSION_INVALID`), and it must be the current decision (`CONSENT_ALREADY_SUPERSEDED`).
   - Changing a decision is online only (`OFFLINE_CONSENT_CHANGE_FORBIDDEN`).
   - A unique index allows only one successor per record.
4. `getEffectiveConsent` is authorized. It reports consent as in effect only when the current record is an online-accepted GRANTED. Pending, revoked, provisional, missing or ambiguous consent is not consent.
5. Older data whose consent chains already fork still loads. Those chains read as `AMBIGUOUS`, which is not consent, and further changes are refused (`CONSENT_CHAIN_AMBIGUOUS`) until someone resolves them.
6. Regression tests (`tests/domain/family-communication-integrity.test.mjs`): all 6 fail on the old code and pass on the new one. Existing tests pass, and the release gate passes.

Not built here:
- OM-D09 announcements, community and moderation (deferred by DOMAIN-OWN-03).
- Delivery channels for family notices.
- Safeguarding-specific communication rules (open governance, see item 8).

Status: closed. Release gate PASS.

## Item 27: Content integrity, licensing and distribution (Stage 7.9, OM-D12)

Branch: `feat/content-licensing`, based on `feat/family-communication-integrity`

Acceptance criteria:
1. Integrity:
   - A content bundle's digest must be a real SHA-256 (`sha256:` plus 64 lowercase hex characters).
   - Its size must be given as a non-negative integer. The old 1,024-byte default was an invented value, and it is gone.
2. Licensing, attribution and provenance:
   - `recordContentLicense` records the licence id, rights holder, attribution text, source and distribution scope. The scope is INSTITUTION_ONLY, TENANT or OPEN.
   - An optional expiry can be set.
   - Licence records are online only and authorized.
   - Changes need the current revision and a reason (`CONTENT_LICENSE_REVISION_CONFLICT`). Licence history cannot be edited or deleted.
3. Versioning:
   - A new bundle can name the bundle it replaces (`supersedes_bundle_id`).
   - The replaced bundle must be for the same subject (`CONTENT_VERSION_INVALID`) and must be the current version (`CONTENT_VERSION_ALREADY_SUPERSEDED`). A unique index keeps a single line of versions.
4. Distribution restrictions:
   - `checkContentDistribution` is authorized. It permits distribution only when all of these hold:
     - the bundle is online-accepted;
     - its manifest digest still verifies;
     - it is the current version;
     - it has a licence;
     - the licence has not expired;
     - the recipient is inside the licensed scope.
   - Otherwise it returns every refusal reason: `BUNDLE_PROVISIONAL`, `MANIFEST_NOT_VERIFIED`, `SUPERSEDED`, `LICENSE_REQUIRED`, `LICENSE_EXPIRED` or `OUTSIDE_LICENSED_SCOPE`.
   - Unlicensed content is never distributable.
5. `getContentBundle` shows the licence status, the current licence and the newer version, if there is one.
6. Fixture changes:
   - The Wave 5 demo flow in `omnied-domain-platform.mjs` now registers its bundle with a real digest and size, computed from its manifest. Before, it used `sha256-w5-bundle-01` with no size.
   - Test fixtures that used placeholder digests such as `sha256:abc`, or left out the size, now use real SHA-256 digests with matching sizes. No assertion was weakened.
7. Regression tests (`tests/domain/content-licensing.test.mjs`): the file fails on the old code, and all 6 tests pass on the new one. Existing tests pass, and the release gate passes.

Not built here:
- Content authoring and editing workflows.
- Discovery and search.
- Accessibility metadata.
- Licence compatibility rules between licences, which need a legal or content owner.

Status: closed. Release gate PASS.

## Item 28: Extension governance (Stage 7.10, OM-D13)

Branch: `feat/extension-governance`, based on `feat/content-licensing`

This follows the verification scenarios of UEP-ADR-014. That ADR is still **proposed and not approved**, so this is a reference implementation. It does not claim ADR-014 conformance.

The module, `src/domain/slices/extension-governance-slice.mjs`, governs what an extension may do. It does not run extension code. Sandbox isolation and resource limits (ADR-014 5.4 and 5.7) belong to the runtime that executes extensions, and no limit values are set, because none have been approved.

Acceptance criteria:
1. Registration (5.1):
   - Every version records its identity, its accountable publisher, a MAJOR.MINOR.PATCH version, its purpose, and a real SHA-256 artifact digest.
   - Versions are immutable, and an extension belongs to one publisher.
2. Permission declaration (5.2, scenario 1):
   - Each permission names one action, one resource category and a purpose.
   - Wildcards and "all" or "any" are refused (`EXTENSION_PERMISSION_TOO_BROAD`).
   - Network destinations must be exact host names.
3. Human accountability (5.9, scenario 5):
   - Extensions can never declare protected human decisions (`EXTENSION_PROTECTED_DECISION_FORBIDDEN`). These include result approval, transcript and attendance corrections, issuing or revoking credentials, policy publication, membership changes, fee schedules, and every safeguarding action except raising an alert or reporting a concern.
   - The list is built from the actions that exist today and is exported as `PROTECTED_HUMAN_DECISION_ACTIONS` so governance can review it.
4. Review (5.10, 5.12):
   - A version must be approved before it can be installed.
   - Approval comes from a human who is neither the submitter nor the publisher (`EXTENSION_INDEPENDENT_REVIEW_REQUIRED`).
5. No ambient authority (5.3, scenario 2):
   - An installation gets its own principal, `extension:<id>#<installation>`.
   - It holds only the permissions the installing administrator granted. Those must be declared by the extension (`EXTENSION_PERMISSION_NOT_DECLARED`).
   - It never inherits the administrator's roles.
6. Policy enforcement (5.5, 5.6, scenario 3):
   - `authorizeExtensionAction` refuses anything not granted. It then calls the same platform authorization a native call uses, as the extension's principal, with the extension version and the delegated actor.
   - A grant is not a substitute for authorization.
   - Every denial is audited with the extension, the version and the reason.
7. Network (5.8): outbound access is allowed only to hosts that were declared, approved and granted.
8. Revocation (5.11, scenario 4): a revoked installation is denied every action and network call, and it cannot be upgraded.
9. Updates (5.12):
   - An upgrade needs an approved target version.
   - Grants carry over only where the new version still declares them. New permissions are never granted automatically.
10. The audit trail is append-only, a submitted version's content cannot change, and every governance action is authorized and fails closed.
11. Regression tests (`tests/domain/extension-governance.test.mjs`, 8 tests):
    - The file fails to load on the old code. All 8 tests pass on the new code.
    - Existing tests pass, and the release gate passes.

Not built here:
- The extension runtime and sandbox.
- Resource limit values.
- A marketplace listing.
- Developer identity verification.
- Containment of running instances beyond denying their calls.

Status: closed. Release gate PASS.

## Item 29: Configuration layers, precedence and localization (Stage 7.11)

Branch: `feat/configuration-precedence`, based on `feat/extension-governance`

The code lives in `src/domain/configuration-service.mjs`. The precedence order and the override rules below are an engineering design. They are not an approved ADR, and governance can change them. The module sets no configuration values itself.

Acceptance criteria:
1. Keys:
   - Configuration keys are defined once, with a type, an override rule and a description. Their definitions cannot change later.
   - The types are string, integer, boolean, enum, locale, timezone and calendar.
2. Layers and precedence:
   - The four layers, from general to specific, are PLATFORM, JURISDICTION, TENANT and INSTITUTION. The most specific value in force wins.
   - `resolveConfiguration` returns the value, the layer it came from, its revision, and every layer it considered, including the reason any layer was ignored.
   - An unset key resolves to `configured: false` with no value. Nothing is invented.
3. Effective dates:
   - Every value takes effect from a date, and backdating is refused (`CONFIG_BACKDATING_FORBIDDEN`). This means past decisions keep the configuration they were made under.
   - Any past moment can be resolved with `asOf`.
   - Revisions are append-only.
4. Localization: locale, time zone and calendar values are checked against the runtime's own `Intl` data. Language tags are stored in canonical form. No lists are hard-coded.
5. Protection of safeguards, security controls and institutional authority:
   - `PLATFORM_ONLY` keys, such as safeguards, cannot be set below platform level (`CONFIG_OVERRIDE_FORBIDDEN`).
   - `STRICTER_ONLY` keys, such as security controls, can only be made stricter below the layers above them (`CONFIG_WEAKENING_FORBIDDEN`). The resolver also ignores any weaker value, so a later tightening at a higher layer still wins.
   - `INSTITUTION_ONLY` keys can only be set by the institution itself. A jurisdiction or tenant cannot impose them.
6. Scope and authorization:
   - Tenant and institution values can only be set for the caller's own scope (`CONFIG_SCOPE_MISMATCH`).
   - Each layer has its own authorization action (`config.set_<layer>_value`), and everything fails closed.
7. Regression tests (`tests/domain/configuration-precedence.test.mjs`, 7 tests):
   - The file fails to load on the old code. All 7 tests pass on the new code.
   - Existing tests pass, and the release gate passes.

Not built here:
- Wiring existing modules to read their settings from this service.
- Jurisdiction legal-requirement profiles, which need legal input.
- Translation catalogues.
- Curriculum configuration content.

Status: closed. Release gate PASS.

## Item 30: Retention rules, legal holds and evidenced disposition (Stage 7.12)

Branch: `feat/data-governance`, based on `feat/configuration-precedence`

This follows UEP-ADR-009 scenarios 1 and 2. That ADR is still **proposed and not approved**, and no conformance is claimed.

Classification and retention values are still open governance decisions (see below). So the service, `src/domain/data-governance-service.mjs`, holds no values of its own. Every value comes from the institution's governance.

Acceptance criteria:
1. Retention rules:
   - Each record class's rule names its owning domain and namespace, classification, accountable owner, retention trigger, duration in days or written criteria, disposition method and legal basis. Every one of these is required. The disposition method is DELETE, DEIDENTIFY, ARCHIVE or CRYPTOGRAPHIC_ERASURE.
   - A rule takes effect only when a human other than its author approves it (`RETENTION_RULE_INDEPENDENT_APPROVAL_REQUIRED`).
   - Rules are revisioned and cannot be deleted.
2. Fail closed:
   - A record with no approved rule is never disposed of (`NO_APPROVED_RULE`).
   - A rule that uses criteria instead of a duration waits for a human decision (`NEEDS_CRITERIA_DECISION`).
3. Scenario 1: once a record's trigger is recorded (it can't be in the future) and its retention period passes, it becomes DUE.
   - `disposeRecord` disposes of it through the owning namespace's handler and stores the handler's evidence.
   - If there is no handler, the handler fails, or the handler returns no evidence, nothing is marked disposed. The failure is recorded with `automatic_retry: false`.
4. Scenario 2 (legal holds):
   - A hold names exactly what it covers: listed records, one subject, or one record class. Wildcards are refused (`LEGAL_HOLD_SCOPE_TOO_BROAD`).
   - A hold must carry a future review date. It stops disposition only for what it names.
   - A hold past its review date still holds, and it is listed for review. Nothing is released automatically.
   - Releasing a hold requires a reason.
5. Every decision is made by a human and authorized. The event log is append-only, and holds cannot be deleted. Institutions are isolated from each other.
6. Fix in pilot code:
   - `src/pilot/institutional-data-governance.mjs` limited retention to 30–3,650 days. That was an invented range, which ADR-009 5.5 and the plan both prohibit. It now only requires a positive whole number.
   - `tests/pilot/retention-days-not-invented.test.mjs` fails on the old code and passes on the new one.
7. Regression tests (`tests/domain/data-governance.test.mjs`, 7 tests):
   - The file fails to load on the old code. All tests pass on the new code.
   - Domain and pilot suites: 270 pass. The release gate passes.

Not built here:
- Data subject rights workflows.
- Correction of personal data (item 16 covers academic corrections).
- Analytics de-identification.
- Backup expiry propagation (scenario 5).
- Cross-border controls.
- Disposition handlers for each domain.

Status: closed. Release gate PASS.

## Item 31: Integration contracts, idempotency and reconciliation (Stage 7.13, OM-D13)

Branch: `feat/integration-exchange-integrity`, based on `feat/data-governance`

Acceptance criteria:
1. Contract versioning:
   - Connectors declare a contract id and the MAJOR.MINOR.PATCH versions they support.
   - An exchange on an unsupported version is refused (`CONNECTOR_CONTRACT_VERSION_UNSUPPORTED`).
   - Connectors registered before contracts existed declare none, so they are refused (`CONNECTOR_CONTRACT_UNDECLARED`) until they are registered again with a contract.
2. Secure credentials:
   - A connector record can only hold a `credential_ref` that points into the secret store.
   - Any field that looks like a credential is refused, including nested ones (`CONNECTOR_SECRET_FORBIDDEN`). Examples are `api_key`, `client_secret`, `password` and tokens.
   - The scope digest must be a real SHA-256.
3. Provenance: each exchange records its source system, its contract version, a real payload digest, who recorded it and when.
4. Idempotency:
   - `exchange_id` is required. Before this change, a missing id was replaced by a random one, so a replay was counted twice.
   - Replaying the same exchange returns it unchanged. Reusing the id for different content is refused (`CONNECTOR_EXCHANGE_ID_CONFLICT`).
5. Failure reconciliation:
   - Outbound exchanges start as PENDING_CONFIRMATION, because sending is not delivery. Inbound exchanges are RECEIVED.
   - `recordExchangeOutcome` sets DELIVERED, FAILED or UNKNOWN once.
   - UNKNOWN outcomes are listed. A person settles each one with evidence, using `reconcileConnectorExchange`, as delivered or not delivered.
   - Every status change is an append-only exchange event.
6. No blind retries:
   - A retry must name an outbound exchange that is FAILED or reconciled as not delivered, with the same content.
   - Each exchange can be retried only once. A delivered exchange is never resent.
7. Fixture changes:
   - The Wave 5 demo interoperability flow and the phase40 fixtures now pass a real digest, a contract, an exchange id and a source.
   - The old placeholders, such as `sha256-w5-exchange-01`, were not real digests. No assertion was weakened.
8. Regression tests (`tests/domain/integration-exchange-integrity.test.mjs`, 6 tests):
   - The file fails on the old code. All 6 tests pass on the new code.
   - Existing tests pass, and the release gate passes.

Not built here:
- Adapters for specific systems (SIS, identity providers, learning, assessment, finance or government systems).
- Event schema interoperability.
- Contract compatibility rules between versions.

Status: closed. Release gate PASS.

## Item 32: Human authority boundaries for AI and automation (Stage 8.4)

Branch: `feat/human-authority-boundaries`, based on `feat/integration-exchange-integrity`

Acceptance criteria:
1. One shared definition of an automated actor, in `src/authorization/human-authority.mjs`:
   - The actor type is AI, AI_MODEL, AUTOMATED, EXTENSION, SERVICE, SYSTEM or BOT; or
   - the actor reference starts with `ai:`, `model:`, `bot:`, `extension:`, `service:`, `system:` or `auto:`.
   - Before this change, each module had its own list. The assessment and safeguarding checks missed extensions, services and system actors, and the offline conflict resolver missed AI models and extensions.
2. Decisions that now refuse automated actors (`HUMAN_AUTHORITY_REQUIRED`):
   - Restricted access: registering, revoking, suspending, reinstating and ending memberships.
   - Policy: publishing policy revisions. Automated quorum approvers are also refused (`GOVERNANCE_APPROVER_NOT_HUMAN`).
   - Records: correcting official attendance.
   - Finance: configuring a learner's fee schedule.
3. Existing checks now use the shared definition:
   - Grades and records: result approval, transcript entries and corrections, credential issue and revocation (`AI_ACADEMIC_DECISION_FORBIDDEN`).
   - Safeguarding: every safeguarding decision, including closing cases (`AI_SAFEGUARDING_DECISION_FORBIDDEN`).
   - Quarantined offline conflicts: release.
   - Extension review, retention approvals and connector reconciliation.
4. AI recommendations stay distinguishable from authoritative decisions:
   - AI interaction records already mark `authoritative_academic_decision` as false.
   - Every human decision above is attributed to a named person and audited by its own module.
5. Regression tests (`tests/domain/human-authority-boundaries.test.mjs`, 5 tests):
   - 4 fail on the old code. The fifth tests the new shared helper itself.
   - Domain, offline and pilot suites: 387 pass. The release gate passes.

Not built here:
- Stage 8.1 AI governance artefacts: the use-case register, evaluation, monitoring, provider governance and incident response. These need decisions from an AI governance owner.
- Stage 8.2 purpose-bound data access for AI.

Status: closed. Release gate PASS.

## Item 33: Purpose-bound AI access to educational data (Stage 8.2, with Stage 8.4)

Branch: `feat/ai-data-governance`, based on `feat/human-authority-boundaries`

Acceptance criteria:
1. AI purposes (`src/domain/ai-data-governance.mjs`):
   - A purpose names its use case, lawful basis, one data category, the exact fields allowed and the AI systems allowed. Wildcards are refused (`AI_PURPOSE_TOO_BROAD`).
   - A person proposes it, and a different person approves or rejects it (`AI_PURPOSE_INDEPENDENT_APPROVAL_REQUIRED`). Automated actors cannot do either.
   - Purposes are not edited. A changed purpose is a new proposal. An approved purpose can be withdrawn with a reason.
2. Data access by an AI system:
   - Refused unless the purpose is approved, names that AI system, and covers that data category (`AI_PURPOSE_NOT_APPROVED`, `AI_SYSTEM_NOT_PERMITTED`, `AI_PURPOSE_CATEGORY_MISMATCH`).
   - Fields outside the purpose are removed before the AI sees them, and the removed field names are recorded.
   - Each access records a sha256 digest of exactly what the AI received for each record, plus the authorization evidence.
   - The authorization request carries the purpose and data category.
3. AI outputs:
   - Each output needs a written uncertainty statement, a real sha256 digest and the accesses it was built from.
   - Those accesses must belong to the same AI system (`AI_PROVENANCE_MISMATCH`) and one purpose (`AI_PURPOSE_MIXING_FORBIDDEN`), and the purpose must still be approved.
   - Outputs are always returned as AI-generated and non-authoritative.
4. Human decisions on AI output:
   - Only a named person can adopt, modify or reject an output, once, with a reason.
   - Adopting or modifying must name the human decision it fed into.
5. Accesses, outputs and human decisions are append-only in storage. Authorization fails closed.
6. Nothing here sets purposes, fields, confidence thresholds or retention periods. Those belong to the institution's AI governance.
7. Regression tests (`tests/domain/ai-data-governance.test.mjs`, 7 tests) fail on the old code because the module did not exist. Domain, offline and pilot suites: 394 pass.

Not built here:
- Stage 8.1 AI governance artefacts that need an AI governance owner's decisions: the use-case register contents, evaluation criteria, monitoring thresholds, provider due diligence and incident response.

Status: closed. Release gate PASS.

## Item 34: Data migration with no silent loss (Stage 9.3)

Branch: `feat/data-migration`, based on `feat/ai-data-governance`

Acceptance criteria:
1. Migration plans (`src/domain/data-migration-service.mjs`):
   - A plan names the source system, a source assessment, a recovery plan and the owning institution, which must be the institution running it (`MIGRATION_OWNERSHIP_REASSIGNMENT_FORBIDDEN`).
   - Each source class maps to a target domain and record class, with the classification governance gave it.
   - Every source field is either mapped or excluded with a written reason. Required target fields must come from the field map. Identity keys are named.
   - A person proposes the plan and a different person approves it. Plans are not edited.
2. Every source record ends in exactly one outcome, so nothing is dropped:
   - WOULD_WRITE in a dry run, or WRITTEN in a real run.
   - EXCLUDED, only when a person recorded why.
   - EXCEPTION, with a code. The codes are: unmapped class, unknown owner, owner mismatch, unmapped fields, missing required field, missing identity keys, no identity match, ambiguous identity match, missing target writer, and target write failed.
   - Duplicate source references refuse the whole batch.
3. Ownership comes from the source record and is never reassigned. Identity matching goes through the institution's matcher, and a missing matcher fails closed.
4. Dry runs and real runs:
   - A dry run writes nothing.
   - A real run needs a dry run of exactly the same source data (same digest). Every exception from that dry run must be fixed in a new dry run, or excluded by a person (`MIGRATION_EXCEPTIONS_UNRESOLVED`).
   - The same source data cannot be applied twice (`MIGRATION_ALREADY_APPLIED`).
   - Writes carry provenance (plan, run, source system, source reference and source record digest) and an idempotency key. Failed writes are recorded and not retried.
   - Only people can start runs.
5. Reconciliation:
   - A completed run is APPLIED, not finished.
   - Verification checks every written record in its target domain. The run is VERIFIED only if every record is present exactly as written, every source record has an outcome and no exception is left. Otherwise it is RECONCILIATION_FAILED, with the problems listed.
6. Rollback goes through each target domain's own handler and needs evidence for each record. It refuses to start if any handler is missing. A rolled-back run can be applied again.
7. Outcomes, exclusions and events are append-only in storage. Authorization fails closed.
8. Nothing here sets quality thresholds, batch sizes or matching rules.
9. Regression tests (`tests/domain/data-migration.test.mjs`, 7 tests) fail on the old code because the module did not exist. Domain, offline and pilot suites: 401 pass.

Status: closed. Release gate PASS.

## Item 35: Controlled, verifiable data portability (Stage 9.4)

Branch: `feat/data-portability`, based on `feat/data-migration`

Acceptance criteria:
1. Controlled exports (`src/domain/data-portability-service.mjs`):
   - A person requests an export for a stated purpose and recipient, scoped to the whole institution or to one person, and naming the domains it covers. There is no export-everything option.
   - A different person approves it before anything is read (`EXPORT_INDEPENDENT_APPROVAL_REQUIRED`). An export is produced only once.
2. All or nothing. The export stops and produces nothing when:
   - a domain has no export source, or a source can't confirm its result is complete;
   - a record is owned by another institution, or is about someone outside a person-scoped export;
   - a record has no version or provenance;
   - a relationship points to a record that is neither in the bundle nor marked external;
   - an attachment has no digest, can't be read, or its bytes don't match the digest.
3. The bundle (format `omnied.portable-export`, version 1, OmniEd's own) keeps each record's owner, subject, version, data, provenance, relationships and attachment bytes. It also carries a digest for every record, a manifest of counts and digests, and a digest of the whole bundle.
4. `verifyPortableExport` checks a bundle on its own, without access to the sender. It detects changed records, dropped records, forged attachments, dangling relationships and an unknown format or version.
5. Imports:
   - Validated first: integrity, plus an import target for every domain. Nothing is written if validation fails.
   - Only a person can run an import, and the same bundle cannot be imported twice.
   - Records keep their original owner. The receiving institution, source institution, export and bundle digest are recorded alongside.
   - A failed record is reported and not retried.
6. Every request, decision, export and import is logged as a disclosure. Disclosures and imports are append-only. Authorization fails closed.
7. Regression tests (`tests/domain/data-portability.test.mjs`, 6 tests) fail on the old code because the module did not exist. Domain, offline and pilot suites: 407 pass.

Not built here:
- Stage 9.1 connectors for specific external systems (identity, SIS, learning platform, finance, government). Each one needs a real partner contract and credentials. Stage 9.2 controls for them already exist in the integration slice (items 31 and earlier).
- Rate limits for exchanges, because the plan sets no values.

Status: closed. Release gate PASS.

## Item 36: Break-glass access to safeguarding cases (Stage 10.4)

Branch: `feat/safeguarding-break-glass`, based on `feat/data-portability`

Acceptance criteria:
1. In an emergency, a person who is not on a safeguarding case can take time-limited read access to it (`invokeBreakGlass`). They must state the reason and the emergency it relates to.
2. The longest allowed time comes from the institution's break-glass policy, passed to the safeguarding slice as `breakGlassPolicy`. With no policy, break-glass is refused (`BREAK_GLASS_POLICY_MISSING`), and a longer request is refused too (`BREAK_GLASS_DURATION_EXCEEDS_POLICY`). No duration is set by the platform.
3. Break-glass is refused:
   - offline;
   - to AI and automated actors;
   - to anyone named in the concern (conflict of interest);
   - to the reporter;
   - to people already on the case;
   - when authorization denies it.
4. While the access is active, case reads are allowed and each read is recorded on the case's hash-chained record with the grant id. Access stops at the expiry time.
5. The holder or the case owner can end the access early. Nobody else can.
6. Every use waits for a review, once, by someone other than the holder who is not named in the concern. A use found not justified ends at once. Uses still awaiting review can be listed. No review deadline is assumed.
7. Grants cannot be deleted. Their terms (who, which case, reason, emergency, policy, times) cannot be changed, and a review cannot be changed once recorded.
8. Regression tests (`tests/domain/safeguarding-break-glass.test.mjs`, 6 tests): all 6 fail on the old code. Domain, offline and pilot suites: 413 pass.

Status: closed. Release gate PASS.

## Item 37: Adversarial checks across the Stage 8–10 services (Stage 10.5)

Branch: `feat/adversarial-boundaries`, based on `feat/safeguarding-break-glass`

Acceptance criteria:
1. A new adversarial suite (`tests/domain/adversarial-boundaries.test.mjs`, 7 tests) attacks AI data governance, data migration, data portability and safeguarding break-glass. Every refusal must be a coded error, never a raw database error. It covers:
   - Another tenant and another institution: nothing is visible, and nothing can be used, approved, run, excluded, verified or produced across the boundary.
   - Forged or unauthenticated identities: an AI that drops its actor type is still caught by its reference; unauthenticated and blank actors are refused.
   - A broken authorization provider: fails closed with the provider's error.
   - Replays: AI access and output ids, migration runs and applies, export imports, import ids and break-glass grant ids.
   - Background jobs acting as people: refused.
   - Unauthorized exports: self-approval, bot approval and producing without approval are refused.
   - Malformed evidence: non-object bundles, null records, non-list relationships and null attachments.
2. Defects the suite found, and fixed here:
   - `verifyPortableExport` crashed on null records, non-list relationships and null attachments. These are now reported as `MALFORMED_RECORD`, and imports refuse them without writing.
   - A reused import id raised a raw database error. It now raises `IMPORT_ID_EXISTS`.
   - Excluding the same migration record twice raised a raw database error. It now raises `MIGRATION_RECORD_ALREADY_EXCLUDED`.
   - A reused break-glass grant id raised a raw database error. It now raises `BREAK_GLASS_GRANT_EXISTS`.
3. 3 of the 7 tests fail on the old code. Domain, offline and pilot suites: 420 pass.

Not covered yet by Stage 10.5: cache leakage, search leakage, offline abuse and compromised devices across the newer services. Those need the offline and search layers wired to these services first.

Status: closed. Release gate PASS.

## Item 38: Align data portability with UEP-ADR-016 (Stage 9.4 / 10.3)

Branch: `feat/portability-adr016`, based on `feat/adversarial-boundaries`

UEP-ADR-016 (data portability, export and institutional migration) is PROPOSED and not approved. Item 35 was built before I checked it. This item brings the portability service in line with its verification scenarios. No conformance is claimed.

Acceptance criteria:
1. Scenario 1:
   - Records carry `record_owner_institution_id` (renamed from `owner_institution_id`).
   - The manifest names each domain's contract version and the issuer (institution, exporter and approver), plus the scope, purpose and recipient. A source that cannot name its contract version stops the export.
   - The manifest says it is not proof of authorization.
2. Section 5.1:
   - Export requests now name their data categories.
   - Every record carries one, and a record outside the requested categories stops the export.
3. Scenario 2: an import whose bundle fails verification is quarantined. It is recorded with its problems and disclosed, and nothing is written. Before this change, the import threw an error and left no record.
4. Scenario 3:
   - A source can leave records out under a rule. The bundle then declares the domain, record class, count, rule and basis, and is labelled `COMPLETE_EXCEPT_DECLARED_EXCLUSIONS`.
   - An exclusion that carries any other field is malformed.
5. Scenario 4:
   - Importing the same record and version again with the same content is reported as `ALREADY_PRESENT` and not rewritten.
   - Different content is an `INTEGRITY_CONFLICT` and is not written.
   - A newer version imports normally.
6. Section 5.10: every import receipt says `authoritative: false` and `validation_status: VERIFIED_ON_IMPORT`, and names the source institution and contract version.
7. Updated tests:
   - The item 35 and item 37 fixtures now include data categories and contract versions.
   - The tampered-import assertions now expect quarantine instead of an error.
   - No assertion was weakened.
8. New tests (`tests/domain/data-portability-adr016.test.mjs`, 6 tests): all 6 fail on the old code. Domain, offline and pilot suites: 426 pass.

Not built here: ADR-016 5.8 secure delivery (encryption, recipient authentication, expiry). The bundle is returned to the caller, and the delivery channel and expiry values are governance decisions.

Status: closed. Release gate PASS.

## Item 39: AI model governance aligned with UEP-ADR-017 (Stage 8.1 / 8.3)

Branch: `feat/ai-model-governance`, based on `feat/portability-adr016`

UEP-ADR-017 (AI model governance and evaluation) is PROPOSED and not approved. No conformance is claimed. This item adds to item 33 what can be built without the governance values ADR-017 leaves open.

Acceptance criteria:
1. Model identity (5.4):
   - AI systems are registered with their provider.
   - Each model version records its model id, version, configuration profile, risk tier and change summary.
   - Every data access and output records the exact version used. `getAiOutput` returns it.
2. Evaluation before use (5.9, 5.14, scenario 4):
   - A new version is unusable until someone other than its proposer records an evaluation reference and outcome.
   - PASSED makes it the version in use. FAILED blocks it, and the previous evaluated version stays in use.
   - Data read by an older version cannot back an output from a newer one (`AI_SYSTEM_VERSION_CHANGED`).
   - Unregistered systems and systems with no evaluated version get no data.
3. Containment (5.13):
   - Anyone authorized can report an AI incident.
   - A person can suspend a system, which stops its data access and outputs at once. Someone other than the person who suspended it must reinstate it.
4. Training (5.6):
   - Data is read for training only under a purpose that names a documented training basis.
   - Training reads can never back an output.
5. Risk tiering (5.10): purposes and model versions must carry the risk tier governance gave them. The tiers themselves are not defined here.
6. Scenario 3 (prompt injection): an AI cannot request an export, propose a purpose or propose a model version, and fields outside the purpose never reach it.
7. Model versions and incidents are append-only in storage.
8. Updated fixtures: item 33 tests and the item 37 adversarial suite now register an evaluated model version and give purposes a risk tier. No assertion was weakened.
9. New tests (`tests/domain/ai-model-governance.test.mjs`, 7 tests): all 7 fail on the old code. Domain, offline and pilot suites: 433 pass.

Still needs an AI governance owner (ADR-017 open questions): the risk tiers, evaluation criteria and regression thresholds, monitoring, provider due diligence and incident severity.

Status: closed. Release gate PASS.

## Item 40: Threat model with test-backed evidence (Stage 10.1)

Branch: `feat/threat-model`, based on `feat/ai-model-governance`

Acceptance criteria:
1. `docs/security/OMNIED-THREAT-MODEL-001.md` (draft, not approved) covers the following:
   - 14 assets.
   - 9 trust boundaries, following the zones in the proposed UEP-ADR-018.
   - 10 threat actors.
   - Reassessment triggers.
   - 27 threats. Each lists its boundary, actor, the control in place, the test that proves the control, and the residual risk.
   - 7 known gaps with no control yet.
2. Risk ratings and owners are left as "Not rated" and "Unassigned". Both need accountable people, and the plan forbids invented values.
3. `tests/security/threat-model-traceability.test.mjs` (3 tests) fails the build if:
   - a threat cites no test, or cites a test file that no longer exists;
   - threat ids repeat, or rows lose columns;
   - a rating or owner is filled in. When governance assigns them, the test has to be updated on purpose.
4. The test fails on the old code because the document did not exist. The release gate runs it with the full suite.

Status: closed. Release gate PASS.

## Item 41: Reliability objectives that are never guessed (Stage 11.1 / 11.2)

Branch: `feat/reliability-objectives`, based on `feat/threat-model`

Reference behaviour for UEP-ADR-015 (reliability, SLO, RPO and RTO profiles), which is PROPOSED and not approved. No conformance is claimed.

Acceptance criteria:
1. Service profiles (`src/runtime/reliability-objectives.mjs`, 5.1):
   - Each service declares its criticality (a governance label), boundary, operating window, dependencies, data classes, queues, and SLIs with their good-event definition and measurement method.
   - A person proposes the profile and a different person approves it.
2. Objectives (5.2, 5.5):
   - Objectives are SLO targets, RPO, RTO and queue backlog limits. Each is proposed with a measurement method and the evidence it was chosen from, and only counts once a different person approves it.
   - An objective must name an SLI, data class or queue that the approved profile declares.
   - Objectives cannot be changed or deleted; a change is a new revision.
   - The module holds no numbers of its own.
3. With no approved objective, every evaluation reports `NO_APPROVED_OBJECTIVE`, never MET. A proposed but unapproved objective does not count.
4. SLI evaluation (5.3, 5.4, scenario 2):
   - Only SUCCESS is a good event. Stale, unauthorized, integrity-failed and error results count against the SLO.
   - Indeterminate outcomes are counted separately and never as success.
5. Scenario 4: a queue backlog above its approved limit is an ALERT.
6. Scenario 3, recovery drills:
   - A drill is recorded with the measured RTO and RPO, evidence, the event ids expected and restored, and whether the audit chain is intact.
   - It is MET only if RTO and RPO are within approved objectives, no events are missing and audit continuity holds. Otherwise the findings are listed.
   - The test runs a real backup and restore with the existing assured backup and restore modules, and checks the drill against the restored database.
   - Drill results are append-only.
7. Tests (`tests/runtime/reliability-objectives.test.mjs`, 6 tests) fail on the old code because the module did not exist. Domain, offline, pilot, runtime and security suites: 634 pass.

Still needs the responsible reliability decision (ADR-015 open questions): criticality tiers, the actual SLO, RPO and RTO values, measurement windows, error budgets and drill frequency.

Not built here: load, stress and large-workload testing (Stage 11.3). These need a deployed environment and approved performance targets.

Status: closed. Release gate PASS.

## Item 42: Indeterminate outcomes and safe retries for external calls (Stage 11.1)

Branch: `feat/indeterminate-outcomes`, based on `feat/reliability-objectives`

Reference behaviour for UEP-ADR-015 5.4, 5.7 and scenario 1, which is PROPOSED and not approved. No conformance is claimed.

Acceptance criteria:
1. External operation ledger (`src/runtime/external-operation-ledger.mjs`):
   - An operation is recorded as INDETERMINATE before the provider is called, so a crash mid-call never looks unsent.
   - A timeout, a thrown or cut-off call, or an unclear answer stays INDETERMINATE. Only a definite answer from the provider is SUCCEEDED or FAILED.
   - No retry while the outcome is indeterminate (`EXTERNAL_OUTCOME_INDETERMINATE`). Reconciliation asks the provider by idempotency key: confirmed is SUCCEEDED, not received is FAILED, and anything unclear stays INDETERMINATE.
   - Every attempt reuses the same idempotency key. Retries are allowed only after a definite failure and stop at the attempt limit.
   - The timeout and attempt limit must come from policy; no defaults exist.
   - Attempts are append-only, and an operation's request cannot be changed.
2. Fee payments in the finance slice:
   - `collectFeePayment`, `reconcileFeePayment` and `retryFeePayment` go through the ledger.
   - A fee receipt is recorded only once the provider confirms the payment, and only once. Its recorder is the provider's charge reference.
   - Payments are refused without a configured provider, without the institution's payment policy (timeout and attempt limit), offline, or when authorization denies them.
3. Scenario 1 is demonstrated: the provider takes the charge but the response never arrives. The payment is INDETERMINATE, retry is refused, and reconciliation finds the charge and records one receipt. The card was charged once.
4. Tests:
   - `tests/runtime/external-operation-ledger.test.mjs` (4 tests): new module.
   - `tests/domain/payment-outcome-integrity.test.mjs` (4 tests): all 4 fail on the old code.
   - Domain, offline, pilot, runtime and security suites: 642 pass.

Not built here: a real payment provider adapter. That needs a provider contract and credentials.

Status: closed. Release gate PASS.

## Item 43: Security incident management with no automatic closure (Stage 10.2 / 11.4)

Branch: `feat/security-incidents`, based on `feat/indeterminate-outcomes`

Reference behaviour for OMNIED-ARCH-SECOPS-001 (security operations and incident response, proposed and not approved) and UEP-ADR-015 5.13 (proposed). No conformance is claimed.

Acceptance criteria (`src/security/security-incident-management.mjs`):
1. Lifecycle (section 8): reported, triage, classified, assigned, investigating, containment, contained, eradication, recovery, monitoring, resolved, closed and reopened. Only listed transitions are allowed.
2. Reports (9.3):
   - People and detection systems can report, anonymously if they choose. A report is never treated as confirmed.
   - Only people triage, classify, assign, transition, contain, notify and close.
3. Classification (7.6, 7.7):
   - Severity must be one of the institution's own severity classes. With none defined, classification is refused (`INCIDENT_SEVERITY_TAXONOMY_MISSING`).
   - Category, scope, confidence, affected assets and institutions, personal data, learner safety and ongoing compromise are all recorded.
4. Access (9.4, 9.5, 10.4):
   - After assignment, only the response owner and the investigators they add (each for a stated scope) can read or act.
   - The reporter is withheld from everyone but the owner.
5. Evidence (10.3):
   - Each item keeps its source, collection time, event time, sha256 digest and known limitations.
   - All entries form a hash chain. Verification detects a rewritten entry even when the append-only trigger has been removed.
6. Containment (11.2 to 11.5):
   - Uses one of the listed controls and names its scope.
   - Cannot affect safeguarding without a named fallback.
   - Emergency containment is allowed before assignment but needs a review by someone other than the person who acted.
7. Notifications (13.3, 13.4) record the authorizing decision, recipient, channel, time and a digest of the content sent. They are refused before classification.
8. No automatic closure (8.2, ADR-015 5.13). Closing requires all of the following:
   - a person, and the incident must be RESOLVED;
   - closure criteria;
   - a post-incident review by someone other than the response owner, with corrective actions or a stated reason there are none;
   - every emergency action reviewed.
   Closed incidents take no new evidence until reopened.
9. No premature assurances (13.5): until an incident is resolved, its public status is `ASSESSMENT_INCOMPLETE`.
10. Tests (`tests/security/security-incident-management.test.mjs`, 6 tests) fail on the old code because the module did not exist. Domain, offline, pilot, runtime and security suites: 648 pass.

Still needs governance: the severity classes, incident categories, notification authorities and pre-approved emergency containment authority.

Status: closed. Release gate PASS.

## Item 44: Degraded modes that never weaken protected controls (Stage 11.1)

Branch: `feat/degraded-modes`, based on `feat/security-incidents`

Reference behaviour for UEP-ADR-015 5.11, which is PROPOSED and not approved. No conformance is claimed.

Acceptance criteria (`src/runtime/degraded-mode-registry.mjs`):
1. A degraded mode names its service, the workflows it affects, exactly what it relaxes, and the risk acceptance it rests on.
2. A mode is refused outright (`DEGRADED_MODE_WEAKENS_PROTECTED_CONTROL`) if it relaxes any protected control: authorization, authentication, safeguarding alerting, safeguarding access restriction, audit, tenant isolation or human decision authority.
3. A person defines the mode and a different person approves it. Only approved modes can be activated. Mode terms cannot be changed after definition.
4. Automation (for example a health monitor) can activate a mode only if its approval allowed automatic activation. Every activation and ending is recorded with who did it, why, what triggered it and whether it was automatic.
5. A workflow can ask what is relaxed right now. The answer always lists the protected controls as unchanged.
6. Tests (`tests/runtime/degraded-mode-registry.test.mjs`, 4 tests) fail on the old code because the module did not exist. Domain, offline, pilot, runtime and security suites: 652 pass.

Status: closed. Release gate PASS.

## Item 45: Part VII definition-of-done status, honestly classified

Branch: `feat/definition-of-done-status`, based on `feat/degraded-modes`

Acceptance criteria:
1. `docs/master-plan/DEFINITION-OF-DONE-STATUS.md` covers all 42 Part VII requirements (A1 to G5). Each is classified using only the Part V release states that engineering can reach: ENGINEERING_VALIDATED, PARTIAL, PENDING_GOVERNANCE, PENDING_REAL_WORLD or NOT_STARTED.
2. Each requirement cites the tests that back its status, and says what is still open.
3. Result:
   - 15 engineering-validated.
   - 14 partial.
   - 7 waiting on governance.
   - 6 waiting on real-world evidence.
   - The document says plainly that OmniEd is not done.
4. `tests/governance/definition-of-done-status.test.mjs` (3 tests) enforces that:
   - every requirement is listed once;
   - only the allowed states are used;
   - every cited test exists;
   - the summary matches the rows;
   - no requirement is marked accepted, approved, complete or production-ready.
5. The test fails on the old code because the document did not exist. The release gate runs it with the full suite.

Status: closed. Release gate PASS.

## Item 46: Correct two claims about CI

Branch: `feat/ci-claims-correction`, based on `feat/definition-of-done-status`

Items 40 and 45 said the repository has no CI pipeline. That was wrong: `.github/workflows/ci.yml` runs `npm test` and the deployment smoke test on pushes and pull requests to main.

Acceptance criteria:
1. Definition-of-done F1 now describes the real CI, and the real gaps: it installs with `npm install` rather than from the lockfile, has no supply-chain checks, and does not run the release gate. F1 stays PARTIAL.
2. Threat model G-02 is corrected the same way, and the change log records version 0.1.1.
3. The CI file itself is unchanged. Switching to `npm ci` and adding `npm audit signatures` could not be checked here because the work environment has no registry access, and an unchecked pipeline change could break builds. This is listed for Samuel.
4. The traceability and definition-of-done tests still pass. The release gate passes.

Status: closed. Release gate PASS.

## Item 47: Conformance report counts tests that exercise each domain

Branch: `feat/conformance-evidence`, based on `feat/ci-claims-correction`

The domain conformance report counted only test files that quote a domain id, so OM-D03 and OM-D07 showed no tests even though their code is tested.

Acceptance criteria:
1. A source file counts as implementing a domain only if it quotes the domain id. The three catalogue files, which list every domain id, never count.
2. A test file counts as exercising a domain if it calls a `create*` factory exported by one of that domain's implementing modules. The report lists those files under `exercising_tests`.
3. A domain that has implementing modules but no exercising test gets the gap "No test exercises an implementing module".
4. Every listed module and test file exists. The markdown report shows tests naming and exercising each domain, and no domain is classified as complete.
5. The new test fails on the previous report script and passes on the new one. The release gate passes.

Status: closed. Release gate PASS.

## Item 48: Evidence checkpoints that catch a rewritten hash chain (threat model G-03)

Branch: `feat/evidence-checkpoints`, based on `feat/conformance-evidence`

Safeguarding case events and security incident entries are hash chains. Someone with database access could drop the append-only triggers, rewrite a whole chain and recompute every hash, and the chain would still verify. Checkpoints close that gap once they are held somewhere the database owner cannot change.

Acceptance criteria:
1. Both services list each chain's length, head hash and integrity through an authorized operation (`safeguarding.checkpoint_evidence`, `security.checkpoint_evidence`). The listing carries no case or incident content, reporters or names.
2. A checkpoint records every chain head with a digest over the whole checkpoint. A broken chain is never checkpointed (`EVIDENCE_CHAIN_BROKEN`).
3. Verifying against a checkpoint reports CHAIN_REWRITTEN, CHAIN_TRUNCATED, CHAIN_MISSING or CHAIN_BROKEN, lists chains created later as not covered, and reports an edited or malformed checkpoint as CHECKPOINT_TAMPERED. A test rewrites a chain with recomputed hashes and truncates another, and both are caught.
4. Publishing is refused with `ANCHOR_AUTHORITY_NOT_CONFIGURED` until an anchoring authority is configured. A failed or mismatched publish is INDETERMINATE and not anchored, and it is not retried.
5. Threat model 0.1.2 and definition-of-done D5 say what is built and that G-03 stays open. D5 stays PARTIAL.
6. The new tests fail on the previous code and pass on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 49: Offline capability classification for every catalogue workflow (Stage 3.1)

Branch: `feat/offline-classification`, based on `feat/evidence-checkpoints`

UEP-OFFLINE-001 (proposed) says every workflow needs an explicit offline classification approved by its responsible domain. Nothing tracked that, and nothing stopped an unclassified workflow from being run offline by a caller.

Acceptance criteria:
1. Every command in the domain catalogue is a workflow that needs a classification: OFFLINE_SAFE, OFFLINE_CONDITIONAL, ONLINE_REQUIRED or EMERGENCY_GOVERNED. No classification is pre-filled.
2. A proposal carries the section 3.5 evidence: responsible domain, record-owning institution, permitted and prohibited local actions, cacheable data, failure, expiry and revocation, recovery, reconciliation authority, safeguarding and retention reference. Conditional workflows also need a grant requirement and a freshness policy reference, and emergency workflows need an emergency procedure reference. No numeric limits are set here.
3. A person proposes, and a different person approves. Automated actors can do neither. A new approval supersedes the old one, and records are never deleted.
4. Offline, an unclassified workflow is treated as ONLINE_REQUIRED. OFFLINE_SAFE runs with acceptance still pending. OFFLINE_CONDITIONAL runs only under a verified, covering, unexpired and unrevoked grant for the approved requirement. EMERGENCY_GOVERNED runs only under its procedure with a justification and an authority, and always needs a retrospective review.
5. The coverage view lists every workflow, and production enablement stays blocked while any workflow is not approved. Definition-of-done E1 says so and stays PARTIAL.
6. The new tests fail on the previous code (the module did not exist) and pass on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 50: Concurrent changes cannot both win (Stage 11.3 concurrency testing)

Branch: `feat/concurrent-state-changes`, based on `feat/offline-classification`

Most services check state, then wait for authorization, then write. Two requests that overlap in that gap could both pass the check. Probing found real defects. Three retries of one failed payment reached the provider three times and pushed attempts past the limit (4 of 2). Approvals could be decided twice. A legal hold placed while a disposal waited for authorization was ignored.

Acceptance criteria:
1. External calls: a retry claims its attempt (state INDETERMINATE, attempt counted) before calling, only if the operation has not changed since it was read. While a call is in flight in this process, retry and reconcile are refused. A result that arrives after the operation was settled is logged as LATE and changes nothing. The in-flight guard covers one process. Across processes, the attempt claim still stops a second retry.
2. State changes are compare-and-set or re-checked after the last wait, in security incidents (every status change, emergency reviews, containment, evidence on a closed incident), migration plan decisions and exclusions, export decisions, degraded mode decisions, activation and ending, AI version evaluations and reinstatement, offline classification decisions, break-glass grant, end and review, extension upgrade and revocation, and connector registration and exchanges.
3. Disposal re-assesses the record after authorization, so a hold placed meanwhile stops it. A record being disposed cannot be disposed again at the same time, so its destruction handler runs once.
4. `tests/runtime/concurrent-state-changes.test.mjs` runs the overlapping calls, and all 8 of its tests fail on the previous code. Migration plan decisions and extension upgrade and revocation are fixed the same way but are covered only by their existing tests.
5. The candidates were found with a heuristic scan (check before a wait, write after it, no guard) plus reading the code. That does not prove there are no other races. Load, stress and performance testing (the rest of Stage 11.3) needs an approved environment and approved targets, and is not done here.
6. The full suite passes. The release gate passes.

Status: closed. Release gate PASS.

## Item 51: Data subject requests with traceable decisions (Stage 10.3)

Branch: `feat/data-subject-requests`, based on `feat/concurrent-state-changes`

UEP-PRIVACY-001 section 11 and UEP-ADR-009 5.11 (both proposed) require governed workflows for access, correction, portability, objection, restriction, deletion and review requests. Nothing handled them.

Acceptance criteria:
1. A request is accepted only for a right that the institution has configured for its jurisdiction, with a rights basis reference. A response deadline is computed only from a configured deadline policy. Otherwise none is shown.
2. A person verifies the requester and records the method and evidence. Anyone acting for the subject must also show their authority. Nothing is assessed before verification.
3. Every domain in scope reports what it holds, legal holds, retention duties, third-party data and safeguarding involvement. A domain with no assessor, or one that cannot confirm its answer is complete, leaves the request undecidable.
4. A deletion is never fully granted while records are under a hold or retention duty. When safeguarding information is involved, a separate safeguarding review comes first and can withhold it. Refusals and partial grants need reasons and stated limitations. The requester and the subject cannot review or decide their own request.
5. Completion needs evidence from every domain in scope. Every step is recorded in an append-only history with the decision, legal basis and responsible authority. Concurrent decisions cannot both be recorded.
6. The new tests fail on the previous code (the module did not exist) and pass on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 52: Cross-border transfers need an approved transfer authority (Stage 10.3)

Branch: `feat/cross-border-transfers`, based on `feat/data-subject-requests`

UEP-PRIVACY-001 section 12 and UEP-ADR-009 5.14 (both proposed) require jurisdiction-aware transfer controls, with the verification scenario "a cross-border transfer is rejected when required transfer authority is absent". Nothing checked this.

Acceptance criteria:
1. No law is built in. Each institution's jurisdiction is configured from its own records. Transfer authorities and residency rules are proposed by one person, approved by another, and can be revoked. Automated actors can do neither.
2. A transfer authority names its two jurisdictions, data categories, recipients, purposes, mechanism, legal basis and an end date. Wildcards are refused.
3. A transfer to another jurisdiction is permitted only if an approved, unexpired, unrevoked authority covers every category, the recipient and the purpose, and no residency rule keeps a category in place. An unknown source or destination jurisdiction is refused. Every assessment is recorded.
4. When the data portability service is given transfer controls, every export names the recipient's jurisdiction, and the bundle is produced only if the transfer is permitted. The assessment is in the export's disclosure log. Without transfer controls configured, exports behave as before, so a deployment must configure them to get this protection.
5. The new tests fail on the previous code and pass on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 53: Search cannot leak restricted safeguarding records (Stage 10.5, threat model G-06)

Branch: `feat/search-leakage`, based on `feat/cross-border-transfers`

Search filtered hits by tenant and institution only. Safeguarding records are restricted to named people, so anyone in the institution who could search a safeguarding namespace could see every case's hits.

Acceptance criteria:
1. Every namespace the safeguarding domain owns is restricted. An institution can add restricted namespaces but cannot remove these.
2. A restricted namespace cannot be searched at all unless a per-record check is configured. Each hit is then checked for the caller. A failed or erroring check suppresses the hit, and a restricted hit that does not name its institution is never shown.
3. A hit labelled with a different namespace from the one searched is dropped, so a mixed index cannot leak records from another namespace.
4. Suppressed hits are counted in the audit trail only, as before.
5. Threat model 0.1.3 updates TH-26 and G-06. G-06 stays open, because cache leakage is untested and security incidents and data subject requests are not wired to search.
6. The new tests fail on the previous code and pass on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 54: Processor accountability for outside parties handling personal data (Stage 10.3)

Branch: `feat/processor-accountability`, based on `feat/search-leakage`

AI providers, connector vendors and other outside processors receive personal data, but nothing recorded which processors were approved, for what data, under which agreement, or when they were last reviewed.

Acceptance criteria:
1. A processor is recorded with its services, the data categories it may receive, where it processes them, its agreement, its sub-processors, a security assessment and a future review date. Wildcard categories are refused.
2. One person proposes a revision and another approves it. Automated actors can do neither. An approval replaces the earlier approved revision.
3. A processor may receive a category only while it is approved, its review date has not passed and the category is approved. A suspension takes effect at once and lasts until a newer revision is approved. The register lists overdue reviews.
4. When AI data governance is given the register, an AI provider receives a data category only while it is an approved processor for it. This is checked before and after authorization.
5. Two concurrent decisions on one revision cannot both be recorded.
6. The new tests fail on the previous code and pass on the new code. The release gate passes. Connector vendors are not yet checked against the register.

Status: closed. Release gate PASS.

## Item 55: Data inventory kept in step with the code (Stage 10.3)

Branch: `feat/data-inventory`, based on `feat/processor-accountability`

There was no list of what the platform stores. `scripts/data-inventory.mjs` reads every table the source creates and writes `docs/privacy/DATA-INVENTORY.md`.

Acceptance criteria:
1. Every CREATE TABLE in `src` appears once, with its owning module and columns: 167 tables in 37 modules. Table names held in constants and SQL held in ordinary strings are resolved.
2. Columns whose names suggest they identify a person, or hold free text that may contain personal data, are flagged for review. These are hints from names only, and the document says so.
3. Classification and retention are NOT_DECLARED for every table. They are governance decisions.
4. A test fails if the committed inventory and the code disagree, so a new table cannot be added without appearing in it.
5. The new tests fail on the previous code (the script did not exist) and pass on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 56: Reports are never overwritten, and missing data is never a perfect score (Stage 5.6)

Branch: `feat/reporting-integrity`, based on `feat/data-inventory`

Three defects in the reporting slice. A compliance report was saved with INSERT OR REPLACE, so generating it again silently replaced the earlier figures. The lab safety clearance rate was 1 (100% cleared) when there were no observations at all. Cohort indicators said `privacy_scoped: true` with no disclosure control, and they cover the whole institution, not the cohort named.

Acceptance criteria:
1. A generated report is never overwritten. Generating it again with the same figures is a replay. Different figures need a new report id, so earlier reports stay as they were.
2. With no lab observations, the clearance rate is null and the observation count is shown.
3. Indicators say they are computed over the institution. They claim privacy control only when the institution configures a disclosure-control policy (minimum cell size and policy reference). Counts below the minimum, and figures derived from them, are then suppressed and listed. No minimum is chosen here.
4. The existing Phase 40 test that expected `privacy_scoped: true` without any policy now expects false. That expectation was wrong, because nothing was being controlled.
5. The new tests fail on the previous code and pass on the new code. The release gate passes.
6. One full-suite run while this item was being checked reported 1 failure out of 696. Five more full runs and the release gate all passed, and the failing test's name was not captured. It is recorded here as an unexplained, possibly timing-dependent failure to watch for.

Status: closed. Release gate PASS.

## Item 57: Disposal reaches search indexes, caches and other secondary copies (Stage 5.5)

Branch: `feat/secondary-store-disposal`, based on `feat/reporting-integrity`

Disposal removed the owning domain's copy and called the record disposed. UEP-PRIVACY-001 section 13 (proposed) says search indexes, caches, analytics stores and similar copies follow the same retention rules, and Stage 5.5 asks for deletion to reach search.

Acceptance criteria:
1. The data governance service takes the deployment's secondary stores. After the owning domain confirms disposal, every secondary store is asked to remove the record and must return evidence.
2. A record is DISPOSED only when every store has confirmed. Otherwise it is SECONDARY_REMOVAL_PENDING, the retention status lists the pending stores, and nothing is retried automatically.
3. A person retries only the stores still pending. Stores that already confirmed are not called again. Automated actors cannot retry.
4. Every outcome is in the record's append-only event history. With no secondary stores configured, behavior is unchanged.
5. The data inventory is regenerated for the new table. The new tests fail on the previous code and pass on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 58: Sensitive searches state a purpose and are audited by record (Stage 5.5)

Branch: `feat/sensitive-search-audit`, based on `feat/secondary-store-disposal`

Stage 5.5 asks for purpose-aware search and an audit of sensitive searches. Item 53 made safeguarding namespaces restricted, but a search there recorded only hit counts.

Acceptance criteria:
1. A search of a restricted namespace needs a stated purpose. Without one it is refused before anything is searched.
2. The audit entry for a sensitive search records that it was sensitive, its purpose and the identifiers of the records shown. It never records their content.
3. Ordinary namespaces need no purpose, and their audit entries are unchanged.
4. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 59: Shared authorization enforces obligations and invents no evidence (Stage 2.7)

Branch: `feat/authorization-obligations`, based on `feat/sensitive-search-audit`

Stage 2.7 says obligations must be satisfied before protected execution. The shared authorization service dropped any obligations on a PERMIT. When the decision carried no evidence reference, it also made one up (`uep-shared-<uuid>`), which is synthetic evidence.

Acceptance criteria:
1. A PERMIT that carries obligations is refused when no obligation verifier is configured, and the audit records the obligations as unverified.
2. It is also refused when the verifier says the obligations are not satisfied, gives an ambiguous answer or fails. Obligations that are not a list are refused.
3. Only an answer of satisfied and verified permits the operation. The verifier receives frozen copies of the obligations and the decision, with the action, resource and actor.
4. A decision with no obligations behaves as before. A DENY stays a DENY and the verifier is never called.
5. When the decision carries no evidence reference, the result and the audit entry record null and say the evidence was not provided. Nothing is invented.
6. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 60: Child release records cannot be overwritten, backdated or assumed (Stage 2.7, safeguarding)

Branch: `feat/child-release-integrity`, based on `feat/authorization-obligations`

Several gaps in the custody and pickup path of the safeguarding slice: registering a custody id that already existed silently replaced its details, even from another tenant. Custody, pass and handover times could be supplied by the caller, so a record could be backdated. A pass whose expiry could not be read never expired, and expiry was judged on the machine clock instead of the slice's clock. Leaving out staff acknowledgment counted as acknowledging. A reused handover id failed only after the pass had been consumed.

Acceptance criteria:
1. Registering an identical custody record again is a replay and changes nothing. Any difference under the same custody id, including from another tenant, is refused with CUSTODY_ID_CONFLICT and the original stays in force.
2. The custody authorization time, the pass issue time and the handover time are set by the server. A caller-supplied value is refused with CALLER_TIMESTAMP_REFUSED.
3. A pass is not issued with an expiry that cannot be read or is not in the future. At handover, an unreadable expiry counts as expired, and expiry is judged on the slice's clock.
4. Staff acknowledgment must be exactly true. Two existing tests that left it out now pass it explicitly.
5. A reused handover id is refused before anything changes. Consuming the pass and recording the handover happen in one transaction, and the pass is consumed only if it is still unused, so two concurrent handovers consume it once.
6. The two slices that labelled missing authorization evidence as "uep-verified" now record null. That audit hook is not currently wired to the shared services, so this changes no stored record today.
7. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 61: Membership changes are timed by the server (Stage 8.4)

Branch: `feat/membership-change-times`, based on `feat/child-release-integrity`

Granting, suspending, reinstating, ending and revoking a membership recorded the caller's `occurred_at` as the change time, so access could be granted or revoked "in the past".

Acceptance criteria:
1. An online membership change that supplies `occurred_at` is refused with CALLER_TIMESTAMP_REFUSED before anything is authorized or written.
2. Every recorded change carries the slice's clock at the moment of writing.
3. An offline registration still keeps the device's time in its captured payload. It stays non-authoritative, as before.
4. Three existing test calls that passed a time for an online registration no longer do. None of them checked the recorded time.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 62: Academic records are timed by the server (Stage 5, academic integrity)

Branch: `feat/academic-record-times`, based on `feat/membership-change-times`

The assessment and records slice stored the caller's time for assessment definitions, submissions, grades, transcript entries, transcript corrections and credentials. A late submission could be recorded as on time, and a transcript entry or credential could be backdated.

Acceptance criteria:
1. An online write of any of those six records that supplies its own time is refused with CALLER_TIMESTAMP_REFUSED, before anything is authorized or written.
2. Online records carry the slice's clock. Approval and handoff intake times also use the slice's clock instead of the machine clock.
3. An offline submission, definition or grade may carry the device's time. It stays PROVISIONAL_OFFLINE and non-authoritative, and a device time that cannot be read is refused.
4. No existing test supplied these times, so no existing test changed.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 63: Teaching records are timed by the server (Stage 5, classroom integrity)

Branch: `feat/teaching-record-times`, based on `feat/academic-record-times`

The learning and teaching slice stored the caller's time for curriculum units, lesson plans, sessions, assignments, attendance marks and corrections, learner submissions, educator feedback, mastery checkpoints and pathways. Attendance could be backdated and a late submission recorded as on time.

Acceptance criteria:
1. An online write of any of those records that supplies its own time is refused with CALLER_TIMESTAMP_REFUSED, before anything is authorized or written. Attendance corrections are online only, so they always refuse it.
2. Online records carry the slice's clock.
3. An offline capture may carry the device's time. It stays non-authoritative, and a device time that cannot be read is refused.
4. No existing test supplied these times, so no existing test changed.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 64: Safeguarding and transport records are timed by the server (Stage 7)

Branch: `feat/safeguarding-record-times`, based on `feat/teaching-record-times`

The safeguarding slice stored the caller's time for welfare holds, safeguarding alerts, transport manifests, route events and terminal enrolment. Case management and terminal coverage used the machine clock instead of the slice's clock, so their times could not be tested or controlled.

Acceptance criteria:
1. An online hold, alert or route event that supplies its own time is refused with CALLER_TIMESTAMP_REFUSED. Manifests and terminal enrolment are online only and always refuse it.
2. An offline hold, alert or route event may carry the device's time. A device time that cannot be read is refused.
3. Alert acknowledgment, case management and terminal coverage use the slice's clock.
4. No existing test supplied these times, so no existing test changed.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 65: Policy revisions and academic terms are timed by the server (Stage 3, governance)

Branch: `feat/governance-record-times`, based on `feat/safeguarding-record-times`

The caller chose a policy revision's publication time and effective date freely, and an academic term's update time. A policy could be backdated so that it appeared to be in force when earlier decisions were made.

Acceptance criteria:
1. A caller-supplied `published_at` on a policy revision, or `updated_at` on an academic term, is refused with CALLER_TIMESTAMP_REFUSED. Both are set from the slice's clock.
2. A policy may take effect later than it is published, never earlier. An earlier `effective_from` is refused with POLICY_RETROACTIVE_EFFECT_FORBIDDEN. Without one, the policy takes effect when it is published.
3. The approver policy that governs a new revision is looked up at the slice's clock, not the machine clock.
4. Existing tests that supplied publication times now set the slice's clock instead. What they check is unchanged.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Note: refusing retroactive effective dates is an integrity rule, not a threshold. If an institution ever needs a retroactive correction, it would need its own recorded, approved path.

Status: closed. Release gate PASS.

## Item 66: The workspace shell escapes everything it writes (Stage 6.1, 6.6)

Branch: `feat/experience-shell-escaping`, based on `feat/governance-record-times`

The universal workspace shell wrote navigation labels, domain ids, the persona and the user's locale preference into HTML without escaping. A crafted locale or label could break out of an attribute and inject markup or script.

Acceptance criteria:
1. A locale preference must be a language tag such as `en`, `yo-NG` or `zh-Hant-TW`. Anything else is refused with INVALID_EXPERIENCE_INPUT instead of being written into the page.
2. Every value written into the shell is HTML-escaped, and navigation anchors are URL-encoded.
3. The existing shell checks (landmarks, live regions, contrast and bandwidth flags) still pass.
4. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 67: Versioned academic and teaching writes cannot both win (Stage 11.3)

Branch: `feat/versioned-write-races`, based on `feat/experience-shell-escaping`

Grades, assessment definitions, learner submissions, curriculum units and mastery checkpoints checked their revision before the authorization await, then wrote after it. Two concurrent writes at the same revision both passed the check, and the second silently replaced the first. Item 50 fixed this pattern in other services; these five were missed.

Acceptance criteria:
1. Each of the five writes lands only if the row is still at the revision that was checked. Otherwise it is refused with the existing conflict code for that record.
2. A grade update also lands only if the result still belongs to the same tenant and institution and has not been approved in the meantime.
3. Of two concurrent writes at the same revision, exactly one lands and the other is told. This includes two first writes of a new record.
4. Lesson plans have no revision at all, so they are not covered here. Adding one changes their interface and is left for a later item.
5. The new test fails on the previous code and passes on the new code, except the grade-versus-approval case, which passed before too and is kept as a guard. The release gate passes.

Status: closed. Release gate PASS.

## Item 68: Lab observations are never silently replaced (Stage 7, laboratories)

Branch: `feat/lab-observation-integrity`, based on `feat/versioned-write-races`

Lab observations were written with INSERT OR REPLACE, and the default observation id is one per learner per lab session. A later observation silently replaced an earlier one, so a refused safety clearance could disappear from the record. The other INSERT OR REPLACE writes in the school operations slice already go through a revision check, and fee schedules keep a change history, so they were left as they are.

Acceptance criteria:
1. Sending an observation again with identical content is a replay and changes nothing.
2. Different content under an existing observation id is refused with LAB_OBSERVATION_CONFLICT. The original stays.
3. A second observation with its own id is recorded alongside the first.
4. The check runs again after the authorization await, so of two concurrent different observations under one id, exactly one lands.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 69: Lesson plans carry a revision (Stage 7, teaching and curriculum)

Branch: `feat/lesson-plan-revisions`, based on `feat/lab-observation-integrity`

Item 67 left lesson plans out because they had no revision. Publishing a plan again silently replaced whatever was stored, including another teacher's edit.

Acceptance criteria:
1. Lesson plans store a revision, starting at 1. Changing a plan must name the revision it changes (`expected_revision`), as curriculum units already do. Anything else is refused with LESSON_PLAN_REVISION_CONFLICT.
2. The write lands only if the plan is still at the checked revision, so of two concurrent edits exactly one lands.
3. A database created before this change gains the column, and the plans already stored count as revision 1.
4. Lesson plan listings include the revision. The data inventory was regenerated for the new column.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 70: Production refuses a permit that carries no decision evidence (Stage 2.4, 2.7)

Branch: `feat/decision-evidence-required`, based on `feat/lesson-plan-revisions`

Item 59 stopped the shared authorization service from inventing an evidence reference. A PERMIT with no evidence was still accepted, so a protected operation could run without a verifiable authority path. Stage 2 requires one for every protected operation.

Acceptance criteria:
1. In production, a PERMIT whose decision carries no evidence reference (missing, empty or blank) is refused with DECISION_EVIDENCE_MISSING and audited as a denial.
2. A PERMIT with evidence proceeds as before.
3. Outside production the PERMIT is still allowed and labelled NOT_PROVIDED, matching how unverified identity is handled. The setting is `requireDecisionEvidence`, which defaults to production.
4. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 71: The domain dispatcher enforces obligations and decision evidence (Stage 2.7)

Branch: `feat/dispatcher-obligations-evidence`, based on `feat/decision-evidence-required`

The domain dispatcher had the same two gaps that items 59 and 70 closed in the shared authorization service. It dropped obligations attached to a PERMIT, and it accepted a PERMIT with no decision evidence.

Acceptance criteria:
1. A PERMIT with obligations runs the handler only when a configured verifier confirms they are satisfied and verified. With no verifier, a failing verifier or a "no", the command is refused and the handler never runs. Obligations that are not a list are refused.
2. When decision evidence is required (the default in production), a PERMIT without it is refused with DECISION_EVIDENCE_MISSING and the handler never runs.
3. The domain platform passes `verifyObligations` and `requireDecisionEvidence` through to the dispatcher.
4. The new test fails on the previous code and passes on the new code, except the satisfied-obligations case, which ran before too. The release gate passes.

Status: closed. Release gate PASS.

## Item 72: Cross-domain reads enforce obligations and record decision evidence (Stage 2.5, 2.7)

Branch: `feat/cross-domain-read-obligations`, based on `feat/dispatcher-obligations-evidence`

A cross-domain read PERMIT from the data-access policy could carry obligations, such as fields to withhold. The data boundary dropped them, accepted a PERMIT with no decision evidence, and did not record the evidence in its grant.

Acceptance criteria:
1. A cross-domain read whose PERMIT carries obligations is granted only when a configured verifier confirms them. With no verifier, a failing verifier or a "no", it is refused with CROSS_DOMAIN_READ_DENIED.
2. When decision evidence is required (the default in production), a cross-domain read PERMIT without it is refused.
3. The access grant records the decision evidence reference.
4. Same-domain access is unchanged. The domain platform passes the same two settings to the data boundary as to the dispatcher.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 73: Supply-chain checks cover every locked package (Stage 10, DoD row D1)

Branch: `feat/supply-chain-lockfile`, based on `feat/cross-domain-read-obligations`

Item 73 was first meant to check the workflow orchestrator and the integration bus for the gaps closed in items 59 and 70 to 72. Both route every call through the dispatcher, so item 71 already covers them. Definition-of-done row D1 lists supply-chain scanning as open. The deployment check verified integrity for direct dependencies only. It never checked transitive packages, where packages are fetched from, or install scripts, and nothing confirmed that the installed packages match the lockfile.

Acceptance criteria:
1. Every lockfile package, transitive ones included, must have a sha512 integrity hash and an https source. Anything else is reported.
2. A package with an install script is reported unless it is explicitly allowed. The allow-list is empty because no current package has one.
3. A package already installed under node_modules at a version different from the lockfile's is reported.
4. The deployment reproducibility check, which the release gate runs, fails on any finding. It reports how many locked packages it checked.
5. This is not vulnerability scanning: checking against an advisory database needs network access and a chosen source, and remains open under D1.
6. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 74: Definition-of-done status and threat model refreshed for items 59 to 73

Branch: `feat/definition-of-done-refresh`, based on `feat/supply-chain-lockfile`

The definition-of-done status was last written at item 45. Items 59 to 73 added evidence to several rows. No row changes state: each was either already ENGINEERING_VALIDATED or still has open work that needs a real-world party or a decision.

Acceptance criteria:
1. C4 (authorization) cites the obligation and decision-evidence tests from items 59 and 70 to 72.
2. D1 (security controls) cites the supply-chain and page-escaping tests. Its open column now names advisory scanning, not supply-chain scanning in general.
3. D5 (audit and provenance) cites the server-time tests from items 60 to 65. E4 (conflicts) cites the concurrency tests from items 67 to 69.
4. Threat model G-02 records the offline lockfile checks. Version 0.1.4. G-02 stays open.
5. CI is not changed. Item 46 left CI hardening as an open decision for Samuel, and that still stands.
6. The status-report test (cited tests exist, the summary counts match, no acceptance is claimed) and the threat-model test pass. The release gate passes.

Status: closed. Release gate PASS.

## Item 75: The conformance report shows where Part IV controls are implemented (DoD row A2)

Branch: `feat/conformance-part-iv-signals`, based on `feat/definition-of-done-refresh`

Row A2 is open because per-domain Part IV evidence for workflows, offline operation and UX is incomplete. Some of that can be read from the code. This item adds it to the domain conformance report without claiming more than the code shows.

Acceptance criteria:
1. For each OM-D domain, the report lists the implementing modules that enforce human authority, that refuse a stale write by compare-and-set, and that refuse caller-supplied times.
2. A new report section shows these counts. It states that they are signals of where a control exists, not evidence that a domain is complete.
3. A test checks that every listed module is one of the domain's implementing modules and really contains the control.
4. UX evidence and per-workflow offline classification cannot be read from the code. They stay open under A2, and the offline classifications remain an institution's runtime decision (item 49).
5. The regenerated report is committed. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 76: Re-sent receipts and notes replay; conflicting ones are refused by name (Stage 6, Part IV)

Branch: `feat/wave2-replay-integrity`, based on `feat/conformance-part-iv-signals`

Re-sending a fee receipt or a collaboration note (for example, an offline retry) surfaced a raw SQLite UNIQUE error. An identical re-send could not be told apart from a conflicting one. Item 68's lab observation check also ran before authorization, so an unauthorized caller could learn whether an observation existed.

Acceptance criteria:
1. An identical fee receipt re-sent returns the stored receipt with `replayed: true`. Different figures or a different learner under a used reference are refused with FINANCE_RECEIPT_REF_CONFLICT.
2. An identical collaboration note at a taken position replays. A different note there is refused with COLLABORATION_NOTE_SEQ_CONFLICT, and the stored note is unchanged.
3. Two concurrent different receipts under one reference: one lands and the other is refused.
4. For receipts, notes and lab observations, the existence check runs only after authorization. A denied caller gets the denial, never a replay or a conflict.
5. The Phase 40 hardening test now expects FINANCE_RECEIPT_REF_CONFLICT instead of the raw UNIQUE error. Its intent, that a receipt is never silently overwritten, is unchanged.
6. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 77: Fee schedule changes name their revision and cannot silently replace a newer one (Stage 8.4, Part IV)

Branch: `feat/fee-schedule-revisions`, based on `feat/wave2-replay-integrity`

A learner's fee schedule was written with INSERT OR REPLACE. A bursar working from an old view could replace a newer schedule (for example, undo a bursary award) without knowing it, and the history would record the wrong "previous" figures. Item 75's report showed OM-D11 had no compare-and-set write.

Acceptance criteria:
1. Fee schedules carry a revision. A new schedule starts at revision 1. Older databases are migrated, and schedules stored before count as revision 1.
2. Changing an existing schedule requires `expected_revision`. A missing or stale revision is refused with FEE_SCHEDULE_REVISION_CONFLICT and the newer schedule stands. A value that is not a non-negative integer is refused with INVALID_FIELD.
3. The revision is checked again inside the write transaction, and the write is compare-and-set. The history records the figures that were actually replaced.
4. Two concurrent changes from the same revision: one lands and the other is refused. Two concurrent first schedules: one lands and the other is refused.
5. The learner balance reports `schedule_revision` so a caller can read the current revision.
6. The data inventory and the domain conformance report are regenerated. The report's signals are per module, so OM-D05 and OM-D06 now also show a compare-and-set write because they share the module with OM-D11. Their own records (notes, lab observations) are insert-only with replay checks from items 68 and 76, which is the right control for append-only records. The report already says its signals are not completeness evidence.
7. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 78: Only an accountable person can record a content licence (Stage 8.4, OM-D12)

Branch: `feat/content-license-human-authority`, based on `feat/fee-schedule-revisions`

A content licence decides whether material may be used and shared, and by whom. Stage 8.4 says AI cannot independently make institutional decisions that need human authority. Item 75's report showed OM-D12 had no human-authority check.

Acceptance criteria:
1. An AI model (by reference or declared type), a system process or an extension cannot record or change a content licence. The call is refused with HUMAN_AUTHORITY_REQUIRED and no licence is stored.
2. A person can still record a licence, and the record names them.
3. Registering a content bundle is unchanged. It records material, not a rights decision, and a bundle without a licence cannot be distributed (item 27).
4. The domain conformance report is regenerated. OM-D12 now shows one human-authority module. The signal is per module, so OM-D08 and OM-D10 also count it because they share the module. The report already says its signals are not completeness evidence.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 79: Finance, collaboration, lab, content and family records refuse a caller's time (Part IV, items 61 to 65)

Branch: `feat/wave-record-times`, based on `feat/content-license-human-authority`

The school-operations slice (OM-D08, OM-D10, OM-D12) and the finance, collaboration and lab slice (OM-D05, OM-D06, OM-D11) set record times on the server but silently ignored a time the caller sent. A caller could believe a backdated receipt, licence or consent had been stored as sent. Item 75's report showed these domains had no caller-time refusal.

Acceptance criteria:
1. A caller-supplied record time is refused with CALLER_TIMESTAMP_REFUSED, naming the field, online and offline. This covers fee receipts, fee schedules, collaboration notes, lab observations, compliance reports, content bundles, content licences, operations tasks, inventory assets, resource bookings, family notices, parental consents and caregiver conferences.
2. Nothing is written when a time is refused.
3. Event times that the caller legitimately chooses are unchanged: a booking's start and end, and a conference's scheduled time.
4. These slices record offline captures at server time, as before. Device-time capture for them, as items 61 to 65 did for other slices, is not added here. That would change how offline records are ordered and is left for a later item.
5. The domain conformance report is regenerated. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 80: AI governance, integration and extension records refuse a caller's time (Part IV, OM-D07, OM-D13)

Branch: `feat/ai-integration-record-times`, based on `feat/wave-record-times`

After item 79, OM-D07 (AI) and OM-D13 (integration and extensions) were the only active domains with no caller-time refusal in item 75's report. Their record times were server-set, but a time the caller sent was silently ignored. OM-D09 stays deferred.

Acceptance criteria:
1. A caller-supplied record time is refused with CALLER_TIMESTAMP_REFUSED, naming the field. This covers AI system registration, AI system versions, AI purposes, AI interactions, external connectors, connector exchanges and extension submissions.
2. Nothing is written when a time is refused, and the same record without a caller time is accepted.
3. Methods that take only identifiers and a reason have no record for a caller to put a time in, and are unchanged.
4. The domain conformance report is regenerated. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 81: Definition-of-done status refreshed for items 76 to 80

Branch: `feat/definition-of-done-refresh-81`, based on `feat/ai-integration-record-times`

Acceptance criteria:
1. Row C6 cites the content-licence human-authority test (item 78).
2. Row D5 cites the caller-time tests for the wave slices and for AI, integration and extension records (items 79 and 80).
3. Row E4 cites the replay and fee-schedule revision tests (items 76 and 77).
4. "As of" names item 81. No row changes state: rows D5 and A2 stay PARTIAL because their open gaps (external anchoring, per-workflow UX and offline evidence) are not engineering gaps these items close.
5. The definition-of-done test passes. The release gate passes.

Status: closed. Release gate PASS.

## Item 82: Connector vendors are checked against the processor register (Stage 10.3, closes item 54 criterion 6)

Branch: `feat/connector-processor-check`, based on `feat/definition-of-done-refresh-81`

Item 54 checked AI providers against the processor register but left connector vendors unchecked. An outbound connector exchange sends institutional data to the vendor.

Acceptance criteria:
1. The integrations slice takes an optional processor register. When it is given, an outbound exchange must name its data category (INVALID_FIELD otherwise).
2. An outbound exchange is refused when the connector's vendor is not an approved processor, is suspended, is overdue for review, or is not approved for that category. The register's reason is the error code, and nothing is recorded.
3. The check runs before and after authorization, so a vendor suspended while the exchange was being authorized is refused.
4. The data category is stored with the exchange, returned in its view, and part of the replay comparison.
5. Inbound exchanges send nothing to the vendor and are not checked. Without a register, exchanges behave as before. Which vendors are approved, for which data, remains the institution's decision.
6. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 83: Samuel's governance direction of 2026-12-16 recorded

Branch: `feat/governance-direction-recorded`, based on `feat/connector-processor-check`

Samuel approved five recommendations on 2026-12-16. They set who decides and how. They set no numbers and name no people; those wait for a pilot institution.

1. Threat owners by role: the security lead owns access and supply-chain threats, the designated safeguarding lead owns safeguarding threats, and the data protection officer owns privacy threats. Ratings use likelihood times impact, starting with threats that touch children and grades.
2. Uptime and recovery targets: none are set until real usage is measured in a pilot. Safeguarding and child release get the strictest tier.
3. Evidence checkpoints: a party outside the data store, such as the partner institution or a timestamping service, holds the checkpoints, starting daily.
4. Offline workflows: only attendance, safeguarding alerts and child handover are candidates for an offline classification, each approved by its domain owner. Everything else stays online-required.
5. Privacy: start with the pilot institution's jurisdiction. Its data protection officer confirms the applicable rights and approved processors, and other jurisdictions are added one at a time.

Acceptance criteria:
1. The threat model assigns owner roles to the 19 threats that fit the three approved roles. The other 8 stay "Unassigned" and are listed. No rating is set.
2. The threat model test accepts only the approved roles or "Unassigned" as owners, and still requires "Not rated".
3. The open governance list below says what each decision settled and what still waits for a pilot institution.
4. No checkpoint authority, offline classification, target or jurisdiction is configured in code. Each still needs the named party or measured evidence that the decision calls for.
5. The release gate passes.

Status: closed. Release gate PASS.

## Item 84: Request-scoped verified identity for the domain layer (Principle 2.3, closes part of the trusted-identity limitation)

Branch: `feat/request-scoped-identity`, based on `feat/governance-direction-recorded`

The trusted-identity item left a limitation: the trusted-context providers are bound to one request's verified principal, but shared services take one identity resolver when built, so a server had no way to give the domain layer verified identity.

Acceptance criteria:
1. `createRequestScopedIdentity({ repository })` returns `runWithAuthenticatedPrincipal(principal, fn)` and a `resolveVerifiedActor` for shared services. The HTTP layer runs each request inside the scope with its externally verified principal.
2. Inside a scope, identity is resolved from the server's identity authority (SQLite repository) and must match the caller's actor, tenant and institution claims exactly.
3. Outside a scope there is no principal, and identity is unverified. With mandatory verified identity, shared services then refuse the operation (IDENTITY_VERIFICATION_FAILED).
4. An unverified or missing principal cannot open a scope. A repository is required.
5. Concurrent requests keep their own principals.
6. Remaining limitation: no HTTP route exposes the domain slices yet, so nothing calls the scope in a running server. That route is the next step, and it must run inside this scope.
7. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 85: Labelled test stand-ins for pilot-institution values, refused in production

Branch: `feat/pilot-stand-ins`, based on `feat/request-scoped-identity`

Samuel asked on 2026-12-16 for stand-ins so the system can be exercised end to end now, with real values swapped in once a pilot institution supplies them.

Acceptance criteria:
1. All stand-ins live in one module, `src/pilot-rehearsal/stand-in-values.mjs`. They cover role holders, the threat-rating scale, reliability objectives for safeguarding and child release, the checkpoint holder, the three offline candidates and the pilot jurisdiction. Each is marked STAND_IN_NOT_REAL, and person references start with `rehearsal:`.
2. `loadPilotValues` returns real values when they are supplied. It refuses real values that carry a stand-in marker, and under `NODE_ENV=production` it refuses to fall back to stand-ins (PILOT_VALUES_NOT_SUPPLIED). The stand-in checkpoint holder and the rehearsal itself are refused in production.
3. `scripts/pilot-rehearsal.mjs` runs the governance paths end to end with the stand-ins. Offline classification is approved by a second person, and capture is permitted only with a grant. An unlisted workflow stays online-required. It also covers reliability profile and objective approval, a checkpoint published to the stand-in holder, and same-jurisdiction and other-jurisdiction transfer checks.
4. The report is always REHEARSAL_NOT_EVIDENCE, with counts_as_evidence and counts_as_sign_off false. No stand-in is written into the threat model or any governance document.
5. The new test fails on the previous code and passes on the new code. The release gate passes.

Status: closed. Release gate PASS.

## Item 86: First domain web API route, with server-verified identity

Branch: `feat/domain-command-endpoint`, based on `feat/pilot-stand-ins`

No web route reached the domain layer, so apps could not use any of the domains. This adds the first one, built on item 84.

Acceptance criteria:
1. `POST /api/v1/domain/commands` requires a verified bearer token: 401 without one, 503 when authentication cannot be checked.
2. The command runs inside the request-scoped identity bound to the token's principal. The body's actor, tenant and institution claims must match what the server's identity authority resolves, or the call is refused with 403 IDENTITY_VERIFICATION_FAILED before the domain runs. An unknown identity is refused the same way.
3. The domain sees an actor context built by the server, with roles from the server-resolved membership and identity assurance VERIFIED. A body that supplies an actor context, roles or an identity assurance is refused (400 CALLER_IDENTITY_FIELDS_REFUSED).
4. Only ONLINE commands are accepted here (400 ONLINE_COMMANDS_ONLY). Offline captures use the offline sync routes.
5. A policy denial returns 403 with its code. Invalid commands return 400 with a code. Other failures return 503. No internal error message reaches the caller.
6. The protected-write inventory test lists the new route, so any further write route still needs a deliberate change.
7. Remaining work: the server composition does not yet build this endpoint from production configuration, and query routes are not added. Both are next.
8. The new test fails on the previous code and passes on the new code. The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 87: Domain query route with the same verified-identity rules

Branch: `feat/domain-query-endpoint`, based on `feat/domain-command-endpoint`

Acceptance criteria:
1. `POST /api/v1/domain/queries` runs a domain query (query_name) under the same rules as item 86. It needs a verified bearer token, the claims must match the server-resolved identity, roles come from the server, and a body cannot supply identity fields.
2. Commands and queries share one implementation, so the identity rules cannot drift apart.
3. A query result never reports authoritative acceptance. A denied query reaches no handler.
4. The protected-write inventory lists the new route.
5. The new test fails on the previous code and passes on the new code. The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 88: Domain routes composed from production configuration

Branch: `feat/domain-routes-composition`, based on `feat/domain-query-endpoint`

Acceptance criteria:
1. The application composition accepts an optional `domainPlatform`. When given, it must offer dispatchCommand and dispatchQuery and must not be marked as a test fixture, or composition fails.
2. The domain command and query endpoints are built with request-scoped identity over the same identity authority repository the bearer authenticator uses. No separate identity source is introduced.
3. Without a domain platform, no domain routes are composed, and the server reports the routes as unavailable.
4. The server runtime passes the composed domain routes to the HTTP application, the same way as the other protected routes. Before composition succeeds they answer unavailable.
5. End to end through the composition, a matching identity is accepted, a mismatched institution is denied, and the domain sees VERIFIED identity.
6. Remaining work: no production entry point yet builds an OmniEd domain platform with persistent slices, so a deployed server still has no domain platform to pass in.
7. The new test fails on the previous code and passes on the new code. The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 89: A production domain platform with file-backed slices behind the web routes

Branch: `feat/production-domain-platform`, based on `feat/domain-routes-composition`

Acceptance criteria:
1. `createProductionDomainPlatform` builds the domain platform and binds catalogue capabilities to slice methods. The first bindings are attendance marks, fee receipts and fee balance, and collaboration notes and thread listing. Unbound capabilities stay refused (HANDLER_NOT_REGISTERED).
2. Production needs a data directory (DOMAIN_DATA_DIR_REQUIRED), and slices never run in memory there. A configured directory must exist. A policy decision function and the identity authority repository are required.
3. Slices verify identity with mandatory verification, in the same request scope the web route opened. The request store is now one per process, and each request still carries only its own principal. A slice called outside a request scope cannot verify identity.
4. A payload whose tenant or institution differs from the verified actor's is refused before any slice runs.
5. Data written through the route survives a restart, because the slices are file-backed.
6. Remaining work: the server entry point does not yet build this platform from its configuration and pass it to the composition, and more capabilities need bindings.
7. The new test fails on the previous code and passes on the new code. The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 90: The server builds the domain platform and serves the domain routes end to end

Branch: `feat/domain-routes-server`, based on `feat/production-domain-platform`

Acceptance criteria:
1. The server runtime accepts an optional `domainPlatformFactory`. It is called once the identity authority repository exists, with the data directory from `UEP_DOMAIN_DATA_DIR`, and its result is composed as the domain platform.
2. In production, a configured factory without `UEP_DOMAIN_DATA_DIR` fails composition (missing_configuration). Without a factory, the domain routes answer unavailable.
3. Correction to item 88: the server runtime handed the domain routes to the bootstrap, but the bootstrap and HTTP server did not pass them on to the HTTP application, so the routes always answered "not configured" in a running server. Item 88's test exercised the composition only and did not catch this. The bootstrap and HTTP server now forward both routes.
4. End to end through a running server with an OIDC bearer token: 401 without a token. A fee receipt is stored in the file-backed slice under the data directory, and the balance query returns it. A claim for an institution the actor is not a member of is refused with 403.
5. The new test fails on the previous code and passes on the new code. The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 91: More catalogue capabilities reach real slices through the domain routes

Branch: `feat/more-domain-bindings`, based on `feat/domain-routes-server`

Acceptance criteria:
1. The production domain platform also builds the file-backed school operations (wave1) and AI and integrations (wave3) slices, and binds 14 more catalogue capabilities: lab observations and lab sessions, compliance reports and cohort indicators, operations tasks, family notices, content bundles, AI interactions and session summaries, and external connectors. 19 capabilities are bound in all.
2. Each new binding is exercised end to end through the command and query routes. Operations tasks and content bundles survive a restart.
3. Scope comes from the verified actor. A payload naming another institution is refused and nothing is stored. An AI interaction must name the verified actor; one naming another actor is refused.
4. Family notices are stored as UNVERIFIED because no guardian authority resolver is configured yet. They are never presented as verified.
5. A test lists every catalogue capability that is still unbound and checks that each is refused rather than accepted.
6. The new test fails on the previous code (6 of 7) and passes on the new code. The full suite passes (867 tests). The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 92: Teaching, learner records and credential checks reach real slices

Branch: `feat/teaching-and-records-bindings`, based on `feat/more-domain-bindings`

Acceptance criteria:
1. The production domain platform builds the file-backed assessment and records slice and binds 7 more capabilities: curriculum units, lesson plans (record and read), learner mastery, transcript entries, the learner profile and credential verification. 26 capabilities are bound in all.
2. A lesson plan must name the verified actor as its educator. Its `plan_revision` is the revision being written, so an edit that names a revision already taken is refused and the stored plan is unchanged. Plans survive a restart.
3. A transcript entry without a valid `credits` value is refused with INVALID_FIELD. Before this item the slice passed the missing value to the database, which failed with an unclassified error. An accepted entry appears in the learner profile after a restart.
4. Learner mastery returns an empty list and credential verification returns NOT_FOUND when nothing is recorded; neither invents a result.
5. Three capabilities stay unbound because the catalogue contract does not match the slice, and binding them would mean guessing: `issue_credential` requires a caller-supplied `issued_at`, which online writes refuse (item 79); `record_score` names an assessment and attempt but the slice records an evaluation with a maximum score and course; `record_learning_progress` gives a completion percentage but the slice records a mastery score against a lesson. Each needs a new contract version, recorded here as follow-up work.
6. The new test fails on the previous code (4 of 6, and the transcript test also fails with only the slice fix reverted) and passes on the new code. The full suite passes (873 tests). The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 93: Academic terms, safeguarding incidents and transport checkpoints reach real slices

Branch: `feat/governance-and-safeguarding-bindings`, based on `feat/teaching-and-records-bindings`

Acceptance criteria:
1. The production domain platform builds the file-backed institutions and safeguarding slices and binds 4 more capabilities: configuring an academic term, reading the policy in effect, logging a safeguarding incident and recording a transport checkpoint. 30 capabilities are bound in all.
2. A caller-supplied time is refused (CALLER_TIMESTAMP_REFUSED) for academic terms and safeguarding incidents. An incident id cannot be reused for a different record.
3. The policy query reports `found: false` when no policy is in effect; it does not invent one.
4. Six capabilities stay unbound on purpose, and each is refused through the route:
   - `register_membership` and `revoke_membership`: the slice keeps its own membership table, separate from the identity authority that the routes use to verify people. Binding them would let a revocation succeed in one place while access continues in the other. They need to write through to the identity authority first.
   - `publish_policy_revision`: the publisher names the approvers. The slice checks that they are active members with a permitted role, but nothing shows that they approved. Approvals need to be recorded by the approvers themselves before this is exposed on the web.
   - `record_pickup_handoff` and `verify_custody_clearance`: child release is the strictest tier. The catalogue contract centres a pickup code, but the slice rule is that a code never establishes release authority on its own. The contract and slice must be reconciled, with the DSL's review, before release is exposed on the web.
   - `record_trust_attestation` and `verify_trust_posture`: no slice implements them yet.
5. Follow-up recorded: configuring an academic term overwrites the stored term without a revision check. It should name the revision it changes, as lesson plans and fee schedules do.
6. The new test fails on the previous code (3 of 4) and passes on the new code. The full suite passes (877 tests). The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 94: Academic terms name the revision they change, and conflicts answer 409

Branch: `feat/academic-term-revisions`, based on `feat/governance-and-safeguarding-bindings`

Acceptance criteria:
1. Academic terms have a revision. A new term is created at revision 1 with `expected_revision` 0 (the default). Changing a term requires `expected_revision` equal to its current revision, written with a compare-and-set UPDATE ... WHERE revision = ?. Anything else is refused with ACADEMIC_TERM_REVISION_CONFLICT and the stored term is unchanged. Before this item a second write silently replaced the first (follow-up 5 of item 93).
2. Databases created before revisions existed gain the column through an ALTER migration, and their terms are read as revision 1.
3. The `configure_academic_term` route passes `expected_revision` through.
4. Over the web, a domain error whose code ends in `_CONFLICT` (or starts with `CONFLICT_`) answers 409 with its code, so the caller reads the record again rather than retrying. Before this item such errors answered 503, which invites blind retries.
5. The data inventory and the conformance report are regenerated. The conformance report's only changes are test counts.
6. The new test fails on the previous code (4 of 4) and passes on the new code. The full suite passes (881 tests). The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 95: Membership changes reach the identity authority used at sign-in

Branch: `feat/membership-write-through`, based on `feat/academic-term-revisions`

Acceptance criteria:
1. The identity authority stays the source of truth for access: it is what the request-scoped identity resolver reads, and federation provisioning already writes it. The identity and institutions slice keeps roles and history. A new writer (`src/authorization/sqlite-membership-authority-writer.mjs`) applies the slice's membership status to the authority, and the slice calls it inside its own transaction through an optional `membershipAuthority`.
2. ACTIVE makes the authority membership active (adding a tenant membership if missing). SUSPENDED suspends it. ENDED and REVOKED end it and revoke the person's role assignments at that institution, as federation deprovisioning does. INVITED gives no access. Each change advances the tenant authority revision when one exists.
3. A registered member is accepted at sign-in. After revocation or suspension the same request is refused. Reinstatement restores access.
4. Fail closed: if the authority write fails, the slice change rolls back and is refused with MEMBERSHIP_AUTHORITY_WRITE_FAILED. A revocation is never recorded while access continues, and access is never granted without a record.
5. A domain membership record cannot create identities or grant authorization roles. A person unknown to the authority cannot be made a member, and the slice role is not an authorization role grant.
6. A slice built without the writer behaves as before. The membership routes are not bound yet; that is the next item.
7. The new test fails on the previous code (6 of 7) and passes on the new code. The full suite passes (888 tests). The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 96: Membership changes through the running server change who is accepted

Branch: `feat/membership-routes`, based on `feat/membership-write-through`

Acceptance criteria:
1. `createProductionDomainPlatform` takes an optional `membershipAuthorityWriter` and gives it to the institutions slice. `register_membership`, `revoke_membership` and `get_actor_membership` are bound only when it is given. Without it they stay unbound and are refused, because a revocation could not remove access. A malformed writer is refused (MEMBERSHIP_AUTHORITY_INVALID).
2. The person making the change is the verified actor. The payload's `actor_ref` names the member being changed.
3. The server runtime builds the writer on the identity authority's own database and passes it to the domain platform factory.
4. End to end through a running server with OIDC tokens: a person who is not a member of an institution is refused (403). After a registrar registers them through the domain route they are accepted (200), and the membership query shows ACTIVE. After the registrar revokes them, their next request is refused (403). Their membership at another institution is untouched.
5. 33 capabilities are bound when the writer is present.
6. The new tests fail on the previous code (2 of 6 across the two files; the others were already true) and pass on the new code. The full suite passes (891 tests). The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 97: Policy approvals are recorded by the approvers themselves

Branch: `feat/recorded-policy-approvals`, based on `feat/membership-routes`

Acceptance criteria:
1. The identity and institutions slice has `recordPolicyApproval`. An approver, signed in as themselves, records approval of one policy key, revision and set of rules. The rules are identified by a SHA-256 digest of their canonical JSON, so key order does not matter. The approval time is the server's. Recording the same approval again is a replay; approving different rules for the same revision is refused (POLICY_APPROVAL_CONFLICT). Approvals are stored in a new `governance_policy_approvals` table under the catalogue's declared `governance.approvals` namespace.
2. With `requireRecordedPolicyApprovals`, publication counts only recorded approvals that match the policy key, revision and rules digest. A publisher who supplies `quorum_approvals` is refused (POLICY_APPROVALS_MUST_BE_RECORDED). The existing checks still apply to the recorded approvers: the existing minimum of 2, no duplicates, no AI or automated approvers, not the publisher, active members, and permitted roles under the approver policy. No new quorum number is introduced.
3. The production domain platform builds the slice in recorded mode. A slice built without it behaves as before, so existing in-process callers and tests are unchanged.
4. Publication stays unbound on the web. The catalogue declares no `record_policy_approval` command, and adding one is a versioned contract change. Until that change is made, `publish_policy_revision` is not exposed, because approvers would have no route to record their approvals. Follow-up: add `record_policy_approval` to the institution_governance contract, then bind both.
5. The data inventory and the conformance report are regenerated.
6. The new test fails on the previous code (6 of 7) and passes on the new code. The full suite passes (898 tests). The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Item 98: Approvers record approvals through the web, and policies can be published

Branch: `feat/contract-versions`, based on `feat/recorded-policy-approvals`

Acceptance criteria:
1. The catalogue declares `institution_governance.record_policy_approval` 1.0.0 (tenant_id, institution_id, policy_key, revision, rules). This is an additive change; no existing contract changes. The institution-scoped command test now lists commands introduced after the institution_id change; those start at 1.0.0.
2. Recording a policy approval is a protected human decision: extensions cannot perform it.
3. `record_policy_approval` and `publish_policy_revision` are bound with the membership capabilities, because approvers must be members recorded through the slice. Publication runs in recorded mode (item 97).
4. End to end through the domain routes, as three signed-in people: an administrator registers two approvers, each records their own approval, and the administrator publishes. A publisher who names approvers is refused (400, POLICY_APPROVALS_MUST_BE_RECORDED). One approval is not a quorum (400, GOVERNANCE_QUORUM_REQUIRED). A backdated approval is refused, and an approver who tries to approve different rules gets 409 (POLICY_APPROVAL_CONFLICT).
5. Domain errors starting GOVERNANCE_ or POLICY_ now answer 400 instead of 503. Conflict codes are classified before rejection codes, so POLICY_APPROVAL_CONFLICT answers 409.
6. Not done, and why: the catalogue holds one version per capability name, so `issue_credential`, `record_score` and `record_learning_progress` cannot gain a new version next to the old one. A new version would replace the old contract. That is a breaking change for existing callers, including the phase 38.6 conformance tests and the experience orchestrator's navigation. It is left for Samuel to decide.
7. The conformance report is regenerated (OM-D01 now declares 6 commands).
8. The new test fails on the previous code (3 of 3) and passes on the new code. The full suite passes (901 tests). The release gate passes on the clean branch.

Status: closed. Release gate PASS.

## Decisions waiting on Samuel

- CI hardening: whether to switch `.github/workflows/ci.yml` to `npm ci` and add `npm audit signatures` and the release gate. These are not verifiable from this environment (item 46).
- `main`: Samuel's WIP commit `2d03600` already contains items 1 to 17. Items 18 onward are on stacked branches from `main`. Whether to merge them, and whether to split the WIP commit, is Samuel's call.

## Open governance decisions (not decided here)

- Data classification and retention values for each domain, including safeguarding's (not set by the ownership decisions).
- Real partner signing keys for Phase 42 sign-off (request drafted for Samuel to send).
- Named owners and risk ratings for the threats in `docs/security/OMNIED-THREAT-MODEL-001.md` (Stage 10.1). Owner roles and the rating method were decided on 2026-12-16 (item 83); 8 threats fit no approved role.
- AI governance values left open by UEP-ADR-017: risk tiers, evaluation criteria, monitoring and provider due diligence.
- Reliability values left open by UEP-ADR-015: criticality tiers, SLO/RPO/RTO numbers, measurement windows and drill frequency. Decided on 2026-12-16: set from pilot measurements, with safeguarding and child release in the strictest tier.
- Security incident severity classes, categories, notification authorities and pre-approved emergency containment authority (OMNIED-ARCH-SECOPS-001).
- Export delivery channel and expiry (UEP-ADR-016 5.8) and a break-glass policy (longest allowed duration) for each institution.
- Who holds evidence checkpoints outside the data store (the anchoring authority), and how often checkpoints are taken (threat model G-03). Decided on 2026-12-16: an outside party such as the partner institution or a timestamping service, starting daily. The party is not yet chosen.
- An offline classification for each catalogue workflow, proposed and approved by its responsible domain (UEP-OFFLINE-001 section 3). Until then every workflow is treated as online-required. Decided on 2026-12-16: only attendance, safeguarding alerts and child handover are candidates for now.
- Which data subject rights apply in each institution's jurisdiction, and any response deadline policy (UEP-PRIVACY-001 section 11). Decided on 2026-12-16: start with the pilot institution's jurisdiction, confirmed by its data protection officer.
- Each institution's jurisdiction, any residency rules, and the transfer authorities (agreements or other mechanisms) for moving data between jurisdictions (UEP-PRIVACY-001 section 12).
- Which outside processors (AI providers, connector vendors, hosting) are approved, for which data, and how often they are reviewed (Stage 10.3).
- A disclosure-control policy for reported counts (minimum cell size) for each institution (Stage 5.6).
