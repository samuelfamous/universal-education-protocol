# UEP Privacy and Data Protection Architecture

**Document ID:** UEP-PRIVACY-001
**Version:** 0.1.0
**Status:** Proposed for Architecture Review
**Authority:** Subordinate to the UEP Constitution and applicable law
**Scope:** UEP protocol and conforming implementations

## 1. Purpose

This specification establishes protocol-level privacy and data-protection requirements. It defines how implementations classify, minimize, use, disclose, retain, correct, export and dispose of information while preserving institutional accountability and educational integrity.

It supplements, and does not replace, UEP Identity and Tenancy, Authorization and Policy, Event and Audit, and Safeguarding specifications.

## 2. Authority and interpretation

Applicable law takes precedence. The UEP Constitution establishes protocol authority. This specification defines privacy and data-protection contracts. Domain specifications define domain-specific application. Institutional policies may impose stricter controls but MUST NOT weaken mandatory UEP requirements.

Normative terms MUST, MUST NOT, SHOULD, SHOULD NOT and MAY have the meanings assigned by the UEP Constitution.

## 3. Foundational principles

1. Purpose limitation: personal data MUST be processed only for a declared, authorized and legitimate purpose.
2. Data minimization: collect and disclose only what is necessary for that purpose.
3. Least privilege: access MUST be limited by actor, resource, institution, purpose, action and applicable context.
4. Accountability: material processing and disclosure decisions MUST be attributable and auditable.
5. Privacy by default: new resources MUST default to the least permissive reasonable state.
6. Accuracy and correction: inaccurate records MUST have a governed correction path.
7. Lifecycle governance: retention, deletion, anonymization, legal hold and archival requirements MUST be explicit.
8. No secondary authority: a projection, export, cache or AI-generated inference MUST NOT silently become authoritative institutional truth.

## 4. Data classification

Each implementation MUST define a classification taxonomy that maps to at least these protection levels:

| Level | Description | Minimum handling |
|---|---|---|
| Public | Approved for unrestricted public disclosure | Integrity and publication approval |
| Internal | Non-public operational information | Authenticated access and controlled distribution |
| Confidential | Personal or institution-sensitive information | Purpose-scoped authorization, encryption and audit |
| Restricted | Highly sensitive safeguarding, identity, health, financial, credential or similarly sensitive information | Strong access controls, explicit purpose, enhanced audit, minimized disclosure and additional safeguards |

Classification MUST be assigned to data categories and, where needed, individual records or fields. Unknown classification MUST NOT be treated as Public. Implementations MAY define stricter categories and jurisdiction-specific overlays.

## 5. Purpose and processing contract

A processing operation MUST be associated with:

- declared purpose identifier and human-readable description;
- accountable organization or institution;
- authorized actor or service identity;
- data categories and resources accessed;
- legal, policy or other applicable authority;
- permitted actions and recipients;
- retention rule or review point;
- applicable jurisdiction and restrictions.

A broad role assignment alone is insufficient to establish purpose authorization. Purpose MUST be evaluated with the authorization model.

## 6. Collection and disclosure

Implementations MUST avoid collecting fields that are not needed for a documented purpose. Interfaces MUST explain material collection and sharing in understandable language appropriate to the user and context.

Disclosure MUST be evaluated independently from collection. A user who may view a record does not automatically have permission to export, redistribute, publish or disclose it to another institution.

Cross-institution exchange MUST identify the sending authority, receiving authority, purpose, data scope, transfer basis, and applicable restrictions. Recipient access MUST NOT be inferred from possession of a copy.

## 7. Consent and other authority

Consent is one possible legal or policy basis; it is not a universal substitute for authority. Implementations MUST distinguish consent from contract, legal obligation, vital interests, public task, institutional authority, relationship, delegation and other jurisdictionally recognized bases.

Consent records MUST identify subject, actor, purpose, scope, version, effective time, expiry where applicable, withdrawal and evidence. Consent MUST NOT be inferred from silence, relationship, account ownership or acceptance of unrelated terms.

Withdrawal MUST trigger the applicable prospective processing restrictions and downstream review. It does not automatically erase records that must lawfully be retained.

## 8. Sensitive and safeguarding information

Safeguarding information MUST be protected according to its sensitivity and the UEP Safeguarding Architecture. Access MUST be need-to-know, purpose-specific, attributable and reviewable.

Privacy controls MUST NOT obstruct a legally required or properly authorized safeguarding response. Conversely, an emergency label MUST NOT create unrestricted access. Break-glass access requires scope, justification, attribution, time limitation, audit and retrospective review.

## 9. Derived data, analytics and AI

Derived attributes, scores, predictions, profiles and AI outputs MUST be labeled as derived and retain source lineage, model or method version, generation time, purpose and limitations.

An inference MUST NOT be represented as a verified fact. Automated recommendations MUST NOT independently exercise institutional authority where human or institutional decision-making is required by the relevant domain specification.

Training or product-improvement use MUST have a separately documented authority and governance path. Data access for one educational purpose MUST NOT silently authorize unrelated model training or commercial reuse.

## 10. Retention, deletion and legal hold

Every authoritative data category MUST have a retention schedule or explicit determination process. Retention MUST account for applicable law, educational record requirements, safeguarding obligations, financial rules, dispute periods and institutional policy.

Deletion, anonymization, archival, correction and legal hold are distinct operations. A legal hold MUST identify authority, scope, start time, responsible custodian and release condition. An append-only audit requirement does not justify retaining every underlying personal-data field indefinitely.

Where deletion of an event is not permitted, implementations SHOULD minimize or cryptographically unlink personal data where lawful and technically appropriate, while preserving required evidence and referential integrity.

## 11. Data subject rights and requests

Implementations MUST provide governed workflows, as applicable by jurisdiction, for access, correction, portability, objection, restriction, deletion and review requests.

A request MUST be authenticated and evaluated against identity, authority, record ownership, third-party rights, legal restrictions and safeguarding considerations. The system MUST record decision, scope, responsible authority, completion evidence and reasons for denial or limitation.

## 12. Cross-border and jurisdictional controls

Implementations MUST support jurisdiction-specific processing restrictions, data residency requirements, transfer mechanisms, retention rules and disclosure limitations. A global platform MUST NOT assume one jurisdiction's legal basis applies everywhere.

## 13. Security requirements

Personal data MUST be protected in transit and at rest using current, appropriately managed cryptographic controls. Secrets and keys MUST be separated from application data and access-controlled. Sensitive access MUST be logged without unnecessarily copying sensitive payloads into logs.

Logs, telemetry, crash reports, support tools, backups, search indexes and analytics stores are data-processing surfaces and MUST follow the same classification and retention requirements.

## 14. Verification scenarios

- A teacher can access only learner records required for an assigned teaching purpose.
- A parent relationship does not grant access to every record or every institution.
- A data export is blocked when the actor can view but cannot disclose the data.
- A derived risk score is labeled as an inference and retains provenance.
- A safeguarding responder receives properly scoped emergency access, with retrospective review.
- A deletion request is evaluated against retention duties and legal holds.
- A cross-border transfer is rejected when required transfer authority is absent.
- A withdrawn consent does not erase records subject to a valid retention obligation.

## 15. Acceptance criteria

1. Every classified data category has handling requirements.
2. Every processing operation can identify purpose and accountable authority.
3. Authorization distinguishes view, use, export, disclosure and publication.
4. Retention and legal hold are separately modeled.
5. Data subject requests have traceable decisions.
6. Derived data preserves lineage and is not silently promoted to fact.
7. Logs and secondary stores are included in privacy controls.
8. Jurisdictional controls can be applied without changing the protocol kernel.

## 16. Deferred decisions

Detailed jurisdictional schedules, encryption algorithms, key-management products, data residency topology, anonymization thresholds and request service-level targets require deployment- and jurisdiction-specific specifications.

## 17. Final rule

Privacy is an enforceable property of purpose, authority, data lifecycle and system behavior—not merely a user-interface setting or policy statement.
