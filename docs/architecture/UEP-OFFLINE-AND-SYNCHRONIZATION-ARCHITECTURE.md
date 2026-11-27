# UEP Offline and Synchronization Architecture

**Document ID:** UEP-OFFLINE-001
**Version:** 0.2.0
**Status:** Proposed for Architecture Review
**Scope:** Offline-capable UEP implementations, institutional edge runtimes and distributed replicas
**Supersedes:** Version 0.1.0

## 1. Purpose

This specification defines the protocol-level requirements for safe operation when connectivity is absent, intermittent, delayed, duplicated or inconsistent.

Offline capability MUST preserve authorization boundaries, institutional ownership, event identity, provenance, privacy, safeguarding and educational integrity.

This document establishes cross-domain requirements. It does not replace the UEP Constitution, identity and tenancy contracts, authorization and policy contracts, event and audit contracts, privacy requirements, safeguarding requirements or applicable approved ADRs.

The requirements in this document are proposed for architecture review. They MUST NOT be represented as formally approved UEP guarantees until the applicable governance process approves them.

## 2. Architectural principles

1. Offline-first means essential workflows are designed for disconnection; it does not mean every operation is permitted offline.
2. Local persistence is not institutional acceptance.
3. A queued command is not proof of execution.
4. Device identity is not human identity, device integrity or authorization.
5. A valid signature proves possession or use of a signing key; it does not independently establish actor identity, authority or truth.
6. Cached policy and membership data are bounded evidence, not permanent authority.
7. Event occurrence time, source recording time and receiving time MUST remain distinct.
8. Synchronization MUST preserve event identity, provenance and authorization evidence.
9. Repeated delivery MUST NOT repeat material business effects.
10. Conflicts MUST remain visible and recoverable; silent overwriting of authoritative evidence is prohibited unless an explicitly approved domain contract permits a narrowly defined operation.
11. Data replication MUST remain subject to purpose limitation, ownership, access, retention and disposition requirements.
12. Offline failure MUST NOT silently weaken safeguarding or other mandatory safety controls.

## 3. Offline capability classification

Every workflow MUST have an explicit offline capability classification approved by its responsible domain.

### 3.1 Offline-safe

A workflow MAY be completed locally when its domain contract explicitly permits local capture or execution and the action does not require unavailable authority.

The implementation MUST preserve evidence and identify whether institutional acceptance remains pending.

### 3.2 Offline-conditional

A workflow MAY proceed only when a valid, verifiable and sufficiently fresh offline authorization grant covers the actor or service, device, tenant, institution, resource, action and purpose.

The workflow MUST enforce the grant's expiry, revocation model, clock uncertainty limits and risk restrictions.

### 3.3 Online-required

A workflow MUST NOT proceed without current authorization or an authoritative service response when its risk, irreversibility or authority requirements cannot be satisfied offline.

Connectivity loss MUST NOT convert an online-required action into an offline-permitted action.

### 3.4 Emergency-governed

An emergency workflow MAY operate under a separately approved emergency procedure with explicit scope, justification, accountable authority, evidence capture, escalation and retrospective review.

An emergency designation MUST NOT become a general-purpose authorization bypass.

### 3.5 Classification evidence

Each workflow classification MUST identify:

- Responsible domain and record-owning institution.
- Permitted local actions and prohibited actions.
- Required grant and policy evidence.
- Maximum tolerated freshness and clock uncertainty, where approved.
- Data permitted to be cached or replicated.
- Failure, expiry, revocation and recovery behavior.
- Reconciliation and acceptance authority.
- Safeguarding and escalation requirements.
- Retention and disposition requirements.

Unresolved critical authorization or safety requirements MUST prevent production enablement of the affected workflow.

## 4. Local runtime and authority boundaries

A local runtime MUST operate only within an explicitly approved deployment profile and workload scope.

The runtime MUST:

1. Identify its deployment profile, software and contract versions.
2. Enforce approved workflow, institution, device class and data-category boundaries.
3. Protect local credentials, signing keys, cached records and queued events.
4. Separate users and authorization contexts on shared devices.
5. Apply least privilege and tenant and institutional isolation.
6. Enforce cache purpose, access, expiry, retention and disposition rules.
7. Support device credential revocation and controlled decommissioning.
8. Preserve required audit and provenance evidence.
9. Report health, policy freshness and synchronization status.
10. Prevent untrusted or partial runtime, policy and configuration updates from activating.

Local storage, hosting, processing or technical custody MUST NOT transfer record ownership or institutional authority.

A device MUST NOT independently establish tenant, institution, actor or record ownership based solely on client-supplied identifiers or cached claims.

A trusted authorization boundary MUST resolve applicable authority and policy. A local runtime MUST NOT claim authority beyond its explicitly delegated scope.

## 5. Offline authorization grants

Offline authorization MUST follow the applicable UEP authorization contract and UEP-ADR-007, subject to its approval status.

### 5.1 Grant issuer

A grant MUST originate from an authorized policy authority or an explicitly delegated issuer whose authority and credential can be verified.

Possession of a grant, device or signing key MUST NOT independently authorize a human operator.

### 5.2 Required grant scope

A grant MUST identify, as applicable:

- Grant identifier.
- Issuer and verifiable issuer authority.
- Subject or service principal.
- Approved device or device class.
- Tenant and institution.
- Resource or resource scope.
- Permitted actions.
- Declared purpose.
- Issue time and finite expiry.
- Applicable policy version.
- Required revocation and freshness evidence.
- Relevant profile and contract version.

A grant MUST be limited to the minimum scope necessary for its declared workflow.

Wildcard tenant, institution, learner or action scope MUST NOT be assumed permissible.

### 5.3 Bounded validity

Every grant MUST have finite validity.

Grant lifetime and renewal MUST be controlled by approved risk profiles. Renewal MUST NOT become indefinite continuation of stale authority without policy re-evaluation.

This architecture does not invent universal grant lifetimes, clock tolerances or risk thresholds. Those values remain subject to the applicable governance and threat-analysis process.

### 5.4 Device binding

Where required by the applicable profile, a grant MUST be cryptographically bound to an approved device credential.

Device binding does not establish device integrity, human identity or human authorization.

### 5.5 Policy freshness

The runtime MUST retain evidence of the policy version and freshness state used for an offline decision.

An expired, unverifiable or unsupported policy snapshot MUST trigger the declared safe behavior.

A cached role, relationship, prior login or previously successful request MUST NOT substitute for a valid grant.

### 5.6 Clock uncertainty

A device clock MUST NOT be treated as inherently trustworthy.

Implementations MUST preserve relevant time evidence and represent material clock uncertainty. When the applicable profile cannot establish that an action falls within the grant validity window, the action MUST NOT be silently treated as authorized.

### 5.7 Risk restrictions

Sensitive safeguarding actions, identity changes, financial settlement and irreversible institutional decisions MUST remain online-required unless a specifically approved high-assurance offline procedure permits the exact action.

Absence of connectivity MUST NOT lower the authorization standard.

## 6. Offline event creation and evidence

Offline actions MUST preserve enough evidence for independent validation and later reconciliation.

Where applicable, each event MUST include:

- Immutable unique event identifier.
- Event contract identity and version.
- Source device and device sequence.
- Actor or service identity evidence.
- Server-resolved or previously issued tenant and institutional context.
- Record-owning institution identifier.
- Resource and domain context.
- occurred_at and recorded_at.
- Clock uncertainty or time-quality evidence.
- causation_id and correlation_id where applicable.
- Grant identifier and authorization evidence.
- Policy version and relevant freshness evidence.
- Payload integrity evidence.
- Domain-specific version or causal evidence.
- Lifecycle and source provenance metadata.

The exact canonical event representation and integrity inputs MUST follow the applicable event contract.

An event MUST NOT be rewritten to conceal its original actor, occurrence, device, authorization context or provenance.

Missing, incomplete or unverifiable evidence MUST remain explicitly identifiable. Implementations MUST NOT fabricate evidence to make an event appear valid.

## 7. Time and ordering semantics

Implementations MUST distinguish:

- `occurred_at`: asserted time the business action occurred.
- `recorded_at`: time the source recorded the event.
- `received_at`: time the receiving system obtained the event.

These timestamps MUST NOT be silently substituted for one another.

Device sequence, domain version, causal references and wall-clock timestamps have different meanings and MUST remain distinguishable.

Arrival order MUST NOT be treated as occurrence order.

Each domain MUST define its required ordering scope, such as per learner record, aggregate, device stream or workflow.

Where clock uncertainty or missing sequence evidence prevents reliable ordering, the receiver MUST apply the domain's declared pending, rejection, quarantine or adjudication behavior.

UEP MUST NOT imply a universal total order across unrelated events.

## 8. Synchronization and reconciliation lifecycle

Synchronization MUST distinguish transport progress from institutional acceptance.

The following states MUST remain distinguishable:

1. **Locally recorded:** evidence has been persisted by the source runtime.
2. **Queued:** evidence awaits transmission.
3. **Transmitted:** the source has attempted delivery.
4. **Received:** the receiving endpoint has obtained the submission.
5. **Pending reconciliation:** the receiving authority is evaluating the evidence.
6. **Accepted:** the authorized domain has accepted the resulting institutional effect.
7. **Rejected:** the submission was not accepted.
8. **Quarantined:** the evidence is preserved but excluded from ordinary authoritative processing pending investigation or resolution.
9. **Superseded:** a later authorized correction or resolution has replaced the active interpretation without erasing the historical evidence.

A transport acknowledgement MUST NOT be represented as institutional acceptance.

The receiving authority MUST validate, as applicable:

- Source and actor identity evidence.
- Grant issuer and grant validity.
- Event-time authorization and scope.
- Relevant revocation and freshness evidence.
- Record ownership and institutional authority.
- Tenant and institutional isolation.
- Event identity and canonical content.
- Integrity and provenance.
- Schema and contract compatibility.
- Ordering and causal requirements.
- Idempotency and replay controls.
- Applicable current acceptance constraints.
- Privacy, retention and safeguarding obligations.

The receiving authority MUST be the authority designated by the relevant domain and ownership contract. A transport provider, intermediary, hosting operator or participating institution MUST NOT silently assume acceptance authority.

An event that fails validation MUST NOT be silently promoted to institutional truth.

## 9. Idempotency, duplicate delivery and replay

Synchronization MUST follow the event identity and replay semantics defined by UEP-ADR-006, subject to its approval status.

### 9.1 Event identity

Every event MUST retain its original immutable event identifier across retries, transport, recovery and replay.

A retry MUST NOT create a new business occurrence merely because delivery was uncertain.

### 9.2 Duplicate comparison

The receiver MUST compare repeated event identifiers using the applicable canonical representation.

The same event identifier with equivalent canonical content MUST be treated as a duplicate.

The same event identifier with different canonical content MUST be treated as an integrity conflict, preserved as evidence, audited and rejected or quarantined.

### 9.3 Duplicate effects

Idempotency MUST be enforced at the authoritative domain boundary.

Repeated delivery MUST NOT repeat material effects such as grading, attendance determination, payment, enrollment, consent or safeguarding handover.

### 9.4 Replay

Replay MUST preserve original event identity, provenance, source timestamps and authorization evidence.

Replay MUST NOT bypass current validation, domain acceptance rules, authorization requirements or replay controls.

Production replay MUST follow an explicitly authorized operational procedure. Approval, authorization, rate limits and operator accountability remain subject to the applicable governance decision.

### 9.5 Uncertain outcomes

When a sender cannot determine whether an operation was accepted, it MUST preserve the uncertain state and reconcile against the authoritative receiver before attempting an action that could repeat a business effect.

## 10. Conflict resolution

Conflict handling MUST be owned by the domain responsible for the authoritative record.

Implementations MUST preserve competing evidence and its provenance.

Permitted resolution approaches MAY include:

- Explicit human adjudication.
- Field-level merge under a domain-approved rule.
- Version-based rejection.
- Append-only competing claims.
- Authorized correction or compensating events.

Last-write-wins MUST NOT be used for grades, attendance determinations, safeguarding responsibility, consent, payments, identity, authorization or other high-impact authoritative records unless an explicit approved domain contract establishes a narrowly bounded safe rule.

Conflict resolution MUST record the responsible authority, decision, evidence, rationale and resulting lifecycle transition.

A conflict MUST NOT be silently erased by synchronization, retry, migration or recovery.

## 11. Revocation and changing authority

Offline authorization MUST follow the applicable revocation and freshness contract, including UEP-ADR-007 and UEP-ADR-019 where applicable.

Implementations MUST distinguish:

- Authority and grant state at the asserted event time.
- Relevant dependency and policy state at that time.
- Time and evidence of revocation.
- Time the receiving authority learned of the revocation.
- Reconciliation and acceptance time.
- Authorization required for any new protected operation at commit time.

A later revocation MUST NOT silently rewrite historical event-time evidence.

A historically valid offline event MAY remain evidence of an action performed under a previously valid grant while still remaining pending, rejected or quarantined under the receiving authority's reconciliation rules.

A new protected operation or institutional commit MUST satisfy applicable current authorization and commit-time enforcement requirements.

A previously evaluated Permit MUST NOT bypass a mandatory obligation, required Step-up or changed authorization dependency.

Authority revisions MUST remain scoped to the relevant institution, membership, delegation, credential, policy or other actual authorization dependency. Revocation in one authority scope MUST NOT silently invalidate unrelated memberships or relationships.

When revocation freshness cannot be established, the implementation MUST apply the declared risk-based failure behavior. It MUST NOT silently assume that stale authority remains valid.

## 12. Safeguarding and supervised activity

Offline operation MUST preserve UEP Safeguarding requirements.

A classroom or supervised activity room without its required dedicated trusted Classroom Safeguarding Terminal MUST NOT begin ordinary supervised activity.

A generic staff phone or an unrelated device MUST NOT be treated as a substitute for mandatory room coverage.

Terminal or network outage MUST trigger the defined fallback, escalation, evidence capture and reconciliation procedure.

Pickup and handover states MUST remain distinct. Scheduling, arrival, authorization, acknowledgement and completed transfer are different facts.

An offline acknowledgement MUST NOT be treated as proof that a child was safely transferred to an authorized recipient.

Sensitive safeguarding actions MUST remain online-required unless a specifically approved emergency or high-assurance offline procedure authorizes the exact action.

## 13. Privacy, data rights and disposition

Offline caches, queues, replicas, temporary files, diagnostic records and backups remain subject to applicable UEP privacy and data-protection contracts.

### 13.1 Purpose limitation and minimization

A runtime MUST cache or replicate only the data necessary for its approved workflows.

Each data category MUST have a documented purpose, owner, permitted recipients, access boundary, retention rule and disposition behavior.

Sensitive data MUST NOT be copied into logs, diagnostic telemetry or unrestricted local exports.

### 13.2 Ownership and custody

Technical storage or processing MUST NOT transfer record ownership.

Implementations MUST preserve the distinction between the record-owning institution, data custodian, processor, participating institution and authorized recipient.

A replica MUST NOT become an independent authoritative record merely because it is locally available.

### 13.3 Retention and deletion

Each local cache, queue, replica and backup MUST follow the applicable retention schedule and legal requirements.

When data reaches its authorized disposition point, the implementation MUST execute the applicable deletion, anonymization or other approved disposition procedure.

Where immediate deletion is prohibited by a legal hold or other lawful retention requirement, access MUST remain restricted and the hold MUST be recorded.

### 13.4 Rights requests and cross-institution data

Access, correction, export, deletion and other applicable data-rights requests MUST be routed to the responsible authority under the applicable ownership and privacy contracts.

A local runtime MUST NOT independently grant, deny or silently discard a request affecting records owned by another institution.

Disposition of a local replica MUST NOT silently delete the authoritative owner's required record or evidence.

### 13.5 Append-only evidence and disposition

Append-only history does not mean indefinite retention of every copy or unrestricted retention of personal data.

Where a record must be corrected, the system MUST preserve the required correction and provenance semantics.

Where deletion, anonymization or cryptographic erasure is legally and technically appropriate, it MUST follow the applicable approved data-disposition contract, including treatment of indexes, derived data, replicas, keys and backups.

The system MUST retain only the minimum evidence lawfully required to demonstrate the disposition action and its authority.

### 13.6 Decommissioning

Device decommissioning MUST revoke applicable credentials, terminate local authorization, remove or render inaccessible cached data according to the approved disposition schedule, preserve required audit evidence and record asset disposition.

## 14. Recovery, reliability and observability

Implementations MUST provide bounded and observable recovery behavior.

They MUST expose operational measures appropriate to the deployment profile, including:

- Queue depth and oldest queued event age.
- Transmission and retry counts.
- Synchronization lag.
- Rejection and quarantine rates.
- Duplicate and integrity-conflict counts.
- Reconciliation outcomes.
- Policy and grant freshness.
- Device last-seen and credential status.
- Runtime and terminal health.
- Recovery and decommissioning status.

Operational telemetry MUST minimize personal data and MUST NOT expose signing secrets, credentials or unrestricted event payloads.

Recovery MUST support safe replay without duplicate business effects.

Backup restoration, replica recovery and device replacement MUST NOT silently restore revoked authority, stale policy or superseded records as current truth.

If a receiver cannot establish the authoritative outcome of a prior operation, the uncertainty MUST remain visible until reconciliation resolves it.

## 15. User experience and low-connectivity behavior

Interfaces MUST clearly distinguish local recording, queued work, transmission, receipt, pending reconciliation, acceptance, rejection, quarantine and supersession.

A queued or transmitted operation MUST NOT be displayed as an official institutional outcome.

Users MUST be able to identify pending work, failures and required corrective action within their authorized scope.

Low-bandwidth implementations SHOULD support resumable transfer, compact payloads, deferred media upload and explicit synchronization status.

Offline user interfaces MUST NOT conceal authorization failures, stale grants, clock uncertainty or unresolved conflicts.

## 16. Interoperability and version compatibility

Implementations MUST preserve event identity, authorization evidence, provenance, lifecycle semantics and ownership boundaries across supported integrations and migrations.

Contract identity and version MUST be available to the receiving authority.

Unknown or unsupported security-critical semantics MUST fail safely.

Vendor-specific extensions MAY add capabilities but MUST NOT redefine mandatory UEP semantics, bypass authorization boundaries or weaken constitutional requirements.

OmniEd MAY implement these requirements as a reference platform but MUST NOT become the sole source of UEP protocol authority.

## 17. Verification scenarios

Conformance evidence MUST demonstrate observable behavior, not merely schema validity or successful transport responses.

At minimum, verification MUST cover:

1. An offline-safe workflow records locally and remains visibly unaccepted until the receiving authority accepts it.
2. An offline-conditional workflow proceeds only under a valid grant matching actor, device, tenant, institution, resource, action and purpose.
3. An online-required action remains blocked when connectivity is unavailable.
4. An expired grant cannot authorize a subsequent offline action.
5. A materially uncertain device clock does not silently establish grant validity.
6. A grant scoped to Institution A cannot authorize an action in Institution B.
7. A revoked device is handled according to the applicable revocation boundary and freshness model.
8. An offline event preserves its original authorization evidence after later revocation.
9. Reconciliation distinguishes event-time authorization from current acceptance and commit-time authorization.
10. Identical event delivery does not repeat a material business effect.
11. Reuse of an event identifier with different canonical content creates an integrity conflict and quarantine or rejection.
12. An out-of-order event follows the responsible domain's declared ordering rule.
13. Replay preserves event identity, timestamps and provenance and cannot bypass required authorization.
14. A conflict between authoritative updates preserves both evidence items and invokes the domain's declared resolution procedure.
15. A local cache containing data from multiple institutions cannot disclose one institution's records to another without authorization.
16. A local data-rights request is routed to the responsible authority and does not silently delete or expose another institution's authoritative records.
17. Retention expiry or approved disposition affects applicable caches and replicas without silently destroying required authoritative evidence or violating a legal hold.
18. An interrupted runtime update leaves the prior known-good version active or enters a declared safe recovery state.
19. Device decommissioning revokes credentials and applies approved data disposition.
20. A classroom terminal outage follows mandatory safeguarding fallback and escalation rather than silently bypassing room coverage.
21. Backup or replica restoration cannot silently reinstate revoked credentials, stale authority or superseded records.
22. An uncertain operation outcome is reconciled before a retry can repeat its business effect.

23. Independent implementations produce identical canonical serialization and integrity results for the same versioned event test vectors; incompatible or ambiguous representations are rejected.
24. Replay processing enforces the declared authorization, approval, rate-limit and operator-accountability requirements; unauthorized, unapproved or excessive replay attempts are blocked and audited.
25. Offline grants are validated against the signature envelope and cryptographic suite established through the applicable governance decision; invalid signatures, untrusted or revoked keys, and incompatible implementations fail closed under the declared key-lifecycle rules.
26. Grant issuance and validation enforce the applicable risk-tiered maximum lifetime and clock-uncertainty boundaries; boundary, expiry and clock-failure cases produce the declared safe outcome.
27. Revocation checks enforce the applicable action-risk freshness requirement; stale, unavailable or inconsistent authoritative revocation information produces the declared deny, step-up or indeterminate outcome rather than silently permitting the action.
28. When event-time authorization cannot be established, reconciliation applies the declared pending, quarantine, rejection and escalation rules, preserves the available evidence, and records the accountable decision.
29. Domain-specific ordering and conflict-resolution profiles produce the declared deterministic outcomes for their versioned test vectors while preserving conflicting evidence and its provenance.
30. Retention expiry, rights requests and approved disposition are tested under active legal holds across authoritative stores, caches, replicas and backups; disposition produces auditable evidence and does not destroy held records.
31. Local runtime tests verify secure-storage protections, update authenticity, integrity validation and rollback resistance; interrupted, substituted or downgraded updates cannot silently activate an untrusted runtime.
32. Each edge deployment conforms to its declared approved profile; prohibited workloads, unauthorized resource access and cross-workload or cross-institution isolation violations are blocked and observable.

Additional tests MUST cover tenant and institutional isolation, unauthorized access, malformed contracts, unsupported versions, integrity failures, failure injection, recovery, audit evidence and privacy controls.

## 18. Acceptance criteria

The architecture is ready for governance review when:

1. Every workflow has an explicit offline classification and accountable domain.
2. Local runtime authority and deployment boundaries are explicit.
3. Offline grants are scoped, verifiable, finite and risk-controlled.
4. Time uncertainty and revocation freshness have declared behavior.
5. Event identity, provenance and timestamp semantics survive synchronization.
6. Duplicate delivery and replay cannot duplicate material business effects.
7. Conflicts are preserved and resolved under domain authority.
8. Event-time evidence, reconciliation and commit-time authorization remain distinct.
9. Data ownership, access, retention, rights requests and disposition cover caches and replicas.
10. Safeguarding requirements remain enforceable during offline operation.
11. Recovery and observability expose failures without unnecessary personal data.
12. Independent implementations can test the requirements without depending on OmniEd source code.
13. Open governance questions and dependencies remain explicitly visible.

## 19. Dependencies and unresolved decisions

This architecture must be reconciled with:

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Safeguarding Architecture.
- UEP Reliability and Resilience Architecture.
- UEP-ADR-005 — Authorization and Policy Semantics.
- UEP-ADR-006 — Event Ordering, Idempotency, Replay and Conflict Semantics.
- UEP-ADR-007 — Offline Authorization Grant Format, Scope, Freshness and Revocation.
- UEP-ADR-008 — Cryptographic Lifecycle.
- UEP-ADR-009 — Privacy, Retention and Data Rights.
- UEP-ADR-012 — Local Runtime and Edge Deployment Profile.
- UEP-ADR-019 — Authorization Revocation Consistency and Commit-Time Enforcement.

The referenced ADRs retain their own document and decision statuses. Their inclusion here does not imply approval.

The following decisions remain open until resolved through the applicable governance process:

1. Canonical event serialization and integrity inputs for each event contract family.
2. Production replay authorization, approval, rate limits and operator accountability.
3. Grant serialization, signature envelope and approved cryptographic suites.
4. Risk-tiered maximum grant lifetimes and clock uncertainty tolerances.
5. Authoritative revocation freshness requirements by action risk.
6. Treatment of actions whose event-time authorization cannot be established.
7. Domain-specific ordering and conflict-resolution profiles.
8. Retention and disposition schedules, legal-hold behavior and evidence requirements by data category and jurisdiction.
9. Local runtime platform capabilities, secure storage and update assurance.
10. Approved edge deployment profiles and workload restrictions.

### 19.1 Decision accountability and closure evidence

The following matrix identifies the subject-matter domain accountable for preparing each decision and the minimum evidence required for governance consideration. These domain assignments do not designate a formal approving authority. Approval remains subject to the applicable UEP governance process.

| Open decision | Accountable subject-matter domain | Minimum closure evidence |
|---|---|---|
| 1. Canonical event serialization and integrity inputs | Event and Audit; Cryptographic Lifecycle | Versioned canonicalization rules, event-family integrity-input definitions, test vectors, cross-implementation verification and compatibility analysis |
| 2. Production replay authorization, approval, rate limits and operator accountability | Security and Authorization; Event and Audit | Threat model, explicit authorization and approval rules, rate-limit policy, operator accountability requirements, audit evidence and abuse-case tests |
| 3. Grant serialization, signature envelope and approved cryptographic suites | Cryptographic Lifecycle; Security Architecture | Versioned grant and signature specifications, approved algorithm and key-lifecycle decisions, interoperability vectors, rotation and compromise procedures, and security review |
| 4. Risk-tiered maximum grant lifetimes and clock uncertainty tolerances | Authorization and Policy; Offline Runtime; Safeguarding | Risk-tier definitions, documented threat and impact analysis, proposed bounds with rationale, clock-failure behavior and boundary-condition tests |
| 5. Authoritative revocation freshness requirements by action risk | Authorization and Policy; Security and Reliability | Risk-tiered freshness requirements, authoritative-source and failure behavior, propagation and partition analysis, revocation test scenarios and consistency evidence |
| 6. Treatment of actions whose event-time authorization cannot be established | Authorization and Policy; Event and Audit; Safeguarding | Explicit acceptance, rejection, quarantine and escalation rules; evidence requirements; accountable decision roles; and tests for uncertain or unavailable historical authority |
| 7. Domain-specific ordering and conflict-resolution profiles | Event and Audit; Accountable Domain Authorities | Domain-owned ordering rules, conflict classification and resolution policies, preservation requirements, deterministic test vectors and independent conformance scenarios |
| 8. Retention and disposition schedules, legal-hold behavior and evidence requirements by data category and jurisdiction | Privacy and Data Protection; Records Governance; Applicable Legal Review | Data-category and jurisdiction mapping, approved retention and disposition schedules, legal-hold and rights-request procedures, replica and backup coverage, and auditable disposition evidence |
| 9. Local runtime platform capabilities, secure storage and update assurance | Local Runtime and Edge; Security Architecture | Platform capability profile, secure-storage and key-protection assessment, update authenticity and rollback protections, recovery procedures and deployment security tests |
| 10. Approved edge deployment profiles and workload restrictions | Local Runtime and Edge; Reliability and Safeguarding | Versioned deployment profiles, workload and isolation restrictions, resource and failure analysis, safeguarding constraints, operational monitoring and recovery conformance evidence |

A decision is not closed merely because a proposal or implementation exists. Its accountable subject-matter domain must provide the required evidence, applicable dependencies must be reconciled, and the designated governance authority must record the decision and its scope. Where evidence is incomplete, the decision remains open.

This document MUST NOT invent universal values for unresolved decisions or represent a proposed reference implementation choice as an approved UEP requirement.

## 20. Deferred implementation choices

Subject to the requirements and approved profiles above, implementation choices MAY include:

- Local database technology.
- Synchronization transport.
- Compression and transfer protocol.
- Background scheduling.
- Conflict-resolution interface.
- Device-specific secure storage.
- Runtime packaging and orchestration.
- Backup technology.

An implementation choice MUST NOT weaken protocol-level authority, privacy, integrity, safeguarding or lifecycle requirements.

## 21. Change control

Material changes to normative requirements, authority boundaries, lifecycle semantics, required evidence or conformance behavior MUST be versioned and reviewed under UEP governance.

Editorial changes that do not alter meaning MAY follow the established editorial process.

The status of this document MUST remain Proposed for Architecture Review until the designated governance authority records its approval.

## 22. Final architectural rule

Offline capability increases access only when it preserves institutional accountability, authorization, evidence integrity, privacy, safeguarding and lawful data disposition.

A locally recorded action is evidence of a claimed occurrence, not automatically an accepted institutional outcome.

No implementation may claim conformance to this proposed architecture as an approved UEP guarantee until the applicable governance authority approves it and the required conformance evidence is demonstrated.

---

*End of UEP Offline and Synchronization Architecture.*
