# UEP Constitutional Invariant Enforcement and Verification

**Document ID:** UEP-CONSTITUTIONAL-INVARIANT-ENFORCEMENT
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Open — governance confirmation required
**Authority:** UEP constitutional and architecture governance
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided

---

## 1. Purpose

This specification defines how Universal Education Protocol (UEP) constitutional invariants are enforced, verified and preserved throughout implementation and operation.

It establishes the relationship between:

- Constitutional authority.
- Protocol requirements.
- Domain contracts.
- Authorization decisions.
- Institutional configuration.
- Deployment profiles.
- Extensions and integrations.
- Runtime enforcement.
- Conformance testing.
- Governance and change control.

Its central requirement is that a constitutional invariant must remain enforceable throughout the entire implementation lifecycle.

A constitutional requirement MUST NOT exist solely as descriptive documentation.

## 2. Scope

This specification applies to:

1. UEP protocol implementations.
2. OmniEd and its product domains.
3. Independent third-party implementations.
4. Institutional and tenant configuration.
5. Extensions and marketplace integrations.
6. AI and automated services.
7. Offline and edge deployments.
8. Administrative and operational interfaces.
9. Data migrations and protocol upgrades.
10. Verification, certification and governance.

## 3. Definition of a constitutional invariant

A constitutional invariant is a foundational rule that governs permissible system behavior and cannot be weakened by ordinary product, institutional, tenant, deployment or user configuration.

An invariant may establish:

- Authority boundaries.
- Ownership boundaries.
- Security requirements.
- Privacy protections.
- Safeguarding obligations.
- Integrity requirements.
- Interoperability obligations.
- Governance constraints.

An invariant remains applicable regardless of which software component, vendor, institution or device implements it.

## 4. Enforcement hierarchy

Constitutional enforcement MUST follow the UEP authority hierarchy.

1. Applicable law.
2. UEP Constitution.
3. Approved UEP protocol requirements and profiles.
4. Applicable domain specifications.
5. Approved institutional policies.
6. Product and deployment configuration.
7. User preferences and interface presentation.

A lower-level rule MUST NOT weaken a higher-level mandatory requirement.

Where legal requirements conflict with a UEP rule, the implementation MUST apply the governing legal and UEP governance processes rather than silently choosing a convenient interpretation.

## 5. Invariant enforcement principles

### 5.1 Enforcement must be explicit

Each invariant MUST identify where and how it is enforced.

Possible enforcement locations include:

- Protocol validation.
- Identity and authorization services.
- Domain-owned business logic.
- Data access boundaries.
- Cryptographic verification.
- Configuration validation.
- Deployment admission controls.
- Extension sandboxing.
- Physical device controls.
- Operational monitoring.
- Governance approval.

A user-interface restriction alone is insufficient to enforce a security or authority invariant.

### 5.2 Enforcement must be independent of the interface

An operation MUST remain protected when called through:

- A web interface.
- A mobile application.
- A public API.
- An internal service.
- An integration.
- An extension.
- An offline device.
- An administrative tool.

The authoritative enforcement point MUST not rely solely on the correctness of a client interface.

### 5.3 Enforcement must fail safely

When required authority, policy, integrity or evidence cannot be established, the implementation MUST follow the applicable safe failure behavior.

An indeterminate authorization result MUST NOT become an allow decision.

A failed dependency MUST NOT silently remove a mandatory security or safeguarding requirement.

### 5.4 Enforcement must be observable

Implementations SHOULD provide evidence that mandatory controls are active and functioning.

Monitoring MUST NOT itself grant authority or become a substitute for actual enforcement.

## 6. Constitutional invariant register

The following register identifies the principal invariant families that require traceable enforcement.

### 6.1 CINV-FAM-001 — Protocol and product independence

**Invariant:** UEP MUST remain independently implementable without OmniEd proprietary dependencies.

Enforcement:
- Published normative specifications.
- Independently implementable contracts.
- Publicly governed conformance requirements.
- Separate protocol and product versioning.

Verification:
- Build an independent implementation without OmniEd source.
- Exchange governed objects with OmniEd.
- Run applicable conformance tests without OmniEd services.

### 6.2 CINV-FAM-002 — Identity separation

**Invariant:** A person, account, credential, membership and device are distinct concepts.

Enforcement:
- Canonical identity contracts.
- Separate identifiers and lifecycle rules.
- Explicit identity-linking and verification processes.

Verification:
- One person with multiple accounts.
- One person with multiple institutional memberships.
- Device identity without human authorization.
- Account suspension without deleting the person identity.

### 6.3 CINV-FAM-003 — Tenant and institutional isolation

**Invariant:** Tenant identity and institutional ownership MUST remain distinct.

Enforcement:
- Server-derived tenant context.
- Explicit record ownership.
- Institution-scoped authorization.
- Cross-tenant access controls.
- Data-access isolation.

Verification:
- Forged tenant identifiers.
- Shared tenant with independent institutions.
- Multiple institutional memberships.
- Unauthorized cross-institution record access.
- Tenant administrator without default learner-data access.

### 6.4 CINV-FAM-004 — Institutional record ownership

**Invariant:** Every authoritative institutional record MUST have identifiable accountable ownership.

Enforcement:
- Required record ownership metadata.
- Domain-owned authoritative writes.
- Controlled ownership transfer.
- Explicit custody and processing responsibilities.

Verification:
- Cross-institution data exchange.
- Record export and import.
- Hosting-provider replacement.
- Institution membership changes.
- Ownership transfer with historical provenance.

### 6.5 CINV-FAM-005 — Authorization and separation of duties

**Invariant:** Authentication, role membership, relationship, delegation and authorization are distinct.

Enforcement:
- Central or domain-authoritative policy evaluation.
- RBAC, ABAC and relationship-based evaluation.
- Explicit delegation.
- Scoped service identities.
- Separation-of-duties controls.

Verification:
- Parent relationship without pickup authority.
- Teacher at two institutions.
- Expired delegation.
- Unauthorized service principal.
- Dual-approval requirement.
- Indeterminate policy result.

### 6.6 CINV-FAM-006 — Event and audit integrity

**Invariant:** Authoritative history MUST preserve identity, provenance and material state transitions.

Enforcement:
- Unique event identifiers.
- Idempotency.
- Integrity verification.
- Append-only evidence where required.
- Compensating corrections.
- Audit access controls.

Verification:
- Duplicate event ID with changed content.
- Unauthorized event submission.
- Event correction.
- Replayed event.
- Audit tampering attempt.
- Historical provenance after migration.

### 6.7 CINV-FAM-007 — Privacy and data protection

**Invariant:** Personal information MUST be processed under applicable purpose, access, retention and disposition requirements.

Enforcement:
- Data classification.
- Purpose limitation.
- Access control.
- Retention schedules.
- Deletion and disposition workflows.
- Legal-hold controls.
- Processor obligations.

Verification:
- Unauthorized secondary use.
- Deletion across replicas and caches.
- Backup restoration after deletion.
- Legal hold with limited scope.
- AI provider data processing.
- Unauthorized analytics export.

### 6.8 CINV-FAM-008 — Safeguarding and mandatory CST coverage

**Invariant:** Every classroom and supervised activity room within UEP safeguarding scope MUST have its own dedicated trusted Classroom Safeguarding Terminal.

Enforcement:
- Room enrollment and binding.
- Device identity.
- Physical LED or equivalent dedicated visible hardware indicator.
- Persistent alerts.
- Health monitoring.
- Offline evidence.
- Controlled manual fallback.
- Escalation and reconciliation.

Verification:
- In-scope room without an enrolled CST.
- CST assigned to the wrong room.
- General-purpose phone offered as a substitute.
- Failed physical indicator.
- Disconnected terminal.
- Acknowledgement without completed handover.
- Unauthorized configuration attempting to disable coverage.

### 6.9 CINV-FAM-009 — Offline authorization

**Invariant:** Offline availability MUST NOT create implicit authority.

Enforcement:
- Explicit signed offline grants.
- Bounded scope and validity.
- Device binding where required.
- Risk-based freshness.
- Reconnection validation.

Verification:
- Expired grant.
- Revoked grant.
- Device clock manipulation.
- Offline action outside scope.
- Reconnection after credential compromise.
- High-impact action without approved offline authority.

### 6.10 CINV-FAM-010 — Cryptographic trust

**Invariant:** A valid signature, credential or device identity MUST NOT automatically prove human identity, authorization or business truth.

Enforcement:
- Key lifecycle management.
- Credential revocation.
- Device enrollment.
- Trust-anchor governance.
- Signature verification.
- Authorization evaluation independent of cryptographic validity.

Verification:
- Valid signature from unauthorized actor.
- Revoked signing key.
- Cloned device credential.
- Compromised device.
- Expired trust anchor.
- Signed but unauthorized institutional action.

### 6.11 CINV-FAM-011 — Lifecycle integrity

**Invariant:** Receipt, acceptance, authorization, execution and completion MUST remain distinct.

Enforcement:
- Object-specific lifecycle definitions.
- Domain-owned transitions.
- Explicit completion evidence.
- Indeterminate outcomes.
- Reconciliation.

Verification:
- Command accepted but not completed.
- Notification delivered but not acknowledged.
- Acknowledgement without safeguarding handover.
- Payment confirmation without settlement.
- Data exchange without ownership transfer.
- Timeout without a known outcome.

### 6.12 CINV-FAM-012 — Financial integrity

**Invariant:** Authoritative financial records MUST preserve accounting integrity and controlled correction.

Enforcement:
- Double-entry accounting where applicable.
- Balanced postings.
- Unique transaction identities.
- Idempotent posting.
- Separation of duties.
- Reconciliation.
- Compensating reversals.

Verification:
- Unbalanced posting.
- Duplicate payment instruction.
- Duplicate settlement event.
- Unauthorized refund.
- Payment confirmation without settlement.
- Historical ledger correction.

### 6.13 CINV-FAM-013 — AI and automated authority

**Invariant:** AI MUST NOT gain institutional authority merely because it is integrated into an application or workflow.

Enforcement:
- Explicit service identity.
- Scoped authorization.
- Human accountability.
- Provenance.
- Risk-based approval.
- Tool permission controls.

Verification:
- AI attempts unauthorized record modification.
- AI attempts safeguarding release.
- AI attempts financial settlement.
- Prompt injection requests privileged access.
- Model output is incorrectly recorded as an authoritative decision.

### 6.14 CINV-FAM-014 — Extension and integration isolation

**Invariant:** An extension or integration MUST NOT acquire ambient authority or weaken UEP requirements.

Enforcement:
- Explicit manifests.
- Permission scopes.
- Sandboxing.
- Resource limits.
- Network controls.
- Independent authorization.
- Revocation.

Verification:
- Unauthorized data access.
- Network escape.
- Cross-tenant access.
- Credential theft.
- Extension update introducing additional permissions.
- Revoked extension continuing to operate.

### 6.15 CINV-FAM-015 — Reliability and continuity

**Invariant:** Infrastructure failure MUST NOT silently manufacture business success or remove mandatory safety controls.

Enforcement:
- Durable operations.
- Idempotency.
- Recovery procedures.
- Offline profiles.
- Queue management.
- Reconciliation.
- Operational monitoring.

Verification:
- Database outage.
- Identity provider outage.
- Network disconnection.
- Lost response after a committed transaction.
- Duplicate recovery replay.
- CST power failure.
- Backup restore and integrity validation.

## 7. Configuration and policy enforcement

Configuration MUST be treated as a governed input, not as unrestricted authority.

Every configuration item affecting a constitutional or mandatory protocol requirement MUST identify:

- Configuration owner.
- Applicable scope.
- Authority level.
- Permitted values.
- Effective period.
- Version.
- Approval requirements.
- Validation rules.
- Change history.

A configuration validator MUST reject values that weaken mandatory invariants.

An implementation MUST NOT permit a lower-authority configuration to override a higher-authority rule.

A configuration change MUST NOT become effective merely because it was successfully saved.

Where approval is required, the implementation MUST verify the approval before activation.

## 8. Extension and integration enforcement

Extensions MUST operate within declared permissions.

An extension MUST NOT:

- Bypass authoritative authorization.
- Write directly to another domain's authoritative records.
- Access unrelated tenant or institutional data.
- Disable mandatory safeguarding.
- Change UEP protocol semantics.
- Use an AI model to manufacture authority.
- Hide or suppress required audit evidence.

Extensions MUST be revocable.

Revocation MUST prevent new unauthorized operations and trigger the applicable credential, session and data-access invalidation processes.

## 9. Deployment and infrastructure enforcement

Deployment architecture MUST preserve the logical authority boundaries defined by UEP.

Infrastructure administrators MUST NOT automatically acquire institutional data authority.

A shared database MUST NOT collapse institutional ownership boundaries.

A shared cache MUST NOT leak cross-tenant information.

A shared queue MUST preserve authorization and provenance.

A cloud or hosting provider MUST NOT become the authoritative owner of institutional records merely by storing them.

Deployment admission checks SHOULD verify required security, cryptographic, privacy, configuration and safeguarding controls before a workload is allowed to serve institutional traffic.

## 10. Offline and edge enforcement

Offline implementations MUST preserve the applicable invariant set.

Where an invariant cannot be enforced offline, the implementation MUST apply the approved restricted or fallback behavior.

Offline operation MUST NOT:

- Extend an authorization grant indefinitely.
- Treat cached roles as unlimited authority.
- Promote unvalidated events into authoritative truth.
- Permit unsafe safeguarding release.
- Suppress evidence of failed operations.
- Allow a disconnected device to change institutional ownership.

Reconnection MUST trigger applicable integrity, authorization, ownership and conflict validation.

## 11. Runtime enforcement architecture

A conforming implementation SHOULD organize invariant enforcement across distinct control points.

| Control point | Responsibility |
|---|---|
| Protocol contract validation | Enforce message, schema and semantic requirements |
| Identity authority | Establish identity and institutional context |
| Authorization authority | Evaluate actor, resource, action, purpose and policy |
| Domain authority | Enforce authoritative business transitions |
| Integrity controls | Verify event, signature and provenance evidence |
| Configuration authority | Reject prohibited policy and configuration changes |
| Extension sandbox | Restrict extension permissions and execution |
| Data-access boundary | Enforce ownership, tenant and institutional isolation |
| Device and physical controls | Enforce room binding, alerts and hardware health |
| Audit and evidence | Preserve transition and enforcement evidence |
| Monitoring and incident response | Detect failures and support investigation |
| Governance authority | Approve changes within its constitutional mandate |

No single control point should be assumed to enforce every invariant.

## 12. Invariant enforcement evidence

For each invariant, the implementation MUST produce appropriate evidence.

Evidence SHOULD include:

- Invariant identifier.
- Source requirement.
- Implementation component.
- Enforcement mechanism.
- Configuration version.
- Applicable protocol version.
- Test case identifiers.
- Test result.
- Evidence timestamp.
- Responsible implementation owner.
- Known limitations.
- Exceptions or approved deviations.

Evidence MUST NOT disclose unnecessary personal information.

Evidence MUST be protected against unauthorized alteration.

## 13. Verification methods

Verification SHOULD combine:

1. Static inspection.
2. Architecture analysis.
3. Unit tests.
4. Integration tests.
5. Contract tests.
6. Negative authorization tests.
7. Security testing.
8. Privacy testing.
9. Offline and recovery testing.
10. Physical device verification.
11. Independent interoperability testing.
12. Operational audit.

A passing unit test alone is insufficient to establish enforcement across the full system.

Where physical safeguarding capabilities are required, software-only tests are insufficient.

## 14. Change impact and regression

Any change to a constitutional invariant, protocol contract, domain boundary, configuration model, extension permission or enforcement component MUST undergo impact analysis.

Impact analysis MUST identify:

- Affected invariants.
- Affected specifications.
- Affected implementations.
- Required migrations.
- Required test changes.
- Security and privacy consequences.
- Safeguarding consequences.
- Compatibility consequences.
- Evidence that must be regenerated.

A change MUST NOT be released while mandatory regression tests are unresolved.

## 15. Failure and exception handling

When an enforcement control fails:

1. The implementation MUST identify the affected invariant.
2. It MUST prevent unsafe continuation where required.
3. It MUST preserve relevant evidence.
4. It MUST notify the responsible operational authority.
5. It MUST invoke the approved fallback or recovery procedure.
6. It MUST record the incident and its resolution.
7. It MUST verify restoration before normal operation resumes.

An exception MUST be explicit, authorized and time-bounded where exceptions are legally and constitutionally permitted.

Ordinary product or institutional configuration MUST NOT create a constitutional exception.

## 16. Conformance requirements

A conforming implementation MUST demonstrate:

- Every applicable invariant has an identified enforcement mechanism.
- Enforcement does not depend solely on the user interface.
- Configuration cannot weaken mandatory requirements.
- Extensions cannot bypass authoritative authorization.
- Infrastructure administrators do not receive automatic institutional authority.
- Offline operation preserves applicable security and safeguarding boundaries.
- Failures do not manufacture completion or authorization.
- Invariant violations produce appropriate evidence.
- Mandatory negative tests are executed.
- Changes trigger regression and impact analysis.
- Independent implementations can demonstrate equivalent enforcement.
- Physical requirements are verified through appropriate physical and operational evidence.

## 17. Verification scenarios

| Scenario | Expected result |
|---|---|
| Tenant configuration attempts to disable institutional isolation | Configuration rejected |
| Product configuration attempts to disable mandatory CST coverage | Configuration rejected |
| Extension attempts to bypass authorization | Denied and audited |
| AI agent attempts to release a learner | Denied without explicit authorized workflow |
| Infrastructure administrator accesses learner data without authority | Denied and audited |
| Device is revoked while disconnected | Applicable offline restrictions and reconciliation apply |
| Physical CST indicator fails | Fault detected and approved fallback activated |
| Domain service is unavailable during an operation | No unsupported completion claim |
| New configuration attempts to weaken privacy retention rules | Rejected or sent through authorized governance |
| Independent implementation uses different infrastructure | Conformance judged against UEP requirements, not technology choice |
| Protocol upgrade removes a mandatory requirement | Change blocked pending constitutional governance |

## 18. Dependencies

This specification depends on:

- UEP Constitution.
- UEP Architecture Governance Baseline.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Threat Model and Security Risk Register.
- UEP Privacy and Data Protection Architecture.
- UEP Reliability and Resilience Architecture.
- UEP Safeguarding Architecture.
- UEP Conformance and Verification Specification.
- UEP Architecture Decision Register.
- UEP Architecture Dependency and Traceability Matrix.
- UEP and OmniEd Separation of Authority Architecture.

## 19. Open governance questions

1. Which constitutional invariants require runtime enforcement versus implementation certification?
2. Which authority approves a proposed constitutional exception, where legally permitted?
3. Who maintains the authoritative invariant register?
4. What evidence retention period applies to conformance evidence?
5. Which physical safeguarding controls require independent inspection?
6. How often must critical invariants be retested?
7. What is the required response to an invariant violation discovered in production?
8. Which independent body, if any, validates conformance claims?

## 20. Approval and change control

This document remains proposed for architecture review.

Approval requires constitutional, protocol, security, privacy, safeguarding and conformance review.

A change to an invariant's normative meaning requires the applicable UEP constitutional governance process.

Implementation changes MUST preserve the original invariant unless an authorized constitutional change establishes otherwise.

## 21. Final architectural rule

**Every constitutional invariant MUST have an identifiable authority, an enforceable implementation boundary, an accountable owner and verifiable evidence.**

No product feature, institution, tenant, extension, deployment profile, integration, administrator or AI agent may silently weaken a mandatory UEP invariant.

A rule that cannot be enforced and verified is not yet a complete implementation requirement.