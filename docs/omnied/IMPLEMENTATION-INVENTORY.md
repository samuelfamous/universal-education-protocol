# OmniEd Architecture and Implementation Inventory

Status: Initial baseline — repository verification required
Governing document: PRODUCT-CONSTITUTION.md
Purpose: Preserve the complete product scope while accurately tracking implementation.

## 1. Status definitions

| Status | Definition |
|---|---|
| IMPLEMENTED | The capability exists in the repository and has supporting validation evidence. |
| PARTIALLY IMPLEMENTED | A meaningful implementation exists, but it does not satisfy the complete domain requirement. |
| DESIGNED | Architecture, requirements, or workflows have been defined, but implementation is not established. |
| PLANNED | Accepted product capability that has not yet been sufficiently designed or implemented. |
| UNVERIFIED | Available project history does not establish the implementation status. |

A status must never be upgraded merely because a document describes a feature.

## 2. Confirmed UEP foundation

The following capabilities have been implemented and tested in the established project history. Their current repository state must still be checked before making changes.

| Capability | Baseline status | Scope and limitation |
|---|---|---|
| Event ledger and submission lifecycle | PARTIALLY IMPLEMENTED | Event identity, scoped submissions, dispositions, quarantine, conflict handling, and persistence. |
| Tenant and institutional authority boundaries | PARTIALLY IMPLEMENTED | Tenant-wide identity and explicit institutional authority; this is not the complete OmniEd institution-management domain. |
| Authentication and authorization foundation | PARTIALLY IMPLEMENTED | OIDC authentication, policy enforcement, scoped authorization, and authority checks. |
| Policy authority and evidence | PARTIALLY IMPLEMENTED | Versioned policy authority, publication evidence, digest verification, and current-authority checks. |
| Service-principal authority | PARTIALLY IMPLEMENTED | Independently verified, tenant-bound and scope-bound service authority. |
| Runtime composition and readiness | IMPLEMENTED | Application composition, runtime lifecycle, and health/readiness endpoints within the demonstrated deployment profile. |
| Operational assurance | PARTIALLY IMPLEMENTED | Backup/restore tooling, manifests, monitoring, runbooks, and automated recovery assurance. Independent infrastructure recovery remains unproven. |
| Deployment and release assurance | PARTIALLY IMPLEMENTED | Automated release gates and deployment checks. These do not establish independent institutional deployment. |
| Institutional pilot and adoption evaluation | DESIGNED | Onboarding, pilot, partner discovery, and independent adoption evaluation packages exist. Actual institutional adoption is not established. |
| Academic records exchange and reconciliation | PARTIALLY IMPLEMENTED | A focused records subsystem and reconciliation workflows exist. This is not the complete Assessment and Academic Records domain or the whole OmniEd product. |

## 3. OmniEd domain inventory

The following is the initial product-domain baseline. It deliberately does not claim that a complete domain exists merely because related UEP foundations or isolated workflows exist.

| Domain | Initial status | What must be established |
|---|---|---|
| 1. Identity and Institutions | PARTIALLY IMPLEMENTED | Full institution lifecycle, campuses, departments, affiliations, enrollment, memberships, and institutional administration. |
| 2. Learning and Curriculum | UNVERIFIED | Curriculum models, learning pathways, course structures, competency frameworks, learner experiences, and progression. |
| 3. Teaching and Delivery | UNVERIFIED | Lesson planning, classroom delivery, schedules, instructional workflows, teacher experiences, and hybrid learning. |
| 4. Assessment and Academic Records | PARTIALLY IMPLEMENTED | Existing records exchange and reconciliation must be integrated into the wider assessment, grading, achievement, and progression domain. |
| 5. Collaboration and Projects | UNVERIFIED | Group learning, shared work, discussion, peer learning, projects, and collaboration workflows. |
| 6. Laboratories and Practical Learning | UNVERIFIED | Simulations, practical exercises, laboratory operations, equipment, and practical competency assessment. |
| 7. AI and Intelligence | UNVERIFIED | Learning assistance, institutional intelligence, analytics, governance, human review, and privacy boundaries. |
| 8. Family and Community | UNVERIFIED | Guardian experiences, family communication, authorized access, and community participation. |
| 9. Institutional Operations | UNVERIFIED | Administration, staff operations, timetables, facilities, workflows, approvals, and operational reporting. |
| 10. Safeguarding | DESIGNED | Safeguarding policies, incidents, case management, restricted access, escalation, and duty-of-care workflows. |
| 11. Finance and Commerce | UNVERIFIED | Fees, invoicing, financial aid, payment-provider integrations, procurement, and reconciliation boundaries. |
| 12. Resources and Content | UNVERIFIED | Libraries, repositories, content lifecycle, licensing, discovery, and distribution. |
| 13. Integration and Marketplace | PARTIALLY IMPLEMENTED | UEP interoperability and integration foundations exist; the complete developer, extension, marketplace, and partner ecosystem is not established. |
| 14. Security and Trust | PARTIALLY IMPLEMENTED | Significant UEP foundations exist; complete OmniEd application security, privacy operations, monitoring, and governance coverage remains to be established. |
| 15. Child Safeguarding and Transportation Protection | DESIGNED | Pickup, drop-off, classroom acknowledgment, authorized handover, transport, and offline emergency workflows have been specified. Production implementation is not established. |

## 3a. Phase 40 Wave 4 Reconciliation Summary (Repository Verification)

All **15 canonical OmniEd domains** and **13 logical domains (`OM-D01`–`OM-D13`)** have been reconciled in `src/domain/omnied-domain-catalog.mjs` and `src/domain/omnied-implementation-maturity.mjs` with executable SQLite-backed domain slices across Waves 1–3 and cross-domain/safeguarding/security verification in Wave 4.

- **Security and Trust:** Verified as a shared platform foundation across UEP authorization, audit logging, data boundary guards, and offline command boundaries—not an isolated feature.
- **Safeguarding & Child Safeguarding/Transportation:** Verified against platform registration, data boundary isolation, anti-PII checks, human-only authority enforcement, and provisional offline boundaries (`PENDING_INSTITUTIONAL_VERIFICATION`).
- **Pilot Readiness Boundary:** Every domain remains bounded below `INSTITUTION_PILOT_READY` until `external_institution_signoff` is recorded from an independent institution.

## 4. Cross-cutting architecture inventory

| Requirement | Initial status | Required evidence |
|---|---|---|
| Offline-first operation | DESIGNED | Local application behavior, encrypted local persistence, offline authorization rules, and domain-level offline acceptance tests. |
| Low-data operation | DESIGNED | Payload budgets, bandwidth-aware synchronization, resumable transfers, media controls, and measured data consumption. |
| Synchronization and reconciliation | PARTIALLY IMPLEMENTED | Existing records reconciliation is not proof of a general-purpose offline synchronization engine. |
| Conflict and authority handling | PARTIALLY IMPLEMENTED | Existing UEP conflict and authority controls must be extended to local-first workflows without last-write-wins behavior. |
| Privacy and data minimization | UNVERIFIED | Domain-specific data classification, purpose, retention, access, and audit requirements. |
| Accessibility and localization | UNVERIFIED | Accessibility validation, assistive technology support, localization, and language coverage. |
| Affordable device and power support | UNVERIFIED | Testing on modest hardware, constrained memory, battery, and intermittent power. |
| Child handover safety | DESIGNED | Independent identity checks, authorization, staff acknowledgment, dual-control procedures, and adversarial tests. |
| Classroom device requirement | DESIGNED | A dedicated device in every classroom and activity room, alert delivery, acknowledgment, escalation, and offline behavior. |

## 5. Evidence rules

Every implementation-status change must include:

1. Repository paths and relevant components.
2. Tests that exercise the capability.
3. Security and authorization boundaries.
4. Online and offline behavior where applicable.
5. Failure, recovery, and conflict behavior.
6. Known limitations.
7. A clear distinction between automated validation and independent real-world validation.

Do not use a passing unit test as evidence of institutional adoption.
Do not use a deployment checker as evidence of a real deployment.
Do not use a prototype as evidence of production readiness.
Do not use an architectural document as evidence of implementation.

## 6. Immediate engineering priorities

The next architecture work must:

1. Preserve and verify the existing UEP foundation.
2. Define the platform-wide offline-first application and synchronization architecture.
3. Establish the domain dependency map.
4. Define institutional and learner data ownership across domains.
5. Define safeguarding and child handover authority boundaries.
6. Establish shared application, device, and operational foundations.
7. Sequence domain implementation without reducing the complete product scope.

## 7. Explicit exclusions from this inventory

This inventory does not authorize:
- Replacing the complete product vision with an academic-records product.
- Rebuilding validated UEP capabilities without demonstrated need.
- Claiming all OmniEd domains are implemented.
- Treating offline operation as a later enhancement.
- Allowing local queued actions to impersonate authoritative acceptance.
- Allowing AI, QR codes, location signals, or devices to establish authority.
- Claiming independent adoption or production deployment without external evidence.
- Starting new market research as a prerequisite for this architecture work.

## 8. Change control

Update this inventory as repository implementation and validation evidence change.

Every status change must identify its evidence and limitations.

PRODUCT-CONSTITUTION.md governs product scope. This inventory describes implementation status; it cannot narrow or amend that scope.

## Phase 40 — Wave 5: Cross-Domain Operating Platform Verification
- Added `createWave5CrossDomainPlatformSuite` in `src/domain/omnied-domain-platform.mjs` and exported via `src/domain/index.mjs`.
- Verified all 7 cross-domain journeys (Learner Progression, Teaching & Collaboration, Family & Safeguarding, Institutional Operations, AI Governance, Interoperability, Offline Continuity) in `tests/domain/phase40-wave5-cross-domain-operating-platform.test.mjs`.
