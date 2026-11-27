# OmniEd Global Configuration, Jurisdiction and Localization Architecture

**Document ID:** OMNIED-GLOBAL-CONFIGURATION-JURISDICTION-AND-LOCALIZATION-ARCHITECTURE
**Version:** 0.1.0
**Status:** Proposed for Architecture Review
**Architecture Scope:** OmniEd
**Underlying Protocol:** Universal Education Protocol (UEP)
**Owner:** OmniEd Architecture
**Approver:** OmniEd Governance Authority — not yet assigned
**Date Proposed:** 2026-11-18
**Date Decided:** Not yet decided

---

## 1. Purpose

This document defines how OmniEd supports global operation across countries, jurisdictions, educational systems, languages, currencies, calendars, legal environments and institutional policies without requiring separate platform implementations for every region.

OmniEd MUST support international educational institutions while preserving consistent protocol semantics, institutional authority, privacy, security, accessibility and interoperability.

The architecture MUST allow institutions to adapt their operational configuration to applicable jurisdictions without weakening universal UEP requirements.

The objective is a globally adaptable education platform, not a collection of disconnected country-specific applications.

## 2. Architectural objectives

OmniEd MUST:

1. Support institutions operating in different jurisdictions.
2. Support institutions operating across multiple jurisdictions.
3. Separate universal protocol requirements from jurisdiction-specific obligations.
4. Support configurable educational systems and qualification frameworks.
5. Support multiple languages, scripts and localization conventions.
6. Support local calendars, time zones, currencies, units and date formats.
7. Preserve canonical machine-readable values independently of presentation.
8. Support institution-specific configuration without cross-tenant leakage.
9. Support controlled configuration updates and versioning.
10. Preserve offline operation when connectivity is limited.
11. Prevent local configuration from weakening constitutional requirements.
12. Support independent implementation and integration.

## 3. Foundational configuration principles

### 3.1 Configuration is not authority

A configuration setting MUST NOT independently establish permission to access a resource, approve a decision, change record ownership or bypass an authorization requirement.

Configuration describes approved operating parameters.

Authorization remains governed by UEP identity, relationships, policy and decision-evidence contracts.

### 3.2 Configuration is scoped

Every configuration MUST identify its applicable scope.

Possible scopes include:

- Global platform.
- Jurisdiction.
- Tenant.
- Institution.
- Campus.
- Organizational unit.
- Educational program.
- Individual user preference.
- Specific operational workflow.

A configuration MUST NOT silently affect unrelated institutions or tenants.

### 3.3 Configuration is versioned

Every authoritative configuration MUST have:

- Stable configuration identifier.
- Version.
- Scope.
- Issuing authority.
- Effective start.
- Effective end, where applicable.
- Approval evidence.
- Applicable dependencies.
- Integrity evidence.
- Supersession relationship.

### 3.4 Configuration changes are auditable

Changes MUST preserve the previous version, responsible actor, authorization evidence, reason, effective period and resulting operational impact.

Configuration history MUST NOT be silently overwritten.

## 4. Configuration authority hierarchy

OmniEd MUST distinguish the following configuration layers.

### 4.1 UEP constitutional requirements

Universal UEP requirements establish non-negotiable protocol boundaries.

No lower-level configuration may weaken or override them.

### 4.2 Applicable legal and jurisdictional requirements

Institutions MUST identify the legal and regulatory obligations applicable to their operations.

OmniEd MUST support jurisdiction-specific policy profiles without pretending to provide universal legal interpretation.

### 4.3 Approved UEP profiles

An implementation MAY declare supported UEP profiles.

A profile MUST NOT claim conformance while omitting mandatory requirements applicable to its declared scope.

### 4.4 Platform configuration

OmniEd defines platform-wide operational defaults that remain within UEP requirements.

### 4.5 Tenant configuration

Tenant-level settings govern approved shared operational parameters.

A tenant MUST NOT use configuration to override the independent authority of institutions hosted within it.

### 4.6 Institutional configuration

Institutions control their authorized operational settings, educational frameworks, workflows and local requirements.

### 4.7 Individual preferences

Users MAY control permitted personal preferences, such as display language, time zone, accessibility settings and notification preferences.

Personal preferences MUST NOT override institutional policy or authorization.

## 5. Jurisdiction representation

OmniEd MUST support explicit jurisdiction identification.

A jurisdiction MUST NOT be inferred solely from:

- IP address.
- Device location.
- Browser language.
- Currency.
- Hosting region.
- Mobile telephone country code.
- User-selected display language.

These signals MAY provide supporting information, but MUST NOT independently establish applicable legal jurisdiction.

A jurisdiction profile SHOULD identify:

- Jurisdiction identifier.
- Country or territory.
- Applicable subnational jurisdiction.
- Relevant legal authority.
- Effective period.
- Applicable regulatory categories.
- Responsible institutional authority.
- Applicable policy profile.
- Version.
- Source and approval evidence.

An institution MAY operate under multiple jurisdictional requirements.

## 6. Multi-jurisdiction operations

OmniEd MUST support institutions that:

- Operate campuses in multiple countries.
- Enroll international learners.
- Exchange records with foreign institutions.
- Employ personnel across jurisdictions.
- Process information across geographical boundaries.

The architecture MUST distinguish:

1. Institutional jurisdiction.
2. Subject or learner jurisdiction where relevant.
3. Record ownership.
4. Data processing location.
5. Data storage location.
6. Data disclosure destination.
7. Applicable legal basis.
8. Responsible controller or accountable party.

These concepts MUST NOT be collapsed into a single country field.

Where applicable obligations conflict or cannot be established, the platform MUST require accountable review and use an approved safe operating behavior.

## 7. Jurisdiction-specific policy profiles

OmniEd SHOULD support versioned jurisdiction profiles.

Profiles MAY define:

- Age-related requirements.
- Guardian and parental authority constraints.
- Education reporting requirements.
- Record retention requirements.
- Privacy and data-protection obligations.
- Consent and authorization rules.
- Examination and qualification recognition.
- Accessibility obligations.
- Financial reporting requirements.
- Cross-border transfer restrictions.
- Safeguarding escalation obligations.

A jurisdiction profile MUST identify the authority responsible for approving it.

A profile MUST NOT silently modify UEP universal semantics.

## 8. Global localization architecture

Localization MUST be separated from canonical data storage.

The platform MUST support:

- Multiple languages.
- Multiple writing systems.
- Right-to-left interfaces.
- Localized terminology.
- Localized number formatting.
- Localized date and time presentation.
- Localized currency display.
- Local measurement conventions.
- Accessible language alternatives.

A translated label MUST NOT change the meaning of an underlying protocol field.

The canonical value remains authoritative; localization controls its presentation.

## 9. Language and translation

OmniEd MUST support language selection at permitted scopes.

These MAY include:

- Platform default language.
- Institutional default language.
- Course or program language.
- User preference.
- Content-specific language.
- Communication language.

Language selection MUST NOT alter the underlying identity or ownership of a record.

Translated educational content SHOULD retain:

- Original content identity.
- Original language.
- Translation language.
- Translation version.
- Translator or responsible source.
- Review status.
- Effective period.
- Source relationship.

Machine-generated translation MUST NOT automatically become an authoritative translation where institutional review is required.

## 10. Calendar, time and date handling

OmniEd MUST distinguish canonical time values from localized display.

Authoritative timestamps MUST use unambiguous representations with appropriate time-zone or offset information.

The system MUST support:

- Time-zone differences.
- Daylight-saving transitions.
- Local calendar presentation.
- Academic calendars.
- Religious or cultural calendars where institutionally required.
- Different academic-year boundaries.
- Different week-start conventions.

A displayed local date MUST NOT silently replace the underlying authoritative timestamp.

Ambiguous dates MUST NOT be accepted where they could change the meaning of an institutional decision.

Academic dates, examination periods and deadlines MUST identify the applicable institutional calendar and time-zone rules.

## 11. Currency, numbers and measurement

Monetary records MUST preserve:

- Exact amount.
- Currency identifier.
- Applicable precision.
- Transaction date.
- Exchange rate, where conversion occurs.
- Rate source.
- Converted amount, where required.
- Original transaction amount.

Binary floating-point arithmetic MUST NOT be used as the authoritative representation of financial values.

Localized currency display MUST NOT modify the underlying amount.

Number formatting MUST support local decimal separators, grouping conventions and digit systems.

Measurement units MUST be explicitly identified.

Conversions MUST preserve the original measurement and the conversion basis where relevant.

## 12. Educational framework localization

OmniEd MUST support multiple educational frameworks.

Examples include:

- National curricula.
- State and regional curricula.
- International curricula.
- University credit systems.
- Vocational and technical qualifications.
- Competency-based education.
- Professional education.
- Community education.
- Independent and lifelong learning.

The platform MUST NOT assume that age automatically determines grade, class or educational level.

Educational framework mappings MUST preserve:

- Issuing authority.
- Framework identifier.
- Framework version.
- Level.
- Subject or competency.
- Applicable period.
- Recognition status.
- Mapping source.
- Approval evidence.

A mapping between two qualifications MUST NOT automatically establish equivalence.

## 13. Accessibility and cultural adaptation

Localization MUST include accessibility.

OmniEd MUST support:

- Screen readers.
- Keyboard navigation.
- Appropriate contrast.
- Captions.
- Transcripts.
- Alternative text.
- Assistive technologies.
- Responsive layouts.
- Right-to-left presentation.
- Accessible forms and validation.
- Configurable text presentation.
- Appropriate educational accommodations.

Cultural adaptation MUST NOT introduce discriminatory or unsafe treatment.

Institutions MAY customize terminology and presentation while preserving the underlying meaning and accessibility requirements.

## 14. Configuration precedence and conflict resolution

Configuration conflicts MUST be resolved using explicit authority and scope rules.

A lower-level configuration MUST NOT override a higher-level mandatory requirement.

A more restrictive local rule MAY be applied where legally and institutionally authorized.

The platform MUST NOT assume that the most recently modified setting automatically has the highest authority.

Where two applicable legal requirements conflict, OmniEd MUST NOT invent a legal hierarchy.

The conflict MUST be escalated to the accountable institutional or legal authority.

An unresolved conflict MUST result in a declared safe behavior for the affected operation.

## 15. Configuration lifecycle

Configuration MUST support:

1. Draft.
2. Review.
3. Approval.
4. Scheduled activation.
5. Active.
6. Superseded.
7. Expired.
8. Revoked.

A configuration change MUST identify its approving authority and effective period.

Emergency changes MUST preserve justification, authorization and subsequent review evidence.

## 16. Configuration distribution and offline behavior

Configuration distribution MUST support connected and disconnected environments.

Offline-capable components MUST retain:

- Configuration identity.
- Configuration version.
- Issuer.
- Approval evidence.
- Integrity evidence.
- Effective period.
- Expiration.
- Applicable scope.
- Last successful synchronization evidence.

Expired or unverifiable configuration MUST trigger its declared safe behavior.

A disconnected device MUST NOT treat old configuration as permanently valid.

Sensitive operations MUST follow their applicable offline authorization profile.

Configuration updates MUST be integrity-protected and MUST NOT be activated partially or from an untrusted source.

## 17. Privacy and data protection

Jurisdiction configuration MUST integrate with UEP privacy requirements.

OmniEd MUST support jurisdiction-aware:

- Data classification.
- Processing purpose.
- Retention schedules.
- Deletion obligations.
- Data subject rights.
- Legal holds.
- Cross-border disclosures.
- Processor requirements.
- Security controls.

The platform MUST NOT assume that storage location alone determines legal responsibility.

The responsible institution and applicable legal authority MUST remain explicit.

## 18. Security and governance

Configuration management MUST apply:

- Least privilege.
- Authorized approval.
- Version control.
- Change evidence.
- Integrity verification.
- Separation of duties where required.
- Review of high-impact changes.
- Rollback protection.
- Independent auditability.

Changes affecting safeguarding, identity, authorization, privacy, financial controls or institutional ownership MUST receive the applicable specialized review.

No ordinary administrator MUST be able to weaken constitutional safeguards through configuration.

## 19. Interoperability

Configuration profiles MUST be portable through documented and versioned contracts.

An exported profile MUST preserve:

- Identifier.
- Version.
- Scope.
- Authority.
- Effective period.
- Dependencies.
- Applicable policy semantics.
- Integrity evidence.

An importing system MUST validate the profile before activation.

Importing a profile MUST NOT automatically transfer institutional authority or record ownership.

## 20. Verification and conformance

Implementations MUST verify:

1. A user changing browser language does not change legal jurisdiction.
2. Device location does not silently determine institutional jurisdiction.
3. A tenant cannot weaken institutional authority boundaries.
4. A local configuration cannot weaken mandatory safeguarding.
5. An expired configuration cannot authorize sensitive operations.
6. An unauthorized configuration update is rejected.
7. A superseded configuration remains historically identifiable.
8. Localized dates do not corrupt canonical timestamps.
9. Currency conversions preserve original transaction values.
10. A qualification mapping does not automatically establish recognition.
11. Right-to-left localization preserves functional and accessible layouts.
12. An offline device cannot indefinitely rely on stale policy.
13. Conflicting jurisdictional obligations trigger accountable review.
14. Imported configuration cannot silently change record ownership.
15. A configuration rollback cannot silently remove security restrictions.

## 21. Dependencies and related architecture

This specification depends on:

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Conformance and Verification Specification.
- UEP-ADR-002.
- UEP-ADR-005.
- UEP-ADR-007.
- UEP-ADR-009.
- UEP-ADR-013.
- UEP-ADR-015.

It also integrates with OmniEd:

- Institutional Governance Architecture.
- People and Enrollment Architecture.
- Financial Architecture.
- Learning and Curriculum Architecture.
- Assessment and Qualifications Architecture.
- Accessibility Architecture.
- Data Governance Architecture.

## 22. Open governance questions

1. Which jurisdiction profiles will OmniEd support initially?
2. Who is authorized to publish and maintain jurisdiction profiles?
3. How will legal-source changes be monitored and validated?
4. Which educational framework mappings will be provided initially?
5. What translation review levels are required for authoritative educational content?
6. What configuration freshness limits apply to each operational risk category?
7. Which configuration changes require dual approval?
8. How should unresolved multi-jurisdiction conflicts be escalated?
9. Which localization capabilities are mandatory for every conformant OmniEd deployment?
10. How will third-party profile publishers be verified?

## 23. Approval and change control

This document is proposed for architecture review.

Approval requires:

- UEP compatibility review.
- Security and privacy review.
- Institutional governance review.
- Accessibility review.
- Cross-document consistency verification.
- Conformance test coverage.
- Formal governance approval.

No approval is implied by this draft.

## 24. Final architectural rule

**OmniEd MUST adapt to the world's educational, legal, linguistic and cultural diversity without changing universal protocol semantics, weakening constitutional safeguards or confusing localized presentation with authoritative institutional truth.**