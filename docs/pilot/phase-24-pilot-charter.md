# Phase 24 Pilot Charter — Controlled Institutional Pilot Execution

**Status:** ACTIVE — Phase 24.1 Operating Package  
**Deployment Boundary:** Single authoritative SQLite database per deployment instance (no unverified distributed consensus or multi-writer split-brain claims).  
**Initial Reference Use Case:** Institution-to-institution verification of an educational record (`Institution A` issues record; `Institution B` requests verification; OmniEd evaluates ownership, authority, authorization, schema, provenance, and append-only history without granting unrestricted cross-institution access).

## 1. Non-Negotiable Architecture Boundaries
1. **Tenant != Institution:** A tenant is an administrative/authority boundary; an institution is a distinct organizational entity within a tenant scope.
2. **No Automatic Trust on Registration:** Creating a provisional institutional record or account never establishes authority or trust.
3. **Authentication != Authorization:** Verifying identity (OIDC / service principal / key) never implies permission to issue, mutate, or verify records.
4. **Events Never Self-Authorize:** An incoming event or request payload cannot establish its own ownership, scope, or authority.
5. **Strict Cross-Institution & Cross-Tenant Isolation:** Institution A cannot mutate, read, or influence Institution B's authority or records.
6. **No Last-Write-Wins:** Conflicting submissions or stale transitions never silently overwrite prior state; integrity conflicts and stale revisions are rejected or quarantined deterministically.
7. **Traceable Evidence on Every Consequential Decision:** Every onboarding approval, revocation, suspension, record issuance, and verification decision records traceable evidence and authority context.
8. **Fail Closed on Uncertainty:** Missing providers, unverified provenance, expired/revoked authority, or ambiguous scope fail closed without faking success.

## 2. Governance Roles & Duty Separation
- **Platform Operator:** Manages runtime deployment, SQLite backups/recovery, and platform-scoped governance within authorized bounds; cannot self-approve institutional onboarding evidence.
- **Institutional Onboarding Reviewer:** Independently verifies institutional identity, authority claims, and governance attestations prior to approval.
- **Institutional Administrator:** Scoped to their own verified institution and tenant; configures identity/administrator mappings and adapter credentials within granted permissions.
- **SIS / Adapter Integration Engineer:** Operates the reference adapter against documented OmniEd contracts under scoped credentials.

## 3. Data Protection & Lawful Basis Prerequisite
- Pilot exchanges begin with synthetic or test-authorized institutional verification fixtures unless explicit institutional agreements, data protection controls, and consent or another lawful basis are verified and recorded before real personal records are processed.

## 4. Phase 24 Acceptance Criteria (8 Required Gates)
1. **Onboarding:** Independent institution completes provisional registration, independent verification, and activation.
2. **Identity:** Issuer, subject, tenant, and institutional membership are strictly bound and verified.
3. **Integration:** External SIS/adapter passes contract conformance checks.
4. **Exchange:** Authorized Institution A issuance -> Institution B verification completes end to end.
5. **Isolation:** Cross-tenant and cross-institution unauthorized access/mutation attempts are rejected.
6. **Audit:** Every consequential decision has retrievable evidence and ledger/authority traceability.
7. **Operations:** Failure, suspension, backup/restore, and rollback procedures are exercised and verified.
8. **Value:** Pilot institution confirms measurable operational benefit over baseline manual verification.
