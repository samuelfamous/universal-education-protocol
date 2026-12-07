# UEP-ADR-020: Explicit Resource Scope and Independently Authorized Principals

## Document control

| Field | Value |
|---|---|
| Document ID | UEP-ADR-020 |
| Version | 0.1.0 |
| Document status | Proposed for architecture review |
| Decision status | Proposed |
| Date proposed | 2026-11-27 |
| Date decided | Not yet decided |
| Owner | UEP protocol architecture |
| Approver | UEP governance authority; not yet assigned |
| Authority scope | Universal Education Protocol (UEP) |

## 1. Purpose

This decision record proposes a scope-explicit authorization contract for resources owned by institutions and resources owned by the UEP platform or an explicitly identified platform system.

It also proposes requirements for independently verified person and service principals. It prevents resource ownership, actor labels, tenant membership, service credentials or platform operation from being treated as interchangeable sources of authority.

The objective is to preserve institutional accountability while allowing narrowly scoped platform/system operations and independently authorized machine identities.

This ADR is technology-independent. It does not select a particular identity provider, policy engine, credential format, cryptographic protocol, database or service-to-service transport.

## 2. Context and problem statement

The current authorization pipeline relies on an institutional membership and institution-owned resource model. The event ledger also recognizes platform/system-scoped records. The authorization contract therefore needs to represent both resource scopes without weakening the existing institutional boundary.

The current model creates several risks if platform/system resources are introduced without an explicit authorization contract:

- A platform/system resource could be treated as if it belonged to an institution when it does not.
- A missing institution owner could be interpreted as permission to bypass institutional checks.
- A caller could assert a platform scope or resource owner that was not established by a trusted authority.
- An actor labelled as a service could be treated as independently authorized without verification of its service-principal registration, accountable owner or permitted actions.
- A service could inherit authority from a human session, device, integration or initiating actor.
- The policy information point, policy decision point, evidence schema and enforcement point could evaluate different interpretations of resource scope.
- Persistence could receive a scope selected by the caller rather than a scope derived from trusted resource resolution.

These risks are not solved by adding optional institution fields or by allowing a missing institution identifier. Scope must be explicit and mutually exclusive, and the authority to act within that scope must be independently established.

## 3. Decision status and scope

This ADR is Proposed and is not approved or binding architecture.

Its proposed requirements become binding only after approval by the designated UEP governance authority through the established governance process.

This ADR proposes requirements for:

- Explicit institutional and platform/system resource ownership scopes.
- Independent verification of person and service principals.
- Tenant-bound and scope-bound authority.
- Service-principal accountability and permitted actions.
- Consistent scope propagation through authorization evaluation, decision evidence, enforcement and persistence.
- Failure behavior, audit provenance and conformance.

This ADR does not supersede UEP-ADR-002 tenant and institutional ownership semantics, UEP-ADR-005 authorization policy evaluation and decision evidence, or UEP-ADR-019 authorization revocation consistency and commit-time enforcement.

It does not establish a complete service-to-service identity protocol. Credential issuance, key management, cryptographic proof formats, workload attestation, transport authentication, rotation and interoperable service-to-service protocol details remain subject to their applicable security and architecture decisions.

## 4. Proposed decision

UEP SHOULD adopt an explicit, discriminated resource-scope contract with two initial scope types:

1. **Institution-scoped resource:** the resource has an authoritative owning institution within a tenant.
2. **Platform/system-scoped resource:** the resource is owned by the UEP platform or an explicitly identified platform system within a tenant.

A resource MUST resolve to exactly one of these scopes. It MUST NOT simultaneously claim an institutional owner and a platform/system owner. An unresolved or ambiguous scope MUST produce an indeterminate authorization result.

The actor requesting an operation MUST be independently authenticated and verified. The authority to perform the operation MUST be separately established for the actor, tenant, resource scope and requested action.

A principal type, account label, credential presence or authenticated session MUST NOT, by itself, establish authorization.

## 5. Proposed normative requirements

### 5.1 Explicit resource scope

Every resource subject to this authorization contract MUST have a trusted, authoritative scope discriminator.

The initial supported values are:

- `institution_scoped`
- `platform_system_scoped`

For an institution-scoped resource:

- The tenant identifier MUST be established by trusted resource resolution.
- The owning institution identifier MUST be present and authoritative.
- The resource MUST NOT carry a platform/system owner as an alternative or additional owner for this scope.

For a platform/system-scoped resource:

- The tenant identifier MUST be established by trusted resource resolution.
- The platform/system scope identifier MUST be present and authoritative.
- An institutional owner MUST NOT be fabricated or inferred.
- The resource MUST NOT carry an institutional owner as an alternative or additional owner for this scope.

A platform/system scope identifier MUST identify a bounded system authority domain. It MUST NOT be interpreted as a wildcard, global administrator designation or unrestricted platform privilege.

A caller-supplied scope, owner identifier or tenant identifier MUST NOT override trusted resource resolution.

### 5.2 Independent principal verification

The authorization contract MUST distinguish at least these principal types:

- `person`
- `service`

The authenticated actor reference and principal type MUST be established by a trusted authentication or identity authority.

Unknown, missing or unsupported principal types MUST fail closed.

Authentication MUST remain distinct from authorization. Verification that a principal exists and is active MUST NOT establish permission to perform a requested action.

A service principal MUST have an independently verifiable identity and active registration. The verification contract MUST establish, at minimum:

- A stable service-principal reference.
- The authenticated actor reference to which that service identity is bound.
- Its active or inactive status.
- Its accountable owner or responsible authority.
- Its tenant boundary.
- Its permitted scope and actions.
- Its validity and revocation state.

A service principal MUST NOT inherit authority merely from an initiating person, a user session, a device, a tenant membership, an integration connection or another service.

Where a human initiates a service operation, the system SHOULD preserve the originating human actor and the delegation or initiation context as distinct provenance. The service principal MUST still be independently authorized for the operation.

### 5.3 Institutional resource authority

For an institution-scoped resource, the requesting principal MUST have independently verified, active authority in the applicable tenant and institutional context.

The requesting institution and resource-owning institution MUST remain distinct fields. They MUST NOT be conflated when an authorized cross-institution operation is evaluated.

Existing institutional membership and relationship rules MUST continue to apply to person principals.

A service principal acting on an institution-scoped resource MUST have its own explicit institutional authority or membership where required by the applicable policy, in addition to independent service-principal verification.

A service MUST NOT borrow a human principal membership to satisfy its own authority requirements.

The policy evaluator MUST determine whether the action is permitted under the applicable institutional, tenant, relationship, delegation, purpose and policy constraints.

### 5.4 Platform/system resource authority

For a platform/system-scoped resource, the requesting principal MUST have an independently verified authority grant that binds all of the following:

- The actor or service-principal reference.
- The tenant.
- The exact platform/system scope.
- The requested action or an explicitly defined bounded action set.
- The grant status and validity interval.
- The accountable owner or authority responsible for the grant.
- The applicable revocation and revision evidence.

The grant MUST be established by a trusted authority provider. A caller assertion, actor type, platform account label or resource scope claim MUST NOT substitute for this verification.

Platform/system authority MUST NOT imply unrestricted access to other tenants, institutions, platform systems or actions.

A person principal MAY be granted platform/system authority only through an explicit, independently verifiable grant. A service principal MAY be granted such authority only through its own independently verifiable service and scope authority.

Institutional membership MUST NOT be fabricated as a prerequisite for a genuinely platform/system-scoped resource. Conversely, platform/system authority MUST NOT be used to bypass institutional ownership or institutional authorization for an institution-scoped resource.

### 5.5 Trusted context resolution

Trusted context resolution MUST establish the resource scope and applicable principal authority independently of caller claims.

A resolved context MUST bind:

- Verified actor reference and principal type.
- Verified tenant context.
- Verified resource reference and tenant.
- Exactly one resource-scope discriminator and its authoritative owner identifier.
- The authority evidence applicable to the principal and resource scope.
- The requested action and any relevant purpose or delegation context.

For an institution-scoped resource, the context MUST include the verified institutional authority required by policy.

For a platform/system-scoped resource, the context MUST include the verified platform/system authority grant for the exact tenant, system scope and action.

For a service principal, the context MUST additionally include independently verified service-principal authority and accountable ownership.

A trusted context MUST NOT be marked resolved when required authority evidence is absent, inactive, mismatched, expired, revoked, ambiguous or unverifiable.

Provider failures and unavailable authoritative sources MUST produce an indeterminate result, not a permissive fallback.

### 5.6 Policy information and decision evaluation

The policy information point MUST receive the resolved resource-scope discriminator and the scope-specific owner information.

It MUST NOT reconstruct ownership from caller-supplied fields or infer platform authority from the absence of institutional membership.

Policy information and dependency evidence MUST be bound to the same tenant, actor, action, resource and scope as the trusted context.

The policy decision point MUST verify that the policy information, trusted context and requested operation agree on the complete scope contract.

The evaluator MUST receive only the authority context applicable to the resolved scope, together with the relevant policy facts and dependencies.

A policy result MUST NOT override a failed trusted-context check or missing authority evidence.

The decision outcome MUST remain one of the protocol-defined authorization outcomes. Unavailable or conflicting scope evidence MUST result in an indeterminate outcome.

### 5.7 Decision evidence and schema evolution

New authorization decision evidence MUST preserve the resource-scope discriminator and the scope-specific owner information.

The evidence contract MUST make institutional and platform/system ownership mutually exclusive. It MUST NOT require an institution owner for a platform/system resource or permit a platform/system resource to omit its system scope.

Evidence for a service principal MUST preserve its principal type and sufficient service-principal authority provenance to support verification and audit.

The evidence MUST bind the tenant, actor, action, resource, resolved scope, decision, applicable policy and dependency evidence.

Existing evidence schema versions `0.1.0` and `0.2.0` MUST remain unchanged for compatibility.

A new schema version MAY introduce the discriminated scope contract. Version selection MUST be explicit and validated. Structural schema validation MUST NOT be represented as proof of identity, authenticity, current authority, revocation status or authorization.

### 5.8 Enforcement and protected operations

The policy enforcement point MUST compare the operation context against the complete scope and principal context bound into the decision evidence.

For institution-scoped resources, the enforcement point MUST verify the requesting institution and owning institution bindings required by the decision.

For platform/system-scoped resources, the enforcement point MUST verify the exact tenant and platform/system scope binding. It MUST NOT substitute an institution identifier or accept a missing scope.

For service principals, the enforcement point MUST verify the service-principal authority and the applicable action and scope constraints.

A mismatch in actor, principal type, tenant, action, resource, scope, owner, authority reference or operation binding MUST prevent execution.

The enforcement point MUST continue to enforce evidence authenticity, revocation, dependency freshness, validity intervals and mandatory obligations in accordance with UEP-ADR-019 and the applicable authorization contract.

No scope type may bypass the enforcement point.

### 5.9 Persistence and audit ownership

The scope used for persistence MUST be derived from the internally resolved trusted resource context.

The repository MUST NOT accept a caller-selected resource scope as proof of authority.

Institution-scoped records MUST identify their owning institution.

Platform/system-scoped records MUST identify their explicit platform/system scope and MUST NOT invent an institutional owner.

Tenant isolation and atomic repository scope checks MUST apply to both resource types.

Audit evidence MUST preserve the actor, principal type, accountable service owner where applicable, tenant, resource scope, resource owner, requested action, authorization decision, enforcement result and operation outcome.

Ownership, custody, processing responsibility and authorization to access MUST remain distinct concepts.

### 5.10 Failure behavior

The following conditions MUST fail closed:

- Unresolved or conflicting resource scope.
- Missing tenant or resource ownership evidence.
- Institution owner supplied for a platform/system resource.
- Missing platform/system scope for a platform/system resource.
- Unverified or inactive principal.
- Service actor without independently verified service-principal authority.
- Missing accountable service owner.
- Missing or inactive institutional authority for an institution-scoped operation.
- Missing, expired, revoked or mismatched platform/system authority.
- Tenant, scope, action, actor or resource mismatch.
- Unavailable or unverifiable authority provider.
- Decision evidence that does not bind the operation to the resolved scope.

Failure MUST NOT be converted into a permission by dropping an unavailable field, falling back to a broader scope, or treating an unknown principal as a person or service.

### 5.11 Revocation and freshness

All authority grants introduced by this ADR MUST have explicit validity and revocation semantics.

Service-principal authority and platform/system authority MUST be subject to the dependency freshness, revision and commit-time enforcement requirements established by UEP-ADR-019.

A previously issued decision MUST NOT remain executable merely because its evidence is structurally valid or cryptographically authentic.

Implementations MUST define how changes to service registration, accountable ownership, permitted actions, tenant assignment and platform/system grants invalidate affected decisions.

### 5.12 Service-to-service identity boundary

This ADR establishes the requirement for independent service-principal authorization. It does not define a complete interoperable service-to-service authentication protocol.

Credential issuance, workload attestation, key custody, cryptographic proof, token exchange, mutual transport authentication, credential rotation, federation and cross-platform service identity remain deferred to the applicable security architecture decisions.

An implementation MUST NOT claim that those deferred capabilities are standardized or complete solely because it implements the authorization context described here.

## 6. Options considered

### Option A: Retain institution-only authorization

This preserves the existing authorization model but leaves platform/system resources without a consistent authorization path.

It does not resolve the mismatch between the event ledger scope model and the authorization pipeline.

### Option B: Make institutional ownership optional

This is superficially compatible with the existing implementation but creates ambiguous states. A missing institution identifier would not distinguish a platform-owned resource from an unresolved or malformed institutional resource.

It also risks turning missing ownership into a bypass.

### Option C: Treat platform/system resources as globally privileged

This would simplify some platform operations but would collapse tenant and system boundaries and create excessive privilege.

It is rejected.

### Option D: Introduce explicit resource scope and independently verified authority

This preserves institutional semantics while introducing a bounded platform/system path. It requires coordinated changes to trusted context, policy information, decision evaluation, evidence, enforcement, persistence and tests.

This is the proposed option because it provides explicit ownership, least privilege, scope consistency and auditable authority without inventing institutional ownership for platform resources.

## 7. Consequences

### 7.1 Positive consequences

- Institutional ownership remains explicit and accountable.
- Platform/system resources gain a defined authorization path.
- Tenant and platform-system boundaries remain independently enforceable.
- Person and service principal authority are distinguishable.
- Service identities cannot silently inherit human authority.
- Scope mismatches become detectable at decision and enforcement boundaries.
- Evidence and audit records can represent both resource types without fabricated owners.
- The authorization contract aligns with the event ledger scope model.

### 7.2 Costs and trade-offs

- Trusted-context providers require additional authoritative resolution capabilities.
- Policy information and decision evaluation require scope-aware contracts.
- A new evidence schema version and compatibility tests are required.
- Service-principal registration and authority lifecycle require governance and operational ownership.
- Existing tests and fixtures must be extended without weakening institutional behavior.
- Distributed authority freshness and revocation remain dependent on the consistency requirements in UEP-ADR-019.

### 7.3 Risks

- An overly broad platform/system grant could become a cross-tenant privilege escalation path.
- Incomplete service-principal verification could turn a service label into a trust bypass.
- Inconsistent scope propagation could allow a permit for one scope to execute against another.
- Legacy evidence could be misinterpreted if schema-version handling is weakened.
- Poorly defined accountable ownership could make service actions difficult to govern or audit.

These risks require explicit negative tests, fail-closed provider behavior and independent scope verification.

## 8. Implementation and verification implications

A conforming implementation SHOULD deliver the following coordinated changes:

1. Extend trusted resource resolution to establish exactly one supported resource scope.
2. Validate principal type and independently resolve service-principal authority.
3. Resolve institutional authority or platform/system authority according to the resource scope.
4. Propagate the discriminated scope through policy information and decision evaluation.
5. Introduce a new decision evidence schema version while preserving earlier schemas.
6. Enforce exact scope and principal bindings at the policy enforcement point.
7. Derive repository scope exclusively from resolved trusted context.
8. Preserve service accountability and originating actor provenance where applicable.
9. Add positive and negative conformance tests for both resource scopes and both principal types.

At minimum, verification MUST cover:

- Existing institution-scoped person authorization remains unchanged in outcome.
- Valid institution-scoped service authorization requires independent service authority.
- Valid platform/system authorization requires an exact tenant, system scope and action grant.
- Person and service principals without the applicable authority are denied or indeterminate.
- Forged resource scope, owner, actor type and authority claims are rejected.
- Cross-tenant and cross-system grants are rejected.
- Inactive, expired, revoked and unavailable authority providers fail closed.
- A service cannot inherit authority from an initiating person.
- Policy information and decision evidence cannot change the resolved scope.
- Enforcement rejects actor, action, tenant, resource, owner and scope mismatches.
- Persistence cannot be directed to a different scope by caller input.
- Legacy evidence schema validation remains compatible and unchanged.
- Dependency freshness and commit-time enforcement continue to satisfy UEP-ADR-019.

## 9. Compatibility and migration

Existing institution-scoped behavior MUST remain supported.

Existing schema versions MUST remain available for their established evidence contracts. New scope-aware decisions MUST use the new explicit schema version.

A migration MUST NOT infer platform/system ownership merely because an institution owner is absent. Existing records with unresolved ownership MUST be reconciled against authoritative ownership data before they can be treated as platform/system-scoped.

Existing service identities MUST NOT be granted new authority solely because they are already registered or used by an integration. Their accountable owner, tenant, scope and permitted actions MUST be verified.

No migration may silently broaden a grant or convert an institutional authority into platform/system authority.

## 10. Governance and unresolved decisions

The following remain subject to detailed architecture and governance review:

- The authoritative service-principal registry and its accountable owner model.
- The exact provider contracts for service-principal and platform/system authority resolution.
- The formal vocabulary and schema representation for authority grants.
- The governance process for issuing, reviewing, revoking and auditing platform/system grants.
- The service-to-service authentication and cryptographic identity standard.
- The mapping of platform/system scope to deployment, operational and data-residency boundaries.
- The migration and reconciliation process for historical records whose ownership is incomplete.

These unresolved implementation details MUST NOT weaken the proposed requirements for explicit scope, independent verification and least privilege.

## 11. Related decisions and specifications

- UEP-ADR-002 — Tenant and Institutional Ownership Semantics.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-008 — Cryptographic Key and Device Credential Lifecycle.
- UEP-ADR-019 — Authorization Revocation Consistency and Commit-Time Enforcement.
- UEP Event and Audit Architecture.
- UEP Identity and Tenancy.
- UEP Authorization and Policy.
- Event ledger repository scope contract.
- Authorization decision evidence schemas `0.1.0` and `0.2.0`.

## 12. Approval record

**Decision status:** Proposed.

**Approver:** Not yet assigned.

**Decision date:** Not yet decided.

No approval is implied by implementation, testing, publication or inclusion in the architecture decision register. This ADR becomes an accepted decision only through the applicable UEP governance process.
