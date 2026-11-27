# UEP-ADR-008: Cryptographic Key and Device Credential Lifecycle

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-008 |
| Version | 0.2.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-18 |
| Date revised | 2026-11-22 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |
| Supersedes | Version 0.1.0 |

## 1. Purpose

This decision record defines technology-independent protocol requirements for cryptographic keys, trust anchors, device credentials, lifecycle evidence and verification. It supports interoperable UEP implementations without prescribing a vendor, hardware platform, cryptographic library or application-specific interface.

The decision addresses credential ownership, enrollment, activation, use, rotation, suspension, revocation, compromise, recovery, historical verification, trust establishment and retirement. It establishes required security boundaries while leaving algorithm suites, parameter values and other governance-dependent selections to approved security profiles.

## 2. Context and problem statement

UEP uses cryptographic signatures, authenticated channels and device credentials to protect protocol evidence. These mechanisms provide important security properties but do not independently establish real-world identity, institutional authority, human intent, device integrity or the truth of a signed claim.

A signature establishes that a particular key signed particular content under stated verification conditions. A device credential establishes a cryptographic relationship to a device identity or credential subject. Neither proves that a specific human performed or authorized an action.

Credential compromise, stale revocation information, unsafe enrollment, weak trust-anchor distribution, uncontrolled key reuse and incomplete recovery can undermine evidence across institutions and offline replicas. Historical evidence must remain verifiable without treating a retired or compromised credential as currently authorized.

## 3. Decision status and scope

This ADR is a proposed decision and is not approved. Its proposed requirements become binding only after approval by the designated UEP governance authority through the established governance process.

This ADR defines protocol-level invariants, evidence requirements, implementation obligations and conformance expectations. It does not authorize an implementation to weaken the UEP Constitution, applicable law, institutional ownership boundaries, safeguarding obligations, privacy requirements or other mandatory UEP contracts.

The ADR applies to human identity credentials, service credentials, device credentials, signing keys, encryption keys, trust anchors, credential status evidence and associated lifecycle records. It applies to online services, institutional infrastructure, local runtimes, offline-capable devices and distributed replicas.

## 4. Proposed decision

UEP MUST define an accountable lifecycle and trust model for cryptographic keys and device credentials. Implementations MUST be algorithm-agile, preserve the distinction between credential classes and establish explicit trust, authorization, revocation and evidence boundaries.

Implementations MUST fail safely when security-critical credential status or verification evidence is missing, stale, conflicting or unverifiable. They MUST NOT convert cryptographic validity into human identity, institutional ownership or action authorization without independent evidence for those claims.

## 5. Normative requirements

The terms MUST, MUST NOT, SHOULD and MAY express proposed requirements within this ADR. They do not represent governance approval while this decision remains open.

### 5.1 Credential classes and separation

Implementations MUST distinguish at least:

- Human identity credentials.
- Service and workload credentials.
- Device identity credentials.
- Signing keys.
- Encryption keys.
- Trust anchors and trust-store material.
- Credential status and revocation evidence.

One credential class MUST NOT silently substitute for another. A device credential MUST NOT be treated as a human identity credential. An encryption key MUST NOT be assumed to authorize signing. A service credential MUST NOT be treated as an institutional membership.

Where one physical or logical device holds multiple credentials, each credential MUST retain its own purpose, scope, owner, lifecycle and revocation state.

### 5.2 Ownership and accountability

Every managed key and credential MUST have an accountable owner, purpose, permitted operations, applicable environment, validity state and lifecycle policy.

The responsible authority MUST be identifiable for enrollment, issuance, rotation, suspension, revocation, recovery and retirement. Custody by a processor, hosting provider, integration partner or device operator MUST NOT silently transfer institutional ownership or authority.

Credential scope MUST identify applicable tenant and institutional boundaries where relevant. A credential issued for one institution MUST NOT imply authority in another institution.

### 5.3 Lifecycle states and transitions

Implementations MUST define explicit lifecycle states and permitted transitions. The lifecycle MUST cover, as applicable:

- Requested or pending enrollment.
- Enrolled and provisioned.
- Active and usable.
- Suspended or restricted.
- Revoked or compromised.
- Expired.
- Rotated or superseded.
- Retired, destroyed or archived under an approved retention basis.

Transitions MUST be authorized, recorded and auditable. Implementations MUST prevent an invalid transition from silently restoring trust or permission.

Expiry, suspension and revocation MUST have distinct semantics. Expiry is not proof of compromise; suspension is not permanent revocation; rotation does not erase the historical validity period of a prior credential.

### 5.4 Key generation and enrollment

Key generation and enrollment MUST use an approved process appropriate to the key purpose and risk. Implementations MUST record the accountable issuer or enrollment authority, subject, key identifier, intended use, scope, profile version, issuance time and relevant provenance.

Enrollment MUST establish an accountable relationship between the credential, the device or subject record, the applicable tenant and institution scope, and the approved operational purpose.

Enrollment MUST NOT be accepted solely on the basis of an untrusted client assertion. Trust establishment MUST use an independently controlled bootstrap or enrollment authority.

### 5.5 Cryptographic agility and approved profiles

UEP MUST identify cryptographic algorithms and parameter sets through versioned security profiles. Implementations MUST NOT hard-code an assumption that one algorithm or parameter set is permanently valid.

Concrete algorithms, minimum strengths, certificate formats, signature encodings, key sizes, transition dates and deprecation schedules MUST be selected through a maintained security profile informed by recognized standards and current cryptographic guidance.

This ADR does not invent or approve a cryptographic algorithm suite. Implementations MUST identify the exact profile and version used for each relevant operation. Unknown or unsupported security-critical profiles MUST fail safely.

### 5.6 Device identity and device integrity

Device enrollment MUST establish a credential relationship to an identifiable device record and approved purpose. A valid device credential MUST NOT be interpreted as proof that the device is uncompromised, running approved software, physically controlled by an authorized person or currently safe to use.

Where device integrity or posture is required by risk policy, implementations MUST obtain separate evidence from an approved mechanism and MUST record its source, time, scope and limitations.

Device replacement, reassignment, loss, ownership change and decommissioning MUST trigger the applicable credential review and lifecycle transition.

### 5.7 Human and device separation

A device signature MUST NOT be interpreted as proof that a particular human performed or authorized the action unless separate, trustworthy actor authentication and authorization evidence exists.

Implementations MUST preserve distinct evidence for the actor, device, credential, signing key, authorization decision and institutional record owner where those facts are relevant.

A trusted device MUST NOT automatically authorize every person using it. A valid signature MUST NOT override role, relationship, purpose, tenant, institution, delegation, safeguarding or policy constraints.

### 5.8 Key use and purpose limitation

Each key MUST be restricted to its declared purpose and permitted operations. Implementations MUST prevent unintended cross-purpose use and MUST enforce the applicable authorization boundary before accepting a protected operation.

Private keys MUST be protected against unauthorized disclosure, export and use in proportion to risk. Implementations SHOULD use hardware-backed protection where available and justified. Software-only implementations MUST document their compensating controls, threat assumptions and residual risks.

Private key material MUST NOT be included in ordinary audit records, application logs, synchronization payloads or verification reports.

### 5.9 Rotation and replacement

Implementations MUST define rotation triggers, authorization, overlap behavior, distribution, activation and retirement of prior credentials.

Rotation MUST NOT silently invalidate historical evidence that was validly produced under a prior credential and profile. Historical verification MUST retain the evidence needed to evaluate the credential and profile applicable at the relevant time, subject to approved retention and legal requirements.

A replacement credential MUST receive a distinct identity unless an explicitly approved profile defines otherwise. Implementations MUST NOT reuse a key identifier in a way that makes historical evidence ambiguous.

### 5.10 Suspension and revocation

Suspension and revocation MUST be expressible, distributable, auditable and enforceable. Implementations MUST define the authority permitted to suspend or revoke each credential class and MUST preserve the reason, effective time, recorded time, scope and provenance of the status change where available.

Approved security profiles MUST define online and offline status freshness requirements, maximum permitted staleness by risk class, and behavior when status is unknown or cannot be retrieved.

A stale or unavailable status source MUST NOT be interpreted as proof that a credential remains valid. High-risk operations MUST fail closed or use an explicitly approved, bounded alternative authorization path.

Implementations MUST distinguish the time a revocation became effective from the time a replica received or processed it. Delayed distribution MUST NOT silently rewrite historical facts about when an authority changed.

### 5.11 Compromise classification and response

Implementations MUST distinguish suspected or confirmed compromise of:

- A private signing or encryption key.
- A device credential or device.
- A human identity credential or account.
- A service credential or workload.
- A trust anchor or credential issuer.
- A credential distribution, revocation or verification service.

A compromise in one class MUST NOT automatically be treated as proof that every other class is compromised. The incident response process MUST identify affected credentials, subjects, scopes, institutions, systems and time intervals.

Suspected compromise MUST trigger a defined containment workflow. Depending on risk, this MUST include suspension or revocation, prevention of further use, evidence preservation, impact analysis, affected-event review, notification to accountable authorities and issuance of replacement credentials.

Implementations MUST preserve uncertainty where the time or scope of compromise cannot be established. They MUST NOT silently declare previously accepted events invalid or valid without applying the relevant evidence, policy and governance rules.

### 5.12 Trust anchors and bootstrap

Trust anchors MUST have controlled bootstrap, ownership, approval, distribution, rotation, emergency replacement and retirement procedures.

A trust anchor MUST NOT be accepted solely because it is supplied by an untrusted client, an unauthenticated synchronization message or an unverified configuration update.

Implementations MUST authenticate trust-store changes, record their provenance and version, and prevent unauthorized rollback to a weaker or revoked trust state.

Emergency trust-anchor replacement MUST have an accountable authority, a bounded procedure, independent verification where feasible, audit evidence and a recovery path for disconnected replicas.

### 5.13 Verification evidence

Verification results MUST retain, where applicable:

- Key and credential identifiers.
- Credential subject and issuer or trust reference.
- Credential chain or equivalent trust evidence.
- Algorithm and security profile version.
- Signed content identity or digest.
- Verification result and verification time.
- Relevant validity-period evidence.
- Revocation and freshness evidence.
- Device and actor evidence references where relevant.
- Applicable policy and authorization evidence references.
- Provenance and verifier identity or service reference.

Verification records MUST NOT expose private key material or unnecessary personal information.

A successful cryptographic verification MUST be represented separately from actor authentication, device integrity, authorization, institutional acceptance and business completion.

### 5.14 Offline operation and reconciliation

Offline implementations MUST preserve the credential status and trust evidence available at event time, including the relevant profile version, credential identifiers, verification time and freshness evidence.

Offline verification MUST apply risk-sensitive policy and MUST NOT treat unavailable revocation information as current confirmation. Any offline exception MUST be explicitly bounded by an approved policy or grant and MUST preserve its scope, expiry, risk classification and evidence.

On reconnection, implementations MUST reconcile credential and trust status against authoritative sources. Reconciliation MUST distinguish event-time evidence from current credential status and commit-time authorization.

A credential that is currently revoked MUST NOT automatically erase the fact that an earlier event was signed while the credential was believed valid. Conversely, an earlier signature MUST NOT establish current authority after revocation.

Unknown, stale, conflicting or unverifiable evidence MUST be quarantined or rejected according to the applicable policy. It MUST NOT be silently promoted to permission or authoritative institutional truth.

### 5.15 Recovery, destruction and retention

Recovery procedures MUST define accountable approval, identity and authority checks, replacement credential issuance, restoration of service, evidence preservation and post-recovery review.

Recovery MUST NOT restore a compromised key or credential to active status merely because the original owner or device is available again. Replacement MUST follow the approved enrollment and trust process.

Key destruction, archival and retention MUST follow approved security, privacy, records-management and legal requirements. Implementations MUST account for legal holds, required historical verification, backups, caches, replicas and downstream processors.

Append-only evidence requirements MUST NOT be interpreted as permission for unlimited retention of personal data. Where destruction, deletion, anonymization or cryptographic erasure is required, implementations MUST preserve only the evidence and metadata lawfully required to demonstrate the disposition.

### 5.16 Audit and observability

Lifecycle operations MUST produce attributable, tamper-evident audit evidence appropriate to their risk. This includes enrollment, activation, use where required, rotation, suspension, revocation, trust-store changes, compromise response, recovery and retirement.

Audit records MUST identify the actor or service, applicable authority, target credential, operation, outcome, relevant time values and correlation reference where available.

Audit access MUST be separately authorized. Administrative access to infrastructure MUST NOT automatically grant authority to read protected institutional data or private key material.

Operational monitoring SHOULD detect unusual enrollment, repeated verification failures, stale revocation data, unexpected trust-store changes, abnormal key usage and incomplete revocation distribution.

### 5.17 Interoperability and migration

Implementations MUST expose the contract identity and version applicable to this decision. They MUST preserve required identifiers, semantics, provenance, authorization evidence and lifecycle meaning across integrations, migrations, backups and replicas.

Credential and key identifiers MUST be unambiguous within their declared uniqueness scope. Migration MUST preserve historical verification references or provide a documented, verifiable replacement evidence chain.

Unsupported versions, unknown security-critical semantics and ambiguous credential identities MUST fail safely. Implementations MUST NOT silently downgrade cryptographic profiles or discard revocation and provenance evidence.

## 6. Authority, ownership and security boundary

Implementations MUST apply this ADR consistently with the UEP Constitution and the applicable identity, tenancy, authorization, event, audit, privacy, safeguarding and offline synchronization contracts.

No tenant identifier, institution identifier, role, relationship, credential, device identity, signature or model output supplied by an untrusted party independently establishes authority.

Every protected operation MUST be evaluated at a trusted authorization boundary using server-resolved context and applicable policy. A credential proves only the cryptographic or identity relationship defined by its approved profile. It does not grant membership, delegation, institutional ownership or permission by itself.

The record-owning institution MUST remain explicit wherever authoritative institutional records are involved. Technical custody, hosting, integration, credential issuance or participation MUST NOT silently transfer ownership or authority.

## 7. Lifecycle and failure behavior

Implementations MUST define lifecycle states, transitions, expiry, suspension, revocation, correction, rejection, quarantine, recovery and retirement behavior for each applicable credential class.

Unknown, incomplete, conflicting, stale or unverifiable evidence MUST NOT be silently promoted to permission or authoritative institutional truth.

Where an outcome is uncertain, implementations MUST preserve the uncertainty and reconcile against the authoritative owner or provider before retrying or reporting completion. Failure behavior MUST be bounded, observable and auditable.

Implementations MUST make retry and recovery operations idempotent or provide equivalent safeguards against duplicate issuance, unintended reactivation, repeated trust-store changes and inconsistent revocation state.

## 8. Conformance requirements

A conforming implementation MUST demonstrate the applicable requirements of the approved version of this ADR. It MUST provide evidence for credential separation, ownership, lifecycle transitions, purpose limitation, trust establishment, revocation, compromise handling, historical verification, offline behavior, recovery, retention and interoperability.

Conformance evidence MUST include reproducible tests, documented security profiles, lifecycle state-transition evidence, authorization-boundary tests, failure-path tests and audit evidence.

A successful signature-verification test alone is insufficient to demonstrate conformance.

The scenarios below define proposed minimum verification coverage. They do not establish approval of this ADR or any unresolved security profile.

### 8.1 Proposed conformance scenarios

1. Credential-class separation: a device credential MUST NOT satisfy a human identity requirement.
2. Purpose limitation: an encryption key MUST NOT be accepted for a signing operation unless an approved profile explicitly permits that use.
3. Ownership scope: a credential issued for one institutional scope MUST NOT establish authority in another institution.
4. Enrollment integrity: an untrusted client MUST NOT enroll a device credential without the approved enrollment authority.
5. Lifecycle transition: an unauthorized or invalid state transition MUST be rejected and audited.
6. Rotation: replacing a key MUST preserve the identifiers and evidence needed for historical verification.
7. Revocation distribution: a replica receiving a revocation MUST prevent subsequent use according to the applicable policy and effective-time semantics.
8. Stale status: an offline verifier MUST NOT interpret stale or unavailable revocation information as fresh confirmation.
9. Compromise isolation: compromise of a device credential MUST trigger the applicable response without automatically asserting compromise of every human credential.
10. Trust-anchor bootstrap: an untrusted client-supplied trust anchor MUST NOT become trusted without the approved bootstrap process.
11. Trust-anchor emergency replacement: an emergency update MUST be attributable, authenticated, versioned and protected against unauthorized rollback.
12. Private-key protection: private key material MUST NOT appear in ordinary logs, synchronization records or verification reports.
13. Historical verification: a previously valid signature MUST be evaluated using its relevant historical credential and profile evidence, not merely current key status.
14. Offline event evidence: event-time credential status and freshness evidence MUST remain distinguishable from reconciliation-time status.
15. Reconnection: reconciliation MUST apply authoritative credential status without rewriting the original event time or silently changing event provenance.
16. Quarantine: unverifiable or conflicting credential evidence MUST remain rejected or quarantined until an authorized resolution.
17. Recovery: recovery MUST NOT reactivate a credential known or suspected to be compromised without an approved resolution process.
18. Retention and destruction: retirement and destruction MUST respect approved retention, legal holds and historical verification obligations without creating an unlimited personal-data retention exception.

## 9. Dependencies and related decisions

This ADR depends on and must be reviewed consistently with:

- UEP Constitution.
- UEP identity and tenancy contracts.
- UEP authorization and policy contracts.
- UEP event and audit contracts.
- UEP privacy and data protection requirements.
- UEP safeguarding requirements.
- UEP reliability and recovery requirements.
- UEP threat model and security risk register.
- UEP-ADR-002 — Tenant and institutional ownership.
- UEP-ADR-004 — Event envelope and integrity contract.
- UEP-ADR-005 — Authorization and policy enforcement.
- UEP-ADR-006 — Event ordering, idempotency, replay and conflict semantics.
- UEP-ADR-007 — Offline authorization grant format and freshness.
- UEP-ADR-009 — Privacy classification and retention.
- UEP-ADR-012 — Local runtime and edge deployment profile.
- UEP-ADR-019 — Authorization revocation consistency and commit-time enforcement.
- UEP Offline and Synchronization Architecture.

Listing a dependency does not imply that the referenced decision is approved. Conflicts MUST be resolved through the established governance process. This ADR MUST NOT silently override the UEP Constitution or an approved higher-authority contract.

## 10. Open decisions and required closure evidence

The following decisions remain open. Each requires an accountable subject-matter review and documented evidence before governance approval.

1. **Cryptographic profiles and algorithm lifecycle.** Accountable: security and cryptography authority. Required evidence: selected standards, algorithm and parameter profiles, minimum strengths, deprecation and migration policy, interoperability analysis and documented approval.
2. **Credential identifier scope and uniqueness.** Accountable: identity and protocol architecture owners. Required evidence: uniqueness domain, collision handling, identifier lifecycle, migration behavior and interoperability tests.
3. **Enrollment and issuer trust model.** Accountable: identity and institutional governance owners. Required evidence: issuer authority, bootstrap trust, enrollment assurance, institutional scope and unauthorized enrollment tests.
4. **Revocation freshness by risk class.** Accountable: security and offline architecture owners. Required evidence: risk categories, maximum stale-status windows, clock uncertainty treatment, distribution guarantees, failure behavior and offline conformance tests.
5. **Compromise response and historical impact.** Accountable: security incident response and records governance owners. Required evidence: compromise classification, effective-time policy, affected-event review, notification, evidence preservation and recovery procedures.
6. **Hardware-backed protection and software-only controls.** Accountable: security architecture owner. Required evidence: threat model, key protection requirements, supported hardware assumptions, compensating controls and residual-risk acceptance.
7. **Trust-anchor bootstrap and emergency replacement.** Accountable: security and trust governance owners. Required evidence: bootstrap authority, authenticated distribution, rotation, rollback prevention, emergency replacement and disconnected-replica recovery tests.
8. **Historical verification and archival evidence.** Accountable: event, records and cryptography owners. Required evidence: historical profile retention, credential chain preservation, verification reproducibility, archival format and lawful disposition policy.
9. **Retention, destruction and legal holds.** Accountable: privacy, legal and records governance owners. Required evidence: retention schedule, key destruction policy, legal-hold handling, replica and backup disposition, privacy review and audit evidence.
10. **Conformance and interoperability profile.** Accountable: UEP conformance and governance owners. Required evidence: approved test vectors, scenario results, version compatibility rules, independent implementation review and formal governance approval.

## 11. Alternatives considered

### 11.1 Delegate all cryptographic decisions to each implementation

Rejected as a complete protocol approach. Independent implementation choice without shared profiles would undermine interoperability, consistent trust evaluation and verifiable security expectations.

Implementations may select technologies only within approved profiles and MUST document any permitted implementation-specific controls.

### 11.2 Fix one permanent cryptographic algorithm suite in this ADR

Rejected. A permanent suite would create avoidable migration and obsolescence risk. Versioned, governed profiles provide a controlled path for cryptographic agility.

### 11.3 Treat device signatures as human authorization

Rejected. Device identity, human identity and authorization are separate claims requiring separate evidence and policy evaluation.

### 11.4 Treat unavailable revocation information as valid status

Rejected. Absence of current status evidence is uncertainty, not proof of validity. Risk-sensitive policy must govern offline operation and reconciliation.

### 11.5 Invalidate all historical evidence when a credential is revoked

Rejected as a universal rule. Revocation affects current trust and future use according to its effective time and scope. Historical evidence requires a separate evaluation using preserved event-time and verification evidence.

## 12. Security and privacy considerations

This ADR addresses credential theft, key extraction, device impersonation, unauthorized enrollment, malicious issuer behavior, stale revocation data, trust-store substitution, downgrade attacks, replay, compromised verification services and unsafe recovery.

Implementations MUST apply least privilege, separation of duties, authenticated lifecycle operations, protected key storage, bounded offline authority, auditable revocation and safe failure behavior.

Credential and verification metadata may expose personal, institutional or operational information. Implementations MUST minimize collection and disclosure, apply access controls and retention schedules, and avoid placing private key material or unnecessary personal data in audit and synchronization records.

Security controls MUST not bypass institutional authorization, safeguarding or privacy obligations. Independent security review is required before approval of concrete cryptographic profiles and deployment-sensitive parameters.

## 13. Operational requirements

Implementations SHOULD monitor credential issuance, enrollment, failed verification, expiry, revocation distribution, stale status, key rotation, trust-store changes, compromise response and recovery completion.

Operational indicators MUST distinguish successful cryptographic verification from successful authorization, institutional acceptance and completed business action.

Implementations SHOULD provide bounded recovery procedures for unavailable issuers, revocation services, trust stores and disconnected replicas. Recovery MUST preserve evidence and MUST NOT silently lower the required trust level.

## 14. Versioning and compatibility

This ADR is version 0.2.0 and supersedes the proposed version 0.1.0. The preserved original remains available for historical comparison.

Material changes to credential classes, authority boundaries, lifecycle semantics, revocation behavior, required evidence or conformance requirements MUST be versioned and reviewed through governance.

Implementations MUST identify the ADR and security-profile versions they support. Unknown security-critical versions MUST fail safely. Compatibility MUST NOT be achieved by silently weakening cryptographic or authorization requirements.

## 15. Approval and change control

Approval requires review by the designated UEP governance authority, confirmation of consistency with the UEP Constitution, security, privacy and safeguarding impact review where applicable, resolution or explicit acceptance of open decisions, and publication of the approved version.

The approver and approval date remain unassigned. This document remains a proposal for architecture review.

An implementation MUST NOT claim UEP conformance for the scope of UEP-ADR-008 unless it can demonstrate the normative requirements and verification scenarios defined by an approved version of this ADR. Until approval, this document does not establish a binding governance decision.
