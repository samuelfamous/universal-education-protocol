# UEP-ADR-021 — Production Trust Boundaries and Runtime Assurance

- Status: Proposed — pending formal review and adoption
- Date: 2026-12-07
- Decision area: Runtime composition, security assurance, persistence,
  operational readiness
- Related decisions: ADR-019, ADR-020
- Governance framework: UECGC-001 v1.0 Draft, Proposed

## 1. Context

The Universal Education Protocol (UEP) requires a production runtime whose
security properties are established through controlled construction,
authoritative evidence, independently verified decisions, and durable
persistence.

An interface-compatible component is not necessarily trustworthy.
A successful integration test does not establish that production credentials,
authorities, cryptographic verification systems, revocation sources, or
governance providers are correctly configured.

Likewise, database availability does not establish that the application is
authorized to process requests.

The runtime must therefore distinguish component availability, implementation
provenance, authority, and verified operational readiness.

## 2. Problem

The production runtime depends on multiple security-critical components:

- OIDC bearer authentication;
- trusted identity and tenant resolution;
- institution membership and platform authority resolution;
- policy information and policy authority;
- governance publication and approval verification;
- decision authenticity and revocation;
- authorization dependency verification;
- obligation verification;
- durable event persistence;
- transaction-time authority revision enforcement.

If these dependencies are missing, substituted, stale, misconfigured, or
unavailable, the runtime must not grant permission or accept an operation
requiring their verification.

A method-name check alone cannot establish implementation identity or trust.

A caller-provided boolean, configuration label, or self-declared trust flag
cannot establish independent authority.

## 3. Decision principles

### 3.1 Controlled construction

Production security components MUST be constructed through approved runtime
composition paths.

Production composition MUST NOT silently substitute test fixtures,
development adapters, permissive defaults, or incomplete providers.

### 3.2 Explicit dependency contracts

Every mandatory production dependency MUST have:

- a defined responsibility;
- a documented authority source;
- a defined failure mode;
- an explicit lifecycle owner;
- an appropriate verification contract;
- tests for missing, invalid, unavailable, and adversarial behavior.

### 3.3 Independent verification

Security-critical assertions MUST be established from appropriate authoritative
evidence.

A provider's claim that evidence is verified MUST NOT, by itself, be treated
as proof that the provider is trustworthy.

The production trust model MUST identify the authority, verification mechanism,
and operational controls behind each security-critical provider.

### 3.4 Fail-closed behavior

Missing, malformed, stale, contradictory, expired, revoked, or unavailable
security evidence MUST NOT result in PERMIT.

An indeterminate authorization outcome MUST prevent the protected operation.

### 3.5 Durable repository assurance

Production composition MUST use the approved durable persistence adapters.

Repository lifecycle ownership, database connection ownership, transaction
boundaries, migration state, and shutdown behavior MUST be explicit.

Authority revision checks MUST remain enforced at the persistence transaction
boundary for protected mutations.

### 3.6 No authority from convenience

The following MUST NOT independently establish authorization or trust:

- interface compatibility;
- successful authentication alone;
- AI-generated conclusions;
- client-supplied identity or tenant claims;
- signatures without verification and authority validation;
- device identity without trusted enrollment and binding;
- caller-provided trust booleans;
- test fixtures;
- database availability.

## 4. Runtime readiness model

The runtime MUST expose distinct operational states.

### 4.1 Liveness

Indicates whether the process is running and able to respond to a liveness
probe.

Liveness MUST NOT imply persistence or authorization readiness.

### 4.2 Persistence readiness

Indicates whether required persistence resources are initialized and usable.

Persistence readiness MUST NOT imply that production application composition
or authorization dependencies are available.

### 4.3 Application readiness

Indicates whether the required application services have been successfully
constructed and initialized.

Application readiness MUST NOT imply that every security authority is
currently available.

### 4.4 Authorization readiness

Indicates whether mandatory production authorization dependencies have been
constructed, configured, and passed their applicable operational assurance
checks.

An unavailable or indeterminate mandatory security dependency MUST prevent
authorization readiness.

### 4.5 Request enforcement

Health reporting MUST NOT replace request-time verification.

Security-critical authorization, revocation, dependency freshness, policy
authority, and transaction-time authority revision checks MUST remain enforced
at the appropriate request and persistence boundaries.

## 5. Production dependency assurance

The production runtime MUST establish assurance for:

| Dependency | Required assurance |
|---|---|
| OIDC authentication | Trusted issuer, audience, signing algorithm, signature, token validity |
| Identity authority | Authoritative actor and tenant resolution |
| Membership authority | Current institution membership and scope |
| Platform authority | Current platform authority and accountable ownership |
| Policy information | Correct tenant, resource scope, and evidence provenance |
| Policy authority | Policy identity, version, publication, governance, and revocation |
| Decision authenticity | Independent authenticity verification |
| Revocation | Current authoritative revocation status |
| Dependency snapshots | Verified evidence and currentness |
| Obligations | Verified satisfaction before protected execution |
| Event persistence | Approved durable repository and transaction fencing |

The assurance mechanism for each dependency MUST be documented. A successful
construction check MUST NOT be represented as proof of the underlying
authority's correctness.

## 6. Lifecycle requirements

Startup MUST:

1. Initialize required persistence resources.
2. Apply and verify the required migration state.
3. Construct approved repositories.
4. Construct trusted identity and policy authorities.
5. Construct security verification services.
6. Compose application services.
7. Establish readiness only after the corresponding initialization succeeds.
8. Begin accepting protected traffic only when the required application
   composition is available.

Failure during startup MUST release resources already acquired.

Shutdown MUST:

1. Stop accepting new requests.
2. Drain or safely terminate in-flight work according to the runtime contract.
3. Close application services that own resources.
4. Close repositories and persistence connections.
5. Release remaining runtime resources.

A failure during shutdown MUST NOT silently be reported as a clean shutdown.

## 7. Security and adversarial validation

The implementation MUST test:

- missing production dependencies;
- test-provider substitution;
- development-provider substitution;
- incomplete trust configuration;
- unavailable verification authorities;
- permissive verification callbacks;
- stale revocation evidence;
- stale authorization dependency snapshots;
- repository substitution;
- database initialization failure;
- partial application composition failure;
- startup cleanup;
- shutdown cleanup;
- requests received before application readiness;
- attempts to bypass application composition;
- authority revision changes concurrent with protected writes.

Tests MUST distinguish structural validity, implementation provenance,
authority verification, and operational readiness.

## 8. Compatibility and preservation

This decision MUST NOT weaken:

- tenant and institution separation;
- RBAC, ABAC, and ReBAC authorization;
- authentication/authorization separation;
- fail-closed policy enforcement;
- immutable evidence snapshots;
- event identity and message identity separation;
- append-only event history;
- authority revision transaction fencing;
- migration append-only requirements.

Existing valid behavior MUST remain compatible unless a separately reviewed
architecture decision authorizes a change.

## 9. Acceptance criteria

This decision is implementable when:

1. Production composition rejects incomplete mandatory dependencies.
2. Production construction prevents accidental use of test-only providers.
3. Repository construction and lifecycle ownership are explicit.
4. Security provider assurance is documented and tested.
5. Liveness, persistence, application, and authorization readiness are distinct.
6. Protected HTTP operations cannot bypass application composition.
7. Startup failure releases acquired resources.
8. Shutdown follows explicit ownership and dependency ordering.
9. Adversarial tests demonstrate fail-closed behavior.
10. Full regression and protocol suites pass.

## 10. Important limitation

Passing automated tests demonstrates conformance to tested contracts. It does
not independently establish that external identity providers, cryptographic
keys, governance authorities, revocation services, or operational
infrastructure are trustworthy.

Production approval requires separate verification of those real-world
authorities, credentials, configurations, and operational controls.

## 11. Implementation and conformance evidence

The following implementation modules and automated verification suites satisfy
the ten acceptance criteria in Section 9 as of 2026-12-07 (`827/827` passing
tests across `npm test` — establishing automated contract conformance; see
Section 10 regarding separate production authority and credential approval):

| # | Acceptance criterion | Implementation evidence | Verification evidence |
|---|---|---|---|
| 1 | Production composition rejects incomplete mandatory dependencies | `src/runtime/application-composition.mjs`, `src/runtime/server-runtime.mjs`, `src/runtime/production-config.mjs`, `src/runtime/deployment-assurance.mjs` | `tests/runtime/application-composition.test.mjs`, `tests/runtime/production-config.test.mjs`, `tests/security/immutable-boundary-adversarial.test.mjs` |
| 2 | Production construction prevents accidental use of test-only providers | `src/security/production-provenance.mjs`, `src/runtime/application-composition.mjs`, `src/runtime/production-config.mjs` | `tests/runtime/application-composition.test.mjs`, `tests/runtime/production-config.test.mjs`, `tests/security/immutable-boundary-adversarial.test.mjs` |
| 3 | Repository construction and lifecycle ownership are explicit | `src/persistence/application-persistence-lifecycle.mjs`, `src/persistence/event-ledger-lifecycle.mjs`, `src/persistence/identity-authority-lifecycle.mjs`, `src/persistence/policy-authority-lifecycle.mjs`, `src/persistence/database-lifecycle.mjs`, `src/persistence/database-backup.mjs` | `tests/persistence/application-persistence-lifecycle.test.mjs`, `tests/persistence/application-persistence-policy-lifecycle.test.mjs`, `tests/persistence/event-ledger-lifecycle.test.mjs`, `tests/persistence/identity-authority-lifecycle.test.mjs`, `tests/persistence/policy-authority-lifecycle.test.mjs`, `tests/persistence/database-backup.test.mjs` |
| 4 | Security provider assurance is documented and tested | `src/security/provider-assurance.mjs`, `src/security/diagnostic-sanitizer.mjs`, `src/authorization/oidc-bearer-authenticator.mjs`, `src/authorization/policy-authority-verifier.mjs`, `src/authorization/decision-evidence-verifier.mjs`, `docs/operations/UEP-PRODUCTION-DEPLOYMENT-AND-OPERATIONS.md` | `tests/authorization/oidc-bearer-authenticator.test.mjs`, `tests/authorization/policy-authority-verifier.test.mjs`, `tests/authorization/decision-evidence-verifier.test.mjs`, `tests/security/immutable-boundary-adversarial.test.mjs`, `tests/security/trust-boundary-assurance.test.mjs`, `tests/security/diagnostic-sanitizer.test.mjs` |
| 5 | Liveness, persistence, application, and authorization readiness are distinct | `src/runtime/runtime-readiness.mjs`, `src/runtime/server-runtime.mjs`, `src/runtime/http-application.mjs` (`/health/live`, `/health/ready`) | `tests/runtime/runtime-readiness.test.mjs` (`11/11`), `tests/runtime/http-application.test.mjs`, `tests/runtime/server-runtime.integration.test.mjs` (`4/4`) |
| 6 | Protected HTTP operations cannot bypass application composition | `src/runtime/http-application.mjs` (`POST /api/v1/events` fail-closed when unconfigured; requires `authenticateRequest`) | `tests/runtime/http-application.test.mjs`, `tests/runtime/server-runtime.integration.test.mjs` |
| 7 | Startup failure releases acquired resources | `src/runtime/bootstrap.mjs` (`closeResources`), `src/runtime/server-runtime.mjs`, `src/persistence/application-persistence-lifecycle.mjs`, `src/runtime/production-config.mjs` | `tests/runtime/bootstrap.test.mjs`, `tests/runtime/server-runtime.integration.test.mjs`, `tests/persistence/application-persistence-policy-lifecycle.test.mjs`, `tests/runtime/production-config.test.mjs` |
| 8 | Shutdown follows explicit ownership and dependency ordering | `src/runtime/bootstrap.mjs`, `src/persistence/application-persistence-lifecycle.mjs`, `src/runtime/server-runtime.mjs` (`runtimeReadiness.stop()`), `src/server.mjs` | `tests/runtime/bootstrap.test.mjs`, `tests/persistence/application-persistence-policy-lifecycle.test.mjs`, `tests/runtime/server-runtime.integration.test.mjs` |
| 9 | Adversarial tests demonstrate fail-closed behavior | `src/security/immutable-snapshot.mjs`, `src/authorization/policy-enforcement-point.mjs`, `src/events/sqlite-event-ledger-repository.mjs`, `src/security/diagnostic-sanitizer.mjs` | `tests/security/immutable-boundary-adversarial.test.mjs`, `tests/security/immutable-snapshot.test.mjs`, `tests/authorization/policy-enforcement-point.test.mjs`, `tests/events/sqlite-event-ledger-repository.test.mjs`, `tests/security/diagnostic-sanitizer.test.mjs` |
| 10 | Full regression and protocol suites pass | Repository implementation (`src/`, `schemas/`, `docs/`, `tests/`) | `npm test` (`827/827` passing, `0` failures; `npm run test:protocol` `14/14` passing) |

## 12. Decision status

PROPOSED — PENDING FORMAL REVIEW AND ADOPTION.

No production-readiness claim is authorized by this proposal alone.
