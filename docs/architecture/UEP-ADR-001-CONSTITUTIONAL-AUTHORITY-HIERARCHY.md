# UEP-ADR-001 — Constitutional Authority Hierarchy

**Document ID:** UEP-ADR-001
**Title:** Constitutional Authority Hierarchy
**Record status:** Canonical source decision record
**Decision status:** Established constitutional requirement — formal ADR approval unverified
**Version:** 0.1.0
**Date proposed:** 2026-11-19 (canonical record creation; original proposal date not established)
**Date decided:** Not formally decided
**Owner:** UEP protocol architecture; governance assignment pending
**Approver:** UEP governance authority; not yet constituted
**Authority scope:** UEP protocol
**Primary source:** UEP-CONSTITUTION.md, Sections 12 and 16.1–16.6
**Related specifications:** UEP Constitution; UEP Architecture Governance Baseline; UEP Architecture Review, Approval and Release Governance
**Supersedes:** None
**Superseded by:** None

---

## 1. Purpose

This record establishes the canonical traceability record for the constitutional authority hierarchy already expressed in the UEP Constitution.

The record resolves the historical identifier ambiguity surrounding Constitution ADR-001 and the earlier UEP decision-register numbering.

It records the existing constitutional requirement. It does not claim that a constituted UEP governance authority has formally approved this ADR.

The Constitution remains the primary source of the requirement. This ADR does not replace, amend, weaken or independently approve the Constitution.

## 2. Context

Independent UEP implementations need a consistent method for determining which requirements govern when law, constitutional rules, domain specifications, institutional policies, application configuration and user preferences interact.

Without an explicit hierarchy, an implementation could incorrectly allow a lower-authority policy, configuration setting or user preference to override a mandatory protocol requirement.

The Constitution addresses this problem through its authority model, interpretation rules, conflict-resolution process, exception controls and governance-establishment requirements.

## 3. Established constitutional requirement

The existing constitutional hierarchy is:

1. **Applicable law and legally binding obligations.** Statutes, regulations, binding court orders and other legally enforceable obligations govern within their lawful jurisdiction and scope. A legal obligation must not be generalized beyond that scope.
2. **UEP Constitution.** The Constitution establishes foundational protocol invariants, boundaries, governance rules and the normative authority model. UEP domain specifications must conform to it.
3. **UEP domain specifications.** Domain specifications define specialized mandatory and optional contracts. They may add domain-specific requirements and strengthen constitutional protections, but must not silently weaken or contradict a constitutional invariant.
4. **Approved institutional policies.** Institutional policies may select permitted options and impose stricter requirements where law and UEP allow. They must not weaken applicable law or mandatory UEP requirements.
5. **Application and deployment configuration.** Configuration may select supported capabilities and operational settings within the authority granted by higher-level requirements. It must not create authority or disable mandatory controls.
6. **User preferences.** Preferences may affect personal experience and optional behavior only. They must not change institutional truth, access authority, legal obligations or mandatory controls.

This hierarchy is scoped. Applicable law must be identified for the relevant jurisdiction and subject matter. The hierarchy does not assert that every legal obligation has global territorial effect.

## 4. Interpretation requirements

The existing constitutional interpretation rules are preserved:

- A lower authority level must not override a higher-level mandatory requirement.
- A domain specification may strengthen a constitutional requirement when the additional restriction is within its domain and does not conflict with applicable law.
- Institutional policies may strengthen requirements where permitted, but cannot grant an exception to a mandatory UEP invariant by themselves.
- Application configuration must not grant permissions prohibited by applicable policy or protocol requirements.
- User preferences must never be interpreted as authorization.
- A more specific requirement may refine a general requirement only when it remains consistent with the higher-level authority.
- A conflict between requirements at the same authority level must not be resolved merely by selecting the newest, easiest or least restrictive interpretation. It must be referred to the responsible governance authority and documented.

## 5. Conflict-resolution requirements

When a potential conflict is identified, the responsible implementation or governance authority must:

1. Preserve the exact text, identifiers, versions and sources of the conflicting requirements.
2. Identify affected jurisdictions, institutions, domains, actors, resources and operations.
3. Determine whether the conflict is real or whether the requirements address different scopes or conditions.
4. Identify the authority level of each requirement.
5. Obtain legal review when an applicable legal obligation is involved or reasonably uncertain.
6. Apply the governing requirement only within its proper scope.
7. Record the decision, rationale, evidence, approver, affected implementations, safeguards and review conditions.
8. Update affected specifications and conformance tests through controlled change management when the protocol itself must change.

An unresolved conflict affecting a sensitive or safety-critical operation must not be silently interpreted as permission. The implementation must use the applicable safe fallback, restrict the affected operation when required and escalate the conflict for authorized resolution.

## 6. Exceptions and jurisdictional deviations

An exception is not an informal configuration override.

Any permitted exception or jurisdictional deviation must identify:

- The legal or governance authority supporting it.
- The exact requirement and scope affected.
- The affected jurisdiction, institution, capability and data.
- The reason the exception is necessary.
- The controls and protections that remain in force.
- The approving authority and accountable owner.
- The effective date and expiry or review condition.
- The evidence and audit records required.

An exception must be no broader or longer than necessary. It must not waive unrelated requirements or conceal a nonconforming implementation.

## 7. Architecture governance requirements

Significant architectural decisions must be documented with their problem statement, context, options, decision, rationale, security and operational implications, affected specifications, conformance and migration implications, consequences, approving authority and revisit conditions.

Normative changes must be versioned and reviewed for their impact on independent implementations.

Implementation convenience must not silently override a constitutional security or domain boundary.

## 8. Establishment and limits of governance authority

UEP governance authority must be established through a legitimate, documented and traceable founding or appointment process.

The existence of a governance charter, architecture document, repository, proposed council or published membership list does not by itself establish an authorized governance body.

No document author, founder, implementer, commercial organization or proposed governance member acquires permanent constitutional or protocol approval authority solely through authorship, participation, infrastructure ownership or publication.

Any temporary founding stewardship must identify its source of authority, responsible individuals or organizations, exact mandate, scope, limitations, conflicts of interest, effective date, expiry or transition condition, independent review and succession process.

Temporary stewardship must not claim permanent constitutional legitimacy or approve matters outside its documented mandate.

UEP protocol governance is limited to the authority established for the UEP protocol, its specifications, normative contracts, protocol versions and associated conformance governance. It does not acquire institutional decision authority merely because an institution implements UEP.

Formal approval requires an authority that has actually been established, a mandate covering the decision, compliance with the applicable procedure and retained approval evidence.

## 9. Decision and approval status

This ADR records an existing constitutional requirement and its source.

The following status distinctions are mandatory for interpreting this record:

- The authority hierarchy is present in the revised constitutional draft.
- The Constitution identifies this requirement as ADR-001 incorporated.
- The Constitution remains a draft pending architecture review.
- The proposed governance framework does not establish its own approving authority.
- No formal ADR approval evidence has been established by the source records reviewed for this reconciliation.
- The date on which the original requirement was first proposed or formally decided has not been established.
- This canonical record does not retrospectively approve the Constitution or this ADR.

**Decision status:** Established constitutional requirement — formal ADR approval unverified.

The requirement remains part of the current UEP architectural baseline. Its inclusion here does not independently complete a formal approval process.

## 10. Consequences

### 10.1 Positive consequences

- Independent implementations have a common authority hierarchy.
- Lower-authority configuration cannot silently weaken mandatory protocol protections.
- Legal obligations are scoped to their applicable jurisdiction and subject matter.
- Conflicts and exceptions require traceable evidence and accountable review.
- Governance authority cannot be inferred from authorship or publication.
- The distinction between an established requirement and a formally approved ADR is explicit.

### 10.2 Constraints and costs

- Implementations must retain requirement provenance and authority context.
- Material conflicts may require legal or governance escalation.
- Governance approval cannot be simulated by technical review or repository publication.
- Future amendments require controlled versioning and compatibility analysis.

## 11. Verification and conformance implications

An implementation or conformance assessment should verify that:

1. A lower-authority configuration cannot disable a mandatory constitutional control.
2. User preferences cannot grant institutional authority or authorization.
3. Institutional policies cannot waive mandatory UEP invariants.
4. Domain specifications do not silently contradict constitutional requirements.
5. Applicable legal obligations are evaluated within their established jurisdiction and scope.
6. Same-level material conflicts are escalated and documented.
7. Exceptions identify the supporting authority, scope, safeguards, accountable owner and review condition.
8. Proposed governance documents are not treated as proof that an approving authority exists.
9. Formal ADR approval records identify the approving body, its mandate, procedure, decision, date and evidence.
10. Changes preserve traceability for independent implementations.

These are verification requirements. This ADR does not claim that an implementation has passed them.

## 12. Dependencies and relationships

- UEP Constitution, especially Sections 12 and 16.1–16.6.
- UEP Architecture Review, Approval and Release Governance.
- UEP-OmniEd Architecture Governance Baseline.
- UEP Architecture Decision Register.
- UEP Constitutional Invariant Enforcement and Verification.

This ADR is foundational to interpretation of other UEP architectural decisions. It does not grant approval to any other ADR.

## 13. Review and change control

This record must be reviewed when:

- The Constitution authority hierarchy changes.
- Applicable law creates a material conflict with a constitutional requirement.
- Governance authority is formally established or its mandate changes.
- A material authority conflict is identified.
- A proposed amendment changes the authority of independent implementations.
- Conformance evidence reveals that the hierarchy cannot be reliably interpreted or enforced.

Any change must preserve the previous record, identify affected specifications and implementations, and retain the approval evidence required by the applicable governance process.

## 14. Final rule

A requirement appearing in the Constitution is not proof that a governance authority formally approved it.

A canonical ADR identifier is not approval.

A proposed governance body is not an established authority.

The authority hierarchy must remain explicit, scoped, traceable and enforceable. No lower-authority policy, configuration or preference may silently override a higher-authority mandatory requirement.

---

**End of UEP-ADR-001 — Constitutional Authority Hierarchy**
