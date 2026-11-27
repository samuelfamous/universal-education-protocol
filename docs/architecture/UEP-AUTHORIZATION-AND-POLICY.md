
# Universal Education Protocol

## Authorization and Policy Architecture

**Document ID:** UEP-ARCH-AUTH-003
**Version:** 0.1.0
**Status:** Initial architectural specification
**Classification:** Foundational architecture
**Depends on:**
- UEP-CONSTITUTION.md
- UEP-IDENTITY-AND-TENANCY.md

---

## 1. Purpose

This document defines how UEP determines whether an authenticated actor may perform a requested action on a particular resource in a particular context.

Authentication establishes an actor's identity.

Identity and tenancy establish the actor's institutional memberships and relationships.

Authorization determines whether the actor may perform a specific operation.

Policy evaluation determines whether that operation is permitted under the applicable institutional, legal, operational, safety, privacy, and contextual rules.

UEP must not treat a successful login, an active membership, or an assigned role as unrestricted authority.

Authorization is a foundational protocol capability. It must remain independent of any particular user interface, application, database, device, infrastructure provider, or programming language.

## 2. Foundational principles

The authorization architecture MUST enforce these principles:

1. Default deny: an action is denied unless sufficient authority and required conditions are established.
2. Least privilege: actors receive only the authority necessary for their responsibilities.
3. Explicit scope: authority is bounded by institution, resource, action, purpose, and applicable context.
4. Tenant isolation: authority in one tenant does not imply authority in another.
5. Separation of duties: sensitive operations may require independent actors or additional approval.
6. Relationship awareness: authority may depend on a verified relationship to a resource.
7. Context awareness: time, location, assignment, status, risk, and other attributes may affect a decision.
8. Revocability: authority must be capable of being withdrawn.
9. Expiration: temporary authority must have an explicit validity boundary.
10. Accountability: authorization decisions and sensitive policy changes must be auditable.
11. Fail-safe behavior: missing, invalid, stale, or contradictory authorization evidence must not silently become permission.
12. Human accountability: policy automation must not eliminate required human judgment or institutional responsibility.
13. Data minimization: policy evaluation must use only attributes necessary for the decision.
14. Consistency: equivalent requests under equivalent policy and evidence should produce equivalent decisions.
15. Explainability: authorized operators must be able to understand the reason for a decision without exposing protected information to unauthorized actors.

## 3. Authorization vocabulary

### 3.1 Actor

An actor is the authenticated or otherwise recognized entity attempting an operation.

Examples:
- Teacher
- Student
- Parent or guardian
- Registrar
- Finance officer
- Transport coordinator
- Institutional administrator
- Authorized service account
- Registered device acting within a defined scope

An actor may be a person, organization, or machine identity.

### 3.2 Resource

A resource is the object or service on which an action is requested.

Examples:
- Student record
- Attendance record
- Assessment
- Financial account
- Payment transaction
- Classroom
- Safeguarding case
- Transport manifest
- Institutional configuration

### 3.3 Action

An action is a specific operation against a resource.

Examples:
- `student.read`
- `attendance.read`
- `attendance.record`
- `attendance.correct`
- `assessment.publish`
- `payment.initiate`
- `payment.approve`
- `safeguarding.release_authorize`
- `membership.revoke`

Actions MUST be defined at a level of granularity appropriate to their risk.

A broad permission such as `student.manage` MUST NOT become an unrestricted substitute for separately controlled operations.

### 3.4 Scope

Scope defines the boundaries within which authority applies.

Possible dimensions include:
- Tenant or institution
- Campus
- Faculty or department
- Class or cohort
- Student or other individual
- Resource category
- Specific resource
- Action
- Purpose
- Time interval
- Operational context

A permission without a defined and enforceable scope is incomplete.

### 3.5 Policy

A policy is a machine-evaluable or human-governed rule that determines whether an operation is permitted under defined conditions.

Policies may be:
- Platform-wide security policies
- Jurisdictional policies
- Institutional policies
- Departmental policies
- Workflow policies
- Resource-specific restrictions
- Emergency procedures

Lower-level policies MUST NOT override mandatory higher-level security or legal restrictions.

## 4. Combined authorization model

UEP MUST support three complementary authorization models.

### 4.1 Role-Based Access Control (RBAC)

RBAC grants permissions through assigned roles.

Example:

A teacher role may contain:
- `class.read`
- `student.read`
- `attendance.read`
- `attendance.record`

A registrar role may contain:
- `student.read`
- `student.enrollment.update`
- `student.status.update`

A finance officer role may contain:
- `invoice.read`
- `payment.reconcile`
- `financial_report.read`

Roles describe responsibilities. They do not independently prove that a particular resource or operation is accessible.

Requirements:

1. Roles MUST be assigned within an explicit institutional or organizational scope.
2. Roles MUST have an accountable assigning authority.
3. Role assignments MUST support activation, suspension, expiration, and revocation.
4. Role permissions MUST be versioned.
5. Role changes MUST be auditable.
6. A role MUST NOT implicitly grant access across unrelated tenants.
7. Privileged roles MUST receive additional controls.
8. Role inheritance MUST be explicit and bounded.
9. Conflicting or incompatible roles MUST be detectable.
10. A role assignment MUST NOT bypass resource restrictions or higher-priority policies.

### 4.2 Attribute-Based Access Control (ABAC)

ABAC evaluates attributes associated with the actor, resource, action, and environment.

Actor attributes may include:
- Active membership
- Institutional assignment
- Employment or enrollment status
- Assigned department
- Training or clearance status
- Authentication assurance level

Resource attributes may include:
- Tenant ownership
- Classification
- Record status
- Assigned institution
- Student or class association
- Confidentiality restrictions

Action attributes may include:
- Read
- Create
- Update
- Delete
- Approve
- Publish
- Release
- Export

Environmental attributes may include:
- Current time
- Policy version
- Device trust status
- Network or offline status
- Location evidence
- Risk classification
- Emergency state

Example:

A teacher may read attendance only when:
- The teacher has an active membership.
- The teacher has the required permission.
- The student belongs to the teacher's assigned class.
- The record belongs to the teacher's institution.
- No applicable restriction prohibits access.

Attributes MUST have defined sources, validation rules, freshness requirements, and trust levels.

Client-supplied attributes MUST NOT be trusted merely because they appear in a request.

### 4.3 Relationship-Based Access Control (ReBAC)

ReBAC evaluates verified relationships between actors and resources.

Examples:
- Parent or guardian → child
- Teacher → assigned class
- Teacher → assigned student
- Advisor → assigned student
- Examiner → assigned assessment
- Driver → assigned trip
- Staff member → assigned safeguarding responsibility

Relationships MUST:
1. Have explicit subjects and objects.
2. Have defined relationship types.
3. Be scoped to the relevant institution where applicable.
4. Support validity periods.
5. Support suspension and revocation.
6. Preserve provenance and verification status.
7. Support restrictions and conflicting claims.
8. Avoid treating a relationship as unrestricted permission.

A parent relationship does not automatically establish permission to collect a child.

A teacher-to-class relationship does not automatically grant permission to alter finalized financial or academic records.

### 4.4 Why all three are necessary

RBAC answers: What responsibilities have been assigned?

ABAC answers: Do the current attributes and conditions satisfy the rules?

ReBAC answers: What verified relationship connects this actor to this resource?

UEP MUST evaluate the applicable combination rather than assuming any one model is sufficient.

## 5. Authorization decision architecture

UEP MUST separate policy evaluation from policy enforcement.

### 5.1 Policy Enforcement Point (PEP)

The Policy Enforcement Point is the trusted component that intercepts an operation and enforces the authorization decision.

Responsibilities:
- Identify the requested action.
- Establish the actor's trusted identity context.
- Establish the requested resource.
- Obtain the decision from the authorized policy evaluation mechanism.
- Enforce the result.
- Prevent execution when authorization is absent or invalid.

Every protected operation MUST pass through an appropriate enforcement point.

The frontend is not a trusted enforcement point for protected backend resources.

### 5.2 Policy Decision Point (PDP)

The Policy Decision Point evaluates the request against applicable policies and evidence.

Responsibilities:
- Evaluate applicable permissions.
- Evaluate role assignments.
- Evaluate attributes.
- Evaluate relationships.
- Evaluate resource ownership.
- Evaluate restrictions.
- Evaluate policy precedence.
- Return a structured decision and reason classification.

### 5.3 Policy Information Point (PIP)

The Policy Information Point supplies the trusted information required for evaluation.

Examples:
- Membership records
- Role assignments
- Relationship records
- Resource ownership
- Institutional configuration
- Custody or safeguarding restrictions
- Device trust records
- Policy versions
- Relevant operational state

The PDP MUST distinguish authoritative data from unverified or stale information.

### 5.4 Policy Administration Point (PAP)

The Policy Administration Point governs policy creation, approval, publication, versioning, and retirement.

Policy administration MUST be protected by:
- Explicit administrative authority
- Separation of duties where appropriate
- Change review
- Version control
- Audit records
- Rollback or supersession procedures

A policy administrator MUST NOT silently rewrite historical authorization decisions.

### 5.5 Logical request flow

A protected operation follows this logical sequence:

1. Receive the request.
2. Authenticate or validate the actor.
3. Resolve the actor's active institutional context.
4. Resolve the resource from trusted server-side data.
5. Identify the requested action.
6. Gather applicable authorization evidence.
7. Evaluate RBAC, ABAC, and ReBAC.
8. Evaluate restrictions and policy precedence.
9. Determine whether additional verification or approval is required.
10. Produce a decision.
11. Enforce the decision.
12. Record required audit evidence.
13. Execute the authorized operation only when permitted.
14. Record the resulting domain event where applicable.

A failed authorization check MUST prevent the protected operation from executing.

## 6. Decision outcomes

UEP MUST support at least these decision outcomes:

### 6.1 Permit

The required authority and conditions have been established.

A permit MUST be limited to the requested action and scope.

### 6.2 Deny

A mandatory condition is not satisfied, a restriction applies, or sufficient authority cannot be established.

Deny is the default outcome when evaluation cannot safely establish permission.

### 6.3 Step-up required

The operation may be allowed after additional verification.

Examples:
- Re-authentication
- Stronger authentication factor
- Independent staff approval
- Verified identity check
- Additional safeguarding confirmation

A step-up response MUST NOT be treated as a permit.

### 6.4 Indeterminate

The decision cannot be safely established because required evidence or policy information is unavailable, invalid, contradictory, or stale.

Indeterminate MUST NOT be interpreted as permit.

The enforcement point MUST apply the applicable fail-safe policy.

### 6.5 Decision evidence

An authorization decision should identify:
- Decision identifier
- Actor identifier
- Tenant or institutional scope
- Resource reference
- Action
- Outcome
- Applicable policy version
- Relevant permission or relationship references
- Decision timestamp
- Evidence freshness classification
- Reason classification
- Required obligations, if any

Sensitive attributes MUST NOT be copied unnecessarily into logs or exposed to unauthorized clients.

## 7. Policy precedence and restrictions

UEP MUST support mandatory policy precedence.

The following principles apply:

1. Mandatory platform security restrictions cannot be overridden by ordinary institutional roles.
2. Applicable legal or jurisdictional constraints must be enforced according to the platform's legal policy model.
3. Tenant isolation restrictions cannot be overridden by ordinary tenant administrators.
4. Resource-specific restrictions may narrow otherwise valid permissions.
5. Institutional policy may further restrict platform capabilities.
6. A permission grant does not cancel a separate prohibition.
7. Conflicting mandatory restrictions MUST resolve to deny or an explicitly defined safe escalation path.

Example:

A teacher has `student.read`.

However, a particular student's safeguarding record is restricted to an authorized safeguarding team.

The teacher's general student-read permission does not grant access to that restricted record.

### 7.1 Explicit deny

An applicable mandatory deny MUST take precedence over an ordinary permission grant.

No general role assignment may silently defeat a resource-specific restriction.

### 7.2 Obligations

Some permitted operations may require additional controls.

Examples:
- Record a reason for access.
- Require a second approver.
- Mask selected fields.
- Restrict export.
- Require re-authentication.
- Record a special audit event.
- Limit the operation to a single resource.

A permit with obligations is not equivalent to unrestricted access.

The enforcement point MUST enforce the obligations before or during execution as appropriate.

## 8. Resource ownership and tenant isolation

Authorization MUST verify resource ownership using trusted server-side information.

A request containing a tenant identifier, institution identifier, student identifier, or resource identifier does not establish authority.

For every protected operation:

1. Resolve the actor's active membership.
2. Resolve the resource from authoritative data.
3. Establish the resource's tenant ownership.
4. Establish the requested institutional scope.
5. Verify that the actor has authority within that scope.
6. Evaluate resource-specific restrictions.
7. Deny cross-tenant access unless a separately governed cross-tenant operation explicitly authorizes it.

The system MUST NOT rely solely on:
- Client-supplied tenant IDs
- Hidden frontend controls
- Unverified headers
- User-editable role names
- Predictable resource identifiers
- Previously cached permissions without validity controls

Cross-tenant administrative access MUST be exceptional, explicit, narrowly scoped, time-bounded where appropriate, and auditable.

## 9. Separation of duties

UEP MUST support separation-of-duties constraints.

Examples:
- The person initiating a payment may not approve the same payment.
- A person submitting a grade change may require an independent approver.
- A staff member requesting an emergency override may require another authorized staff member to confirm it.
- A policy author may require independent approval before publication.

Separation-of-duties policies MUST define:
- The protected operation
- The incompatible responsibilities
- Required independent actors
- Approval conditions
- Expiration
- Exception procedures
- Audit requirements

The platform MUST NOT assume that two different accounts necessarily represent two independent human beings.

Higher-risk workflows may require additional identity and organizational controls.

## 10. Temporary and delegated authority

UEP MUST support bounded delegation.

A delegation MUST define:
- Granting actor
- Receiving actor
- Authorized actions
- Resource or relationship scope
- Tenant scope
- Purpose
- Start time
- Expiration time
- Revocation conditions
- Required verification
- Delegation provenance

Delegated authority MUST NOT exceed the authority of the granting actor.

Unless explicitly permitted by policy, a delegate MUST NOT further delegate received authority.

Delegation MUST be independently revocable and auditable.

Example:

A verified guardian delegates collection of one child to a named collector for a specified date and time.

That delegation does not authorize collection of another child, access to unrelated student records, or entry into restricted areas.

## 11. Revocation and permission freshness

Authority MUST be revocable.

UEP MUST support revocation of:
- Memberships
- Role assignments
- Individual permissions
- Relationships
- Delegations
- Sessions
- Device trust
- Temporary credentials
- Policy versions
- Administrative authority

Revocation MUST have a defined propagation and enforcement model.

Sensitive operations MUST NOT rely on indefinitely cached permission results.

The authorization architecture MUST define:
- Maximum acceptable decision age
- Policy-version freshness
- Membership freshness
- Relationship freshness
- Device trust freshness
- Revocation propagation expectations
- Behavior when freshness cannot be established

Revocation of one institutional membership MUST NOT automatically revoke unrelated valid memberships unless an explicit policy requires it.

Example:

A teacher leaves Institution A but remains a guardian at Institution B.

Institution A's role assignments and membership are revoked. Institution B's valid relationship remains unaffected.

## 12. Offline authorization

UEP is designed to operate in environments with unreliable connectivity.

Offline authorization MUST be risk-based.

The platform MUST distinguish between:
- Operations that may safely continue offline
- Operations that may continue under bounded cached authority
- Operations requiring fresh online authorization
- Operations requiring human escalation when offline

### 12.1 Offline decision requirements

Offline authorization evidence MUST define:
- Issuing authority
- Actor and device binding
- Tenant and resource scope
- Permitted actions
- Policy version
- Issuance time
- Expiration
- Revocation or freshness limitations
- Integrity protection

A device MUST NOT invent new authority because it cannot reach the server.

### 12.2 Risk classification

Examples of potentially lower-risk offline operations:
- Locally recording attendance observations
- Drafting a lesson plan
- Recording a locally timestamped operational note

Examples of higher-risk operations:
- Releasing a child to a collector
- Changing custody or safeguarding restrictions
- Approving a high-value financial transaction
- Granting privileged administrative access
- Exporting sensitive institutional records

Each institution and applicable domain MUST define its permitted offline operations.

### 12.3 Stale or contradictory evidence

When required authorization evidence is stale, unavailable, or contradictory:

1. Do not silently assume permission.
2. Apply the operation's risk classification.
3. Deny, defer, or escalate according to policy.
4. Preserve the attempted operation and relevant evidence where appropriate.
5. Reconcile safely after connectivity returns.

Offline availability MUST NOT become a universal exception to security controls.

## 13. Emergency and break-glass authorization

UEP MAY support emergency access where refusing access could create greater immediate harm.

Emergency access is not unrestricted administrative access.

A break-glass policy MUST define:
- Qualifying emergency conditions
- Authorized actor categories
- Permitted resources
- Permitted actions
- Maximum duration
- Required justification
- Required verification where feasible
- Notification requirements
- Audit requirements
- Post-event review
- Revocation or automatic expiration

Emergency access MUST be limited to the minimum necessary action.

It MUST NOT bypass tenant isolation or mandatory legal restrictions unless a separately lawful and explicitly governed mechanism applies.

### 13.1 Emergency workflow

1. Actor invokes the emergency procedure.
2. System identifies the requested resource and action.
3. System evaluates the applicable emergency policy.
4. System requires justification and any feasible additional verification.
5. System grants only the defined emergency scope.
6. Relevant institutional authorities are notified.
7. The emergency access is monitored.
8. Access expires or is revoked.
9. The event is reviewed and documented.

An emergency override MUST NOT silently erase or rewrite the original denial.

### 13.2 Post-event review

The institution MUST be able to determine:
- Who invoked emergency access
- What resource was accessed
- Which actions were performed
- When access began and ended
- Which policy authorized it
- Why it was invoked
- Who reviewed it
- Whether corrective action was required

## 14. Sensitive operations and step-up controls

UEP MUST support additional controls for high-risk actions.

Examples:
- Changing student identity information
- Viewing restricted safeguarding records
- Changing custody or collection restrictions
- Authorizing child release
- Publishing final grades
- Approving payments
- Changing institutional security policy
- Exporting large datasets
- Granting privileged roles

Possible controls:
- Re-authentication
- Stronger authentication
- Independent approval
- Dual control
- Reason capture
- Device trust verification
- Time-bounded authorization
- Transaction-specific confirmation

The required controls MUST be defined by risk and policy rather than applied indiscriminately.

## 15. Authorization and safeguarding

Safeguarding operations require especially strict contextual authorization.

The following capabilities MUST remain distinct:

- Access to a building
- Access to a restricted physical zone
- Access to a student record
- Permission to request pickup
- Permission to collect a specific child
- Permission to operate an assigned transport trip
- Permission to confirm a physical handover

A valid parent or guardian relationship alone does not prove collection authority.

A visitor badge does not prove permission to collect a child.

A staff building-access credential does not prove authority to release every child.

A geofence event does not prove identity or collection authorization.

A child identity credential identifies the child within its defined context; it does not grant authority to collect that child.

Every safeguarding release decision MUST evaluate the relevant guardian or delegate relationship, current collection authority, restrictions, identity verification, institutional policy, and required handover evidence.

Where required evidence cannot be established, the system MUST follow the institution's safe escalation procedure.

## 16. Machine identities and service authorization

UEP MUST support non-human actors.

Examples:
- Integration services
- Background workers
- Institutional devices
- Classroom safeguarding terminals
- Transport devices
- Reporting services

Machine identities MUST have:
- Unique identity
- Explicit owner or responsible institution
- Defined purpose
- Narrow permissions
- Resource and tenant scope
- Credential lifecycle
- Expiration or rotation controls
- Revocation
- Auditability

A machine identity MUST NOT inherit a human administrator's unrestricted permissions.

Service-to-service requests MUST be authenticated and authorized independently of user-interface sessions.

## 17. Policy lifecycle and governance

Policies MUST be governed as versioned institutional artifacts.

A policy lifecycle SHOULD include:
1. Draft
2. Review
3. Approval
4. Publication
5. Active enforcement
6. Supersession or retirement

Each policy version MUST identify:
- Unique policy identifier
- Version
- Owner
- Scope
- Effective period
- Approval provenance
- Applicable rules
- Dependencies
- Retirement or supersession information

Changes to active policies MUST be auditable.

Policy changes MUST NOT retroactively alter the recorded outcome of historical decisions.

The platform MUST define how policy updates propagate to online and offline enforcement points.

## 18. Authorization audit and provenance

UEP MUST produce auditable evidence for sensitive authorization activity.

Relevant events include:
- Permission granted
- Permission denied
- Step-up requested
- Authorization indeterminate
- Role assigned or removed
- Relationship changed
- Delegation created or revoked
- Policy published or retired
- Emergency access invoked
- Administrative privilege changed
- Authorization evidence rejected as stale

Audit records SHOULD include:
- Decision identifier
- Actor or machine identity
- Tenant scope
- Resource reference
- Action
- Outcome
- Reason classification
- Policy version
- Timestamp
- Relevant correlation identifier
- Required approval references

Audit records MUST be protected against unauthorized alteration.

The system MUST minimize sensitive data in audit payloads.

Authorization decisions and resulting domain events are distinct facts and MUST NOT be confused.

A permit does not prove that the requested operation succeeded.

A successful operation does not prove that the authorization process was correct.

## 19. Security invariants

The following invariants are mandatory.

**AUTH-001 — Default deny**

No protected operation is permitted without an affirmative authorization decision.

**AUTH-002 — Server-side enforcement**

Protected backend operations MUST enforce authorization independently of the frontend.

**AUTH-003 — Tenant isolation**

A tenant-scoped permission MUST NOT authorize access to another tenant's resources.

**AUTH-004 — Trusted resource ownership**

Resource ownership MUST be established from authoritative data, not client assertions.

**AUTH-005 — Combined evaluation**

Applicable role, attribute, relationship, and restriction policies MUST be evaluated together.

**AUTH-006 — Explicit scope**

Every permission and delegation MUST have enforceable scope.

**AUTH-007 — Deny precedence**

Applicable mandatory restrictions MUST override ordinary permission grants.

**AUTH-008 — No implicit delegation**

Delegated authority MUST be explicit and bounded.

**AUTH-009 — Revocation**

Authority MUST support revocation and defined propagation behavior.

**AUTH-010 — Expiration**

Temporary authority MUST expire according to its defined validity.

**AUTH-011 — Fail-safe uncertainty**

Missing, invalid, stale, or contradictory required evidence MUST NOT become an implicit permit.

**AUTH-012 — Offline risk controls**

Offline operations MUST follow explicit risk-based policy.

**AUTH-013 — Emergency accountability**

Emergency access MUST be scoped, time-bounded, recorded, and reviewable.

**AUTH-014 — Separation of duties**

Protected workflows MUST enforce configured incompatible-role and independent-approval requirements.

**AUTH-015 — Machine identity isolation**

Machine identities MUST receive independently scoped authority.

**AUTH-016 — Policy versioning**

Every policy decision MUST be attributable to the applicable policy version.

**AUTH-017 — Audit integrity**

Sensitive authorization activity MUST produce protected audit evidence.

**AUTH-018 — Safeguarding separation**

Physical access, record access, and child collection authority MUST remain distinct.

**AUTH-019 — No frontend authority**

A client interface MUST NOT be treated as the source of authorization truth.

**AUTH-020 — Historical integrity**

Policy or permission changes MUST NOT silently rewrite historical authorization decisions.

## 20. Verification scenarios

The implementation MUST demonstrate the following.

### Scenario A — Teacher with valid class assignment

A teacher requests attendance for a student in an assigned class.

Expected:
- Active membership is established.
- Required permission is present.
- Class and student relationship is verified.
- No applicable restriction exists.
- The request is permitted.

### Scenario B — Teacher accesses another institution

A teacher at Institution A changes a client-supplied institution identifier to Institution B.

Expected:
- Server-side resource ownership is checked.
- Institution A's membership does not authorize Institution B's resource.
- Access is denied.
- The attempt is auditable according to security policy.

### Scenario C — Parent accesses another child

A parent requests a student's record without a verified relationship to that student.

Expected:
- Relationship evaluation fails.
- Access is denied.

### Scenario D — General permission with restricted resource

A teacher has a general student-read permission, but the requested record has a safeguarding restriction.

Expected:
- The restriction takes precedence.
- Access is denied or routed through an explicitly authorized restricted workflow.

### Scenario E — Revoked membership

A staff member's membership is revoked while the staff member has an active session.

Expected:
- Protected operations no longer rely on the old membership.
- Revocation is enforced according to defined freshness requirements.
- Relevant sessions or credentials are invalidated as required.

### Scenario F — Delegation expires

A guardian's temporary collector delegation expires before the collector arrives.

Expected:
- The expired delegation is rejected.
- No release is authorized by that delegation.

### Scenario G — Stale offline permission

A device cannot establish whether a sensitive permission remains valid.

Expected:
- The device applies the operation's offline risk policy.
- It does not silently assume the permission remains valid.
- Sensitive operations are denied or escalated as defined.

### Scenario H — Emergency access

An authorized staff member invokes a valid emergency procedure.

Expected:
- Only the defined emergency scope is granted.
- Justification and required evidence are recorded.
- Access expires or is revoked.
- A post-event review is possible.

### Scenario I — Payment separation of duties

An employee initiates a payment and attempts to approve the same payment where independent approval is required.

Expected:
- The conflicting responsibility is detected.
- The approval is denied or routed to an independent authorized approver.

### Scenario J — Policy publication

An administrator attempts to publish a policy without the required approval.

Expected:
- Publication is denied.
- The attempt is recorded.
- The previously active policy remains in force.

### Scenario K — Machine identity misuse

A classroom terminal attempts an administrative operation outside its assigned purpose.

Expected:
- The machine identity's scope is checked.
- The operation is denied.
- The event is auditable.

### Scenario L — Safeguarding credential misuse

A valid child identity credential is presented by a person who lacks collection authority.

Expected:
- The credential may identify the child.
- It does not establish collector authority.
- The release is denied or escalated according to policy.

## 21. Acceptance criteria

This architecture is ready for detailed domain modeling only when:

1. RBAC, ABAC, and ReBAC have distinct and documented responsibilities.
2. The authorization decision architecture is independent of the user interface.
3. Protected operations have explicit enforcement points.
4. Tenant and resource ownership checks are mandatory.
5. Policy precedence and mandatory deny behavior are defined.
6. Delegation and revocation are explicitly modeled.
7. Offline authorization has risk-based boundaries.
8. Emergency access has bounded authority and post-event accountability.
9. Sensitive workflows support step-up controls and separation of duties.
10. Machine identities have independent authority.
11. Policy versions and authorization decisions are auditable.
12. Safeguarding authorization is distinct from physical access and identity credentials.
13. Verification scenarios can be translated into executable conformance tests.
14. No unresolved architectural ambiguity permits a client to grant itself authority.

## 22. Explicitly deferred decisions

This document defines protocol-level requirements, not a final implementation stack.

The following remain open for later design:
- Authorization policy language
- Policy engine implementation
- Database schema
- Cache design
- Token format
- Cryptographic algorithms and key management
- Policy distribution mechanism
- Online and offline decision protocol
- Service-to-service identity standard
- API contract format
- Performance and availability targets
- Jurisdiction-specific legal policy mappings

These decisions MUST be made through documented architecture decisions and verified against the invariants in this document.

## 23. Final architectural rule

**Identity establishes who is acting.**

**Tenancy establishes the institutional boundary.**

**Relationships establish how the actor is connected to a resource.**

**Roles establish assigned responsibilities.**

**Permissions describe possible actions.**

**Policies determine whether those actions are permitted under the actual conditions.**

**Enforcement ensures that an operation cannot proceed without the required authorization.**

UEP MUST never confuse the existence of a permission with proof that an action is safe, lawful, in scope, or currently authorized.
