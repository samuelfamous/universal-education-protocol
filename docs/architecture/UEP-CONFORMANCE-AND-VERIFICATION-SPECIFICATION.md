# UEP Conformance and Verification Specification

**Document ID:** UEP-CONFORMANCE-001
**Version:** 0.1.0
**Status:** Proposed for Architecture Review

## 1. Purpose

This specification defines how an implementation demonstrates that it conforms to UEP. Conformance is evidence-based and scoped; it is not established by marketing claims, schema validation alone or use of a particular vendor product.

## 2. Conformance principles

1. Conformance MUST be assessed against a named UEP version and applicable specification set.
2. Requirements MUST be traceable to tests or documented justified exclusions.
3. Security, privacy, tenancy and safeguarding requirements are mandatory where applicable.
4. Tests MUST include negative cases and failure conditions.
5. A passing test suite does not prove absence of all vulnerabilities.
6. Conformance claims MUST identify implementation scope and limitations.

## 3. Conformance profiles

A future conformance program SHOULD define profiles such as:
- Core protocol participant;
- Identity and tenancy;
- Authorization and policy;
- Event and audit;
- Safeguarding;
- Offline-capable participant;
- Interoperability provider;
- OmniEd product implementation.

Profiles MUST state required specifications, optional capabilities, test suites and exclusions. A profile MUST NOT omit mandatory requirements applicable to its declared use.

## 4. Requirement traceability

Every normative requirement MUST have:
- stable requirement identifier;
- source document and version;
- applicability condition;
- implementation owner;
- verification method;
- expected result;
- evidence location;
- status and exception reference, if any.

An exception MUST have authority, rationale, scope, duration, review date and compensating controls. Exceptions cannot waive law or higher-level mandatory requirements.

## 5. Verification methods

Acceptable methods include:
- schema and contract tests;
- unit and property-based tests;
- integration and end-to-end tests;
- authorization and tenant-isolation tests;
- security testing and penetration testing;
- offline and fault-injection testing;
- device enrollment and revocation tests;
- operational restore and disaster-recovery exercises;
- human workflow review and institutional acceptance testing.

The method MUST match the risk. A high-impact safeguarding control cannot be verified only by a unit test of a helper function.

## 6. Core protocol verification areas

### 6.1 Identity and tenancy
Verify person/account separation, membership lifecycle, tenant isolation, institution ownership, service identities and revocation.

### 6.2 Authorization
Verify default deny, policy combination, resource ownership, purpose, delegation, separation of duties, freshness, break-glass and offline grants.

### 6.3 Event and audit
Verify unique identifiers, idempotency, payload integrity, time semantics, provenance, corrections, retention and separation of event and audit records.

### 6.4 Safeguarding
Verify responsibility assignment, eligibility, transfer, acknowledgment versus completion, emergency procedure, room terminal requirements, outage fallback and audit.

### 6.5 Privacy
Verify classification, minimization, purpose limitation, export authorization, retention, legal hold and rights request workflows.

### 6.6 Interoperability
Verify contract versioning, semantic mapping, source identity, error handling, retry safety and cross-institution boundaries.

### 6.7 Offline operation
Verify grant expiry, device revocation, duplicate delivery, conflicts, synchronization recovery and user-visible pending state.

## 7. Mandatory negative testing

Implementations MUST test that:
- client-supplied tenant identifiers cannot change authority;
- membership in one institution does not grant access to another;
- viewing permission does not imply export or disclosure permission;
- a valid signature does not bypass authorization;
- a trusted device does not authorize an unapproved actor;
- a notification acknowledgment does not complete a responsibility transfer;
- an AI recommendation does not become an official outcome without the required authority;
- a general-purpose phone does not satisfy dedicated Classroom Safeguarding Terminal requirements;
- stale or missing data does not silently become a valid zero or completed outcome.

## 8. Evidence and reporting

A conformance report MUST identify implementation name and version, UEP version, profiles assessed, tests executed, results, exclusions, known limitations, unresolved risks, assessor and date.

Evidence MUST be reproducible where practical and protected according to its classification. Test fixtures MUST NOT expose real learner data unnecessarily.

## 9. Change and regression testing

A change to a normative contract MUST trigger impact analysis and regression testing for dependent contracts. Implementations MUST maintain compatibility tests for supported versions.

A specification update MUST identify affected requirements and migration expectations.

## 10. Certification and claims

Any certification or registry program requires separately approved governance, assessor qualifications, impartiality rules, appeals, renewal, suspension and revocation. Until such a program exists, implementations may publish a self-assessment but MUST NOT imply official UEP certification.

## 11. Verification scenarios

- An implementation passes schema tests but fails tenant isolation; it does not pass the relevant profile.
- An offline participant replays an event without duplicate effect.
- A safeguarding workflow records a responsibility handoff only after required acceptance.
- A product labels a recommendation as derived rather than official.
- A terminal is missing from a supervised room; ordinary activity activation is rejected or held.
- A new contract version is tested against supported prior consumers.
- A self-assessment accurately reports excluded capabilities.

## 12. Acceptance criteria

1. Conformance is scoped to a named version and profile.
2. Requirements map to verification evidence.
3. Negative and failure-mode tests are included.
4. High-risk requirements use risk-appropriate methods.
5. Exceptions are governed and traceable.
6. Reports disclose limitations and exclusions.
7. Certification claims are governed and not self-invented.
8. Specification changes trigger impact and regression analysis.

## 13. Deferred decisions

Profile names, test harness implementation, certification body, assessor rules, registry, badge use and renewal intervals require governance approval.

## 14. Final rule

Conformance is demonstrated by repeatable evidence that an implementation honors UEP contracts, including under adversarial, offline and failure conditions.
