# OmniEd Multilingual and International Education Architecture

**Document ID:** OMNIED-MULTILINGUAL-AND-INTERNATIONAL-EDUCATION-ARCHITECTURE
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

This document defines the architecture required for OmniEd to operate across international educational environments.

OmniEd MUST support institutions, learners, educators and educational authorities operating across different:

- Countries and territories.
- Languages and writing systems.
- Cultural environments.
- Educational philosophies.
- National and regional curricula.
- Academic calendars.
- Qualification systems.
- Examination systems.
- Assessment frameworks.
- Accreditation arrangements.
- Education delivery models.

The architecture MUST provide a common technological foundation without imposing one country's educational structure, language or qualification system on the entire platform.

## 2. Architectural objectives

OmniEd MUST:

1. Support multilingual institutional operation.
2. Preserve original educational content and its language.
3. Support reviewed translations and localized content.
4. Represent multiple educational frameworks.
5. Support different school structures and academic calendars.
6. Represent international qualifications without inventing equivalency.
7. Support learner mobility between educational systems.
8. Preserve original academic evidence and institutional authority.
9. Support international data exchange.
10. Support culturally appropriate educational experiences.
11. Integrate with jurisdiction and localization profiles.
12. Preserve accessibility across all supported languages and educational environments.

## 3. Foundational principles

### 3.1 One platform, multiple educational systems

OmniEd MUST NOT assume that one national educational structure is universally applicable.

Institutions MUST be able to define their educational frameworks within governed configuration boundaries.

### 3.2 Canonical meaning must survive localization

Translations, formatting and terminology changes MUST NOT silently modify the meaning of authoritative educational records.

### 3.3 Original evidence must be preserved

The original issuing institution, source, framework, version and provenance MUST remain identifiable.

### 3.4 Portability does not imply equivalency

A portable educational record is not automatically recognized as equivalent to a qualification in another country.

Recognition MUST remain an explicit decision by an authorized institution or authority.

### 3.5 Language does not establish identity or authority

A user's preferred language MUST NOT independently establish citizenship, jurisdiction, institutional membership, identity or legal authority.

## 4. International educational operating model

OmniEd MUST support different educational environments, including:

- Early childhood education.
- Primary education.
- Secondary education.
- Higher education.
- Vocational and technical education.
- Professional education.
- Adult education.
- Community education.
- Distance learning.
- Lifelong learning.
- Non-formal education.

Institutions MUST be able to define their own programs, levels, subjects, academic periods and progression rules.

The platform MUST NOT impose a universal grade structure or age-to-grade mapping.

## 5. Language architecture

OmniEd MUST distinguish:

- User interface language.
- Institutional operating language.
- Course language.
- Instructional content language.
- Assessment language.
- Communication language.
- Official record language.
- Source document language.
- Translation language.

These values MUST be independently representable.

A learner may use one interface language while studying content in another language.

An institution may issue an official record in one language and provide a reviewed translation in another.

The platform MUST preserve the relationship between original and translated content.

## 6. Language identity and representation

Language identifiers SHOULD use recognized language-tagging conventions, such as BCP 47, with explicit versioning and normalization rules.

The platform MUST support:

- Language identifiers.
- Script identifiers.
- Regional variants.
- Writing direction.
- Locale preferences.
- Language fallback rules.
- Translation status.
- Language-specific typography.

The platform MUST NOT assume that a language has only one written form or that a country uses only one language.

## 7. Translation lifecycle

Translated content MUST have a governed lifecycle.

A translation record SHOULD identify:

- Original content identifier.
- Original version.
- Source language.
- Target language.
- Translation identifier.
- Translation version.
- Translator or translation provider.
- Reviewer.
- Review status.
- Approval authority.
- Effective period.
- Supersession relationship.

Possible translation states include:

- Not translated.
- Translation requested.
- In progress.
- Submitted for review.
- Reviewed.
- Approved.
- Published.
- Superseded.
- Rejected.
- Withdrawn.

Machine-generated translation MUST NOT automatically become an authoritative translation where human review is required.

An update to original content MUST trigger an appropriate translation review or stale-translation warning.

## 8. Translation integrity and educational meaning

OmniEd MUST preserve educational meaning across translated materials.

The platform SHOULD support review of:

- Technical terminology.
- Subject-specific vocabulary.
- Examination instructions.
- Learning objectives.
- Qualification terminology.
- Legal and institutional terminology.
- Safeguarding communications.
- Financial information.
- Consent and authorization language.

Where a translation cannot preserve a specific technical or legal meaning, the original term and an explanatory note SHOULD remain available.

A translation MUST NOT silently alter assessment criteria, academic outcomes or institutional decisions.

## 9. Cultural and regional adaptation

OmniEd MAY support culturally appropriate:

- Examples.
- Illustrations.
- Educational scenarios.
- Terminology.
- Communication conventions.
- Calendar presentation.
- Content recommendations.
- Learning resources.

Cultural adaptation MUST NOT introduce discrimination, stereotyping or exclusion.

The platform MUST distinguish cultural preferences from legal obligations and institutional policies.

A regional content adaptation MUST preserve its source and version.

## 10. Educational framework architecture

OmniEd MUST support configurable educational frameworks.

A framework SHOULD identify:

- Framework identifier.
- Issuing authority.
- Country or jurisdiction, where applicable.
- Version.
- Effective period.
- Educational levels.
- Learning areas.
- Subject classifications.
- Competency definitions.
- Credit rules.
- Progression rules.
- Assessment conventions.
- Qualification relationships.
- Recognition authority.

Frameworks MUST be versioned.

An updated curriculum MUST NOT silently change the historical meaning of previously issued results.

## 11. Framework mapping and interoperability

OmniEd SHOULD support explicit mappings between educational frameworks.

Mappings MAY describe:

- Similar learning areas.
- Comparable educational levels.
- Subject relationships.
- Credit relationships.
- Competency correspondence.
- Qualification recognition pathways.
- Progression requirements.

Every mapping MUST identify:

- Source framework and version.
- Destination framework and version.
- Mapping authority.
- Mapping method.
- Evidence.
- Effective period.
- Confidence or limitation information where applicable.
- Approval status.

A mapping MUST NOT automatically establish legal, professional or academic equivalency.

An authorized institution or recognition authority MUST make the applicable recognition decision.

## 12. International learner mobility

OmniEd MUST support learners moving between institutions and educational systems.

Mobility workflows SHOULD support:

- Prior educational history.
- Previous institution.
- Previous framework.
- Subjects and courses completed.
- Academic results.
- Credits earned.
- Qualifications issued.
- Learning evidence.
- Translation records.
- Recognition decisions.
- Outstanding verification requirements.

A receiving institution MUST be able to distinguish verified records from unverified submissions.

Imported records MUST NOT automatically become authoritative results of the receiving institution.

The receiving institution MUST explicitly accept, recognize or reject imported evidence according to its own policy.

## 13. Academic calendars and educational periods

OmniEd MUST support multiple academic calendars.

An academic calendar SHOULD define:

- Calendar identifier.
- Institution.
- Applicable campus or program.
- Academic year.
- Terms or semesters.
- Teaching periods.
- Examination periods.
- Holidays.
- Registration deadlines.
- Effective dates.
- Applicable time zone.

Different programs within one institution MAY use different calendars.

The system MUST NOT assume that every academic year begins in January or September.

Historical calendar versions MUST remain available for interpreting prior academic records.

## 14. International assessment and qualification representation

Assessment and qualification records MUST preserve their issuing framework.

An international result SHOULD identify:

- Issuing institution or authority.
- Framework.
- Framework version.
- Assessment instrument.
- Subject or competency.
- Original score.
- Maximum score or applicable scale.
- Grade or outcome.
- Issue date.
- Verification status.
- Approval evidence.
- Translation status, where applicable.

The system MUST preserve the original result even when an institution creates a local interpretation or mapping.

Local interpretation MUST be represented as a separate decision with its own authority and provenance.

## 15. Names, identity and international representation

OmniEd MUST support international naming conventions.

The identity architecture SHOULD accommodate:

- Multiple given names.
- Family names.
- Patronymic structures.
- Mononyms.
- Multiple scripts.
- Preferred names.
- Legal names.
- Historical names.
- Name changes.
- Different ordering conventions.
- Diacritics and non-Latin characters.

The system MUST NOT assume that every person has a first name and last name.

Name transliteration MUST NOT replace the original written representation.

A translated or transliterated name MUST NOT independently establish identity.

Identity matching and verification MUST follow UEP identity requirements.

## 16. Time, currency and measurement integration

International educational operations MUST integrate with the global configuration architecture.

OmniEd MUST support:

- Local time zones.
- Academic calendar conventions.
- Daylight-saving transitions.
- Localized dates.
- Multiple currencies.
- Explicit measurement units.
- Localized number presentation.

Canonical values MUST remain independent of localized presentation.

Financial and academic records MUST preserve their original values and relevant framework or currency context.

## 17. Accessibility and multilingual learning

Multilingual operation MUST preserve accessibility.

OmniEd SHOULD support:

- Screen readers across supported languages.
- Right-to-left interfaces.
- Accessible translated documents.
- Captions and transcripts.
- Language-specific text direction.
- Appropriate fonts and scripts.
- Accessible mathematical and scientific notation.
- Alternative text localization.
- Multilingual learning resources.

Translation MUST NOT remove accessibility information.

Content with incomplete accessibility or translation support SHOULD identify those limitations.

## 18. International content and resource licensing

Educational resources MAY be subject to different copyright, licensing and distribution rules.

OmniEd MUST preserve relevant:

- Content owner.
- Author.
- Publisher.
- License.
- Jurisdictional restrictions.
- Permitted use.
- Translation permissions.
- Adaptation permissions.
- Expiration.
- Attribution requirements.

Translation or localization MUST NOT automatically imply permission to redistribute or adapt copyrighted content.

Content publication MUST follow applicable licensing and institutional authorization.

## 19. Privacy and cross-border data exchange

International educational operations MUST integrate with UEP privacy and cross-institution exchange requirements.

OmniEd MUST distinguish:

- Record ownership.
- Data processing location.
- Data storage location.
- Data disclosure destination.
- Receiving institution.
- Applicable legal basis.
- Retention obligations.
- Data subject rights.

An international transfer MUST NOT automatically transfer institutional ownership.

A receiving institution MUST NOT automatically gain unrestricted access to the source institution's records.

## 20. International notifications and communications

OmniEd MUST support localized communications.

Notifications SHOULD support:

- Preferred language.
- Institutional language.
- Translation status.
- Original message identity.
- Delivery status.
- Acknowledgement status.
- Escalation status.

Critical safeguarding and emergency communications MUST preserve their required urgency and meaning.

A translated notification MUST NOT be treated as delivered or acknowledged merely because a translation was generated.

## 21. AI and machine translation

AI systems MAY assist with:

- Translation.
- Language learning.
- Educational explanations.
- Terminology suggestions.
- Content adaptation.
- Accessibility support.

AI-generated content MUST be distinguishable from approved institutional content.

AI MUST NOT independently:

- Issue authoritative qualifications.
- Establish qualification equivalency.
- Change official academic results.
- Approve institutional translations requiring human approval.
- Determine legal jurisdiction.
- Establish identity.
- Make unauthorized institutional decisions.

AI-generated translations MUST preserve provenance and review status.

High-impact educational and institutional decisions MUST remain subject to the applicable human accountability and UEP authorization requirements.

## 22. Offline and low-bandwidth international operation

OmniEd MUST support international institutions operating under different network conditions.

Offline-capable learning experiences SHOULD support:

- Downloadable learning packages.
- Localized interface resources.
- Language-specific content.
- Offline learning progress.
- Deferred submissions.
- Local accessibility settings.
- Synchronization and reconciliation.

Offline educational activity MUST NOT automatically become an authoritative academic result.

The platform MUST clearly distinguish locally recorded evidence from institutionally accepted evidence.

## 23. Interoperability and external educational systems

OmniEd SHOULD support integrations with:

- National education systems.
- Examination boards.
- Accreditation bodies.
- Qualification registries.
- Universities.
- Learning platforms.
- International education networks.
- Credential verification systems.

Integrations MUST use explicit contracts, versioning, provenance and authorization.

An external integration MUST NOT silently redefine OmniEd's canonical educational records.

Imported information MUST undergo validation before becoming authoritative.

## 24. Verification and conformance

Implementations MUST verify:

1. A learner can use a preferred interface language independently of course language.
2. Original content remains available after translation.
3. Updated source content identifies stale translations.
4. A translation cannot silently change an approved examination result.
5. Different educational frameworks can coexist in one tenant.
6. Academic calendars can differ across institutions.
7. A learner's international name is not forced into a first-name/last-name structure.
8. Transliteration does not replace original identity evidence.
9. Qualification mapping does not automatically establish recognition.
10. Imported academic records retain their issuing authority.
11. A receiving institution cannot silently rewrite source results.
12. International data exchange preserves ownership and authorization boundaries.
13. Localized dates preserve canonical timestamps.
14. Machine translation cannot silently become approved authoritative content.
15. AI cannot independently issue an institutional qualification.
16. Accessibility information survives translation and content adaptation.
17. Copyright restrictions remain enforceable after localization.
18. Offline submissions remain distinguishable from accepted academic records.
19. Critical safeguarding communications preserve meaning across languages.
20. Framework changes do not rewrite historical academic outcomes.

## 25. Dependencies and related architecture

This document depends on:

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Conformance and Verification Specification.
- UEP-ADR-002.
- UEP-ADR-005.
- UEP-ADR-006.
- UEP-ADR-009.
- UEP-ADR-010.
- UEP-ADR-013.
- UEP-ADR-016.
- UEP-ADR-017.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Learning, Curriculum and Instructional Delivery Architecture.
- OmniEd Assessment, Academic Records and Qualifications Architecture.
- OmniEd People, Admissions, Enrollment and Attendance Architecture.

## 26. Open governance questions

1. Which international language families must be supported in the initial release?
2. Which educational frameworks should receive initial reference mappings?
3. Who approves official qualification recognition mappings?
4. What verification evidence is required for imported international academic records?
5. Which translation categories require human review?
6. Which external qualification registries will be supported?
7. How will framework updates and historical versions be maintained?
8. What is the minimum international content licensing metadata?
9. Which languages must be supported for critical safeguarding communications?
10. How will international interoperability profiles be governed?

## 27. Approval and change control

This document is proposed for architecture review.

Approval requires:

- UEP compatibility review.
- International education domain review.
- Privacy and security review.
- Accessibility review.
- Academic framework review.
- Cross-document consistency verification.
- Conformance test coverage.
- Formal governance approval.

No approval is implied by this draft.

## 28. Final architectural rule

**OmniEd MUST support education across languages, cultures, jurisdictions and educational systems while preserving the original meaning, authority, provenance and integrity of every educational record. International portability MUST NOT be confused with automatic recognition, equivalency or institutional authority.**