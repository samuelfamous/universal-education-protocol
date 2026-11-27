# Universal Education Protocol

## Architecture Decision Record

_# UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence
_
| Field | Value |
|---|---|
| Document ID | UEP-ADR-005 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Open |
| Date proposed | 2026-11-17 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol |
| Related requirements | UEP Constitution; BASE-001 through BASE-015 |
| Related architecture | Authorization and Policy Architecture; Identity and Tenancy; Event and Audit; Offline and Synchronization; Reliability and Resilience |

---

## 1. Purpose

This Architecture Decision Record defines the proposed canonical authorization decision contract for the Universal Education Protocol (UEP).

It establishes how a conforming implementation evaluates whether an actor may perform a particular action against a particular resource within an explicitly defined scope and context.

It also establishes the minimum requirements for:

- Authorization decision inputs and trusted evidence.
- Combined role-, attribute- and relationship-based evaluation.
- Policy evaluation responsibilities.
- Policy precedence and mandatory restrictions.
- Decision outcomes and enforcement obligations.
- Decision evidence, provenance and auditability.
- Policy versioning, freshness and revocation.
- Delegated, emergency and machine authorization.
- Failure handling and conformance verification.

This ADR formalizes the authorization decision boundary. It does not prescribe a specific programming language, policy engine, database, identity provider, cloud platform, deployment topology or authorization product.

## 2. Context and problem statement

UEP supports multiple tenants, institutions, organizational relationships, educational roles, learners, guardians, educators, administrators, service providers and machine identities.

A single person may have different relationships and responsibilities across multiple institutions. Authority in one institution MUST NOT automatically create authority in another.

An actor may have a valid authenticated identity and still lack authority to perform a requested operation.

Likewise:

- An active account does not establish institutional authority.
- An active membership does not establish unrestricted access.
- An assigned role does not establish permission for every resource.
- A valid relationship does not independently establish permission.
- A trusted device does not establish the authority of its current operator.
- A valid signature does not establish that an operation was authorized.
- A previously permitted operation does not establish that permission remains valid.
- A structurally valid request does not establish permission to disclose its contents.

Without a common authorization contract, independently implemented UEP systems could interpret roles, relationships, attributes, scope and policy precedence differently.

Such inconsistency could expose learner information, permit unauthorized institutional actions, weaken safeguarding, or create conflicting authorization outcomes across integrations.

UEP therefore requires a technology-independent decision contract with explicit inputs, deterministic evaluation requirements, enforceable outcomes and verifiable evidence.

## 3. Decision status and scope

This ADR proposes the canonical authorization evaluation and decision evidence model.

Its status remains Open until the authorized governance process reviews and approves it.

The ADR distinguishes:

1. **Normative authorization invariants:** requirements that conforming implementations MUST preserve.
2. **Decision contract:** the information and outcomes required to request, evaluate and enforce an authorization decision.
3. **Implementation freedom:** technology and deployment choices that remain outside this ADR.
4. **Related decisions:** detailed contracts governed by other UEP architecture decisions.

No implementation MAY treat this proposed ADR as formally approved until its decision status is changed through the applicable governance process.

## 4. Foundational decision principles

A conforming authorization implementation MUST preserve these principles:

1. Default deny.
2. Least privilege.
3. Explicit scope.
4. Tenant isolation.
5. Institutional ownership enforcement.
6. Separation of authentication and authorization.
7. Combined RBAC, ABAC and ReBAC evaluation.
8. Trusted evidence and provenance.
9. Policy versioning and freshness.
10. Revocability and expiration.
11. Separation of duties.
12. Data minimization.
13. Explainable decision evidence.
14. Fail-safe behavior.
15. Human accountability for consequential decisions.
16. Consistent enforcement across interfaces and integrations.
17. Risk-sensitive authorization.
18. No implicit authority inheritance.

Authorization MUST be evaluated for the requested action and resource in the applicable context.

A previous permit MUST NOT be assumed to authorize a different action, resource, institution, purpose or context.

## 5. Canonical authorization vocabulary

### 5.1 Actor

An actor is an identified person, organization, service, device-associated identity or other recognized entity requesting or performing an operation.

The actor reference MUST resolve through an authoritative identity mechanism.

The actor MAY have multiple roles, memberships, relationships and delegated authorities.

An actor identity MUST NOT be treated as proof of permission.

### 5.2 Resource

A resource is the object, record, service, capability or protected operation against which authorization is evaluated.

A resource MUST be resolved using authoritative resource information.

Client-supplied ownership, classification, tenant or institution values MUST NOT override authoritative resource metadata.

### 5.3 Action

An action is the specific operation requested against a resource.

Examples include:

- Read.
- Create.
- Update.
- Correct.
- Approve.
- Publish.
- Export.
- Share.
- Delete, where legally and operationally permitted.
- Enroll.
- Assign.
- Release.
- Override.
- Delegate.
- Revoke.

Implementations MUST distinguish materially different actions. A permission to read a record MUST NOT imply permission to modify, export, disclose or approve it.

### 5.4 Scope

Scope identifies the boundaries within which an authorization decision may apply.

Scope MAY include:

- Tenant.
- Institution.
- Resource owner.
- Organizational unit.
- Class, cohort or program.
- Subject or learner.
- Resource.
- Action.
- Purpose.
- Time interval.
- Environment.
- Delegation boundary.

An authorization decision MUST identify the applicable scope sufficiently to prevent its reuse outside that scope.

### 5.5 Policy

A policy is an authoritative, versioned set of rules that determines whether an operation is permitted, denied, requires additional controls or cannot be determined.

Policies MUST have an identifiable owner, version, lifecycle and applicable scope.

### 5.6 Authorization evidence

Authorization evidence is information used to establish whether an authorization condition is satisfied.

Evidence MUST identify its source, applicable scope, trust level and freshness where material to the decision.

Untrusted client claims MUST NOT be elevated into authoritative evidence merely because they are present in a request.

## 6. Canonical authorization model

### 6.1 Combined evaluation

UEP adopts a combined authorization model using:

- Role-Based Access Control (RBAC).
- Attribute-Based Access Control (ABAC).
- Relationship-Based Access Control (ReBAC).

A conforming implementation MUST support the semantic requirements of all three models.

An implementation MAY use one engine or multiple cooperating components, provided the resulting decision satisfies the UEP contract.

### 6.2 RBAC

RBAC evaluates permissions associated with an actor's applicable role assignments.

Role assignments MUST be:

- Bound to an identifiable actor.
- Issued by an authorized authority.
- Scoped to the relevant tenant and institution.
- Limited to their intended organizational or resource context.
- Subject to expiration and revocation.
- Traceable to their authoritative source.

A role MUST NOT independently grant unrestricted access.

Role names and hierarchies MUST NOT be interpreted as universal authority across institutions.

### 6.3 ABAC

ABAC evaluates relevant attributes of the actor, resource, action and environment.

Attributes MAY include:

- Actor employment or membership status.
- Institution and organizational unit.
- Resource classification.
- Learner age category, where legally and operationally relevant.
- Purpose of use.
- Time and location context.
- Device and session assurance.
- Safeguarding restrictions.
- Data residency or jurisdictional constraints.
- Credential freshness.

Attributes MUST have defined sources and trust semantics.

An implementation MUST consider attribute freshness when stale information could change the authorization outcome.

Missing, contradictory or unverifiable mandatory attributes MUST NOT be interpreted as satisfying a required condition.

### 6.4 ReBAC

ReBAC evaluates relationships between actors, resources and other relevant entities.

Relationships MAY include:

- Parent or guardian to learner.
- Teacher to assigned class.
- Staff member to institution.
- Administrator to organizational unit.
- Service provider to contracted institution.
- Delegator to delegate.
- Learner to enrollment or program.

Relationships MUST be authoritative, scoped and subject to validity and revocation rules.

A relationship MUST NOT independently create unrestricted authority.

For example, a parent or guardian relationship MUST NOT automatically grant pickup, medical consent, financial approval or every other possible action.

Each materially different action MUST have an applicable authorization rule.

### 6.5 Combined evaluation requirement

The authorization decision MUST consider all applicable mandatory role, attribute, relationship, ownership, policy and contextual restrictions.

A successful role check MUST NOT bypass a failed relationship requirement.

A valid relationship MUST NOT bypass an explicit institutional restriction.

An attribute MUST NOT override a mandatory explicit denial unless an authorized policy explicitly defines a lawful and controlled exception.

The policy evaluation contract MUST make the effect of each applicable rule deterministic and testable.

## 7. Authorization decision architecture

### 7.1 Policy Enforcement Point (PEP)

The PEP is the trusted enforcement component that intercepts a protected operation and ensures that a valid authorization decision is applied.

The PEP MUST:

- Identify the requested action.
- Resolve the protected resource through trusted information.
- Establish the applicable authorization context.
- Request or obtain an authorization decision.
- Enforce the decision and its obligations.
- Prevent execution when authorization is denied or indeterminate.
- Preserve relevant decision references for audit and correlation.

A frontend interface MUST NOT be treated as the authoritative PEP for protected backend operations.

Every protected operation MUST have an enforceable authorization boundary.

### 7.2 Policy Decision Point (PDP)

The PDP evaluates applicable policies and evidence and produces an authorization decision.

The PDP MUST:

- Evaluate the request against applicable policy versions.
- Consider the required RBAC, ABAC and ReBAC conditions.
- Enforce explicit deny and mandatory restrictions.
- Apply the defined policy precedence rules.
- Produce a defined decision outcome.
- Identify applicable obligations.
- Produce decision evidence sufficient for accountability and verification.

The PDP MAY be a centralized service, a local component, a distributed evaluation system or another conforming architecture.

Its location MUST NOT weaken the authorization invariants.

### 7.3 Policy Information Point (PIP)

The PIP supplies attributes, relationships, resource metadata and other evidence needed for evaluation.

The PIP MUST distinguish authoritative information from untrusted or unverified claims.

Evidence sources SHOULD provide:

- Source identity.
- Evidence type.
- Applicable subject or resource.
- Institutional and tenant scope.
- Validity interval.
- Last verification time.
- Version or revision where available.
- Revocation or freshness information.

The PDP MUST NOT silently treat unavailable mandatory evidence as satisfied.

### 7.4 Policy Administration Point (PAP)

The PAP manages policy creation, review, publication, versioning, suspension and retirement.

Policy administration MUST be restricted to authorized actors.

Policy changes MUST preserve:

- Policy identity.
- Version history.
- Author and approver evidence.
- Effective time.
- Applicable scope.
- Change rationale.
- Publication and retirement history.

A policy editor MUST NOT automatically acquire authority to approve or publish their own policy changes where separation of duties is required.

### 7.5 Logical request flow

A conforming authorization flow MUST perform the following logical operations:

1. Receive a protected request.
2. Authenticate the actor or establish the applicable machine identity.
3. Resolve the trusted tenant and institutional context.
4. Resolve the resource and its authoritative ownership.
5. Identify the requested action and purpose.
6. Gather applicable roles, attributes and relationships.
7. Validate evidence trust, scope, freshness and revocation status.
8. Identify applicable policies and policy versions.
9. Evaluate mandatory restrictions and policy precedence.
10. Produce a decision and applicable obligations.
11. Enforce the decision at the PEP.
12. Record decision evidence and relevant execution outcome.

Implementations MAY optimize or distribute these operations but MUST preserve their security meaning.

## 8. Decision request contract

An authorization decision request MUST provide or resolve the following information:

| Field | Requirement |
|---|---|
| decision_request_id | Unique identifier for the decision request |
| actor_ref | Authenticated or otherwise verified actor identity |
| actor_type | Person, organization, service or other supported actor type |
| action | Specific requested operation |
| resource_ref | Authoritative resource reference |
| tenant_context | Trusted tenant context |
| institution_context | Applicable institutional context |
| purpose | Declared purpose where required by policy |
| request_time | Time of authorization evaluation |
| enforcement_context | Trusted enforcement component or calling service |
| evidence_references | References to relevant authorization evidence |
| correlation_id | Workflow correlation reference where applicable |

Additional information MAY include session assurance, device identity, network context, delegation reference, risk signals and transaction context.

The request MUST distinguish authoritative values from claims supplied by an untrusted caller.

The PDP MUST NOT trust a caller-supplied actor, tenant, institution or resource owner identifier merely because it appears in a structurally valid request.

A decision request MUST be evaluated against the actual operation and resource that the PEP will enforce.

## 9. Decision outcomes

The authorization contract defines four primary outcomes.

### 9.1 Permit

Permit means the applicable policy evaluation establishes that the requested action is authorized within the decision's explicit scope and validity conditions.

A permit MAY contain obligations.

The PEP MUST enforce those obligations before or during execution as applicable.

A permit MUST NOT be interpreted as unrestricted or permanent authority.

### 9.2 Deny

Deny means the applicable policy establishes that the requested operation is not authorized.

The PEP MUST prevent the protected operation.

A denial MUST NOT be bypassed by changing the interface, retrying through another integration or using a different untrusted client.

### 9.3 Step-up required

Step-up required means the operation cannot proceed until an additional authentication, assurance or authorization condition is satisfied.

Examples include:

- Fresh authentication.
- Stronger authentication assurance.
- Additional approval.
- Dual control.
- Guardian or institutional confirmation.
- Verified device or session assurance.

Step-up MUST be bound to the intended actor, operation, resource and applicable context.

Successful step-up MUST trigger the required authorization evaluation or revalidation. It MUST NOT automatically imply permission.

### 9.4 Indeterminate

Indeterminate means the PDP cannot establish a reliable permit or deny outcome.

Causes MAY include:

- Mandatory evidence unavailable.
- Conflicting authoritative evidence.
- Policy evaluation failure.
- Unsupported policy version.
- Expired or unverifiable credential.
- Unavailable mandatory relationship information.
- Unresolvable resource ownership.
- Uncertain revocation status.

Indeterminate MUST NOT be interpreted as permit.

For protected operations, the PEP MUST fail closed unless a separately approved and explicitly scoped continuity policy governs the specific operation.

An implementation MUST NOT convert an indeterminate outcome into permit merely to preserve availability.

## 10. Policy precedence and conflict resolution

### 10.1 Mandatory restrictions

Applicable constitutional, legal, safeguarding, tenant-isolation, institutional ownership and other mandatory restrictions MUST be enforced before a discretionary permit can take effect.

A lower-level policy MUST NOT weaken a higher-authority mandatory restriction.

### 10.2 Explicit deny

An applicable explicit deny MUST take precedence over a discretionary permit unless an authorized higher-authority rule explicitly establishes a lawful exception.

An exception MUST be:

- Explicitly defined.
- Issued by an authorized authority.
- Limited in scope.
- Time-bounded where appropriate.
- Auditable.
- Subject to required separation of duties.

No implementation MAY invent an implicit exception.

### 10.3 Obligations

A permit MAY include obligations such as:

- Masking or redaction.
- Purpose limitation.
- Read-only access.
- Restricted export.
- Watermarking.
- Additional approval.
- Dual control.
- Notification.
- Enhanced audit.
- Time-limited execution.

If a mandatory obligation cannot be enforced, the PEP MUST NOT proceed as though the obligation were satisfied.

### 10.4 Conflicting policy evidence

Where applicable policies or evidence conflict and no authoritative precedence rule resolves the conflict, the result MUST be indeterminate or deny according to the governing policy.

Implementations MUST NOT select whichever policy produces the most permissive result.

### 10.5 Deterministic evaluation

For the same applicable policy versions, trusted evidence, request context and evaluation time, a conforming implementation MUST produce a semantically equivalent decision.

Implementations MAY differ internally but MUST NOT produce materially contradictory outcomes for equivalent inputs without a documented policy or context difference.

## 11. Tenant and institutional authorization boundaries

Authorization MUST preserve UEP tenant and institutional ownership semantics.

The authoritative tenant context MUST be resolved and validated by trusted services.

A client-supplied tenant identifier MUST NOT establish authority.

The resource's authoritative record owner MUST be resolved independently of the requesting actor.

Membership in one institution MUST NOT establish authority in another institution.

A tenant containing multiple institutions MUST NOT be interpreted as one unrestricted institutional authorization boundary.

A cross-institution operation MUST require an applicable authorization basis, purpose and scope.

A valid relationship with an individual MUST NOT override the record owner's institutional authority or applicable disclosure restrictions.

The authorization decision MUST distinguish the actor's active institutional context from the resource's authoritative ownership.

This ADR does not redefine the ownership model established by UEP-ADR-002.

## 12. Decision evidence contract

### 12.1 Required evidence

A decision MUST produce a uniquely identifiable evidence record or equivalent verifiable evidence reference.

The evidence MUST include, at minimum:

| Field | Meaning |
|---|---|
| decision_id | Unique authorization decision identifier |
| decision_request_id | Identifier of the request evaluated |
| actor_ref | Actor for whom the decision was evaluated |
| action | Evaluated action |
| resource_ref | Evaluated resource |
| tenant_scope | Applicable tenant scope |
| institution_scope | Applicable institutional scope |
| outcome | Permit, deny, step-up required or indeterminate |
| evaluated_at | Time of evaluation |
| policy_references | Applicable policy identities and versions |
| evidence_references | References to material evidence used |
| enforcement_point_ref | PEP or trusted enforcement component |
| obligations | Required enforcement obligations |
| validity | Decision validity conditions, where applicable |
| reason_code | Machine-readable decision reason |
| correlation_id | Workflow correlation reference, where applicable |

Additional evidence MAY include attribute freshness, relationship revision, delegation reference, risk classification, step-up requirements and evaluation component version.

### 12.2 Evidence integrity

Decision evidence MUST be protected against unauthorized alteration.

Implementations MUST preserve the relationship between the decision, its request, relevant policy versions and subsequent protected operation.

A cryptographic hash MAY provide integrity detection but MUST NOT be represented as proof of actor identity or authorization.

A digital signature MAY establish that a particular key signed evidence but MUST NOT independently establish that the underlying operation was authorized.

### 12.3 Evidence and audit separation

Authorization decision evidence and general system audit records are related but distinct.

Decision evidence explains the authorization result.

Audit evidence records relevant access, administrative and operational activity.

A conforming implementation MUST preserve traceability between them without assuming that one record replaces the other.

### 12.4 Privacy and minimization

Decision evidence MUST contain enough information to establish accountability and permit verification.

It MUST NOT unnecessarily duplicate sensitive learner, guardian, staff or institutional data.

Sensitive attributes SHOULD be represented by protected references, minimal claims or appropriately controlled evidence.

Reason codes and audit messages MUST NOT disclose protected information to unauthorized callers.

### 12.5 Decision evidence is not permanent authority

A decision record proves what the authorization system decided under its recorded conditions.

It MUST NOT be treated as a permanent permission grant.

A later operation MUST be evaluated against its applicable policy and evidence freshness requirements.

## 13. Decision validity, caching and freshness

### 13.1 Bounded validity

A permit MUST have an explicitly defined validity boundary or be subject to a policy-defined re-evaluation requirement.

Validity MAY depend on:

- Time.
- Policy version.
- Actor membership.
- Resource ownership.
- Relationship status.
- Credential status.
- Session assurance.
- Device status.
- Risk context.
- Revocation information.

A decision MUST NOT remain valid beyond a mandatory expiration or revocation boundary.

### 13.2 Decision caching

Implementations MAY cache authorization decisions only where the cache preserves the applicable policy, scope, evidence and freshness requirements.

A cached permit MUST NOT be reused for a different actor, action, resource, tenant, institution or purpose unless the governing contract explicitly permits that reuse.

High-impact operations SHOULD require fresh evaluation.

Cache invalidation MUST account for policy publication, membership changes, relationship changes, credential revocation and resource ownership changes.

### 13.3 Revocation

Where authority is revoked, future decisions MUST reflect the revocation within the applicable policy and freshness boundary.

A system MUST NOT claim that revocation is immediate if its architecture cannot enforce that guarantee.

Revocation propagation delays MUST be bounded, documented and tested according to operation risk.

### 13.4 Policy publication

A newly published policy MUST have an identifiable version and effective time.

A decision MUST identify the policy version actually evaluated.

Implementations MUST NOT silently reinterpret historical decision evidence using a later policy version.

## 14. Delegation and temporary authority

Delegated authority MUST be explicit and traceable to an authorized delegator.

A delegation MUST define:

- Delegator identity.
- Delegate identity.
- Authorized action.
- Applicable resource or resource class.
- Tenant and institutional scope.
- Purpose where required.
- Effective time.
- Expiration.
- Applicable restrictions.
- Revocation mechanism.
- Delegation provenance.

A delegate MUST NOT acquire broader authority than the delegator is permitted to grant.

Delegation MUST NOT be implicitly transitive.

A delegated authority MUST NOT survive its expiration or applicable revocation boundary.

A parent, guardian, staff member or administrator relationship MUST NOT automatically create an unrestricted delegation.

This ADR establishes the authorization requirements for delegation; detailed domain-specific delegation contracts MAY be defined by the relevant domain specifications.

## 15. Separation of duties and dual control

Where an operation requires separation of duties, the authorization system MUST establish that the required actors and approvals are independent under the governing policy.

Examples include:

- A person creating and approving the same financial transaction.
- A policy author approving their own privileged policy change.
- A staff member both requesting and independently certifying a restricted action where prohibited.
- A user authorizing their own exceptional access.

The policy MUST define the required independence conditions.

Two accounts MUST NOT automatically be considered two independent actors if they resolve to the same person or controlled identity.

Dual control MUST be enforced at the trusted service boundary, not merely represented by a frontend workflow.

## 16. Sensitive operations and safeguarding

Sensitive operations MUST use risk-appropriate authorization controls.

Examples include:

- Access to highly sensitive learner records.
- Disclosure of safeguarding information.
- Medical or emergency information access.
- Learner pickup authorization.
- Financial approval or release.
- Credential and permission administration.
- Bulk export.
- Cross-institution disclosure.
- Irreversible or high-impact record operations.

The policy MAY require fresh authentication, stronger assurance, additional approval, restricted disclosure or enhanced audit.

A valid relationship or role MUST NOT bypass a specific safeguarding restriction.

A system MUST NOT expose protected information merely because the requesting actor is authenticated or the request is structurally valid.

## 17. Machine and service authorization

Machine identities and services MUST be authorized independently of the humans or institutions that operate them.

A service identity MUST have:

- A uniquely identifiable principal.
- An accountable owner.
- Explicit permitted actions.
- Explicit tenant and institutional scope.
- Credential lifecycle controls.
- Expiration and revocation behavior.
- Audit and provenance requirements.

A service MUST NOT inherit unrestricted authority from a user session, device or integration registration.

Service-to-service authorization MUST preserve the originating actor and applicable delegated context where a human initiated the operation.

A valid machine credential MUST NOT independently establish permission to access a resource.

## 18. Offline authorization boundary

Offline authorization is subject to risk-sensitive restrictions.

An offline permit MUST be supported by an applicable authorization grant or other explicitly approved offline policy mechanism.

Offline authorization evidence MUST be bounded by subject, device or service, tenant, institution, resource, action, purpose, policy version, issue time, expiration and applicable revocation or freshness conditions.

A locally cached role or relationship MUST NOT automatically become an unlimited offline authorization grant.

Implementations MUST distinguish:

- Authorization evaluated while connected.
- Authorization supported by an offline grant.
- An operation queued while disconnected.
- Evidence of an action occurring while disconnected.
- A synchronized operation awaiting authoritative validation.
- An operation accepted by its owning domain.

Sensitive operations MAY be prohibited offline.

Where the required authorization freshness or evidence cannot be established, the system MUST deny or return an indeterminate outcome according to the governing contract.

Offline grant format, freshness limits and revocation semantics are governed by UEP-ADR-007 and the Offline and Synchronization Architecture.

## 19. Emergency and break-glass authorization

Break-glass access is an exceptional, controlled authorization mechanism.

It MUST NOT become a general bypass for ordinary authorization.

An emergency authorization MUST establish:

- An identifiable actor.
- A documented emergency reason.
- The specific resource and action.
- The applicable institution and tenant.
- The minimum necessary scope.
- A bounded validity period.
- Required authentication assurance.
- Enhanced audit evidence.
- Required notification and review.

Where immediate action is necessary, policy MAY permit a narrowly scoped emergency workflow.

The system MUST preserve evidence of the exception and its actual use.

Emergency access MUST be reviewed after the event by an appropriately authorized person or authority.

Break-glass MUST NOT silently disable tenant isolation, institutional ownership, mandatory legal restrictions or audit requirements.

## 20. Failure handling and reliability

Authorization is a security-critical dependency.

A conforming implementation MUST define behavior for:

- PDP unavailability.
- PIP unavailability.
- PAP publication failures.
- Stale policy versions.
- Missing or contradictory evidence.
- Credential validation failures.
- Revocation uncertainty.
- Network partition.
- Timeout and indeterminate outcomes.
- Duplicate authorization requests.
- Partial enforcement failure.

A timeout MUST NOT be interpreted as permit.

A PEP MUST NOT execute a protected operation merely because the PDP did not respond.

A system MAY use an explicitly approved offline or continuity policy for a defined operation class, but MUST preserve its scope, risk controls and audit requirements.

Authorization failures MUST be observable without unnecessarily exposing sensitive policy data or personal information.

The relationship between a decision and a subsequent business operation MUST remain traceable.

## 21. Policy lifecycle and governance

Policies MUST have controlled lifecycle states.

At minimum, the lifecycle MUST distinguish:

- Draft.
- Under review.
- Approved.
- Published.
- Suspended.
- Retired.

Only an authorized authority MAY approve or publish a policy.

A policy publication MUST identify its version, scope, effective time and approving authority.

Material policy changes MUST undergo appropriate security, privacy, safeguarding and institutional review.

Policy changes MUST NOT silently rewrite historical decision evidence.

Implementations MUST preserve sufficient policy history to explain and verify prior decisions under the applicable retention requirements.

## 22. Conformance requirements

A conforming UEP authorization implementation MUST demonstrate:

1. Separation of authentication and authorization.
2. Default-deny behavior.
3. Combined RBAC, ABAC and ReBAC semantics.
4. Explicit tenant and institutional scope.
5. Authoritative resource ownership resolution.
6. Explicit action and purpose evaluation.
7. Trusted evidence and freshness handling.
8. Deterministic policy precedence.
9. Explicit deny enforcement.
10. Permit obligations enforced by the PEP.
11. Indeterminate outcomes never treated as permit.
12. Decision evidence with policy and evidence references.
13. Decision validity and revocation handling.
14. Delegation scope, expiration and revocation.
15. Separation-of-duties enforcement.
16. Sensitive-operation controls.
17. Machine identity authorization.
18. Offline authorization boundaries.
19. Break-glass justification, audit and review.
20. Failure-safe behavior.
21. Privacy-preserving decision and audit evidence.
22. Policy lifecycle and version history.

Conformance MUST test semantic behavior, not merely the presence of fields or successful parsing of a request.

## 23. Verification scenarios

### Scenario A — Valid teacher assignment

A teacher has an active role and a valid assignment to a class within an institution.

The teacher requests an action permitted by policy against a learner record owned by that institution.

The system MUST evaluate the role, assignment, resource ownership, action and applicable restrictions before permitting the operation.

### Scenario B — Cross-institution access

An authenticated teacher belongs to Institution A and requests a protected record owned by Institution B without an applicable cross-institution authority.

The system MUST deny the operation even when the request is structurally valid.

### Scenario C — Guardian relationship without action authority

A guardian has a verified relationship with a learner but no applicable permission for a restricted action.

The system MUST NOT infer permission from the relationship alone.

### Scenario D — Explicit deny

A general role permits reading a resource, but a more specific applicable safeguarding policy explicitly denies the requested access.

The system MUST enforce the applicable explicit deny.

### Scenario E — Stale membership

An actor presents a previously valid membership that has been revoked.

The system MUST NOT issue a permit based on stale membership evidence beyond the approved freshness boundary.

### Scenario F — Expired delegation

A delegate requests an action after the delegation has expired.

The system MUST deny the operation.

### Scenario G — Missing mandatory evidence

A PDP cannot establish a required institutional relationship because the authoritative evidence source is unavailable.

The system MUST NOT treat missing evidence as permission.

### Scenario H — Emergency access

An authorized emergency actor requests narrowly scoped break-glass access with a valid justification.

The system MUST apply the approved emergency policy, record the exception and enforce post-event review requirements.

### Scenario I — Financial separation of duties

An actor creates a financial transaction and attempts to approve the same transaction where policy requires independent approval.

The system MUST prevent the prohibited self-approval.

### Scenario J — Policy publication

A policy administrator attempts to publish an unapproved policy version.

The system MUST deny publication and preserve the administrative attempt as appropriate audit evidence.

### Scenario K — Machine identity misuse

A service presents a valid credential but requests an action outside its registered scope.

The system MUST deny the request.

### Scenario L — Safeguarding credential misuse

An authenticated staff member attempts to access a learner record despite a specific safeguarding restriction.

The system MUST enforce the restriction and avoid disclosing protected details through the denial response.

### Scenario M — PDP timeout

A protected operation times out while awaiting an authorization decision.

The PEP MUST NOT interpret the timeout as permit.

### Scenario N — Obligation enforcement failure

A permit requires masking of sensitive fields, but the PEP cannot enforce masking.

The PEP MUST NOT return the unmasked resource as though the permit were fully satisfied.

### Scenario O — Conflicting evidence

Two authoritative evidence sources provide contradictory relationship status and no approved precedence rule resolves the conflict.

The system MUST return deny or indeterminate according to the applicable policy and MUST NOT choose the more permissive interpretation.

### Scenario P — Cached permit after policy change

A previously cached permit exists, but a newly effective policy revokes the applicable permission.

The system MUST enforce the applicable freshness and invalidation requirements and MUST NOT use an invalid cached permit.

### Scenario Q — Delegation scope escalation

A delegate attempts to use a valid delegation for a different institution, resource or action.

The system MUST deny the operation.

### Scenario R — Offline sensitive operation

A disconnected device attempts a sensitive operation without a valid offline authorization grant.

The system MUST deny or return the contract-defined indeterminate result. It MUST NOT infer permission from a cached role.

### Scenario S — Break-glass without justification

An actor requests emergency access but does not provide the required justification or satisfy the approved emergency conditions.

The system MUST deny the request.

### Scenario T — Decision evidence integrity

An authorization decision evidence record is altered after creation.

The implementation MUST detect or otherwise identify the integrity violation under its approved evidence-protection mechanism and MUST NOT silently accept the altered record as original evidence.

## 24. Alternatives considered

### Alternative A — RBAC only

Rejected as the universal model.

RBAC alone cannot adequately represent resource-specific restrictions, contextual conditions, institutional ownership, purpose limitations and complex relationships.

### Alternative B — ABAC only

Rejected as the universal model.

ABAC provides contextual flexibility but does not remove the need for explicit role assignments, institutional relationships and authoritative relationship semantics.

### Alternative C — ReBAC only

Rejected as the universal model.

Relationships are important but do not independently express every contextual restriction, role permission, purpose limitation or separation-of-duties requirement.

### Alternative D — Application-specific authorization

Rejected as the universal protocol contract.

Application-specific implementations may exist, but inconsistent authorization semantics across implementations would weaken interoperability and institutional trust.

### Alternative E — Combined RBAC, ABAC and ReBAC with explicit decision evidence

Selected as the proposed direction.

This model supports institutional roles, contextual constraints and relationships while preserving a common decision boundary and verifiable evidence.

## 25. Proposed decision

UEP SHOULD adopt a technology-independent authorization decision contract based on combined RBAC, ABAC and ReBAC evaluation.

The contract SHOULD require:

- Trusted actor, resource and context resolution.
- Explicit tenant and institutional scope.
- PEP enforcement and PDP evaluation.
- Trusted policy and evidence inputs.
- Deterministic policy precedence.
- Permit, deny, step-up required and indeterminate outcomes.
- Enforceable obligations.
- Versioned decision evidence.
- Bounded validity and revocation.
- Explicit delegation and separation of duties.
- Risk-sensitive offline authorization.
- Controlled break-glass access.
- Machine identity authorization.
- Conformance testing against adversarial scenarios.

The final decision remains Open pending formal architecture and governance review.

## 26. Consequences

### 26.1 Positive consequences

- Consistent authorization semantics across independent UEP implementations.
- Reduced reliance on application-specific permission logic.
- Stronger institutional and tenant isolation.
- Better protection of learner and safeguarding information.
- Traceable authorization decisions.
- Explicit separation of policy evaluation and enforcement.
- Improved support for independent vendors and interoperability.
- More reliable revocation, delegation and emergency access controls.
- Better security testing and conformance assessment.

### 26.2 Costs and trade-offs

- More complex policy modeling and governance.
- Additional evidence-source and freshness requirements.
- Potential latency from distributed authorization evaluation.
- More demanding policy administration and review.
- Need for careful cache invalidation and revocation propagation.
- Additional implementation and conformance-testing effort.

These costs are accepted as necessary design considerations for a protocol serving sensitive institutional operations.

## 27. Open questions for governance

The following matters require explicit governance resolution before this ADR can be accepted:

1. Which authority defines the canonical policy precedence hierarchy across constitutional, legal, tenant, institutional and domain policies?
2. What minimum policy metadata and evidence provenance are mandatory for every implementation?
3. Which action classes require fresh authorization evaluation rather than bounded decision reuse?
4. What revocation propagation objectives apply to critical, sensitive and ordinary operations?
5. Which operations require mandatory dual control or independent approval?
6. What minimum assurance levels apply to sensitive operations?
7. Which emergency access categories may operate under controlled continuity conditions?
8. What policy publication and approval separation is mandatory?
9. What minimum decision evidence retention and review requirements apply across jurisdictions?
10. What conformance profile and adversarial test suite will governance require for independent implementations?

Unresolved governance questions MUST NOT be silently converted into implementation-specific permission to weaken the security invariants.

## 28. Dependencies and related decisions

| Decision or specification | Relationship |
|---|---|
| UEP Constitution | Establishes governing authority and protocol-wide constraints |
| UEP-ADR-002 | Defines tenant and institutional ownership semantics |
| UEP-ADR-004 | Defines command, event and query envelopes and their interaction contracts |
| UEP-ADR-006 | Defines event ordering, idempotency and conflict semantics |
| UEP-ADR-007 | Defines offline authorization grants and freshness limits |
| UEP-ADR-008 | Defines cryptographic key and device credential lifecycle |
| UEP-ADR-009 | Defines privacy classification and retention schedules |
| UEP-ADR-010 | Defines cross-institution data exchange authority |
| Authorization and Policy Architecture | Provides the foundational authorization model and operational requirements |
| Event and Audit Architecture | Defines event and audit evidence requirements |
| Offline and Synchronization Architecture | Defines offline evidence and synchronization constraints |
| Reliability and Resilience Architecture | Defines failure, recovery and operational reliability requirements |

This ADR does not replace or silently amend the related specifications. Any required change MUST follow the applicable versioning and governance process.

## 29. Approval and change control

This ADR MUST remain Proposed and Open until formally reviewed and approved by the authorized UEP governance authority.

Approval MUST record:

- Decision identifier.
- Approved version.
- Approving authority.
- Approval date.
- Decision rationale.
- Conditions or limitations.
- Required implementation or migration actions.

A material change to the authorization model, decision outcomes, policy precedence, evidence contract or security invariants MUST undergo formal review.

An implementation MUST NOT claim UEP authorization conformance solely because it implements the proposed direction in this ADR.

## 30. Final architectural rule

Authentication establishes an actor's identity or recognized principal.

Authorization establishes whether that actor may perform a specific action against a specific resource within a specific scope and context.

A valid identity, role, relationship, attribute, credential, device or signature MUST NOT independently become unrestricted authority.

Every protected operation MUST be enforced through a trusted authorization boundary, evaluated against applicable policy and evidence, and produce an accountable decision.

**No authenticated actor is authorized by default. No indeterminate decision is permission. No permission exists outside its defined scope.**
