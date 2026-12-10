# UEP-ADR-019: Authorization Revocation Consistency and Commit-Time Enforcement

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-019 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-21 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record defines the proposed protocol requirements for maintaining authorization validity when permissions, memberships, relationships, delegations, credentials, policies or other authorization dependencies change.

It addresses the interval between authorization evaluation and execution of a protected operation, including the possibility that authority is revoked after a permit is issued but before the protected operation commits.

The objective is to prevent stale authorization decisions from silently authorizing operations while preserving independent authority scopes across tenants, institutions, actors and resources.

This ADR is technology-independent. It does not prescribe a specific database, distributed consensus protocol, message broker, policy engine or cryptographic implementation.

## 2. Context and problem statement

UEP authorization decisions may depend on multiple independently changing facts. Examples include:

- Institutional membership and membership status.
- Permissions and restrictions.
- Person-to-person and person-to-resource relationships.
- Delegations and delegated authority.
- Authentication credentials and device credentials.
- Policy versions and applicable policy configuration.
- Resource ownership and institutional authority.
- Session assurance, device status and risk conditions.

A decision may be valid when evaluated but become stale before its protected operation completes.

A conventional sequence of checking a permit, checking revocation and then writing a protected record does not necessarily eliminate this race. Authorization state can change between the final check and the protected write.

A valid signature establishes that signed content has not been altered under the applicable cryptographic assumptions. It does not establish that the authorization represented by that content remains current.

A policy version alone is insufficient. A membership or delegation can be revoked without changing the policy version.

A single global actor authorization version is also insufficient as a universal solution. It could invalidate unrelated authority, such as a persons independent parent membership at Institution B when their staff membership at Institution A is revoked.

UEP therefore needs explicit semantics for authorization dependencies, revocation state, freshness and protected-operation enforcement.

## 3. Decision status and scope

This ADR is proposed and is **not approved**.

Its proposed requirements become binding only after approval by the designated UEP governance authority through the established governance process.

This ADR defines proposed requirements for:

- Authorization dependency identification.
- Authority-scoped revision and revocation evidence.
- Decision evidence binding.
- Commit-time authorization enforcement.
- Consistency boundaries and bounded propagation.
- Offline authorization and reconnection.
- Failure behavior and conformance.

It does not replace UEP-ADR-005 authorization evaluation and decision evidence, UEP-ADR-007 offline authorization grants, UEP-ADR-008 cryptographic key and device credential lifecycle, or the UEP identity and tenancy contracts.

It does not establish that any current reference implementation provides production-grade distributed consistency.

## 4. Proposed decision

UEP MUST define authorization validity as dependent on the applicable authorization state and freshness requirements at the time a protected operation is enforced.

A permit MUST NOT be treated as an unconditional or indefinitely reusable grant.

Implementations MUST identify the authorization dependencies that actually influenced a decision and MUST establish how those dependencies are checked against authoritative state before a protected operation is committed.

Where the protected operation and relevant authorization state are controlled by the same transactional authority, implementations MUST validate the applicable authorization revisions and commit the protected operation within the same atomic transaction.

Where authorization state and the protected operation cannot share an atomic transaction, implementations MUST declare and enforce an explicit consistency model, including its maximum permitted staleness, revocation propagation behavior, failure handling and any lease or reservation semantics.

Implementations MUST NOT claim immediate or atomic revocation enforcement when their architecture cannot establish it.

## 5. Normative requirements

### 5.1 Authorization dependency identification

A permit decision MUST identify the authorization dependencies that materially influenced its outcome.

Dependencies MAY include membership, permission, relationship, delegation, restriction, policy, credential, device, resource ownership and other trusted authorization facts.

Implementations MUST distinguish evidence that was merely available to the policy evaluator from evidence that actually influenced the decision.

A decision MUST NOT automatically claim that every fact returned by an information provider influenced its outcome.

The decision evidence or an integrity-protected reference to it MUST identify the applicable dependency evidence sufficiently to support subsequent enforcement and audit.

### 5.2 Authority-scoped revision semantics

Implementations MUST define revision or equivalent change-detection semantics for authorization authorities whose changes can invalidate previously issued decisions.

A revision MUST be attributable to an authoritative source and MUST be associated with the authority scope it represents.

Where monotonic revisions are used, the authority MUST define their ordering, uniqueness, persistence and recovery behavior.

Revision identifiers MUST NOT be accepted merely because an untrusted caller supplied them.

A policy version MUST NOT be treated as a universal substitute for membership, relationship, delegation, permission, credential or resource-state revisions.

Revision verification MUST address rollback, substitution, unauthorized advancement and stale or restored replicas. A revision value MUST NOT, by itself, establish authenticity or freshness. Implementations MUST verify revision provenance, authority scope, ordering and currentness against the authoritative revision contract and declared consistency model. Recovery from backup or replica MUST NOT silently restore an older revision or previously revoked authority.

A single global actor revision MUST NOT be assumed to represent all independent authority scopes.

### 5.3 Scope isolation

Authorization revisions and revocation effects MUST be scoped to the authority they govern.

Implementations MUST preserve independent institutional and tenant authority.

Revoking a person's membership or delegation at one institution MUST NOT silently revoke unrelated authority at another institution.

A revision change MUST invalidate only decisions whose applicable dependency scope includes the changed authority, subject to the declared consistency and risk requirements.

Tenant, institution, resource-owner, actor and delegation boundaries MUST remain explicit.

### 5.4 Decision evidence binding

Where a decision depends on versioned authorization state, its protected evidence MUST bind the relevant dependency identities and revisions, or an integrity-protected reference to an immutable dependency snapshot.

The binding MUST be covered by the applicable decision authenticity mechanism.

A reference to a mutable external record MUST NOT be treated as an immutable historical snapshot.

Decision evidence MUST retain sufficient provenance to establish which authorization state was evaluated, when it was evaluated and which authority supplied that state.

A verifier MUST NOT infer that an evidence reference represents current authorization merely because the reference exists or its signature is valid.

### 5.5 Commit-time enforcement

Protected operations MUST validate the applicable authorization dependencies at the enforcement boundary.

Commit-time enforcement MUST also confirm that the operation remains bound to the actor, action, resource, purpose and scope evaluated by the decision. Mandatory decision obligations MUST remain enforceable at the enforcement boundary. An obligation that is unavailable, has failed or cannot be enforced MUST prevent commitment. A Step-up required outcome MUST trigger the required additional assurance and authorization re-evaluation or revalidation; it MUST NOT be treated as a Permit. A previously issued Permit MUST NOT bypass these checks.

Where the relevant authorization state and protected resource share a transactional authority, the implementation MUST validate the expected dependency revisions and the protected resource state within the same atomic transaction as the protected write.

If any required revision, resource ownership condition or authorization dependency has changed, the operation MUST NOT commit under the stale decision.

The implementation MUST prevent a time-of-check/time-of-use gap from being presented as atomic commit-time enforcement.

Where an operation is protected by a lease, reservation or equivalent mechanism, the mechanism MUST define issuance authority, scope, validity, expiry, revocation behavior, replay protection and the conditions under which the protected operation may commit.

A second ordinary revocation check MUST NOT be described as eliminating the race if authorization state can still change between that check and commit.

### 5.6 Distributed authorization authorities

Where authorization dependencies are maintained by separate authorities or services, implementations MUST define the consistency boundary between those authorities and the protected resource.

The consistency model MUST specify:

1. Which authority is authoritative for each dependency.
2. How revisions or revocation changes are published and consumed.
3. How propagation delay is measured.
4. The maximum permitted staleness for each applicable risk class.
5. How missed, delayed, duplicated or out-of-order updates are detected.
6. What happens when the authority is unavailable.
7. Whether a lease, reservation, fencing token or other bounded mechanism is used.
8. How recovery and reconciliation establish current authority.

A consumer MUST NOT treat receipt of a notification as proof that all relevant authorization state has been updated.

Where the required freshness guarantee cannot be established, sensitive operations MUST fail closed or require an explicitly governed alternative assurance mechanism.

### 5.7 Revocation semantics

Implementations MUST define how revocation affects outstanding decisions, cached permits, sessions, delegations, credentials, devices and offline grants.

Revocation MUST have an identifiable effective time or authoritative ordering point under the applicable authority contract.

Historical decisions MUST remain distinguishable from current authorization state. A later revocation MUST NOT silently rewrite historical evidence or imply that an earlier decision was never issued.

A decision that was valid at evaluation time MUST NOT automatically remain executable after its applicable authority has been revoked.

Implementations MUST define how revocation affects operations already in progress and operations whose effects have already committed.

### 5.8 Offline authorization

Offline authorization MUST declare its applicable revocation and freshness model.

Implementations MUST distinguish authorization evidence relating to event time, authorization evaluation during receipt or reconciliation, and authorization at commit time. Event-time evidence MUST preserve the authorization grant, dependency state and time evidence available when the action occurred; it MUST NOT assert validity beyond what that evidence establishes. Receipt or reconciliation MUST determine whether the receiving authority may accept the event under applicable ownership, policy, integrity and revocation requirements. Commit-time authorization MUST govern any new protected operation. Later revocation MUST NOT silently rewrite historical event-time evidence. An offline event MAY remain evidence of an action captured at event time while its institutional acceptance remains pending, rejected or quarantined until reconciliation.

An offline grant MUST be bounded by its authorized actor, device where applicable, tenant, institution, resource scope, permitted actions, purpose, policy context, issuance time, expiry and applicable revocation constraints.

Implementations MUST define which operations may proceed using cached or offline authority and which require fresh online verification.

Reconnection MUST trigger reconciliation against applicable authoritative authorization and revocation state.

An offline operation MUST NOT be represented as currently authorized merely because it was captured while disconnected.

If current authority cannot be established, the operation MUST retain an explicit pending, rejected or quarantined status as appropriate to its lifecycle. Reconciliation MUST NOT silently convert uncertain evidence into accepted institutional truth.

### 5.9 Failure behavior

Unknown, unavailable, stale, conflicting, incomplete or unverifiable authorization state MUST NOT be interpreted as permission.

Implementations MUST distinguish at least:

- Authorization denied.
- Required authorization evidence unavailable.
- Authorization dependency changed.
- Decision expired.
- Revocation detected.
- Commit-time consistency could not be established.
- Authorization authority unavailable.
- Operation outcome uncertain and requiring reconciliation.

A failure after an operation has been submitted MUST NOT be reported as a definite rollback unless the implementation can establish that the protected operation did not commit.

Retries MUST preserve idempotency and MUST NOT bypass authorization reevaluation.

### 5.10 Audit and provenance

Implementations MUST retain sufficient evidence to reconstruct:

- The decision and its outcome.
- The authorization dependencies used.
- The authoritative sources and revisions evaluated.
- The decision evaluation time and validity interval.
- The enforcement time and applicable consistency result.
- Any revocation or revision mismatch.
- The protected operation outcome.
- Any retry, reconciliation or compensating action.

Audit evidence MUST distinguish decision issuance, enforcement, commit, revocation observation and final operation outcome.

Audit records MUST remain subject to applicable privacy, retention and access controls.

### 5.11 Caching and reuse

Cached permits MUST have explicit scope, validity, freshness and invalidation rules.

Cache keys MUST include all decision dimensions necessary to prevent cross-actor, cross-tenant, cross-institution, cross-resource, cross-purpose or cross-action reuse.

Implementations MUST define invalidation or revalidation behavior for changes to every authorization dependency that can affect the cached decision.

High-risk operations MUST NOT rely on stale cached authorization where the applicable risk profile requires fresh verification.

### 5.12 No implicit trust elevation

A valid decision signature, trusted device identity, authenticated session, successful API response, cached permit or notification MUST NOT independently establish current authority.

Authentication, authorization evaluation, revocation verification, commit-time enforcement and successful operation completion MUST remain distinguishable.

Administrative or infrastructure privileges MUST NOT silently bypass the applicable authorization and audit requirements.

## 6. Authority, ownership and security boundary

Authorization state MUST be obtained from the authority responsible for the dependency being evaluated.

The authority that issues a membership revision MUST be distinguishable from a service that caches or consumes that revision.

The authority that controls a resource MUST remain distinguishable from a hosting provider, processor, integration service or participating institution.

A service MUST NOT create, advance or reset an authorization revision outside its delegated authority.

A revision comparison MUST establish that the compared values refer to the same authority scope and revision contract.

No tenant identifier, institution identifier, membership reference, revision, role, relationship, delegation, credential, device identity, signature or client assertion independently establishes authorization.

All protected operations MUST preserve the UEP Constitution and applicable ownership, tenancy, safeguarding and privacy boundaries.

## 7. Lifecycle and consistency behavior

Implementations MUST define lifecycle behavior for authorization dependencies and their revisions, including creation, activation, modification, suspension, revocation, expiry, restoration and archival where applicable.

Revision changes MUST be observable and auditable.

Implementations MUST prevent rollback or reuse of older authorization state from silently restoring revoked authority.

Where an authority is restored or a new grant is issued after revocation, the implementation MUST distinguish the new authority from the revoked grant.

The system MUST distinguish:

- Decision evaluated.
- Decision issued.
- Decision verified.
- Authorization dependencies checked.
- Protected operation submitted.
- Protected operation committed.
- Revocation issued.
- Revocation observed by enforcement.
- Operation reconciled.

These are distinct events and MUST NOT be collapsed into a single success state.

## 8. Interoperability and compatibility

Implementations MUST expose the contract identity and version applicable to authorization dependency and revision semantics.

Independent implementations MUST be able to interpret dependency scope, revision identity, decision binding, freshness and enforcement outcomes without depending on a particular vendor implementation.

Unknown security-critical revision or consistency semantics MUST fail safely.

Vendor-specific extensions MAY implement stronger consistency mechanisms but MUST NOT redefine shared authority scopes or weaken mandatory revocation behavior.

A reference implementation MUST clearly identify provisional fields and behavior that have not been approved through UEP governance.

## 9. Privacy and data protection

Authorization dependency evidence MUST be minimized to the information necessary for verification, enforcement, audit and conformance.

Implementations SHOULD use stable references rather than copying unnecessary personal or sensitive information into decision evidence.

Revision identifiers and evidence references MUST NOT expose secrets or grant access to protected records.

Historical authorization evidence MUST follow applicable retention, deletion, anonymization and legal-hold requirements.

## 10. Verification and conformance

Conformance MUST test observable security and consistency behavior, not merely schema validity or successful authorization responses.

A conforming implementation MUST demonstrate the following scenarios:

1. A membership is revoked after a permit is issued but before a protected operation commits; the stale permit cannot authorize the operation under the declared consistency guarantee.
2. A child-specific delegation is revoked while an unrelated institutional membership remains active; only the applicable authority is invalidated.
3. A person loses staff membership at Institution A but retains an independent parent membership at Institution B; revocation does not silently remove unrelated Institution B authority.
4. A permission changes without a policy version change; the applicable dependency revision detects the change.
5. A resource ownership change occurs after decision evaluation; the previous decision cannot silently authorize an operation against the changed ownership state.
6. A distributed revocation update is delayed or unavailable; the enforcement point follows the declared freshness and failure policy.
7. A protected write and authorization revision share a transactional authority; a concurrent revocation and write cannot both succeed in an order that violates the declared atomicity guarantee.
8. An implementation uses a remote authorization authority; its measured propagation delay, maximum staleness and failure behavior match its declared consistency model.
9. An offline grant is used after its applicable revocation or freshness boundary; reconciliation does not silently accept the operation as currently authorized.
10. A validly signed but expired, revoked or scope-mismatched decision is rejected at enforcement.
11. A retry occurs after an uncertain operation outcome; idempotency and authorization checks prevent duplicate or unauthorized effects.
12. Historical decision evidence remains auditable after a later revocation without being misrepresented as current permission.
13. An offline action is captured while an applicable grant is valid but received after revocation; the implementation preserves event-time evidence and independently evaluates acceptance during reconciliation.
14. A decision contains a mandatory obligation or requires Step-up; the operation cannot commit when the obligation cannot be enforced or the required additional assurance and authorization re-evaluation have not succeeded.
15. An authority revision is rolled back, substituted, advanced without authorization or presented by a stale or restored replica; the implementation does not treat the revision as current without satisfying the declared authenticity and consistency requirements, and does not restore revoked authority.

Conformance evidence MUST include race-condition tests, revision-change tests, failure-injection tests, independent authority-scope tests and reconciliation tests where applicable.

## 11. Alternatives considered

### 11.1 Rely only on short-lived permits

Rejected as a universal solution. Short validity intervals reduce exposure but do not eliminate a revocation race within the validity interval.

### 11.2 Perform a second revocation check immediately before writing

Rejected as a complete solution. Authorization state can still change after the second check and before the protected commit.

### 11.3 Use one global actor authorization epoch

Rejected as a universal solution. A global revision can invalidate unrelated authority and fails to represent independently governed membership, delegation, resource and policy scopes with sufficient precision.

### 11.4 Treat policy version as revocation version

Rejected. Policy configuration may remain unchanged while an individual membership, permission, relationship or delegation is revoked.

### 11.5 Require a distributed transaction across every authorization authority

Not selected as a universal requirement. A global distributed transaction would impose substantial availability, coupling and operational costs. Implementations must instead declare and enforce a suitable consistency model for each protected operation and dependency boundary.

### 11.6 Leave commit-time behavior implementation-defined

Rejected. Unspecified enforcement behavior would permit incompatible interpretations of revocation, freshness and protected-operation authority across independent implementations.

## 12. Consequences

### Positive consequences

- Revocation semantics become testable at the protected-operation boundary.
- Authorization evidence can identify the state on which a decision depended.
- Independent institutional authority scopes are preserved.
- Implementations must distinguish policy version from other authorization revisions.
- Distributed consistency limitations become explicit rather than hidden.
- Audit and conformance can establish whether a protected operation relied on stale authority.

### Costs and trade-offs

- Implementations must maintain additional revision and dependency metadata.
- Authorization authorities must expose trustworthy change and revocation information.
- Transactional enforcement may require changes to persistence architecture.
- Distributed systems must define and measure propagation and freshness boundaries.
- Stronger consistency may reduce availability when authoritative state cannot be reached.
- Offline operation requires explicit risk profiles and reconciliation behavior.

## 13. Open questions requiring governance

1. Define the canonical authorization dependency categories and their authority scopes.
2. Determine whether UEP should define a common revision representation or permit multiple interoperable revision mechanisms.
3. Define minimum issuer, authenticity, ordering and rollback-resistance requirements for authorization revisions.
4. Define how decision evidence binds dependency snapshots without unnecessarily exposing personal information.
5. Define risk profiles and maximum permitted staleness for different operation classes.
6. Define minimum consistency guarantees for local transactional enforcement.
7. Define acceptable lease, reservation or fencing mechanisms when authorization state is maintained remotely.
8. Define the required behavior for revocation during an already executing or partially completed operation.
9. Define offline grant reconciliation and the relationship to UEP-ADR-007.
10. Define conformance evidence for distributed revocation propagation and commit-time race conditions.
11. Determine whether any dependency categories require stronger universal guarantees than others.

These questions MUST be resolved through the applicable governance and profile-maintenance process. Implementations MUST NOT represent an unapproved value or mechanism as a UEP-mandated universal requirement.

## 14. Dependencies and related decisions

UEP Constitution; UEP-ADR-002 Tenant and Institutional Ownership Semantics; UEP-ADR-005 Authorization Policy Evaluation and Decision Evidence; UEP-ADR-006; UEP-ADR-007 Offline Authorization Grant Format and Freshness; UEP-ADR-008 Cryptographic Key and Device Credential Lifecycle; UEP-ADR-009; UEP-ADR-010 Cross-Institution Data Exchange Authority; UEP-ADR-013; UEP-ADR-016; UEP-ADR-018 Production Deployment Topology, Trust Boundaries and Operational Separation; UEP Identity and Tenancy; UEP Authorization and Policy; UEP Event and Audit Architecture; UEP Offline and Synchronization Architecture; UEP Privacy and Data Protection Architecture; UEP Safeguarding Architecture; UEP Threat Model and Security Risk Register.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation that the decision is consistent with the UEP Constitution, security and privacy impact review, interoperability review, resolution or explicit acceptance of open questions, and publication of the approved version.

Any material change to authorization dependency scope, revision semantics, revocation behavior, consistency guarantees, enforcement requirements or conformance behavior MUST be versioned and reviewed.

Editorial changes that do not alter meaning MAY follow the established editorial process.

## 16. Final architectural rule

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-019 unless it can demonstrate the normative requirements and verification scenarios defined by the approved version of this ADR.

Until approval, this document remains a proposal for architecture review. A reference implementation or experimental revision mechanism MUST NOT be represented as a formally approved UEP authorization guarantee.


---

## Appendix A (Non-Normative): Reference Implementation Evidence Snapshot (`2f77a08`)

> **Governance notice:** This appendix records observable implementation evidence in the single-node SQLite reference codebase at commit `2f77a08`. Per Sections 3, 15, and 16, **UEP-ADR-019 remains `Proposed for architecture review` (`Decision status: Open`)**, and **UECGC-001** remains `Draft / Proposed` until formal governance review and approval.

### A.1 Normative Requirements & Conformance Scenario Coverage

| ADR-019 Requirement / Scenario | Primary Code & Schema Evidence | Verification & Test Evidence | Classification |
|---|---|---|---|
| **§5.1 / §5.4 Dependency & Evidence Binding** (`v0.4.0` / `v0.5.0` evidence, immutable decision/evidence tables) | `src/authorization/` (decision/evidence validation, PIP/PDP), `src/persistence/migrations.mjs` (`authorization_decisions`, `authorization_decision_evidence_refs` `no_update`/`no_delete` triggers) | `tests/authorization/` (v0.1.0–v0.5.0 evidence, PIP/PDP/PEP), `tests/persistence/authorization-schema.test.mjs`, `tests/authorization/authority-revision-adversarial.test.mjs` | **Implemented & evidenced** (single-node) |
| **§5.2 / §5.3 Authority-Scoped Monotonic Revisions & Scope Isolation** (`tenant_authority_revisions`, v6/v12/v13/v16 triggers) | `src/persistence/migrations.mjs` (`tenant_authority_revisions`, v6 actor/institution/platform/service triggers, v12 role/assignment/permission/relationship/restriction/delegation/policy triggers, v13 policy-set triggers, v16 signing-key triggers) | `tests/persistence/identity-authority-schema.test.mjs`, `tests/persistence/authorization-schema.test.mjs`, `tests/authorization/authority-revision-adversarial.test.mjs` | **Implemented & evidenced** (tenant-scoped; §13 Q1–Q2 open) |
| **§5.5 Commit-Time Enforcement** (atomic `BEGIN IMMEDIATE` fencing on submissions, dispositions, and signing-key lifecycle) | `src/events/sqlite-event-ledger-repository.mjs` (`appendFencedSubmission`, `appendDispositionTransition`), `src/persistence/sqlite-key-lifecycle.mjs`, `src/security/signing-key-lifecycle-service.mjs`, `src/authorization/trusted-context.mjs` | `tests/events/sqlite-event-ledger-repository.test.mjs`, `tests/security/key-lifecycle-adversarial.test.mjs`, `tests/authorization/authority-revision-adversarial.test.mjs` | **Implemented & evidenced** (shared SQLite boundary) |
| **§5.6 Distributed Authorization Authorities** (propagation delay, staleness budgets, distributed leases/fencing) | Declared architectural contract in §5.6 | Distributed replica/broker propagation and distributed lease/fencing harness not implemented in single-node reference | **Not implemented** |
| **§5.7 / §5.10 Revocation Semantics & Audit Provenance** (post-revocation auditability, append-only key & decision events) | `src/persistence/migrations.mjs` (`authority_signing_key_events`, `authorization_decisions`, `authorization_decision_evidence_refs`), `src/persistence/sqlite-backup.mjs` | `tests/authorization/authority-revision-adversarial.test.mjs`, `tests/security/cryptographic-trust-lifecycle.test.mjs`, `tests/persistence/sqlite-backup.test.mjs` | **Implemented & evidenced** |
| **§5.8 Offline Authorization & Reconciliation** (event-time vs. reconciliation vs. commit-time acceptance, UEP-ADR-007) | Provisional `PENDING` / `QUARANTINED` submission lifecycle in `src/events/` | Bounded offline grant format, expiry-boundary sync, and post-revocation reconciliation harness not yet implemented | **Partially implemented** |
| **§5.9 / §5.12 Failure Behavior & No Implicit Trust Elevation** (fail-closed `INDETERMINATE`, strict provenance, no caller revision trust) | `src/authorization/trusted-context.mjs`, `src/security/`, `src/runtime/` | `tests/authorization/trusted-context.test.mjs`, `tests/authorization/authority-revision-adversarial.test.mjs`, `tests/security/runtime-hardening.test.mjs` | **Implemented & evidenced** |
| **§5.11 Caching & Reuse** (cache key dimensions, dependency invalidation, risk-class TTLs) | JWKS key caching in OIDC authenticator (`src/security/`) | General authorization permit/revision cache invalidation layer not implemented | **Not implemented** |
| **§10 Conformance Scenarios (1–15)** | Scenarios 1–5, 7, 10–12, 14–15 covered by unit, integration, and adversarial suites | Scenarios 6, 8, 9, 13 (distributed revocation delay, remote authority staleness, offline grant expiry/reconciliation) remain open | **Partially implemented** (11/15 local scenarios evidenced; 4/15 distributed/offline open) |
| **§13 / §15 / §16 Governance & Status Control** | Document control (`Proposed for architecture review` / `Open`) | Formal governance authority unassigned; §13 questions 1–11 open | **Unresolved** (remains `Proposed / Open`) |
