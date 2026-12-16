# OmniEd Threat Model (OMNIED-THREAT-MODEL-001)

| Field | Value |
|---|---|
| Status | Draft for review. Not approved. |
| Scope | The OmniEd reference implementation in this repository, as of master plan item 40 |
| Plan stage | Stage 10.1 (threat model) |
| Related decisions | UEP-ADR-002, 005, 006, 007, 008, 009, 014, 016, 017, 018, 019, 020 and 021. All are proposed unless the decision register says otherwise. Nothing here claims conformance to them. |
| Risk ratings | Not set. Samuel approved likelihood times impact as the method, starting with threats that touch children and grades. The scale and the ratings are set by each owner with the pilot institution. Every row says "Not rated". |
| Owners | Samuel approved ownership by role on 2026-12-16: the security lead owns access and supply-chain threats, the designated safeguarding lead owns safeguarding threats, and the data protection officer owns privacy threats. Owners are roles, not named people, until a pilot institution names them. Threats that fit none of these three roles stay "Unassigned" (TH-06, 11, 13, 14, 17, 21, 24 and 27). |

## 1. How to read this

Each threat in section 6 lists the boundary it crosses, who would attempt it, what the code does about it, and the test that proves that control works today. The test is the evidence, not this document. `tests/security/threat-model-traceability.test.mjs` fails the build if a cited test file stops existing, so the evidence column cannot silently go stale.

"Residual" says what the control does not cover. A residual risk stays open until its owner accepts it or a further control closes it.

## 2. Assets

| ID | Asset | Why it matters |
|---|---|---|
| A1 | Safeguarding concerns, cases, reporters' identities and case evidence | Disclosure or tampering can put a child at risk or expose a reporter to retaliation |
| A2 | Learner identity, memberships and guardian relationships | They control who may act for or see a learner |
| A3 | Academic records: results, transcripts and credentials | They are official records with lifelong effect |
| A4 | Attendance, operations and room/resource records | Duty-of-care and statutory records |
| A5 | Family consent and communications | Consent decides what may lawfully happen to a learner's data |
| A6 | Finance: fee schedules, invoices and payments | Money, and families' financial data |
| A7 | Authorization decisions, policy revisions and their evidence | Every other control depends on them |
| A8 | Device keys, signing keys and offline authority snapshots | Compromise lets an attacker act as a device or institution |
| A9 | Integration connectors, credentials references and exchanged data | A path for bulk data to leave or enter |
| A10 | AI purposes, model versions, AI data accesses and outputs | AI can read sensitive data at scale and influence decisions |
| A11 | Export bundles, migration runs and imported records | Bulk movement of institutional data |
| A12 | Retention rules, legal holds and disposal evidence | Wrong disposal is irreversible |
| A13 | Extensions and their permissions | Third-party code running with institutional authority |
| A14 | Audit trails and hash-chained event histories | They are how wrongdoing is detected and proven |

## 3. Trust boundaries

Trust zones follow UEP-ADR-018 5.2 (proposed).

| ID | Boundary | Crossing rule in this codebase |
|---|---|---|
| B1 | Client or device to platform | Every command carries an actor context that the platform's authorization service checks. Unauthenticated contexts are refused. |
| B2 | Tenant to tenant | Every query is keyed by tenant and institution. No cross-tenant read path exists. |
| B3 | Institution to institution, within a tenant | Same keys as B2. Cross-institution exchange goes only through records exchange, export and import. |
| B4 | Domain to domain | The domain data boundary guards namespace writes. Cross-domain work goes through the dispatcher and orchestrator. |
| B5 | Person to automation (AI, services, bots, extensions, jobs) | `assertHumanAuthority` and `isAutomatedActor` refuse automated actors for decisions that need a person. |
| B6 | Online to offline | Offline work is captured as non-authoritative commands. Decisions that need verification are refused offline. |
| B7 | Platform to external systems (connectors, partners, AI providers) | Contracts, secret-free connector records, digests, reconciliation, purpose-bound AI access. |
| B8 | Application to storage | Append-only triggers, hash chains and fixed-terms triggers resist direct database edits. |
| B9 | Extension sandbox to platform | Installation principals with granted permissions only. Human decisions are never delegated to extensions. |

## 4. Threat actors

| ID | Actor | Capability assumed |
|---|---|---|
| T1 | Outsider | Network access only, can forge requests |
| T2 | Authenticated user acting beyond their role | Valid account, tries to read or change what they should not |
| T3 | Insider with a conflict of interest | For example, staff named in a safeguarding concern |
| T4 | User of another tenant or institution | Valid account elsewhere |
| T5 | Compromised or stolen device | Holds device keys and offline data |
| T6 | Malicious or compromised extension | Runs with an installation principal |
| T7 | AI system following injected instructions | Holds an AI principal and reads untrusted content |
| T8 | Compromised integration partner | Sends crafted exchanges and bundles |
| T9 | Infrastructure operator or database administrator | Direct storage access (UEP-ADR-018 5.3) |
| T10 | Automated job misusing service identity | Background process acting without a person |

## 5. Reassessment triggers

The threat model must be reassessed, and this document's status reset to draft, when any of the following happens:
- A new domain slice, service or external integration.
- A change to authorization, identity, device trust or key handling.
- A new AI system or model version.
- Any change that removes or weakens a cited test.
- A security incident.
- A proposed ADR cited above being approved or changed.

## 6. Threats, controls and evidence

| ID | Threat (abuse case) | Boundary | Actor | Control in place | Evidence | Residual | Rating | Owner |
|---|---|---|---|---|---|---|---|---|
| TH-01 | Read or change another tenant's or institution's records | B2, B3 | T4 | Every query is keyed by tenant and institution. Cross-scope ids resolve to not found. | `tests/domain/adversarial-boundaries.test.mjs`, `tests/domain/institution-scoped-commands.test.mjs`, `tests/domain/dispatcher-scope-binding.test.mjs` | Isolation in a shared database relies on every query carrying the keys. There is no separate per-tenant storage. | Not rated | Security lead (role) |
| TH-02 | Act without authentication, or with a forged identity | B1 | T1 | Contexts with `authenticated: false` are refused. Trusted identity context and OIDC bearer verification apply. | `tests/domain/trusted-identity-context.test.mjs`, `tests/authorization/oidc-bearer-authenticator.test.mjs`, `tests/domain/adversarial-boundaries.test.mjs` | Real identity-provider federation is unproven until a partner pilot | Not rated | Security lead (role) |
| TH-03 | Bypass authorization when the policy service fails or is missing | B1 | T1, T2 | Fail closed: a missing or erroring provider denies | `tests/domain/domain-slice-fail-closed-authorization.test.mjs`, `tests/domain/adversarial-boundaries.test.mjs` | None known in code. Availability impact is accepted by design. | Not rated | Security lead (role) |
| TH-04 | Use authority after it was revoked (stale grants) | B1, B6 | T2, T5 | Commit-time enforcement and authority revisions | `tests/authorization/authority-revision-adversarial.test.mjs`, `tests/authorization/distributed-consistency.test.mjs` | Offline windows depend on snapshot freshness values that governance has not set | Not rated | Security lead (role) |
| TH-05 | Replay or duplicate events and commands | B1, B7 | T1, T8 | Idempotency keys, unique ids with coded refusals, retry-of rules | `tests/domain/integration-exchange-integrity.test.mjs`, `tests/domain/adversarial-boundaries.test.mjs`, `tests/offline/synchronization-conflict-assurance.test.mjs` | None known | Not rated | Security lead (role) |
| TH-06 | Automation makes a decision reserved for people | B5 | T7, T10, T6 | One shared definition of an automated actor, applied to grades, safeguarding, memberships, policy, finance, migration, exports and AI dispositions | `tests/domain/human-authority-boundaries.test.mjs`, `tests/domain/ai-model-governance.test.mjs` | An automated actor that presents a human type and a human-looking reference is not detectable by this check. That depends on identity issuance. | Not rated | Unassigned |
| TH-07 | Staff named in a safeguarding concern read, own, review or close it | B4 | T3 | Conflict-of-interest refusals, reporter withheld, independent closure review | `tests/domain/safeguarding-cases.test.mjs` | Conflicts not named in the concern (for example, relatives) are not known to the system | Not rated | Designated safeguarding lead (role) |
| TH-08 | Break-glass used to snoop rather than for an emergency | B4 | T2, T3 | Policy-bounded duration, refused without a policy, recorded reads, independent review, ended immediately when found not justified | `tests/domain/safeguarding-break-glass.test.mjs` | No review deadline is enforced, because the plan sets none. Misuse is detected after the fact, not prevented. | Not rated | Designated safeguarding lead (role) |
| TH-09 | Safeguarding case evidence edited or removed | B8 | T9 | Hash-chained events with append-only triggers | `tests/domain/safeguarding-cases.test.mjs`, `tests/security/evidence-checkpoints.test.mjs` | Someone with storage access could drop the triggers and rewrite the chain. Evidence checkpoints now detect a rewrite or truncation of a checkpointed chain, but only if the checkpoint is held outside the data store. No anchoring authority is decided, so no checkpoint is held externally yet. | Not rated | Designated safeguarding lead (role) |
| TH-10 | Classroom safeguarding coverage silently lost (terminal down, moved or swapped) | B6 | T5, T1 | Terminal lifecycle, room binding history, review before resumption, fallbacks | `tests/domain/safeguarding-terminals.test.mjs` | Staleness values are supplied by the caller. No platform default exists by design. | Not rated | Designated safeguarding lead (role) |
| TH-11 | Results approved by the person who graded them, or records rewritten | B5, B8 | T2 | Separation of grader and approver, append-only corrections | `tests/domain/academic-record-integrity.test.mjs`, `tests/domain/phase39-4-assessment-academic-records.test.mjs` | None known | Not rated | Unassigned |
| TH-12 | Unauthorized or bulk export of learner data | B3, B7 | T2, T7, T8 | Purpose, recipient and categories required; independent approval; all-or-nothing; disclosure log; humans only | `tests/domain/data-portability.test.mjs`, `tests/domain/data-portability-adr016.test.mjs`, `tests/domain/adversarial-boundaries.test.mjs` | Secure delivery (encryption, recipient authentication, expiry) is not built. The bundle is handed to the caller in clear form. | Not rated | Data protection officer (role) |
| TH-13 | Crafted import bundle injects or overwrites records | B7 | T8 | Independent verification, quarantine, record-level integrity conflicts, non-authoritative receipts | `tests/domain/data-portability-adr016.test.mjs`, `tests/domain/adversarial-boundaries.test.mjs` | Digests prove integrity, not who sent the bundle. Signed bundles need partner keys (pending). | Not rated | Unassigned |
| TH-14 | Migration silently drops records or reassigns ownership | B7 | T2, T8 | One outcome per record, exclusions by a named person, owner checks, verified reconciliation | `tests/domain/data-migration.test.mjs` | Correctness of the institution's identity matcher is outside this code | Not rated | Unassigned |
| TH-15 | AI reads data outside an approved purpose, or for training | B5, B7 | T7 | Approved purposes, field minimization, training only with a documented basis, suspension | `tests/domain/ai-data-governance.test.mjs`, `tests/domain/ai-model-governance.test.mjs` | The model provider's own handling of data it receives is outside this code. Provider due diligence is an open governance item. | Not rated | Data protection officer (role) |
| TH-16 | Prompt injection makes an AI export data or widen its access | B5 | T7 | AI cannot request exports, propose purposes or model versions; fields outside the purpose never reach it | `tests/domain/ai-model-governance.test.mjs` | Injection that changes the content of an AI output is not prevented. Outputs stay non-authoritative until a person decides on them. | Not rated | Security lead (role) |
| TH-17 | An unevaluated or regressed model version goes into use | B7 | T7, T2 | Independent evaluation gate; a failed version is blocked and the previous one stays in use | `tests/domain/ai-model-governance.test.mjs` | Evaluation criteria and thresholds are not defined (ADR-017 open questions) | Not rated | Unassigned |
| TH-18 | An extension acts beyond its grant or makes human decisions | B9 | T6 | Installation principals, independent review, protected human actions, network allow-listing, revocation | `tests/domain/extension-governance.test.mjs` | There is no runtime sandbox for extension code in this repository. Enforcement applies only at platform calls. | Not rated | Security lead (role) |
| TH-19 | Connector stores secrets or exchanges unverifiable payloads | B7 | T8, T9 | Secrets refused (references only), real digests, contract versions, reconciliation | `tests/domain/integration-exchange-integrity.test.mjs` | The secret store behind `credential_ref` is not in scope | Not rated | Security lead (role) |
| TH-20 | Stolen device used to act or read offline data | B6 | T5 | Device trust states, at-rest encryption, key zeroization, disposition verification | `tests/offline/device-trust-state-matrix.test.mjs`, `tests/offline/device-at-rest-cipher-zeroize.test.mjs`, `tests/offline/device-security-boundary.test.mjs` | Data already decrypted on an unlocked device before revocation is exposed | Not rated | Security lead (role) |
| TH-21 | Offline edits overwrite authoritative records | B6 | T5, T2 | Offline overwrite refusals, revision conflicts, quarantined conflicts released only by people | `tests/domain/operations-integrity.test.mjs`, `tests/offline/synchronization-conflict-assurance.test.mjs` | None known | Not rated | Unassigned |
| TH-22 | Consent forged, forked or changed offline | B6 | T2 | Supersession chain, offline consent changes refused, ambiguous chains flagged | `tests/domain/family-communication-integrity.test.mjs` | Guardian authority depends on the institution's resolver when one is supplied | Not rated | Data protection officer (role) |
| TH-23 | Records disposed of early or under a legal hold | B8 | T2, T10 | Independently approved retention rules, holds, disposal through handlers with evidence, no automatic retry | `tests/domain/data-governance.test.mjs` | Retention values are open governance decisions. Without approved rules nothing is disposed of. | Not rated | Data protection officer (role) |
| TH-24 | Policy changed by one person or by automation | B5 | T2, T10 | Policy approver rules, human-only approvers | `tests/domain/governance-policy-integrity.test.mjs`, `tests/domain/human-authority-boundaries.test.mjs` | None known | Not rated | Unassigned |
| TH-25 | Signing or device keys misused, or not rotated | B8 | T9, T5 | Key lifecycle states and adversarial lifecycle tests | `tests/security/key-lifecycle-adversarial.test.mjs`, `tests/security/cryptographic-trust-lifecycle.test.mjs` | Real partner keys are pending. Hardware-backed key storage is not proven on real devices. | Not rated | Security lead (role) |
| TH-26 | Sensitive data leaks through diagnostics and logs | B8 | T9 | Diagnostic sanitizer; restricted search namespaces with per-record checks | `tests/security/diagnostic-sanitizer.test.mjs`, `tests/security/search-leakage.test.mjs` | Safeguarding namespaces are not searchable without a per-record check. Cache leakage is not tested, and security incidents and data subject requests are not indexed by search at all, so their search behavior is untested (Stage 10.5) | Not rated | Data protection officer (role) |
| TH-27 | Financial records altered or fees misconfigured by automation | B5 | T2, T10 | Finance integrity controls, fee schedules set by people only | `tests/domain/finance-integrity.test.mjs`, `tests/domain/human-authority-boundaries.test.mjs` | Payment-provider integration is not built | Not rated | Unassigned |

## 7. Known gaps (no control yet)

| ID | Gap | Why it is open |
|---|---|---|
| G-01 | Penetration testing by an independent party | Needs an engagement and a deployed environment |
| G-02 | Dependency and supply-chain scanning in a build pipeline | CI (`.github/workflows/ci.yml`) runs the tests and a smoke test, but installs with `npm install` rather than from the lockfile and has no dependency or signature checks. Adding them needs registry access to verify, which this work environment does not have. Since item 73 the release gate checks every lockfile package offline: sha512 integrity, an https source, no unapproved install scripts, and installed versions matching the lockfile (`tests/runtime/supply-chain-lockfile.test.mjs`). Advisory scanning remains open. |
| G-03 | External anchoring of hash-chain heads | Checkpoints and their verification are built (`src/security/evidence-checkpoints.mjs`), and publishing is refused until an anchoring authority is configured. Who that authority is, and how often to checkpoint, are governance decisions. |
| G-04 | Secure delivery of export bundles | ADR-016 5.8 values (channel, expiry) are governance decisions |
| G-05 | Extension code sandbox | ADR-014 is proposed, and no runtime is chosen |
| G-06 | Search and cache leakage tests for the newer services | Search now treats safeguarding namespaces as restricted (item 53). Cache leakage is untested, and security incidents and data subject requests are not wired to search. |
| G-07 | Risk ratings for every threat, and owners for the eight threats no approved role covers | Owner roles were approved on 2026-12-16. Named people and ratings wait for a pilot institution. |

## 8. Change log

| Version | Change |
|---|---|
| 0.1.0 | First draft from the code and tests on branch `feat/threat-model` |
| 0.1.1 | G-02 corrected: a CI workflow exists. The gap is the missing lockfile install and supply-chain checks. |
| 0.1.2 | TH-09 and G-03 updated for evidence checkpoints (item 48). G-03 stays open until an anchoring authority is decided. |
| 0.1.3 | TH-26 and G-06 updated for restricted search namespaces (item 53). G-06 stays open. |
| 0.1.4 | G-02 updated for the offline lockfile checks in the release gate (item 73). G-02 stays open for CI and advisory scanning. |
| 0.1.5 | Owner roles assigned per Samuel's decision of 2026-12-16 (item 83). Ratings stay unset. |
