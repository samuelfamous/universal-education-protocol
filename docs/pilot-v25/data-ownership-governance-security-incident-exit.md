# Data Ownership, Security Responsibilities, Incident Escalation & Pilot Exit Criteria (Phase 25.1, 25.3–25.5)

## 1. Data Ownership & Lawful Basis
- Each participating institution retains ownership of its institutional records and governs lawful basis / consent prior to processing personal or educational records.
- Verification responses return bounded attestations rather than unrestricted raw SIS dumps.

## 2. Production Pilot Security & Operations
- Protect the SQLite database file (`0600`) and directory (`0700`), store verified backups off-directory with SHA-256 manifests, enforce network allowlists, and verify fail-closed behavior during suspension and rollback drills.

## 3. Incident Reporting & Escalation
- **Severity 1 (Suspected Credential/Key Compromise or Cross-Tenant Exposure):** Immediately suspend affected institution (`SUSPENDED`), preserve forensic SQLite snapshot, notify Platform Operator and Institutional Security Lead, and halt affected exchanges until cleared.
- **Severity 2 (Integration Contract or Connectivity Outage):** Fail closed on unverified payloads, capture audit/diagnostic IDs without leaking sensitive tokens, and restore from verified backup if rollback is required.

## 4. Independent Pilot Acceptance & Exit Criteria
- Pilot exits Phase 25 into ongoing institutional operations only when the independent institution attests to:
  1. Completed onboarding and scoped administrator binding.
  2. Validated external SIS integration and record exchange.
  3. Verified security controls, suspension/recovery drill, and cross-tenant isolation.
  4. Measurable improvement in verification turnaround, manual steps eliminated, and cost/workload efficiency.
