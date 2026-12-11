# OmniEd Institutional Pilot Readiness & Operations Guide (Phase 22)

## 1. Architectural Invariants
- **Tenant and institution remain distinct** (`tenants`, `institutions`, `tenant_institutions`).
- **Registration never grants trust:** institutions enter in `registered` state with suspended operational status until independently verified (`verified`) and activated (`active`).
- **Authentication does not grant authorization:** OIDC issuer bindings and external subject mappings resolve canonical `actor_ref` identities without conferring platform authority.
- **Events cannot establish ownership or authority:** external integration envelopes must match authenticated `(tenant_id, institution_id)` scope and enter in `PENDING` disposition.

## 2. Operational Separation of Duties
| Role | Permitted Scope | Prohibited Scope |
|---|---|---|
| **Platform Operator** | Independent institutional verification, activation, suspension, infrastructure health, backup/restore | Exporting institutional learner bundles, mutating institutional OIDC bindings, asserting institutional governance policies |
| **Institutional Administrator** | Binding institutional OIDC issuers, provisioning institutional members/roles, setting retention/consent policy, exporting tenant/institution portability bundles | Cross-tenant/cross-institution access, platform-wide authority, bypassing suspension |

## 3. Controlled Pilot Acceptance & Rollback Criteria
- **Acceptance gate:** `npm run pilot:gate` verifies end-to-end onboarding, OIDC binding, v1 integration conformance, SHA-256 portability export, operational boundaries, and immediate trust revocation upon suspension.
- **Rollback trigger:** Transitioning an institution to `suspended` immediately revokes federated OIDC context resolution and blocks external event intake while preserving immutable audit history.
