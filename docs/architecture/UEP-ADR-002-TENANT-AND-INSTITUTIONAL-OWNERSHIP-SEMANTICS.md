# UEP-ADR-002 — Tenant and Institutional Ownership Semantics

**Document ID:** UEP-ADR-002
**Title:** Tenant and Institutional Ownership Semantics
**Record status:** Canonical source decision record
**Decision status:** Established architectural requirement — formal ADR approval unverified
**Version:** 0.1.0
**Date proposed:** 2026-11-19 (canonical record creation; original proposal date not established)
**Date decided:** Not formally decided
**Owner:** UEP protocol architecture; governance assignment pending
**Approver:** UEP governance authority; not yet constituted
**Authority scope:** UEP protocol
**Primary sources:** UEP-SAFEGUARDING-ARCHITECTURE.md, Section 20.4, ADR-002; UEP-IDENTITY-AND-TENANCY.md, identity invariants ID-001–ID-005
**Related specifications:** UEP Constitution; Authorization and Policy; Privacy; Event and Audit; UEP Architecture Decision Register
**Supersedes:** None
**Superseded by:** None

---

## 1. Purpose

This record establishes the canonical traceability record for the existing UEP architectural requirement separating tenant isolation from institutional identity, ownership, custody, access and accountability.

It resolves the historical identifier ambiguity surrounding Safeguarding Architecture ADR-002 and the previous UEP decision-register numbering.

This record preserves the existing source requirement. It does not claim formal governance approval, transfer institutional authority to a tenant, or establish that a tenant is necessarily one institution.

## 2. Context

A UEP tenant may host or support multiple independent institutions. Treating a tenant as if it were one institution can create unauthorized cross-institution access, ambiguous ownership, incorrect accountability and improper disclosure of institutional records.

Likewise, treating membership in a tenant as proof of authority over every institution in that tenant would collapse separate security, identity and institutional governance boundaries.

UEP must distinguish the platform or tenant isolation boundary from the institutions whose records, policies and responsibilities are represented within it.

## 3. Established architectural requirement

The Safeguarding Architecture states the following rule:

> One tenant MAY contain multiple independent institutions, but tenant membership never grants automatic authority across those institutions.

The tenant is a security and data-isolation boundary, not necessarily equivalent to one institution.

Each institution retains independent institutional identity, records, policies and permissions.

Every authoritative institutional safeguarding record must have an identifiable owning institution or an explicitly defined platform/system scope.

Record ownership, custody, access and institutional responsibility remain distinct. Cross-institution participation does not silently transfer ownership, authority or accountability.

This ADR records those existing requirements as one coherent architectural decision.

## 4. Identity and membership invariants

The Identity and Tenancy specification establishes the following source invariants:

- **ID-001:** Person identity is independent of institutional membership.
- **ID-002:** An account does not automatically grant institutional authority.
- **ID-003:** A person may have multiple independent memberships.
- **ID-004:** Membership permissions are scoped to their authorized context.
- **ID-005:** Revoking one membership does not revoke unrelated memberships.

These invariants mean:

1. A person is not identical to a tenant, institution, account, credential or membership.
2. A person may participate in multiple institutions through separately governed memberships.
3. A membership grants only the authority explicitly assigned within its scope.
4. Revocation or suspension in one institutional context must not silently remove or grant authority in another.
5. Authentication and account possession do not independently establish institutional authorization.

## 5. Ownership, custody and accountability

Implementations must distinguish at least the following concepts:

- **Tenant:** A security and data-isolation boundary within which services and data may be hosted.
- **Institution:** An independently governed educational or related organization with its own identity, policies, records and authority.
- **Record owner:** The institution or explicitly defined platform/system scope accountable for the authoritative record.
- **Data custodian or processor:** The party responsible for specified storage, processing or operational handling. Custody does not itself transfer ownership or institutional decision authority.
- **Participating institution:** An institution involved in a workflow or exchange without automatically becoming the record owner.
- **Accountable institution:** The institution responsible for a defined decision, obligation or workflow outcome.
- **Authorized actor:** A person or service permitted to perform a specific action within an explicitly evaluated scope.

A receiving institution, service provider, tenant administrator or platform operator must not acquire record ownership or institutional authority merely by hosting, receiving, processing or viewing data.

Where a platform or system is the legitimate owner of a technical record, that scope must be explicit and must not be used to obscure institutional accountability for institutional records.

## 6. Authorization and isolation consequences

Authorization must be evaluated using the relevant actor, membership, institution, resource, action, relationship, policy and context.

The implementation must not infer cross-institution permission from:

- Tenant membership alone.
- A role name without its institution and resource scope.
- Account ownership or successful authentication.
- Technical database access.
- Administrative responsibility for platform infrastructure.
- Participation in a shared workflow.
- Receipt or custody of an institutional record.

A tenant administrator must not automatically receive unrestricted access to every learner record or institutional operation in the tenant.

Cross-institution access must be explicitly authorized, purpose-scoped, limited to the necessary data and actions, attributable and auditable.

No implicit cross-tenant or cross-institution access is permitted.

## 7. Membership lifecycle and revocation

Membership creation, modification, suspension and revocation must be scoped to the relevant institution and authority.

Revoking a persons membership in Institution A must not automatically revoke an independent membership in Institution B.

Similarly, an active membership in Institution B must not restore or imply permissions in Institution A.

Changes to membership must not silently rewrite historical records or erase the provenance of actions previously performed.

Where a membership change affects an active workflow, the implementation must apply the relevant authorization and continuity rules without inventing authority or silently transferring responsibility.

## 8. Data exchange and institutional participation

Cross-institution data exchange does not itself transfer record ownership, custody, accountability or decision authority.

A data exchange must identify, as applicable:

- The source and owning institution.
- The receiving or participating institution.
- The authorized purpose and permitted actions.
- The legal or policy basis.
- The data scope and classification.
- The responsible actors and systems.
- Applicable retention and deletion obligations.
- Provenance and audit evidence.
- Any onward disclosure restrictions.

A receiving institution must not treat receipt as permission for unrestricted reuse, onward disclosure or alteration of the authoritative record belonging to the source institution.

Where a workflow requires a transfer of ownership or responsibility, that transfer must be explicit, authorized and evidenced under the applicable domain contract.

## 9. Security, privacy and audit requirements

Implementations must enforce tenant isolation and institution-level authorization independently.

They must preserve evidence of:

- The actor and applicable identity.
- The active institutional membership and its scope.
- The tenant and institutional context.
- The resource and record owner.
- The action and purpose.
- The authorization decision and relevant policy.
- The time and provenance of the operation.
- Any cross-institution participation or exchange.

Technical access to a database, storage system or service does not itself establish permission to read or modify institutional records.

Platform operators and data custodians remain subject to least privilege, purpose limitation, access controls and audit requirements.

## 10. Decision and approval status

This ADR records requirements already present in the Safeguarding Architecture and Identity and Tenancy specification.

The source Safeguarding Architecture describes ADR-002 as an adopted rule. However, the governance evidence reviewed for this reconciliation does not establish a constituted UEP approving authority or a formal approval record for this ADR.

Accordingly:

- The substantive tenant and institutional ownership requirements remain established in the current architecture.
- Identity invariants ID-001–ID-005 remain traceable source requirements.
- The canonical identifier UEP-ADR-002 is assigned to this subject.
- Historical ADR numbering is resolved through the canonical decision register.
- No formal approval date or approving authority is asserted.
- This record does not retrospectively approve its source specifications.

**Decision status:** Established architectural requirement — formal ADR approval unverified.

The requirement must not be treated as optional merely because formal approval evidence remains unverified.

## 11. Verification and conformance implications

An implementation or conformance assessment should verify that:

1. One tenant can contain multiple independent institutions without collapsing their authority boundaries.
2. Tenant membership alone cannot authorize access across institutions.
3. Person identity remains independent of institutional membership.
4. A person can hold multiple independent memberships.
5. Revoking one membership does not revoke unrelated memberships.
6. Account possession and authentication do not independently grant institutional authority.
7. Every authoritative institutional record identifies its owning institution or explicit platform/system scope.
8. Custody, processing, participation and receipt do not silently transfer ownership.
9. Tenant administrators do not automatically receive unrestricted learner-record access.
10. Cross-institution exchanges preserve purpose, authorization, provenance and accountability.
11. Unauthorized cross-institution access is denied and auditable.
12. Membership changes do not silently rewrite historical institutional evidence.

These are verification requirements. This ADR does not claim that an implementation has passed them.

## 12. Dependencies and relationships

- UEP Constitution, including its authority hierarchy and governance-establishment requirements.
- UEP Identity and Tenancy specification, invariants ID-001–ID-005.
- UEP Safeguarding Architecture, Section 20.4, ADR-002.
- UEP Authorization and Policy specification.
- UEP Privacy Architecture.
- UEP Event and Audit specification.
- UEP-ADR-009, privacy classification and retention.
- UEP-ADR-010, cross-institution data exchange authority.
- UEP-ADR-016, data portability and export.

This ADR does not replace the detailed contracts in those specifications or approve the related ADRs.

## 13. Review and change control

This record must be reviewed when:

- Tenant or institutional identity semantics change.
- Ownership, custody or accountability contracts change.
- Cross-institution exchange requirements change.
- Membership or authorization semantics change.
- A security or privacy assessment identifies an isolation weakness.
- Applicable law materially changes institutional data responsibilities.
- Conformance evidence reveals an ambiguity or unenforceable boundary.

Changes must preserve the historical requirement, identify affected specifications and implementations, and retain approval evidence required by the applicable governance process.

## 14. Final rule

A tenant is not necessarily an institution.

A person is not a membership.

An account is not institutional authority.

Custody is not ownership.

Participation is not accountability.

Receipt is not authorization.

Membership in one institution does not grant authority over another.

These distinctions are foundational UEP isolation and institutional-governance requirements.

---

**End of UEP-ADR-002 — Tenant and Institutional Ownership Semantics**
