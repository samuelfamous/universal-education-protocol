# OmniEd Extension Marketplace and Platform Ecosystem Architecture

**Document ID:** OMNIED-ARCH-ECOSYSTEM-001
**Document title:** OmniEd Extension Marketplace and Platform Ecosystem Architecture
**Version:** 0.1.0
**Document status:** Proposed for architecture review
**Decision status:** Proposed architecture; not formally approved
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided
**Owner:** OmniEd platform architecture and ecosystem governance
**Approver:** OmniEd architecture and ecosystem governance authority; not yet assigned
**Authority scope:** OmniEd extension ecosystem, marketplace, developer platform, and third-party integrations, subject to UEP

---

## 1. Purpose

This document defines the architecture for extending OmniEd through independently developed modules, integrations, applications, services, and marketplace-distributed capabilities.

OmniEd must support an ecosystem in which institutions can adopt specialized capabilities without requiring the core platform to implement every possible educational, administrative, financial, communication, and operational feature.

The extension ecosystem must enable:

- Independent software vendors.
- Education technology developers.
- Institutional technology teams.
- Public-sector integrations.
- Nonprofit and research organizations.
- Approved service providers.
- Specialized educational applications.
- Regional and jurisdiction-specific solutions.
- Open-source contributors.
- Independent UEP-compatible implementations.

The ecosystem MUST remain interoperable, secure, governed, and independently verifiable.

## 2. Architectural position

OmniEd is a platform with controlled extension points, not an unrestricted application container.

Extensions may add functionality, but MUST NOT acquire authority merely because they are installed, listed, purchased, or approved for distribution.

An extension MUST operate within:

- Its declared capabilities.
- Its granted permissions.
- Its approved institutional scope.
- Its data-access boundaries.
- Its execution environment.
- Its contractual obligations.
- Applicable UEP requirements.

An extension MUST NOT override constitutional UEP requirements or weaken mandatory security, privacy, authorization, and safeguarding controls.

### 2.1 Foundational rules

1. Extensions MUST use documented and versioned contracts.
2. Extensions MUST declare their identity, owner, capabilities, dependencies, and permissions.
3. Permissions MUST be explicit and least-privileged.
4. Extensions MUST NOT receive ambient authority.
5. Extension execution MUST be isolated according to risk.
6. Institutional adoption MUST be distinct from marketplace publication.
7. Marketplace approval MUST NOT imply institutional authorization.
8. Extension data access MUST remain subject to UEP authorization.
9. Extensions MUST be independently revocable.
10. Extension failure MUST NOT corrupt authoritative institutional records.
11. Extensions MUST NOT silently change institutional policy or ownership.
12. Extensions MUST support version compatibility and controlled migration.
13. Marketplace participation MUST NOT require OmniEd to become the sole UEP implementation.
14. Third-party UEP implementations MUST remain possible without OmniEd marketplace participation.

## 3. Scope

### 3.1 Included capabilities

This architecture covers:

- Extension definitions.
- Developer registration.
- Extension manifests.
- Developer APIs and SDKs.
- Extension permissions.
- Sandboxing.
- Marketplace discovery.
- Publication and distribution.
- Institutional installation.
- Extension configuration.
- Extension lifecycle.
- Versioning and compatibility.
- Security review.
- Privacy review.
- Commercial participation.
- Licensing and entitlement.
- Extension billing integration boundaries.
- Ratings and reviews.
- Revocation and suspension.
- Extension data lifecycle.
- Third-party accountability.
- Ecosystem governance.
- Conformance and verification.

### 3.2 Excluded capabilities

This document does not independently define:

- UEP protocol primitives.
- UEP authorization semantics.
- Cryptographic key formats.
- Payment settlement rules.
- Jurisdiction-specific commercial law.
- Domain-specific educational authority.
- A mandatory programming language or execution technology.

Those remain governed by their respective specifications and approved profiles.

## 4. Extension taxonomy

OmniEd SHOULD distinguish extension types by their purpose and execution behavior.

### 4.1 User-interface extension

Adds an approved interface component or user experience.

Examples include specialized dashboards, forms, visualizations, and institution-specific interfaces.

### 4.2 Domain capability extension

Adds a bounded capability within an approved domain.

Examples include specialized assessment tools, learning activities, or administrative workflows.

### 4.3 Integration extension

Connects OmniEd to an external system or service.

Examples include approved identity providers, accounting systems, communication providers, and education registries.

### 4.4 Workflow extension

Adds a bounded workflow or automation capability.

Workflow extensions MUST NOT assume domain authority that has not been explicitly delegated.

### 4.5 Data-processing extension

Performs approved data transformation, analysis, validation, or enrichment.

Such extensions MUST follow purpose limitation, minimization, and institutional authorization.

### 4.6 Infrastructure extension

Provides an approved infrastructure capability, subject to deployment and operational governance.

Infrastructure extensions MUST NOT bypass platform security controls.

### 4.7 AI extension

Provides an AI model, model service, agent, retrieval capability, or specialized AI workflow.

AI extensions MUST follow the AI governance architecture and MUST NOT acquire unrestricted institutional decision authority.

### 4.8 Extension classification

An extension MAY belong to multiple categories, but its permissions and risk classification MUST be determined by actual capabilities rather than marketing labels.

## 5. Extension identity and ownership

### 5.1 Unique identity

Every registered extension MUST have a stable identifier.

### 5.2 Developer identity

Every extension MUST identify its responsible developer or publishing organization.

### 5.3 Ownership

The extension registry MUST distinguish:

- Developer.
- Publisher.
- Legal owner.
- Maintainer.
- Marketplace distributor.
- Institutional adopter.
- Service operator.
- Data processor, where applicable.

These roles MUST NOT be treated as interchangeable.

### 5.4 Publisher verification

The marketplace SHOULD support verification of publisher identity and control over the extension.

### 5.5 Ownership changes

Ownership transfers MUST require controlled verification, recorded approval, and preservation of extension history.

### 5.6 Abandoned extensions

The marketplace MUST support identification and controlled handling of extensions whose maintainers are no longer active.

## 6. Extension manifest

Every distributable extension MUST provide a machine-readable manifest.

The manifest SHOULD include:

- Stable extension ID.
- Display name.
- Description.
- Publisher identity.
- Maintainer contacts.
- Version.
- Contract compatibility.
- Supported OmniEd profiles.
- Required UEP capabilities.
- Declared extension type.
- Requested permissions.
- Data categories.
- Processing purposes.
- External dependencies.
- Network destinations.
- Required execution capabilities.
- Storage requirements.
- Resource limits.
- Supported languages.
- Accessibility declarations.
- Licensing terms.
- Privacy documentation.
- Security documentation.
- Support policy.
- Update policy.
- Deprecation policy.
- Required configuration.
- Required migration steps.
- Integrity and provenance information.

A manifest MUST NOT be treated as proof that the declared behavior is truthful. Its claims require verification appropriate to the extension's risk.

## 7. Extension permission architecture

### 7.1 Permission model

Permissions MUST be explicit, purpose-bound, and limited to the smallest scope required.

### 7.2 Permission categories

The permission model MAY include:

- Read approved records.
- Create domain submissions.
- Request domain actions.
- Receive approved events.
- Publish approved events.
- Use specified APIs.
- Access approved files.
- Send notifications through approved channels.
- Use approved external services.
- Execute bounded background tasks.
- Store approved extension-owned data.
- Request institutional configuration.

### 7.3 Prohibited ambient authority

An extension MUST NOT automatically inherit:

- The installing user's full permissions.
- Tenant administrator permissions.
- Institutional administrator permissions.
- Parent or guardian permissions.
- Staff permissions.
- Service-provider permissions.
- Access to every record visible to the host application.

### 7.4 Permission scope

A grant SHOULD specify:

- Extension identity.
- Tenant.
- Institution.
- Resource.
- Action.
- Purpose.
- Data category.
- Granting authority.
- Effective time.
- Expiry.
- Revocation conditions.
- Applicable policy version.

### 7.5 User consent and institutional authorization

User consent, where legally appropriate, MUST NOT substitute for institutional authorization or lawful processing authority.

### 7.6 Permission changes

An extension requesting additional permissions MUST receive a new review and authorization.

Permission changes MUST NOT silently activate through an ordinary update.

### 7.7 Revocation

Permissions MUST be independently revocable without requiring the entire OmniEd platform to be disabled.

## 8. Extension execution and sandboxing

### 8.1 Isolation requirement

Extensions MUST execute within a security boundary appropriate to their risk.

### 8.2 Isolation controls

Depending on the execution profile, controls SHOULD include:

- Process or runtime isolation.
- Restricted filesystem access.
- Restricted network access.
- CPU limits.
- Memory limits.
- Storage quotas.
- Execution time limits.
- Concurrency limits.
- Restricted system calls.
- Explicit API access.
- Secret isolation.
- Resource monitoring.

### 8.3 No direct authoritative storage access

Extensions MUST NOT directly modify authoritative institutional storage unless a separately governed contract explicitly grants that capability and preserves domain ownership, validation, and audit requirements.

The default integration path MUST use approved APIs or commands.

### 8.4 Network access

Outbound network access MUST be declared and restricted to approved destinations.

Extensions MUST NOT use their execution environment to bypass network controls.

### 8.5 Secret management

Extension secrets MUST be stored and delivered through approved secret-management mechanisms.

Secrets MUST NOT be embedded in public manifests, source packages, client bundles, or ordinary logs.

### 8.6 Failure isolation

An extension crash, resource exhaustion, or malicious behavior MUST NOT compromise unrelated extensions or core platform functions.

### 8.7 Sandbox limitations

Sandboxing MUST NOT be represented as proof that an extension is secure.

Additional review and monitoring remain necessary.

## 9. Developer platform and SDK architecture

### 9.1 Developer access

OmniEd SHOULD provide a documented developer environment.

### 9.2 Developer documentation

Documentation SHOULD include:

- API references.
- Event contracts.
- Authorization requirements.
- Extension manifests.
- SDKs.
- Sample applications.
- Test environments.
- Conformance requirements.
- Security guidance.
- Privacy guidance.
- Versioning policies.
- Migration guidance.
- Error semantics.
- Offline behavior.
- Accessibility requirements.

### 9.3 SDK neutrality

SDKs MAY be provided in multiple programming languages.

No single SDK MUST become the only method of implementing UEP-compatible integrations.

### 9.4 Test environment

Developers SHOULD receive a safe test environment that does not expose production institutional data.

### 9.5 Developer credentials

Developer credentials MUST be separate from institutional production credentials.

### 9.6 Test data

Test environments SHOULD use synthetic or appropriately de-identified data.

## 10. Marketplace architecture

### 10.1 Marketplace purpose

The marketplace provides discovery, evaluation, distribution, and lifecycle management for extensions.

### 10.2 Marketplace responsibilities

The marketplace SHOULD support:

- Search and discovery.
- Categories.
- Publisher information.
- Version history.
- Compatibility declarations.
- Permission summaries.
- Pricing and licensing information.
- Security and privacy disclosures.
- Support information.
- Ratings and reviews.
- Update notices.
- Deprecation notices.
- Revocation notices.

### 10.3 Marketplace independence

Marketplace participation MUST NOT be required to implement UEP.

### 10.4 Publication

Publication MUST require the applicable registration, manifest validation, review, and distribution controls.

### 10.5 Listing versus installation

A published extension MUST NOT automatically become active in an institution.

### 10.6 Installation authority

Installation MUST require approval from an authority authorized for the target institutional scope.

### 10.7 Marketplace approval limitations

Marketplace approval MUST NOT be represented as a guarantee of fitness for every institution, jurisdiction, or use case.

### 10.8 Marketplace availability

The platform SHOULD support independent marketplace discovery and distribution services where practical.

## 11. Extension review and approval

### 11.1 Review dimensions

Review SHOULD assess:

- Publisher identity.
- Functionality.
- Security.
- Privacy.
- Authorization behavior.
- Data processing.
- Accessibility.
- Compatibility.
- Resource consumption.
- External dependencies.
- Licensing.
- Support and maintenance.
- Safeguarding implications.
- AI behavior, where applicable.

### 11.2 Risk-based review

Review depth MUST reflect extension capabilities and potential impact.

An extension accessing learner safeguarding information requires stronger review than a static visual theme.

### 11.3 Review evidence

The marketplace SHOULD preserve:

- Reviewer identity.
- Review scope.
- Review version.
- Findings.
- Test results.
- Approval decision.
- Conditions.
- Review date.
- Expiry or reassessment trigger.

### 11.4 Reassessment

Material changes to permissions, data use, execution behavior, dependencies, or ownership MUST trigger reassessment.

### 11.5 No permanent approval

Approval MUST NOT imply permanent security or privacy assurance.

## 12. Institutional adoption and configuration

### 12.1 Institutional decision

Each institution MUST independently decide whether an extension is suitable for its operations.

### 12.2 Institutional scope

Installation MUST specify the institution, tenant, environment, and permitted user population.

### 12.3 Configuration

Institutional configuration MUST remain within approved platform and UEP constraints.

### 12.4 Approval workflow

High-risk extensions SHOULD require approval from the relevant institutional authorities, such as IT, privacy, safeguarding, finance, or academic governance.

### 12.5 Installation evidence

The system MUST preserve installation actor, approving authority, extension version, permissions, configuration version, and effective time.

### 12.6 Uninstallation

Uninstallation MUST trigger defined access revocation, workflow handling, and extension-data disposition.

### 12.7 Cross-institution adoption

Approval by Institution A MUST NOT authorize use of the extension within Institution B.

## 13. Extension lifecycle management

An extension lifecycle MAY include:

1. Draft.
2. Registered.
3. Submitted.
4. Under review.
5. Approved for publication.
6. Published.
7. Installed.
8. Active.
9. Update available.
10. Restricted.
11. Suspended.
12. Deprecated.
13. Revoked.
14. Uninstalled.
15. Retired.

### 13.1 State distinctions

- **Published:** Available for discovery or distribution.
- **Installed:** Present in an institutional environment.
- **Active:** Authorized and permitted to execute.
- **Restricted:** Operating with reduced permissions or capabilities.
- **Suspended:** Execution or access temporarily disabled.
- **Revoked:** Trust or permission withdrawn.
- **Deprecated:** Scheduled for retirement.
- **Retired:** No longer supported for operation.

Publication MUST NOT imply installation or activation.

### 13.2 Lifecycle evidence

Every material lifecycle transition MUST preserve actor, authority, time, reason, and relevant version.

## 14. Versioning and compatibility

### 14.1 Version identity

Every release MUST have an explicit version.

### 14.2 Contract compatibility

Extensions MUST declare compatibility with relevant OmniEd and UEP contract versions.

### 14.3 Semantic compatibility

Compatibility review MUST include:

- Authorization semantics.
- Institutional ownership.
- Data lifecycle.
- Event ordering.
- Idempotency.
- Error behavior.
- Privacy.
- Safeguarding.
- Offline behavior.
- External integration behavior.

### 14.4 Breaking changes

Breaking changes MUST use an approved migration path and MUST NOT silently reinterpret historical records.

### 14.5 Update approval

Material updates MUST undergo the required validation before activation.

### 14.6 Rollback

Rollback MUST NOT erase accepted domain events, reverse legitimate authority changes, or restore revoked permissions.

### 14.7 Unsupported versions

Unsupported extensions SHOULD be restricted or disabled according to risk and governance policy.

## 15. Extension data architecture

### 15.1 Data ownership

Extension execution MUST NOT automatically make the extension publisher the owner of institutional data.

### 15.2 Data categories

The architecture MUST distinguish:

- Authoritative institutional records.
- Extension-owned operational data.
- Derived data.
- Cached data.
- Temporary processing data.
- External provider data.
- Exported data.
- Audit and evidence records.

### 15.3 Data minimization

Extensions MUST receive only the data necessary for their approved purpose.

### 15.4 Storage

Extension-owned storage MUST be logically isolated and subject to approved access, retention, and deletion policies.

### 15.5 Derived information

Derived data MUST preserve provenance and applicable privacy restrictions.

### 15.6 Data export

Extension export MUST require appropriate authority and preserve ownership, provenance, integrity, and scope.

### 15.7 Data deletion

Uninstallation or revocation MUST trigger the approved data-retention and disposition workflow.

### 15.8 No hidden secondary use

Extensions MUST NOT reuse institutional data for unrelated advertising, profiling, model training, resale, or commercial enrichment without separate lawful authority and approval.

## 16. Extension events and integration contracts

### 16.1 Event subscription

Extensions MUST explicitly declare the event categories they require.

### 16.2 Event filtering

The platform MUST apply authorization and data-minimization controls before exposing events.

### 16.3 Event delivery

Delivery MUST support documented retry, duplicate, idempotency, and failure semantics.

### 16.4 Event authority

An extension receiving an event MUST NOT assume authority to mutate the source domain.

### 16.5 Command submission

Extensions MUST submit domain actions through approved commands or APIs.

### 16.6 Result semantics

Transport receipt MUST remain distinct from domain acceptance and business completion.

### 16.7 Failure behavior

Timeouts and uncertain outcomes MUST be represented explicitly. Extensions MUST NOT treat an unknown result as confirmed failure or success.

## 17. Commercial and economic ecosystem

### 17.1 Commercial neutrality

The ecosystem MAY support free, open-source, paid, subscription, institution-licensed, and publicly funded extensions.

### 17.2 Pricing transparency

Pricing MUST identify the responsible publisher and material recurring charges.

### 17.3 Revenue arrangements

Marketplace revenue-sharing arrangements MUST be transparent and governed by approved commercial terms.

### 17.4 Institutional purchasing authority

Purchasing an extension MUST NOT automatically authorize its access to institutional data.

### 17.5 Financial separation

Marketplace billing MUST remain distinct from institutional financial records and settlement.

### 17.6 Refunds and disputes

Commercial disputes MUST NOT silently alter institutional academic, safeguarding, or financial records.

### 17.7 No forced dependency

OmniEd SHOULD avoid unnecessary technical or commercial lock-in.

### 17.8 Open-source extensions

Open-source distribution MUST follow applicable licenses and the same relevant security, privacy, and compatibility requirements.

## 18. Ratings, reviews and trust signals

### 18.1 Review integrity

Ratings and reviews SHOULD be attributable and protected against manipulation.

### 18.2 Verified adoption

The marketplace MAY distinguish verified institutional adoption from unverified claims.

### 18.3 Review limitations

Ratings MUST NOT replace security, privacy, accessibility, or safeguarding review.

### 18.4 Conflict of interest

Commercial relationships and sponsored placement SHOULD be disclosed.

### 18.5 Publisher claims

Claims of certification, approval, or UEP compatibility MUST be supported by verifiable evidence.

## 19. Security operations and ecosystem abuse

### 19.1 Monitoring

The marketplace SHOULD monitor for:

- Malicious updates.
- Unauthorized publisher changes.
- Credential compromise.
- Permission escalation.
- Data exfiltration.
- Malicious network destinations.
- Resource abuse.
- Sandbox escape attempts.
- Fraudulent listings.
- Impersonation.
- Supply-chain compromise.

### 19.2 Incident response

Extension incidents MUST integrate with the OmniEd Security Operations and Incident Response Architecture.

### 19.3 Revocation

The marketplace MUST support urgent suspension or revocation of compromised extensions.

### 19.4 Institutional notification

Affected institutions SHOULD receive relevant security notices and required action guidance.

### 19.5 Evidence preservation

Revocation MUST preserve necessary evidence and lifecycle history.

### 19.6 No silent removal

Material suspension or revocation MUST have an auditable reason and responsible authority.

## 20. AI and automated extensions

### 20.1 AI extension identity

AI extensions MUST declare relevant model, provider, version, capabilities, and data-processing behavior.

### 20.2 Authorization

AI extensions MUST use explicit, scoped authorization for every protected action.

### 20.3 Human accountability

High-impact educational, safeguarding, disciplinary, admissions, and financial decisions MUST retain the required accountable human authority.

### 20.4 Data processing

AI extensions MUST disclose relevant data handling, retention, inference, and training practices.

### 20.5 Prompt injection

AI extensions MUST be assessed for prompt injection, retrieval manipulation, unauthorized tool execution, and data exfiltration.

### 20.6 Model updates

Material model or behavior changes MUST trigger the applicable evaluation and review.

### 20.7 No authority inheritance

An AI extension MUST NOT inherit unrestricted authority from the user who initiated a workflow.

## 21. Accessibility, localization and international distribution

### 21.1 Accessibility

Extensions MUST meet applicable accessibility requirements and declare known limitations.

### 21.2 Localization

Extensions SHOULD support approved localization mechanisms and must not assume one language, calendar, or jurisdiction.

### 21.3 Jurisdiction

Distribution MUST account for applicable legal and regulatory restrictions.

### 21.4 Education framework compatibility

Extensions SHOULD declare the educational frameworks and institutional contexts they support.

### 21.5 International data transfer

Cross-border processing MUST follow approved jurisdictional and data-protection requirements.

### 21.6 Institutional choice

Institutions MUST be able to reject an extension that is not suitable for their legal, educational, accessibility, or operational context.

## 22. Portability and exit

### 22.1 Institutional exit

Institutions MUST be able to uninstall or replace an extension without losing control of their authoritative records.

### 22.2 Data portability

Export MUST preserve applicable provenance, ownership, integrity, and completeness information.

### 22.3 Dependency disclosure

Extensions SHOULD declare dependencies that could make replacement or exit difficult.

### 22.4 Transition

Critical extensions SHOULD define an exit and transition procedure.

### 22.5 Provider failure

Publisher insolvency, abandonment, or service termination MUST NOT automatically destroy institutional records.

## 23. Marketplace governance

### 23.1 Governance authority

Marketplace governance MUST define publisher requirements, review policy, publication rules, enforcement, commercial rules, and appeals.

### 23.2 Independent governance

Marketplace governance MUST remain separate from an individual extension publisher's commercial interests.

### 23.3 Enforcement

Enforcement actions SHOULD be proportionate to risk and supported by evidence.

### 23.4 Appeals

Publishers SHOULD have an appropriate appeal mechanism, except where immediate suspension is required to protect users or institutions.

### 23.5 Conflicts of interest

Reviewers and decision-makers MUST disclose material conflicts of interest.

### 23.6 Public policy

Material marketplace policies SHOULD be documented and versioned.

## 24. Privacy and data protection

### 24.1 Privacy review

Extensions processing personal or sensitive information MUST undergo the applicable privacy review.

### 24.2 Purpose limitation

Data MUST be processed only for declared and authorized purposes.

### 24.3 Children and learners

Extensions handling children's or learners' data MUST meet applicable protections and institutional requirements.

### 24.4 Subprocessors

Relevant subprocessors MUST be disclosed and governed.

### 24.5 Retention and deletion

Extension data retention MUST be documented and enforceable.

### 24.6 Data subject rights

Extension operations MUST support applicable access, correction, restriction, portability, and deletion workflows.

### 24.7 Telemetry

Extension telemetry MUST not expose unnecessary personal or institutional information.

## 25. Verification and conformance

An implementation MUST demonstrate the following.

### 25.1 Identity and publication

- An extension has a stable identity.
- Publisher identity is verifiable.
- Unauthorized publication is rejected.
- Ownership changes preserve history.
- Manifest claims are validated according to risk.

### 25.2 Permissions and isolation

- An extension cannot inherit unrestricted user authority.
- An extension cannot cross institution boundaries without authorization.
- Unauthorized data access is denied.
- Network access outside approved destinations is blocked.
- Resource exhaustion is contained.
- Extension secrets are not exposed to unauthorized code.

### 25.3 Installation and lifecycle

- Marketplace publication does not activate an extension.
- Installation requires institutional authority.
- Permission changes require renewed authorization.
- Revocation prevents further unauthorized execution.
- Uninstallation triggers approved data disposition.
- Material updates undergo compatibility review.

### 25.4 Data and events

- Extensions cannot directly mutate authoritative records without an approved contract.
- Event delivery preserves duplicate and idempotency semantics.
- Extensions cannot treat transport receipt as business completion.
- Export preserves ownership and provenance.
- Extension data cannot be reused for undeclared secondary purposes.

### 25.5 Security and privacy

- A compromised extension can be suspended.
- Publisher compromise can trigger affected extension review.
- Subprocessor changes are detectable.
- Data retention and deletion requirements are enforced.
- AI extensions cannot bypass human decision authority.
- Malicious extension updates are rejected or contained.

### 25.6 Portability

- An institution can uninstall an extension without losing authoritative records.
- Data can be exported under approved authority.
- A replacement extension can use documented contracts without depending on private undocumented behavior.

## 26. Alternatives considered

### 26.1 Allow unrestricted plugins

Rejected.

Unrestricted plugins create unacceptable risks to tenant isolation, institutional authority, privacy, and platform reliability.

### 26.2 Build every capability into OmniEd core

Rejected.

This would reduce ecosystem participation, increase core complexity, and slow specialized innovation.

### 26.3 Allow extensions to access databases directly

Rejected as the default model.

Direct database access bypasses domain ownership, authorization, validation, and lifecycle contracts.

### 26.4 Make marketplace approval equivalent to institutional approval

Rejected.

Marketplace review and institutional adoption answer different questions.

### 26.5 Require all UEP implementations to use the OmniEd marketplace

Rejected.

UEP must remain independently implementable and interoperable.

## 27. Consequences

### Positive consequences

- Independent developers can extend the platform.
- Institutions can select specialized capabilities.
- Core platform complexity remains controlled.
- Extension permissions become explicit.
- Security and privacy risks become reviewable.
- Institutional ownership remains protected.
- Third-party innovation becomes possible.
- Vendor lock-in can be reduced.
- Extensions can be independently revoked.
- UEP interoperability remains independent of marketplace participation.

### Costs and trade-offs

- Marketplace governance requires resources.
- Security and privacy review adds publication cost.
- Extension compatibility creates lifecycle obligations.
- Sandbox isolation introduces operational complexity.
- Publisher verification requires ongoing maintenance.
- Institutional administrators must evaluate suitability.
- Ecosystem growth increases supply-chain risk.

## 28. Open questions requiring governance

1. Which extension types are permitted in the initial marketplace?
2. Which extension capabilities require mandatory independent security review?
3. What publisher verification standard will be required?
4. What execution sandbox profiles will be supported?
5. Which permissions require institutional approval versus individual approval?
6. What marketplace certification claims may be issued?
7. What review and reassessment frequency applies to high-risk extensions?
8. What commercial revenue-sharing arrangements are acceptable?
9. What minimum support obligations apply to publishers?
10. What happens when a publisher abandons a critical extension?
11. What minimum data-portability requirements apply?
12. Which extensions may operate in offline environments?
13. Which extensions may process safeguarding or other highly sensitive information?
14. What appeal and dispute-resolution procedures apply to marketplace enforcement?

No open question authorizes an extension to bypass UEP constitutional or institutional authority.

## 29. Dependencies and related documents

### UEP foundational specifications

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Threat Model and Security Risk Register.
- UEP Conformance and Verification Specification.
- UEP Deployment and Infrastructure Architecture.

### UEP architecture decisions

- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-008 — Cryptographic Key and Device Credential Lifecycle.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-013 — Integration Contract Versioning, Compatibility and Conformance.
- UEP-ADR-014 — Extension Sandbox and Permission Model.
- UEP-ADR-017 — AI Model Governance and Evaluation Profile.
- UEP-ADR-018 — Production Deployment Topology and Trust Boundaries.

### OmniEd architecture specifications

- OmniEd Security Operations and Incident Response Architecture.
- OmniEd API and Integration Architecture.
- OmniEd Data Architecture and Information Governance.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Multilingual and International Education Architecture.
- OmniEd Privacy and Data Protection implementation architecture.
- OmniEd AI governance and evaluation architecture.

## 30. Approval and change control

This document is proposed for architecture review.

It MUST NOT be represented as formally approved until the designated governance authority records:

- Approval decision.
- Approving authority.
- Approval date.
- Approved version.
- Conditions or exceptions.
- Related UEP dependencies.
- Required conformance changes.

Material changes affecting extension permissions, institutional authority, data access, sandbox boundaries, marketplace enforcement, or commercial obligations MUST receive appropriate governance review.

## 31. Final architectural rule

**The OmniEd extension ecosystem must enable independent innovation through explicit contracts, bounded permissions, isolated execution, institutional approval, and verifiable governance. No extension, publisher, marketplace operator, or commercial arrangement may acquire authority over institutional records or weaken UEP constitutional, security, privacy, or safeguarding requirements merely through participation in the ecosystem.**