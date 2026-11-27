# OmniEd Search and Discovery Architecture

**Document ID:** OMNIED-ARCH-SEARCH-001
**Document title:** OmniEd Search and Discovery Architecture
**Version:** 0.1.0
**Document status:** Proposed for architecture review
**Decision status:** Proposed architecture; not formally approved
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided
**Owner:** OmniEd platform architecture
**Approver:** OmniEd architecture governance authority; not yet assigned
**Authority scope:** OmniEd application and platform architecture, subject to the Universal Education Protocol (UEP)

---

## 1. Purpose

This document defines the architecture for search and discovery across OmniEd.

OmniEd must allow authorized users to locate relevant information across complex educational environments without compromising institutional ownership, privacy, authorization, data integrity, or safeguarding.

Search may operate across people, institutions, courses, lessons, learning resources, academic records, workflows, communications, financial records, safeguarding records, and other approved domains.

However, search must never become an alternative authorization system or an independent source of institutional truth.

The architecture establishes requirements for:

- Search authorization and access control.
- Tenant and institutional isolation.
- Search indexes and derived data.
- Structured and unstructured search.
- Autocomplete, suggestions, filters, and facets.
- Multilingual and international search.
- Search indexing and synchronization.
- Deletion, correction, and retention propagation.
- Semantic search and AI-assisted retrieval.
- Offline search.
- Search privacy and observability.
- External search providers.
- Reliability and conformance verification.

## 2. Architectural position

Search is a discovery capability operating over information governed by UEP and OmniEd domain authorities.

The authoritative domain remains responsible for the meaning, ownership, authorization, lifecycle, and integrity of its records.

A search index is a derived representation of information. It does not acquire ownership or authority merely because it stores searchable copies.

The architecture therefore establishes the following rules:

1. Search MUST NOT grant access to a record.
2. Search MUST NOT bypass the authorization requirements of the authoritative domain.
3. Search MUST enforce access restrictions when producing results and when retrieving the underlying record.
4. Search MUST respect tenant, institution, record-owner, purpose, and subject boundaries.
5. Search indexes MUST be treated as non-authoritative derived data.
6. Search results MUST NOT be represented as verified institutional truth without authoritative retrieval and validation.
7. Search MUST respect privacy classification, retention, deletion, and applicable data rights.
8. Search MUST preserve UEP and OmniEd constitutional requirements.
9. Search relevance MUST never override authorization.
10. AI-assisted retrieval MUST operate under the same or stricter authorization requirements as conventional search.

## 3. Scope

### 3.1 Included capabilities

This architecture covers:

- Search across authorized institutional records.
- Search within a specific institution or domain.
- Cross-institution search where explicitly authorized.
- Structured filters and queries.
- Full-text search.
- Autocomplete and suggestions.
- Faceted navigation and result counts.
- Multilingual search and normalization.
- Semantic and vector-based retrieval.
- Search indexing and reindexing.
- Offline search capabilities.
- Search analytics and operational monitoring.
- AI-assisted retrieval and retrieval-augmented generation.

### 3.2 Excluded capabilities

This document does not independently define:

- Institutional record ownership.
- Canonical identity resolution.
- Authorization policy semantics.
- Academic record authority.
- Financial ledger authority.
- Safeguarding decisions.
- Data retention schedules.
- AI model governance in its entirety.

Those responsibilities remain with their respective UEP and OmniEd architecture documents.

Search must consume their contracts rather than redefine them.

## 4. Foundational principles

### 4.1 Authorization before discovery

The system MUST establish the requesting actor's authorized search scope before returning protected information.

A search request is itself an access-controlled operation.

### 4.2 Search indexes are projections

Search indexes MUST be considered derived projections of authoritative records.

An index may contain stale, incomplete, delayed, or temporarily unavailable information.

It MUST NOT independently establish:

- Record ownership.
- Institutional membership.
- Academic status.
- Financial settlement.
- Safeguarding authorization.
- Identity verification.
- Official institutional decisions.

### 4.3 Institutional boundaries remain intact

A shared tenant, deployment, database, search cluster, or index does not establish shared institutional authority.

Cross-institution search requires explicit authorization for the particular records and purposes involved.

### 4.4 Minimize indexed information

Only information necessary for an approved search capability SHOULD be indexed.

Sensitive information MUST NOT be indexed merely because the search technology supports it.

### 4.5 Search failure must not weaken security

If the system cannot establish authorization, tenant scope, or required freshness, it MUST NOT return protected results based on assumptions.

### 4.6 Discovery is not disclosure authority

Finding a record identifier or learning that a record exists does not authorize disclosure of its contents.

## 5. Search authority and authorization

### 5.1 Requesting actor

Every protected search request MUST be associated with an authenticated actor or authorized service principal.

The authorization context MUST include the applicable information required by UEP, including:

- Actor or service principal identity.
- Credential and session validity.
- Effective memberships.
- Tenant and institutional context.
- Applicable roles and relationships.
- Attribute-based restrictions.
- Purpose of access where required.
- Delegation evidence where applicable.
- Policy version and decision freshness.
- Device and offline context where applicable.

### 5.2 Server-derived scope

Tenant and institutional search scope MUST be derived and validated by trusted server-side authorization logic.

A client-supplied tenant ID, institution ID, learner ID, or search filter MUST NOT be accepted as proof of authority.

Client-provided identifiers may express what the user wants to search. They do not establish what the user is permitted to see.

### 5.3 Record-level authorization

Search authorization MUST account for the access rules applicable to individual records.

A user permitted to search an institution's general directory MUST NOT automatically gain access to:

- Counselling records.
- Safeguarding case files.
- Medical information.
- Private family communications.
- Restricted academic records.
- Financial records.
- Personnel files.

### 5.4 Field-level authorization

Where a user can access a record but not every field, search MUST enforce the applicable field-level restrictions.

Restricted fields MUST NOT leak through:

- Result snippets.
- Highlighted text.
- Autocomplete.
- Facets.
- Search suggestions.
- Result counts.
- Ranking signals.
- Exported search results.

### 5.5 Authorization at retrieval time

Authorization MUST be checked again when a user opens a search result and retrieves the authoritative record.

A previously authorized search result MUST NOT serve as a permanent access grant.

Membership revocation, delegation expiry, policy changes, and record restrictions MUST take effect according to the relevant UEP authorization and freshness requirements.

### 5.6 Indeterminate authorization

If authorization cannot be established, the search operation MUST fail closed for protected information.

An indeterminate decision MUST NOT be converted into an allow decision.

## 6. Tenant and institutional isolation

### 6.1 Isolation requirements

Search infrastructure MUST preserve the separation of:

- Tenants.
- Institutions.
- Record-owning institutions.
- Subjects.
- Authorized organizational units.
- Restricted data categories.
- Processing jurisdictions where applicable.

The implementation MAY use physically separate indexes, logical partitions, scoped collections, or another approved isolation mechanism.

The chosen technology MUST demonstrate equivalent isolation under adversarial testing.

### 6.2 No implicit cross-institution discovery

A user who belongs to Institution A MUST NOT discover Institution B's protected records merely because both institutions use OmniEd.

This restriction applies even when:

- Both institutions share a tenant.
- Both institutions use the same search cluster.
- Both institutions use the same account provider.
- Both institutions belong to a network or education group.
- Both institutions share an infrastructure operator.

### 6.3 Cross-institution search

Cross-institution search MUST require an explicit authorization decision for the requested scope and purpose.

The system MUST preserve the identity of the record-owning institution.

A search result from another institution MUST NOT imply ownership transfer, membership, or decision-making authority.

### 6.4 Cache isolation

Search caches MUST be scoped to the effective authorization context.

Cache keys and cache invalidation MUST account for applicable identity, tenant, institutional scope, policy version, and other material access restrictions.

A cached result authorized for one actor MUST NOT be returned to another actor without a new authorization decision.

## 7. Searchable information and classification

### 7.1 Domain-owned search records

Each OmniEd domain remains responsible for identifying which of its records may be indexed.

Domain owners MUST define:

- Searchable record types.
- Searchable fields.
- Restricted fields.
- Permitted search purposes.
- Indexing eligibility.
- Retention and deletion requirements.
- Authorization requirements.
- Update and invalidation behavior.

### 7.2 Classification-aware indexing

Search indexing MUST respect the applicable UEP privacy classification.

The system SHOULD apply the following default posture:

| Information category | Default search treatment |
|---|---|
| Public institutional information | Searchable under public access policy |
| General institutional information | Authorized institutional search |
| Personal information | Restricted, purpose-aware indexing |
| Sensitive personal information | Excluded unless specifically approved |
| Safeguarding and highly sensitive records | Excluded from general search |
| Credentials and authentication secrets | Never indexed |
| Cryptographic private keys and security secrets | Never indexed |
| Financial security data | Excluded unless explicitly required and approved |

These categories do not replace the authoritative UEP classification scheme.

### 7.3 Search metadata

Search metadata SHOULD be limited to what is necessary for retrieval and authorization.

Metadata may include:

- Record identifier.
- Record type.
- Record-owning institution identifier.
- Approved searchable text.
- Classification reference.
- Source version.
- Source update timestamp.
- Indexing timestamp.
- Language.
- Permitted discovery attributes.

Metadata MUST NOT be treated as proof of current access rights.

## 8. Search capabilities

### 8.1 Full-text search

Full-text search MAY support:

- Exact phrases.
- Partial matching.
- Token-based matching.
- Field-specific search.
- Approved synonyms.
- Language-specific analysis.
- Typographical tolerance.

The search engine MUST preserve the distinction between matching a record and being authorized to view it.

### 8.2 Structured search

Structured search MAY support filters such as:

- Institution.
- Campus.
- Academic year.
- Course.
- Programme.
- Record type.
- Status.
- Date range.
- Authorized organizational unit.

Every filter MUST be checked against the requesting actor's authority.

### 8.3 Faceted search

Facets and counts MUST be computed from the authorized result set.

The system MUST NOT reveal restricted information through aggregate counts, category names, or the apparent existence of records.

For example, a user who cannot access safeguarding cases MUST NOT receive a facet indicating how many restricted cases exist.

### 8.4 Autocomplete and suggestions

Autocomplete and search suggestions MUST use the same authorization boundaries as ordinary search.

The system MUST NOT reveal private people, institutions, records, or relationships through suggested terms.

### 8.5 Relevance and ranking

Search ranking MAY consider relevance, recency, language, and approved contextual signals.

Ranking MUST NOT:

- Override authorization.
- Expose restricted information.
- Infer permission from previous searches.
- Treat popularity as institutional authority.
- Promote AI-generated content as authoritative source material.

## 9. Multilingual and international search

Search MUST support OmniEd's multilingual and international architecture.

Where appropriate, implementations SHOULD support:

- Language-aware tokenization.
- Unicode normalization.
- Script-aware matching.
- Accent and diacritic normalization.
- Transliteration.
- Locale-specific analyzers.
- Approved synonym dictionaries.
- Multiple language variants.
- Right-to-left scripts.
- Localized result presentation.

Normalization MUST NOT destroy canonical source values.

A normalized search term MUST NOT silently replace an official person's name, qualification, institution name, or academic record value.

Search MUST NOT infer legal identity, jurisdiction, nationality, or institutional membership from language or transliteration.

## 10. Indexing and synchronization architecture

### 10.1 Authoritative source

The authoritative domain owns the source record and its lifecycle.

Search indexing MUST consume approved domain events, change feeds, or authorized read interfaces.

The search service MUST NOT directly modify authoritative domain records.

### 10.2 Indexing pipeline

The indexing pipeline SHOULD follow this sequence:

1. Receive an authorized source change or event.
2. Validate event identity and provenance.
3. Validate source ownership and domain.
4. Determine indexing eligibility.
5. Apply classification and minimization rules.
6. Transform approved fields into the search representation.
7. Apply idempotency and version checks.
8. Update or remove the derived index entry.
9. Record indexing outcome and operational evidence.

### 10.3 Idempotency

Indexing operations MUST be idempotent.

Duplicate delivery of the same source change MUST NOT create duplicate searchable records.

The same event identifier with conflicting content MUST be treated according to UEP integrity and event-conflict rules.

### 10.4 Versioning and stale data

Each indexed record SHOULD retain enough source-version information to detect stale projections.

The system MUST define how it handles:

- Out-of-order updates.
- Duplicate events.
- Missing events.
- Delayed indexing.
- Source deletion.
- Source correction.
- Reindexing.
- Failed transformation.
- Partial index availability.

An older update MUST NOT silently overwrite a newer authoritative version.

### 10.5 Reindexing

Reindexing MUST preserve source ownership, classification, and authorization boundaries.

A reindex operation MUST NOT temporarily expose records that would otherwise be restricted.

Reindexing MUST be observable and recoverable.

### 10.6 Index deletion

When an authoritative record is deleted, restricted, or made ineligible for indexing, the search projection MUST be invalidated according to the applicable policy.

Deletion and invalidation MUST propagate to:

- Primary search indexes.
- Replicated indexes.
- Vector and semantic indexes.
- Autocomplete dictionaries.
- Search caches.
- Search result caches.
- Derived suggestions.
- Offline search packages.
- Approved downstream search processors.

Where immediate propagation cannot be guaranteed, the architecture MUST define a bounded exposure window and an appropriate fail-safe mechanism.

## 11. Authorization changes and revocation

Search access MUST respond to changes in authorization.

Relevant changes include:

- Membership removal.
- Role changes.
- Delegation expiration.
- Delegation revocation.
- Institution transfer.
- Tenant suspension.
- Record restriction.
- Privacy classification changes.
- Policy updates.
- Device revocation.
- Credential compromise.

The system MUST NOT rely exclusively on periodic index rebuilding to enforce authorization revocation.

For sensitive information, query-time authorization or an equivalently strong current authorization mechanism is required.

## 12. Search results and authoritative retrieval

### 12.1 Result representation

Search results SHOULD provide enough information to help users identify relevant records without unnecessarily disclosing protected content.

A result MAY include:

- Record title.
- Record type.
- Authorized summary.
- Owning institution.
- Relevant date.
- Source version.
- Result relevance information.

### 12.2 Search results are not official records

Search result text is a discovery representation.

It MUST NOT be presented as the official record when the authoritative domain has not been consulted.

### 12.3 Retrieval

When a user opens a result, OmniEd MUST:

1. Resolve the authoritative record.
2. Re-evaluate access under current applicable policy.
3. Verify the record's current status.
4. Apply field-level restrictions.
5. Retrieve the permitted authoritative representation.
6. Record required audit evidence.

If the record no longer exists or the user is no longer authorized, the system MUST not disclose the stale indexed content.

## 13. Semantic search and vector retrieval

### 13.1 General requirements

Semantic search MAY be used to identify conceptually relevant records even when exact words do not match.

Semantic retrieval MUST preserve the same authorization and privacy boundaries as conventional search.

### 13.2 Embedding generation

Embeddings and vector representations MUST be treated as derived data.

They may contain information about the source text and MUST therefore be governed by appropriate classification, access, retention, and deletion requirements.

### 13.3 Retrieval authorization

Authorization MUST be enforced before protected content is supplied to an AI model or other retrieval consumer.

Post-generation filtering alone is insufficient.

The system MUST NOT retrieve unauthorized chunks and assume that removing them from the final answer resolves the disclosure risk.

### 13.4 Source provenance

Semantic results SHOULD preserve:

- Source record identity.
- Record-owning institution.
- Source version.
- Relevant source location or section.
- Retrieval timestamp.
- Authorization context.
- Model or embedding version where applicable.

### 13.5 AI-generated answers

AI-generated search summaries MUST be distinguishable from authoritative source records.

They MUST NOT independently establish:

- Academic results.
- Attendance status.
- Financial settlement.
- Safeguarding decisions.
- Identity verification.
- Institutional approval.
- Legal or disciplinary outcomes.

Generated answers SHOULD include traceable source references where applicable.

### 13.6 Untrusted retrieved content

Retrieved documents MUST be treated as untrusted content.

Search results MUST NOT be allowed to override system instructions, authorization policies, or approved tool permissions through embedded instructions or prompt injection.

AI model governance remains subject to UEP-ADR-017 and the applicable OmniEd AI architecture.

## 14. Offline search

### 14.1 Offline eligibility

Offline search MAY be supported for approved information categories and workflows.

Offline indexing MUST be explicitly scoped.

The existence of a local copy MUST NOT imply current authorization.

### 14.2 Local data protection

Offline search data MUST use approved secure storage and device protection.

Implementations MUST define:

- Permitted record categories.
- Permitted institutions and subjects.
- Data minimization.
- Local encryption.
- Device binding where required.
- Retention and expiry.
- Revocation behavior.
- Deletion behavior.
- Reconnection reconciliation.

### 14.3 Freshness and revocation

Offline search MUST respect the freshness and authorization constraints established by UEP-ADR-007.

If authorization freshness cannot be established, sensitive cached results MUST NOT be disclosed.

A device's possession of an offline index MUST NOT create new authority.

### 14.4 Synchronization

Offline index updates MUST preserve source versioning, provenance, deletion markers, and applicable authorization evidence.

Stale local search data MUST be reconciled before it is represented as current institutional information.

## 15. Privacy and search data protection

### 15.1 Search query privacy

Search queries can reveal personal circumstances, health concerns, family relationships, academic difficulties, safeguarding concerns, or other sensitive information.

Search queries MUST be treated as potentially personal data.

### 15.2 Logging

Search logging MUST be purpose-limited and minimized.

Logs SHOULD capture operational evidence such as:

- Search request identifier.
- Authorized actor reference.
- Approved scope.
- Query outcome.
- Result count where safe.
- Execution duration.
- Error category.
- Policy or index version where required.

Raw query text SHOULD NOT be retained by default where it is unnecessary.

Sensitive query terms MUST be redacted, protected, or excluded according to the applicable policy.

### 15.3 Search analytics

Search analytics MUST NOT become an unrestricted secondary use of institutional data.

Analytics MUST respect:

- Original collection purpose.
- Privacy classification.
- Institutional authority.
- Data minimization.
- Retention requirements.
- Applicable data rights.

### 15.4 Retention and deletion

Search indexes, embeddings, logs, caches, and analytics datasets MUST follow the relevant UEP retention and deletion requirements.

Append-only audit requirements MUST NOT be interpreted as permission to retain full personal search content indefinitely.

## 16. External search services and processors

An external search provider MAY be used only through an approved integration boundary.

Before sending information to an external provider, OmniEd MUST establish:

- Data categories being disclosed.
- Applicable institutional authority.
- Processing purpose.
- Provider identity.
- Processing location where relevant.
- Retention behavior.
- Security controls.
- Subprocessor obligations.
- Deletion and return requirements.
- Incident notification requirements.
- Whether provider training or secondary use is permitted.

Sending personal or sensitive learner information to a public search service MUST NOT be a default behavior.

External provider availability MUST NOT be a prerequisite for local institutional authority or safeguarding operations.

## 17. Accessibility and user experience

Search interfaces MUST conform to OmniEd's accessibility architecture.

Search MUST support, as applicable:

- Keyboard navigation.
- Screen readers.
- Accessible labels and status announcements.
- Visible focus indicators.
- Sufficient contrast.
- Clear filter state.
- Accessible result counts.
- Multilingual input.
- Right-to-left presentation.
- Low-bandwidth operation.
- Clear empty, loading, error, and restricted-result states.

The interface MUST distinguish:

- No matching records.
- No authorized records.
- Search service unavailable.
- Results temporarily incomplete.
- Access denied.
- Indexing delay.

The interface MUST NOT reveal restricted record existence while explaining an authorization failure.

## 18. Reliability and failure behavior

### 18.1 Search availability

Search availability SHOULD be governed by service-specific reliability objectives.

Search service failure MUST NOT compromise authoritative domain availability or integrity.

### 18.2 Degraded operation

OmniEd MAY offer explicitly identified degraded search behavior where the relevant data and authorization controls remain valid.

Degraded search MUST NOT silently present stale protected information as current.

### 18.3 Fail-safe behavior

The system MUST fail closed when it cannot establish required authorization or isolation.

For non-sensitive public or approved institutional information, a separately governed fallback MAY be used.

### 18.4 Operational monitoring

The search service SHOULD monitor:

- Indexing lag.
- Event processing failures.
- Reindexing status.
- Stale projection detection.
- Query latency.
- Authorization failures.
- Cross-tenant isolation violations.
- Cache invalidation failures.
- Deletion propagation.
- Vector index synchronization.
- Offline package freshness.
- External provider health.

## 19. Audit and observability

Security-relevant search operations MUST produce appropriate audit evidence under UEP event and audit requirements.

Audit evidence SHOULD distinguish:

- Search request received.
- Authorization decision.
- Search execution.
- Protected result disclosure.
- Authoritative record retrieval.
- Export or bulk discovery.
- Administrative index operation.
- Access denial.
- Security or isolation failure.

A search query event MUST NOT be confused with an authoritative domain event.

Search telemetry MUST NOT become an uncontrolled copy of the underlying personal information.

## 20. Administrative and privileged operations

Search administrators MAY manage indexes, analyzers, performance, availability, and operational configuration within approved scope.

Administrative privileges MUST NOT automatically grant access to institutional record contents.

Index maintenance MUST preserve tenant and institution isolation.

Bulk indexing, export, reindexing, and diagnostic access MUST be authorized, scoped, logged, and reviewable.

Infrastructure access MUST NOT bypass UEP authorization or institutional authority.

## 21. Interoperability and extensibility

Search capabilities MUST use stable, documented integration contracts.

Integrations MUST define:

- Source domain.
- Record identity.
- Ownership reference.
- Searchable fields.
- Classification.
- Authorization requirements.
- Index update semantics.
- Deletion semantics.
- Version compatibility.
- Error behavior.
- Conformance expectations.

Extensions MUST NOT gain unrestricted search access merely by being installed.

Third-party search extensions MUST use scoped permissions and approved interfaces.

Independent UEP implementations MUST remain possible without requiring OmniEd's proprietary search implementation.

## 22. Verification and conformance

Implementations MUST demonstrate the following behaviors.

### 22.1 Authorization tests

- A forged tenant identifier MUST NOT expand search scope.
- A user from Institution A MUST NOT discover unauthorized Institution B records.
- A parent relationship MUST NOT automatically grant access to every learner record.
- An institution administrator MUST NOT automatically access restricted safeguarding records.
- A revoked membership MUST prevent subsequent protected search access.
- An expired delegation MUST NOT authorize search.
- An indeterminate authorization decision MUST NOT return protected results.

### 22.2 Information leakage tests

- Unauthorized records MUST NOT appear in results.
- Restricted fields MUST NOT appear in snippets.
- Unauthorized record existence MUST NOT leak through facets or counts.
- Autocomplete MUST NOT disclose restricted people or records.
- Search suggestions MUST respect access restrictions.
- Cache collisions MUST NOT disclose another actor's results.
- Search analytics MUST NOT expose restricted query content.

### 22.3 Index integrity tests

- Duplicate indexing events MUST NOT create duplicate records.
- Conflicting event identities MUST be detected.
- Older source versions MUST NOT overwrite newer projections.
- Deleted records MUST be removed from applicable indexes.
- Deletion MUST propagate to vector indexes and caches.
- Reindexing MUST preserve authorization boundaries.
- Index outages MUST NOT modify authoritative source records.

### 22.4 AI and semantic search tests

- Unauthorized source chunks MUST NOT reach an AI model.
- Semantic retrieval MUST enforce institutional scope.
- Prompt injection in retrieved documents MUST NOT override policy.
- Generated summaries MUST remain distinguishable from authoritative records.
- Source references MUST identify the correct authoritative version.
- AI-generated answers MUST NOT become official academic or safeguarding decisions.

### 22.5 Offline tests

- Expired offline authorization MUST prevent sensitive search disclosure.
- Revoked devices MUST lose applicable offline search authority.
- Deleted records MUST not reappear through stale offline indexes.
- Reconnection MUST reconcile source versions and deletion evidence.
- Device possession MUST NOT independently establish human authorization.

### 22.6 External provider tests

- Unapproved external disclosure MUST be blocked.
- Provider retention restrictions MUST be enforced.
- Provider outage MUST not weaken local authorization.
- External processing MUST not create unapproved secondary use.

## 23. Dependencies

This architecture depends on:

**UEP architecture**
- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Threat Model and Security Risk Register.
- UEP Conformance and Verification Specification.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006 — Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-010 — Cross-Institution Data Exchange Authority.
- UEP-ADR-013 — Integration Contract Versioning, Compatibility and Conformance.
- UEP-ADR-016 — Data Portability and Export Format.
- UEP-ADR-017 — AI Model Governance and Evaluation Profile.

**OmniEd architecture**
- OmniEd Data Architecture and Information Governance.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Multilingual and International Education Architecture.
- OmniEd AI Architecture and Governance.
- Relevant domain-specific data and authorization contracts.

## 24. Alternatives considered

### 24.1 Search as an independent authorization layer

Rejected.

Search must consume the authoritative authorization model. Creating a separate search permission system would introduce inconsistent access decisions and potential disclosure paths.

### 24.2 One unrestricted global search index

Rejected.

A shared physical index may be considered where strong isolation is demonstrated, but unrestricted global discovery is incompatible with institutional ownership and privacy boundaries.

### 24.3 Rely exclusively on index-time authorization

Rejected.

Permissions change. Index-time filtering alone cannot reliably account for revocation, changing relationships, delegation expiry, or current policy.

### 24.4 Send all search requests to external providers

Rejected as a default architecture.

External processing introduces additional privacy, jurisdiction, retention, availability, and institutional control risks.

### 24.5 Treat semantic retrieval as inherently safe

Rejected.

Embeddings and retrieved content can disclose protected information. Semantic retrieval requires the same authorization discipline as conventional search.

## 25. Consequences

### Positive consequences

- Search remains aligned with institutional authority.
- Cross-tenant and cross-institution disclosure risks are reduced.
- Search indexes cannot silently become authoritative records.
- Revocation and deletion requirements apply to derived search data.
- AI-assisted retrieval follows established privacy and authorization rules.
- Multilingual and offline discovery can be supported safely.
- Independent implementations can provide compatible search integrations.

### Costs and trade-offs

- Query-time authorization can increase latency.
- Fine-grained access controls increase implementation complexity.
- Derived index deletion and synchronization require operational investment.
- Sensitive information may be less discoverable by design.
- External semantic search may require additional privacy and security review.
- Offline search requires strict scope and freshness controls.

These costs are accepted in favor of protecting institutional information and maintaining trust.

## 26. Open questions requiring governance

1. Which search capabilities are mandatory in the minimum OmniEd deployment profile?
2. Which information classifications may be indexed by default?
3. What maximum indexing delay is acceptable for each domain and risk class?
4. Which domains may authorize cross-institution search?
5. What evidence is required to demonstrate search-index isolation?
6. Which semantic search and embedding technologies may be approved?
7. What retention limits apply to search queries and analytics?
8. Which offline search profiles are permitted for sensitive information?
9. What deletion propagation deadlines apply to indexes, caches, embeddings, and processors?
10. What external search provider assurance is required?
11. Which search conformance tests must be mandatory for independent vendors?
12. What requirements apply to bulk search, administrative diagnostics, and privileged index access?

No open question authorizes weakening UEP constitutional or safeguarding requirements.

## 27. Approval and change control

This document is proposed for architecture review.

It MUST NOT be represented as formally approved until the designated governance authority records:

- Approval decision.
- Approving authority.
- Approval date.
- Approved version.
- Conditions or exceptions.
- Related UEP dependencies.
- Required conformance changes.

Changes affecting authorization, ownership, privacy, safeguarding, interoperability, or constitutional requirements MUST receive the appropriate UEP and OmniEd governance review.

## 28. Final architectural rule

**OmniEd search exists to help an authorized person discover information they are permitted to access. Search does not create authority, grant access, transfer institutional ownership, establish official truth, or bypass the privacy and security requirements of the authoritative domain.**