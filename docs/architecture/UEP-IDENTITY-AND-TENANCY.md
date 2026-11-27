# UEP Identity and Tenancy Specification

**Document ID:** UEP-IDENTITY-001
**Document status:** Proposed for architecture review
**Version:** 0.2.0
**Architecture phase:** Phase 0 — Constitutional Architecture
**Parent specification:** UEP-CONSTITUTION.md
**Supersedes:** Version 0.1.0

---

## 1. Purpose

This specification defines how UEP represents people, accounts, organizations, institutions, tenants, memberships, relationships, roles, permissions, resource ownership, and authorization decisions.

Its primary purpose is to ensure that:

- A person's identity is independent of institutional membership.
- One person can participate in multiple institutions.
- One tenant may contain multiple independent institutions.
- Institutional permissions remain scoped to their authorized institution and context.
- Sharing a tenant does not grant automatic authority across institutions.
- Every authoritative institutional record has an identifiable owning institution.
- One tenant cannot access another tenant's resources by manipulating identifiers or requests.
- Revocation takes effect across applicable sessions and devices.
- Offline operation does not silently bypass authorization.
- Sensitive identity, institutional, and relationship information is protected.

This document defines domain contracts and security invariants.

It does not prescribe a specific programming language, database, authentication provider, or deployment architecture.

## 2. Foundational Identity Principles

### 2.1 Person and account are different concepts

A Person represents a human being.

An Account represents an identity used to authenticate to a system.

A person may have an account, multiple permitted authentication methods, or no account at all.

For example, a young child may have a Person record without having login credentials.

The child's parent or guardian may have a separate Account.

A person's identity must not be defined by their username, email address, telephone number, or institutional identifier.

### 2.2 Identity is independent of institutional membership

A person may have relationships with multiple institutions.

For example:

- Teacher at School A
- Parent at School B
- Student at University C
- Authorized visitor at Institution D

These relationships must remain independently governed.

Revoking one institutional membership must not automatically destroy the person's identity, account, or unrelated memberships.

Membership at one institution must not imply membership or authority at another institution merely because both institutions belong to the same tenant or organization.

### 2.3 Avoid unnecessary global identity linkage

UEP must not require every implementation to create a universally searchable global directory of all people.

Implementations may use tenant-scoped person records, institution-scoped person records, federated identity references, or another privacy-preserving identity model.

Cross-institution identity linkage must have a legitimate purpose, appropriate authority, and applicable privacy safeguards.

Institutions must not gain access to another institution's private person records merely because both records might represent the same human being.

Identity correlation must be purpose-limited, auditable, and subject to applicable law and policy.

## 3. Canonical Domain Concepts

### 3.1 Person

Represents a human being.

Potential attributes include:

- Person identifier
- Display name
- Relevant identity attributes
- Record status
- Creation metadata
- Provenance references

Requirements:

- Identifiers must be stable within their defined identity scope.
- A Person record must not itself grant permissions.
- Sensitive attributes must be minimized.
- Duplicate identity resolution must be controlled and auditable.
- Merging or linking records must preserve provenance and applicable institutional boundaries.
- A person may have records or representations in more than one institution without those records becoming universally accessible.

### 3.2 Account

Represents a system authentication identity.

Potential attributes include:

- Account identifier
- Person reference, where applicable
- Authentication provider reference
- Account status
- Authentication methods
- Security recovery state
- Creation and lifecycle metadata

Requirements:

- Credentials must not be stored as plaintext.
- Authentication secrets must be handled by appropriate security mechanisms.
- Account suspension and account deletion must be distinct operations.
- An account must not automatically receive institutional privileges.
- An account may exist without a Person record when the implementation supports non-human service identities.
- Account authentication must not establish institutional membership or resource authority by itself.

### 3.3 Organization

Represents a legal, administrative, or operational organizational entity.

Examples:

- Education provider
- School group
- University
- Education authority
- Department
- Independent institution

An organization may have a hierarchy of subordinate organizations.

An organization may operate, govern, or administer one or more institutions.

Organization hierarchy does not automatically imply unrestricted data access.

A parent organization may have administrative responsibilities across subordinate institutions only where those responsibilities and permissions have been explicitly established.

Organization membership, organizational hierarchy, and institutional authority are separate concepts.

### 3.4 Institution

Represents an educational or institutional operating entity.

Examples:

- School
- College
- University
- Daycare
- Training center

An institution may contain multiple campuses, buildings, departments, and operational units.

Each institution must have a distinct institutional identity within its governing tenant.

An institution must have independently identifiable:

- Institutional identifier
- Governing organization, where applicable
- Institutional status
- Applicable policies
- Membership and role scopes
- Authoritative institutional records
- Record ownership and provenance rules
- Operational and safeguarding responsibilities

Two institutions may share a tenant without becoming the same institution.

Sharing a tenant must not merge their institutional identities, policies, memberships, records, or responsibilities.

### 3.5 Tenant

Represents a logical security and data-isolation boundary.

A tenant determines the outer context in which protected resources, operations, policies, and memberships are governed.

A tenant may correspond to:

- One independent institution
- A group of institutions operating under a shared administrative or security boundary
- Another explicitly defined administrative boundary

A tenant may contain multiple independent institutions.

When a tenant contains multiple institutions, each institution must retain institution-level isolation and authorization.

Tenant membership or tenant-level administrative access must not automatically grant access to every institution or every institutional record.

Tenant boundaries must be deliberate. They must not be inferred solely from an institution's name or physical location.

A campus is not automatically a separate tenant or institution. Its classification must be explicitly defined by the institutional model.

Tenant isolation and institution-level isolation are complementary requirements:

- Tenant isolation prevents unauthorized access across tenant boundaries.
- Institution-level isolation prevents unauthorized access between institutions sharing a tenant.

### 3.6 Membership

Represents a person's or service identity's participation in a specific institutional or explicitly defined tenant-level context.

Examples:

- Teacher at School A
- Student at School A
- Parent at School B
- Administrator at University C
- Authorized service identity for a defined institutional workflow

A membership has its own lifecycle and authorization context.

Potential attributes include:

- Membership identifier
- Tenant identifier
- Institution identifier, where institution-scoped
- Person or account reference
- Membership purpose
- Membership status
- Effective start and end times
- Institutional classification
- Provenance and approval references

Membership requirements:

- An institution-scoped membership must identify its institution.
- The tenant context must be established and verified independently.
- A membership must not be treated as a global role.
- Membership at one institution must not imply membership at another institution.
- Membership must have an explicit scope and lifecycle.
- Tenant-level membership, where supported, must not automatically imply institutional membership.
- Any authority delegated from a membership must remain within its permitted scope.

Where an implementation supports tenant-level administrative memberships, their permissions must be explicitly defined. They must not silently inherit unrestricted access to every institution.

### 3.7 Relationship

Represents a meaningful connection between identities or resources.

Examples:

- Guardian to child
- Teacher to assigned classroom
- Student to course
- Employee to department
- Driver to assigned transport trip

A relationship may have:

- Relationship identifier
- Relationship type
- Source identity or resource
- Target identity or resource
- Tenant scope
- Institution scope, where applicable
- Effective period
- Status
- Evidence references
- Permission implications

A relationship does not automatically grant every possible action.

For example, a parent relationship does not automatically establish unrestricted authority to collect a child. Collection permissions, custody restrictions, verification requirements, and applicable institutional policies must also be evaluated.

A relationship established by one institution must not automatically become an authoritative relationship in another institution.

Where relationships are shared or relied upon by multiple institutions, the source, verification status, permitted purpose, and receiving institution's authority to rely on the information must be explicit.

### 3.8 Role

Represents a named responsibility or function within a defined authorization context.

Examples:

- Teacher
- Parent
- Student
- Administrator
- Safeguarding officer
- Transport driver

Roles must be assigned within an explicit scope.

The same person may hold different roles in different institutions or within different operational contexts of one institution.

A role is not proof of unrestricted authority.

A role assigned at one institution must not automatically apply to another institution within the same tenant.

Tenant-level roles, where supported, must have explicitly defined authority and must not bypass institution-level restrictions.

### 3.9 Permission

Represents an allowed operation or capability.

Examples:

- `student.record.read`
- `attendance.record.create`
- `attendance.record.correct`
- `pickup.request.create`
- `pickup.handover.confirm`
- `institution.membership.revoke`

Permissions must identify the action being controlled.

Permission assignment must have an explicit scope and applicable conditions.

The scope must identify the relevant tenant and, where applicable, institution, resource, action, purpose, and effective period.

A permission granted for one institution must not authorize the same operation against another institution's resources without separately established authority.

### 3.10 Authorization Decision

Represents the result of evaluating a requested action against the applicable identity, membership, resource, relationship, permissions, context, and policies.

A decision must not be inferred solely from successful authentication.

The decision must establish, as applicable:

- Actor identity
- Tenant context
- Institutional context
- Resource ownership
- Membership and role scope
- Required permissions
- Relationship requirements
- Applicable policy
- Relevant restrictions
- Authorization freshness
- Decision outcome

An authorization decision for one institution must not be reused as proof of authority in another institution unless the decision contract explicitly permits that scope.

## 4. Identity and Tenancy Relationships

The conceptual relationships are:

```text
Person
  |
  +---- Account (optional)
  |
  +---- Tenant A
  |       |
  |       +---- Institution A1
  |       |       |
  |       |       +---- Memberships
  |       |       +---- Role assignments
  |       |       +---- Scoped permissions
  |       |       +---- Institutional relationships
  |       |       +---- Authoritative records
  |       |
  |       +---- Institution A2
  |       |       |
  |       |       +---- Independent memberships
  |       |       +---- Independent role assignments
  |       |       +---- Independent permissions
  |       |       +---- Institutional relationships
  |       |       +---- Authoritative records
  |       |
  |       +---- Explicit tenant-level memberships, if supported
  |
  +---- Tenant B
          |
          +---- Institution B1
                  |
                  +---- Different membership
                  +---- Different role assignments
                  +---- Different scoped permissions
                  +---- Different institutional relationships
                  +---- Authoritative records
```

This is a conceptual model, not a requirement that every implementation use these exact database tables.

One person can have multiple memberships without sharing their institutional permissions.

A membership may reference a tenant and an institution, but it must not be treated as ownership of every resource within either boundary.

An institution belongs to one authoritative tenant context at a given point in time. Any change to that association must be explicitly authorized, recorded, and governed.

A tenant may contain multiple institutions, but each institution remains independently identifiable and governed.

## 5. Tenant and Institution Isolation Requirements

### 5.1 Authoritative ownership

Every protected resource must have an authoritative ownership or access scope.

The implementation must be able to determine:

- Which tenant governs the resource.
- Which institution owns or maintains the authoritative institutional record, where applicable.
- Which institution or institutions are authorized to access the resource.
- Which actors may perform which actions.
- Whether any permitted cross-institution or cross-tenant sharing arrangement applies.

For authoritative institutional records, the conceptual ownership attribute is:

`record_owner_institution_id`

This identifies the institution accountable for maintaining the authoritative institutional record.

The tenant context must also be identifiable and verified.

Institutional record ownership is an accountability and provenance concept. It does not establish unrestricted property rights over personal data or override data-subject rights, applicable privacy law, retention requirements, or lawful access obligations.

A resource may have a different data custodian or processor. Storage or processing does not transfer institutional record ownership or accountability.

Record ownership, custody, access permission, and responsibility for a particular decision are separate concepts.

### 5.2 Server-derived authorization context

The backend must establish the authenticated actor and applicable tenant and institutional contexts using trusted authentication and authorization data.

A tenant identifier or institution identifier supplied by a browser, mobile application, URL parameter, or request body must not be accepted as proof of authority.

Client-supplied context may express which institution the user wants to operate within. The server must independently verify that the actor has an active membership and appropriate authority in that institution.

The backend must resolve authoritative resource ownership from trusted records rather than relying on client-provided ownership claims.

### 5.3 Resource-level tenant and institution verification

For every protected resource request, the backend must verify:

1. The authenticated actor.
2. The active tenant authorization context.
3. The institution owning or governing the requested resource, where applicable.
4. The resource's authoritative ownership attributes.
5. The actor's applicable tenant and institution membership.
6. The permission required for the action.
7. Additional relationship and policy requirements.
8. Any permitted cross-institution or cross-tenant sharing authority.

A valid role in Tenant A must not authorize access to a resource owned exclusively by Tenant B.

A valid role in Institution A1 must not authorize access to a resource owned exclusively by Institution A2 merely because both institutions share Tenant A.

A shared tenant is not an authorization grant.

### 5.4 Defense in depth

Tenant and institution isolation must be enforced at more than one architectural boundary where applicable.

Controls may include:

- Application authorization checks
- Repository-level tenant and institution scoping
- Database constraints
- Row-level security
- Tenant-aware and institution-aware cache keys
- Tenant-aware and institution-aware event routing
- Tenant-aware and institution-aware background job execution
- Tenant-aware and institution-aware search indexing
- Tenant-aware and institution-aware file and object storage access
- Resource ownership verification
- Explicit cross-institution access controls

No single frontend check is sufficient.

Implementations must prevent an institution-level authorization boundary from being bypassed through a shared tenant administrator, background service, integration, reporting process, export, or cached response.

### 5.5 Cross-tenant operations

Cross-tenant access is denied by default.

Where legitimate collaboration or shared administration is required, the implementation must define explicit authorization.

Such authorization must identify:

- The initiating actor
- The source tenant
- The destination tenant
- The source institution, where applicable
- The destination institution, where applicable
- The resources involved
- The permitted actions
- The purpose
- The effective period
- Applicable approval requirements
- Revocation conditions
- Audit requirements

A shared organization hierarchy must not silently grant unrestricted cross-tenant access.

Cross-tenant operations must be exceptional, purpose-limited, and auditable.

### 5.6 Cross-institution operations within one tenant

Cross-institution access within a shared tenant must also be explicitly authorized.

The implementation must identify:

- The initiating actor
- The actor's active institutional authority
- The source institution
- The destination institution
- The resource-owning institution
- The specific resources or data involved
- The permitted actions
- The purpose and legal or policy basis
- The effective period
- Any required approval
- Revocation and termination conditions
- Audit and provenance requirements

Membership in Institution A must not grant access to Institution B.

A tenant administrator must not automatically receive access to sensitive institutional records merely by virtue of tenant administration.

Where an organization has legitimate group-wide responsibilities, those responsibilities must be represented through explicit, bounded authority and must remain subject to applicable institutional and legal restrictions.

### 5.7 Institutional record ownership and custody

Every authoritative institutional record must have an identifiable owning institution.

The owning institution is accountable for the authoritative institutional record within its lawful and defined responsibilities.

The following concepts must remain distinct:

- **Record-owning institution:** maintains the authoritative institutional record.
- **Tenant:** establishes the outer security and data-isolation boundary.
- **Data custodian or processor:** stores or processes information under an authorized arrangement.
- **Participating institution:** contributes information or evidence within its authority.
- **Accountable institution:** holds responsibility for a specific institutional decision.
- **Authorized actor:** may perform a defined action within an approved scope.

One organization may occupy more than one of these roles, but the roles are not interchangeable.

Moving a record between databases, cloud providers, storage systems, or processors does not itself transfer institutional accountability.

Changing the authoritative owning institution requires an explicit, authorized, auditable process.

Historical records must preserve their original ownership and provenance.

### 5.8 Shared institutional workflows

A workflow involving multiple institutions must preserve each institution's independent records and responsibilities.

For example:

- School A maintains its authoritative student and attendance records.
- Organization B maintains its own after-school program records.
- Contractor C maintains its operational transport records and evidence.

The institutions may exchange information when authorized, but participation in a shared workflow does not merge their records or transfer accountability automatically.

Shared incidents must use linked records or an equivalent explicit relationship.

Each participating institution must retain its own authoritative decisions, evidence, and accountability within its defined responsibilities.

## 6. Membership Lifecycle

Membership must have a controlled lifecycle.

Possible states include:

- Pending
- Active
- Suspended
- Revoked
- Expired

State transitions must be authorized and auditable.

The lifecycle must preserve the membership's tenant and institutional scope.

### 6.1 Membership creation

Creation must establish:

- The target tenant
- The target institution, where institution-scoped
- The relevant person or account
- The membership purpose
- The effective period
- Required evidence or approval
- Initial role and permission assignments
- The authority responsible for approving the membership

Creation must not infer membership in every institution within a tenant.

### 6.2 Membership suspension

Suspension temporarily removes the membership's active authority according to applicable policy.

The person's underlying identity and unrelated memberships remain unchanged.

Suspending membership at one institution must not automatically suspend membership at another institution within the same tenant unless an explicit policy and lawful basis require it.

### 6.3 Membership revocation

Revocation terminates the membership's authority.

The system must address:

- Active sessions
- Access tokens and refresh credentials
- Cached permissions
- Registered devices
- Background jobs
- Pending operations
- Delegated authority derived from the membership
- Future synchronization attempts
- Institution-scoped access paths

Revocation must not be limited to changing a membership status field while leaving old access paths operational.

Revocation at one institution must not automatically revoke unrelated memberships.

### 6.4 Membership expiration

An expired membership must no longer grant active authority.

Expiration must be evaluated against trusted time and applicable policy, not merely a client device's unverified clock.

Expiration of one institutional membership must not automatically expire other memberships.

## 7. Role and Permission Assignment

Role assignments must be scoped.

A role assignment should identify:

- The actor or membership
- The role
- The tenant
- The institution, where applicable
- Optional organizational or resource scope
- Effective start and end
- Assignment status
- Assignment provenance

Permissions may be derived from roles, assigned directly where appropriate, or evaluated through contextual policy.

Implementations must prevent privilege escalation through:

- Client-side role manipulation
- Unvalidated request fields
- Insecure direct object references
- Inherited permissions without explicit policy
- Stale role caches
- Unauthorized administrative operations
- Implicit permission inheritance across institutions sharing a tenant

Sensitive administrative actions must require appropriate authorization and audit evidence.

A tenant-level role must not automatically confer institution-level access.

Where a role legitimately spans multiple institutions, its permitted institutional scope and actions must be explicitly enumerated and independently enforceable.

## 8. Authorization Evaluation Contract

A protected operation must be evaluated using trusted context.

The conceptual input includes:

- Actor identity
- Authentication assurance
- Active account status
- Tenant context
- Institutional context
- Active membership
- Role assignments
- Explicit permissions
- Relationship context
- Resource identity
- Resource tenant ownership
- Resource owning institution
- Requested action
- Purpose, where required
- Time
- Location or operational context, when relevant
- Device trust, when relevant
- Applicable policy version
- Revocation and freshness information
- Cross-institution or cross-tenant authorization, where applicable

The authorization engine must return an explicit decision.

Possible outcomes include:

- Permit
- Deny
- Require additional verification
- Require human approval
- Escalate for safeguarding review

A missing, ambiguous, invalid, or unverifiable authorization condition must not silently become permission.

The decision should record sufficient evidence for later audit without unnecessarily copying sensitive personal information.

An authorization decision must be limited to its established tenant, institution, resource, action, purpose, and validity scope.

## 9. Authentication and Authorization Separation

Authentication answers:

"Who or what has successfully established an identity claim?"

Authorization answers:

"May this actor perform this action on this resource in this context at this time?"

A successful login does not imply permission to access every institution or resource.

Authentication assurance may differ according to the sensitivity of the operation.

Sensitive actions may require additional verification or reauthentication.

A valid account session must not be treated as proof of current institutional membership or authority.

## 10. Sessions, Devices, and Revocation

Sessions and registered devices must be associated with the appropriate account and security context.

Implementations must support:

- Session expiration
- Session invalidation
- Credential rotation
- Device registration and revocation
- Account recovery
- Suspicious-session handling
- Membership-aware authorization
- Institution-aware authorization
- Revocation propagation

A session must not preserve institutional authority indefinitely after its underlying membership or permission has been revoked.

Devices must not be treated as trusted solely because they previously authenticated successfully.

A session operating in one institution must not silently inherit access to another institution within the same tenant.

Changes to institutional membership or authorization must invalidate or refresh applicable sessions and cached authority according to defined security requirements.

## 11. Offline Authorization

Offline authorization must be an explicit policy decision.

A cached authorization decision must have:

- A defined scope
- A defined tenant and institution context
- A defined expiration
- A trusted issuance context
- A policy version
- A revocation freshness strategy
- A maximum acceptable period without authoritative verification
- A defined behavior when freshness cannot be established

### 11.1 Risk-based offline behavior

Different operations may have different offline policies.

Examples:

- Previously downloaded learning content may remain available under a bounded offline policy.
- Attendance observations may be recorded locally with provenance.
- Sensitive student records may require stronger freshness checks.
- A child must not be released based solely on an unverifiable, potentially revoked collector authorization.

Offline authorization must preserve tenant and institutional scope.

A device holding authority for Institution A must not invent or infer authority for Institution B.

### 11.2 Fail-closed behavior

When an operation requires current authorization and the implementation cannot establish the required authorization freshness, it must deny, restrict, or escalate the operation according to its documented policy.

The system must not silently treat stale permissions as current.

Emergency procedures must be explicitly designed, accountable, and auditable. They must not become unrestricted bypasses.

Offline operations must preserve the originating institutional context and must not silently transfer record ownership or institutional authority.

## 12. Privacy and Data Protection

Implementations must apply data minimization and purpose limitation.

Requirements include:

- Avoid unnecessary collection of identity attributes.
- Protect authentication credentials and recovery information.
- Restrict access to guardian and custody information.
- Avoid exposing internal identity identifiers unnecessarily.
- Protect sensitive data in logs, exports, caches, and backups.
- Define retention and deletion requirements.
- Record appropriate access to sensitive records.
- Prevent unauthorized identity correlation across tenants.
- Prevent unauthorized disclosure between institutions sharing a tenant.
- Preserve institutional provenance when information is lawfully shared.

Identity resolution and duplicate detection must not become unrestricted cross-institution surveillance.

Sharing a tenant does not remove the need for institution-specific privacy controls.

Institutional record ownership does not override data-subject rights or applicable legal obligations.

### 12.1 Cross-institution information sharing

Cross-institution sharing must have an explicit purpose and authorization basis.

The implementation must establish:

- The institution providing the information
- The institution receiving the information
- The authorized purpose
- The minimum necessary information
- The legal or policy basis
- The permitted use
- The effective period, where applicable
- Applicable retention and deletion requirements
- Audit and provenance requirements

Receiving information does not make the receiving institution the original record owner.

The receiving institution must not silently rewrite the source institution's authoritative record.

### 12.2 Institutional separation

Institutions sharing a tenant must not gain unrestricted visibility into one another's:

- Student records
- Staff records
- Guardian and custody information
- Financial records
- Safeguarding records
- Internal investigations
- Restricted operational information

Access must be based on explicit authority and purpose, not tenant membership alone.

## 13. Audit and Provenance

Sensitive identity and authorization changes must be auditable.

Examples include:

- Account activation or suspension
- Membership creation
- Membership suspension or revocation
- Role assignment
- Permission changes
- Relationship changes
- Custody restriction changes
- Cross-tenant authorization
- Cross-institution authorization
- Institutional record ownership changes
- Administrative override

Audit records should identify:

- Actor
- Action
- Target resource
- Tenant context
- Institution context, where applicable
- Record-owning institution, where applicable
- Event time
- Recording time
- Outcome
- Reason or approval reference where required
- Correlation reference
- Relevant provenance references

Audit records must be protected against unauthorized modification.

Corrections must preserve attributable history.

An institution receiving information from another institution must preserve source provenance.

A receiving institution must not attribute another institution's action or decision to itself.

## 14. Security Invariants

The following invariants are mandatory design requirements.

| ID | Invariant |
|---|---|
| ID-001 | Person identity is independent of institutional membership. |
| ID-002 | An account does not automatically grant institutional authority. |
| ID-003 | A person may have multiple independent memberships. |
| ID-004 | Membership permissions are scoped to their authorized context. |
| ID-005 | Revoking one membership does not revoke unrelated memberships. |
| ID-006 | Tenant ownership is authoritative and verified server-side. |
| ID-007 | Cross-tenant access is denied by default. |
| ID-008 | Client-supplied tenant identifiers are not proof of authority. |
| ID-009 | A role alone does not grant unrestricted resource access. |
| ID-010 | Relationships do not automatically grant every possible action. |
| ID-011 | Authentication and authorization are separate decisions. |
| ID-012 | Membership and permission revocation must invalidate applicable authority. |
| ID-013 | Cached authorization has explicit validity and freshness limits. |
| ID-014 | Sensitive operations cannot silently rely on stale authorization. |
| ID-015 | Authorization decisions must be attributable and auditable. |
| ID-016 | Identity correlation across tenants must be purpose-limited. |
| ID-017 | One tenant may contain multiple independent institutions. |
| ID-018 | Institutions sharing a tenant retain independent institutional identity and authorization boundaries. |
| ID-019 | Membership in one institution does not imply membership or access in another institution. |
| ID-020 | Every authoritative institutional record has an identifiable owning institution. |
| ID-021 | Tenant ownership and institutional record ownership are distinct concepts. |
| ID-022 | Storage or processing does not itself transfer institutional record ownership or accountability. |
| ID-023 | Cross-institution access requires explicit, scoped authorization. |
| ID-024 | Cross-institution information sharing preserves source provenance and original record ownership. |
| ID-025 | Tenant-level authority does not automatically grant unrestricted access to institution-level resources. |
| ID-026 | Offline events cannot invent institutional authority or silently transfer record ownership. |

## 15. Required Verification Scenarios

A conforming implementation must demonstrate at least the following.

### Scenario A — Multiple institutional roles

A person is a teacher at School A and a parent at School B.

Expected result:

- Both memberships can remain active.
- Each membership has independent permissions.
- School A permissions do not automatically apply at School B.

### Scenario B — Membership revocation

A teacher leaves School A but remains a parent at School B.

Expected result:

- School A membership is revoked.
- School A authority is invalidated.
- School B membership remains active.
- The account is not unnecessarily destroyed.

### Scenario C — Tenant identifier manipulation

A School A administrator changes a request to reference a School B student in another tenant.

Expected result:

- The backend identifies the actual resource owner.
- The request is denied unless explicit cross-tenant authority exists.
- The attempt is handled according to security audit policy.

### Scenario D — Resource-level authorization

A teacher has permission to view assigned students but requests an unassigned student's restricted record.

Expected result:

- The request is denied unless another applicable authorization explicitly permits it.

### Scenario E — Offline revocation

A device holds a cached School A permission.

The membership is revoked while the device is disconnected.

Expected result:

- The device does not treat the old permission as indefinitely valid.
- Sensitive access requiring fresh authorization is denied or restricted until the required verification succeeds.

### Scenario F — Relationship is not unrestricted authority

A person is recorded as a child's parent but has not been approved as an authorized collector under the applicable safeguarding policy.

Expected result:

- The parent relationship alone does not authorize release.
- The collection workflow evaluates the separate authorization and any applicable restrictions.

### Scenario G — Account without a Person login

A young child has an institutional Person record but no account.

Expected result:

- The child can participate in authorized institutional workflows without requiring personal login credentials.

### Scenario H — Multiple institutions in one tenant

Tenant A contains School A1 and School A2.

A teacher has an active membership at School A1 but no membership at School A2.

Expected result:

- The teacher can access resources at School A1 within the assigned permissions.
- The teacher cannot access School A2 resources merely because both schools share Tenant A.
- The backend independently verifies the owning institution for every protected resource.

### Scenario I — Tenant administrator without unrestricted institutional access

A tenant administrator is authorized to manage tenant configuration but has no explicit permission to read restricted safeguarding records at School A1.

Expected result:

- The administrator may perform permitted tenant-level administration.
- The administrator cannot access School A1's restricted safeguarding records merely because of tenant administrator status.
- Any exceptional access requires separately authorized, scoped, and auditable authority.

### Scenario J — Cross-institution information sharing

School A provides authorized information to School B for a defined institutional purpose.

Expected result:

- School A remains the source and owner of its authoritative record.
- School B receives only the information it is authorized to receive.
- School B's access is limited to the approved purpose and scope.
- Provenance identifies School A as the source.
- The receiving institution cannot silently rewrite School A's authoritative record.

### Scenario K — Record migration between processors

An institution migrates its records from one cloud provider to another.

Expected result:

- The migration does not automatically change the owning institution.
- Historical provenance remains intact.
- The new processor does not acquire institutional authority merely by storing the data.
- Any actual institutional ownership change requires a separately authorized process.

### Scenario L — Shared incident across institutions

A safeguarding incident involves School A and an after-school organization operating within the same tenant.

Expected result:

- Each institution retains its own authoritative records and responsibilities.
- Linked incident references preserve the relationship between records.
- Access is limited to authorized participants and necessary information.
- Neither institution silently assumes the other's institutional accountability.

### Scenario M — Cross-tenant operation

A legitimate workflow requires a narrowly scoped exchange between Tenant A and Tenant B.

Expected result:

- The exchange has an explicit legal or policy basis.
- The initiating actor is authorized.
- The source and destination tenants and institutions are identifiable.
- Only permitted information and actions are exchanged.
- The operation is auditable and revocable where applicable.

## 16. Acceptance Criteria

This specification is ready for implementation planning when:

1. Person, Account, Organization, Institution, Tenant, Membership, Relationship, Role, Permission, and Authorization Decision have unambiguous meanings.
2. Tenant and Institution are distinct canonical concepts.
3. A tenant may contain multiple independent institutions.
4. Institution-level isolation is enforceable even when institutions share a tenant.
5. Every authoritative institutional record has identifiable institutional ownership.
6. Tenant ownership, institutional record ownership, data custody, access permission, and institutional accountability are distinct.
7. Ownership and lifecycle responsibilities are defined.
8. Tenant and institution isolation requirements are enforceable at the backend.
9. Membership creation and authorization establish the correct institution scope.
10. Membership revocation has a defined propagation strategy.
11. Offline authorization has explicit freshness requirements.
12. Cross-tenant access requires deliberate authorization.
13. Cross-institution access requires deliberate authorization.
14. Cross-institution information sharing preserves provenance and original record ownership.
15. Historical records preserve their original ownership and provenance.
16. The verification scenarios have testable expected outcomes.
17. No implementation requires one particular database or authentication vendor.

---

## Final Architectural Rule

**Person establishes who the human being is.**

**Account establishes an authentication identity.**

**Tenant establishes the outer security and data-isolation boundary.**

**Institution establishes an independently governed institutional context within a tenant.**

**Membership establishes participation and authority within an explicit scope.**

**Relationships establish how identities and resources are connected.**

**Roles establish assigned responsibilities.**

**Permissions describe possible actions.**

**Resource ownership establishes which institution maintains the authoritative institutional record.**

**Authorization determines whether an action is permitted under the actual conditions.**

**Enforcement ensures that an operation cannot proceed without the required authorization.**

UEP MUST never confuse a shared tenant with shared institutional authority, a relationship with unrestricted permission, or storage and processing with institutional ownership.

### End of UEP Identity and Tenancy Specification — Draft 0.2.0