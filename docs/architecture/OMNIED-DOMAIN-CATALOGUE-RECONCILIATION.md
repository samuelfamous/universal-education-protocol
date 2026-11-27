# OmniEd Domain Catalogue Reconciliation

**Document ID:** OMNIED-DOMAIN-RECONCILIATION
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Open — governance confirmation required
**Authority:** OmniEd product architecture, subject to UEP constitutional and protocol requirements
**Related documents:**
- `OMNIED-MASTER-DOMAIN-AND-ARCHITECTURE-BLUEPRINT.md`
- `OMNIED-DOMAIN-MAP-AND-BOUNDARY-ARCHITECTURE.md`
- `UEP-OMNIED-ARCHITECTURE-GOVERNANCE-BASELINE.md`
- `UEP-CONSTITUTION.md`
- `UEP-IDENTITY-AND-TENANCY.md`
- `UEP-AUTHORIZATION-AND-POLICY.md`
- `UEP-SAFEGUARDING-ARCHITECTURE.md`

---

## 1. Purpose

This document reconciles the difference between the fourteen entries in the OmniEd Master Domain and Architecture Blueprint and the thirteen logical domains defined in the OmniEd Domain Map and Boundary Architecture.

The objective is to establish one coherent domain catalogue without silently changing existing domain identifiers, weakening ownership boundaries or duplicating UEP responsibilities.

This document also distinguishes product domains from cross-cutting platform capabilities.

## 2. Problem statement

The Master Blueprint identifies fourteen catalogue entries:

1. Identity and Institutions.
2. Learning and Curriculum.
3. Teaching.
4. Assessment and Academic Records.
5. Collaboration.
6. Laboratories and Practical Learning.
7. AI and Intelligence.
8. Family and Community.
9. Institutional Operations.
10. Safeguarding.
11. Finance and Commerce.
12. Resources and Content.
13. Integration and Marketplace.
14. Security and Trust.

The Domain Map identifies thirteen logical domains:

- `OM-D01` Institutional Structure and Governance.
- `OM-D02` Learning and Curriculum.
- `OM-D03` Teaching and Delivery.
- `OM-D04` Assessment and Academic Records.
- `OM-D05` Collaboration and Projects.
- `OM-D06` Laboratories and Practical Learning.
- `OM-D07` Intelligence and Personalization.
- `OM-D08` Family Experience.
- `OM-D09` Communication and Community.
- `OM-D10` Institutional Operations and Safeguarding.
- `OM-D11` Finance and Institutional Commerce.
- `OM-D12` Educational Resources and Content.
- `OM-D13` Integration and Extension Ecosystem.

The difference results from inconsistent grouping and classification, rather than a simple missing identifier.

## 3. Proposed architectural decision

The Domain Map remains the canonical source for OmniEd logical domain identifiers.

The canonical catalogue contains thirteen logical product domains under the current architecture.

The Blueprint catalogue must be interpreted and updated as a capability and responsibility catalogue aligned with those thirteen domains.

Security and Trust is classified as a cross-cutting platform capability rather than an independent OmniEd business domain.

Family Experience and Communication and Community remain separate domains.

Institutional Operations and Safeguarding remain within `OM-D10` for the current architecture, but safeguarding retains a distinct, protected authority and record-ownership boundary.

No existing domain identifier is renumbered.

No new domain identifier is introduced by this reconciliation.

This proposal does not constitute formal governance approval.

## 4. Canonical domain mapping

| Blueprint entry | Canonical Domain Map identifier | Treatment |
|---|---|---|
| 1. Identity and Institutions | `OM-D01` | Maps only for OmniEd institutional onboarding, configuration and administration experiences. UEP retains foundational identity and tenancy authority. |
| 2. Learning and Curriculum | `OM-D02` | Direct mapping. |
| 3. Teaching | `OM-D03` | Direct mapping. |
| 4. Assessment and Academic Records | `OM-D04` | Direct mapping. |
| 5. Collaboration | `OM-D05` | Direct mapping. |
| 6. Laboratories and Practical Learning | `OM-D06` | Direct mapping. |
| 7. AI and Intelligence | `OM-D07` | Direct mapping. |
| 8. Family and Community | `OM-D08` and `OM-D09` | Split into family-facing experiences and communication/community responsibilities. |
| 9. Institutional Operations | `OM-D10` | Maps to the institutional operations responsibility area. |
| 10. Safeguarding | `OM-D10` | Maps to the safeguarding responsibility area, with independently protected authority and records. |
| 11. Finance and Commerce | `OM-D11` | Direct mapping. |
| 12. Resources and Content | `OM-D12` | Direct mapping. |
| 13. Integration and Marketplace | `OM-D13` | Direct mapping. |
| 14. Security and Trust | Cross-cutting platform capability | Not a separate product domain under the proposed canonical catalogue. |

## 5. Domain-specific reconciliation rules

### 5.1 Identity and Institutions

`OM-D01` owns education-specific institutional structure and governance configuration.

It may provide:
- Institutional onboarding experiences.
- Institutional profiles.
- Campus and academic organization configuration.
- Institutional administration workflows.
- Institutional academic governance configuration.
- Institution-specific configuration history.

It does not own or redefine:
- Canonical person identity.
- Authentication credentials.
- Universal tenant membership.
- Canonical institutional relationship semantics.
- Universal authorization policy evaluation.

These foundations remain governed by UEP.

An OmniEd learner profile is not a competing person identity.

Institutional onboarding and institutional membership establishment must remain distinct operations.

### 5.2 Family Experience and Communication

`OM-D08` owns family-facing educational experiences and family-specific workflow records.

`OM-D09` owns communication records and communication delivery responsibilities.

The domains may cooperate in parent communication, school announcements, notifications and family engagement.

Their records remain distinct.

For example:
- A family portal preference belongs to `OM-D08`.
- A message belongs to `OM-D09`.
- A notification delivery attempt belongs to `OM-D09`.
- A family workflow request belongs to `OM-D08`.
- A purpose-specific authoritative consent decision belongs to the domain accountable for that purpose, subject to UEP contracts.

A family relationship does not automatically establish authorization to access every learner record or perform every action.

A communication delivery record does not establish completion of the underlying business action.

### 5.3 Institutional Operations and Safeguarding

`OM-D10` currently contains both institutional operations and safeguarding responsibilities.

This grouping does not create one undifferentiated authority.

Institutional operations include:
- Admissions and enrollment workflow execution.
- Attendance operations.
- Scheduling and timetable execution.
- Facilities coordination.
- Transport coordination.
- Resource allocation.
- Operational maintenance.
- Institutional operational reporting.

Safeguarding includes:
- Responsibility assignment and acceptance.
- Responsibility transfer.
- Student movement and pickup workflows.
- Collector identity and authority verification.
- Safeguarding incident records.
- Safeguarding escalation and investigation.
- Physical handover evidence.
- Classroom Safeguarding Terminal coordination.
- Safeguarding outage and recovery workflows.

Safeguarding records and decisions must remain separately identifiable and protected.

Ordinary operational administration must not independently authorize, override or modify safeguarding decisions.

The applicable UEP Safeguarding Architecture and mandatory CST requirements remain controlling.

Every classroom and supervised activity room in scope must have its own dedicated, trusted Classroom Safeguarding Terminal.

A general-purpose staff phone is not a substitute.

Required persistent physical visible alert capabilities, enrollment, room binding, device health, outage procedures, escalation and reconciliation must remain mandatory.

Acknowledgement is not authorization.

Acknowledgement is not physical handover.

Acknowledgement is not completed responsibility transfer.

An ordinary institutional configuration setting cannot weaken these requirements.

### 5.4 Security and Trust

Security and Trust is a platform-wide capability, not a separate product-domain authority under this proposal.

It includes:
- Security architecture governance.
- Threat modelling.
- Security risk management.
- Authentication and session security assurance.
- Credential and key protection.
- Device trust.
- Tenant isolation assurance.
- Authorization assurance.
- Data protection engineering.
- Application and API security.
- Infrastructure security.
- Supply-chain security.
- Vulnerability management.
- Security monitoring.
- Incident response coordination.
- Security testing and assurance.
- Backup and recovery assurance.

This classification does not mean that security is owned exclusively by one central team or that product domains can delegate away their security obligations.

Every domain remains accountable for:
- Protecting its authoritative records.
- Enforcing its domain-specific authorization requirements.
- Applying least privilege.
- Preserving audit and provenance.
- Handling security incidents affecting its responsibilities.
- Meeting applicable UEP security requirements.

UEP remains authoritative for protocol-level identity, authorization, cryptographic, event, audit, tenancy and policy contracts.

OmniEd security operations must implement and consume those contracts without redefining them.

## 6. Canonical domain catalogue

The canonical catalogue is:

| ID | Canonical domain | Primary responsibility |
|---|---|---|
| `OM-D01` | Institutional Structure and Governance | Education-specific institutional organization, academic structure and governance configuration. |
| `OM-D02` | Learning and Curriculum | Curriculum definitions, learning objectives, competencies and pathways. |
| `OM-D03` | Teaching and Delivery | Instructional preparation, teaching activities and classroom delivery. |
| `OM-D04` | Assessment and Academic Records | Assessment evidence, evaluation, moderation and authoritative academic outcomes. |
| `OM-D05` | Collaboration and Projects | Collaborative learning, shared work and contribution evidence. |
| `OM-D06` | Laboratories and Practical Learning | Experiments, simulations and applied educational activity. |
| `OM-D07` | Intelligence and Personalization | AI application workflows, recommendations and derived educational intelligence. |
| `OM-D08` | Family Experience | Family-facing educational experiences and authorized family workflows. |
| `OM-D09` | Communication and Community | Messages, announcements, community communication and delivery records. |
| `OM-D10` | Institutional Operations and Safeguarding | Institutional operational workflows and protected safeguarding responsibilities. |
| `OM-D11` | Finance and Institutional Commerce | Financial obligations, billing, accounting, payments and reconciliation. |
| `OM-D12` | Educational Resources and Content | Educational content, resource catalogues, licensing and distribution. |
| `OM-D13` | Integration and Extension Ecosystem | External integrations, extension lifecycle and marketplace capabilities. |

## 7. Cross-cutting capabilities

The following capabilities operate across all applicable domains:

1. Identity and access.
2. Tenancy and institutional isolation.
3. Security and trust.
4. Privacy and data protection.
5. Audit and provenance.
6. Offline operation and synchronization.
7. Accessibility and localization.
8. Reliability and observability.
9. AI governance and safety.
10. Configuration and jurisdiction management.
11. Interoperability and protocol conformance.
12. Data lifecycle and information governance.

Cross-cutting capabilities do not become competing authoritative business domains merely because they have dedicated services, teams, workspaces, APIs or deployment units.

## 8. Authority and ownership invariants

The following rules apply:

1. Every authoritative record has one identifiable accountable domain owner, subject to foundational UEP ownership.
2. A domain's access to another domain's record does not transfer ownership.
3. A shared interface does not create shared authority.
4. A shared database does not remove logical domain boundaries.
5. A projection does not become authoritative merely because it is widely consumed.
6. A cross-domain workflow does not merge the ownership of its underlying records.
7. A domain cannot redefine UEP identity, tenancy, relationship, authorization, event, audit or ledger semantics.
8. Institutional ownership and record custody remain distinct.
9. Security responsibilities apply to every domain.
10. Safeguarding authority remains protected from ordinary operational configuration.
11. Product-domain boundaries do not imply mandatory microservice deployment boundaries.
12. No domain may use configuration, an extension or an integration to weaken constitutional or mandatory UEP requirements.

## 9. Required source-document reconciliation

The following changes are proposed.

### 9.1 Master Blueprint

The Master Blueprint must:

- Replace the claim that its fourteen entries are fourteen canonical logical product domains.
- Identify its catalogue as a product responsibility and capability catalogue.
- Add explicit references to the thirteen canonical domain IDs.
- Explain that Family and Community responsibilities map to `OM-D08` and `OM-D09`.
- Explain that Institutional Operations and Safeguarding map to distinct responsibility areas within `OM-D10`.
- Reclassify Security and Trust as a cross-cutting platform capability.
- Preserve UEP ownership of canonical identity, tenancy and authorization.
- Keep the domain ownership and authority rules consistent with the Domain Map.

### 9.2 Domain Map

The Domain Map must:

- Remain the canonical source of domain identifiers.
- Retain `OM-D01` through `OM-D13`.
- Clarify the mapping from Blueprint Domain 1.
- Preserve the separation between `OM-D08` and `OM-D09`.
- Explicitly document the internal authority boundary between institutional operations and safeguarding within `OM-D10`.
- Add Security and Trust to its cross-cutting capability catalogue.
- Preserve the authoritative ownership matrix and existing domain responsibilities.

### 9.3 Governance baseline

The governance baseline must reference this reconciliation and track:
- Canonical catalogue confirmation.
- Source-document consistency.
- Domain ownership traceability.
- Cross-cutting capability ownership.
- Conformance evidence for the domain boundaries.

## 10. Verification requirements

The reconciliation is not complete until the following tests pass.

| Test | Expected result |
|---|---|
| Canonical domain count | Exactly thirteen logical product domains. |
| Domain identifier uniqueness | No duplicate identifiers. |
| Identifier preservation | Existing identifiers remain unchanged. |
| Blueprint traceability | Every Blueprint entry maps to a canonical domain or cross-cutting capability. |
| Identity separation | OmniEd cannot create competing UEP person identity or tenancy authority. |
| Family/communication boundary | Family workflow records and communication records have distinct owners. |
| Safeguarding authority | Operational administration cannot override safeguarding decisions. |
| CST coverage | Every in-scope room meets mandatory CST coverage requirements. |
| Security accountability | Every domain remains responsible for securing its own authoritative records. |
| UEP authority | Product domains cannot redefine foundational UEP contracts. |
| Deployment independence | Logical domains do not mandate a microservice per domain. |
| Ownership consistency | Domain Map and Blueprint ownership rules agree. |

## 11. Open governance questions

1. Does OmniEd governance formally confirm the thirteen-domain catalogue as canonical?
2. Does governance approve Security and Trust as a cross-cutting capability rather than a product domain?
3. Does governance accept the current safeguarding and operations boundary within `OM-D10`, with distinct authority and ownership?
4. Should future architecture review consider a separate safeguarding domain if its independent governance, lifecycle, ownership or operational requirements justify it?
5. Who is the accountable owner for each cross-cutting capability?
6. What evidence is required to approve future domain additions, mergers or splits?

A future domain split must be justified by authoritative ownership, independent lifecycle, decision authority and boundary requirements. It must not be introduced merely to match a catalogue count.

## 12. Acceptance criteria

This document may be considered reconciled when:

- Both source documents use the same canonical domain catalogue.
- All Blueprint capabilities have explicit domain or cross-cutting ownership.
- No existing identifier has been silently changed.
- UEP and OmniEd responsibilities remain distinct.
- Safeguarding authority remains independently protected.
- Security accountability applies across every domain.
- The ownership matrix agrees with the canonical catalogue.
- Governance has recorded the decision and its effective version.

## 13. Decision status

**Proposed decision:**

Adopt thirteen canonical OmniEd logical product domains, retain existing domain identifiers, classify Security and Trust as a cross-cutting platform capability, and preserve distinct safeguarding authority within `OM-D10`.

**Decision status:** Open.

**Approval authority:** OmniEd architecture governance authority, subject to UEP constitutional and protocol constraints.

No formal approval is claimed by this draft.

## 14. Final architectural rule

OmniEd's architecture is defined by authoritative responsibilities, record ownership and enforceable domain boundaries—not by the number of catalogue headings, user interfaces, teams, services or deployment units.

Every product capability must have an accountable owner. Every cross-cutting capability must have enforceable obligations across domains. No product-domain decision may weaken UEP authority, institutional accountability, privacy, security or safeguarding requirements.