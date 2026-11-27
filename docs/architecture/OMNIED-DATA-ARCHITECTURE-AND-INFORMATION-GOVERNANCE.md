# OmniEd Data Architecture and Information Governance

**Document ID:** OMNIED-ARCH-DATA-001
**Document title:** OmniEd Data Architecture and Information Governance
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

This document establishes the platform-wide data architecture and information governance requirements for OmniEd.

OmniEd serves educational institutions with different structures, jurisdictions, operating models, educational frameworks, and information-management obligations.

The platform must support these differences without creating fragmented, contradictory, duplicated, or uncontrolled institutional records.

The architecture establishes how OmniEd:

- Defines authoritative data.
- Assigns data ownership and accountability.
- Separates institutional authority from technical custody.
- Organizes domain-owned information.
- Models relationships across domains.
- Maintains data integrity and provenance.
- Controls data creation, modification, correction, and deletion.
- Manages data quality.
- Maintains data lineage.
- Handles duplicated and conflicting information.
- Supports data portability and interoperability.
- Governs derived, analytical, and AI-generated data.
- Preserves institutional history.
- Supports privacy, retention, and data rights.
- Maintains data consistency across online and offline environments.

This document applies across OmniEd's domains and shared platform capabilities.

## 2. Architectural position

OmniEd MUST use a domain-oriented, authority-aware data architecture.

Each authoritative record MUST have a clearly defined owner and responsible domain.

A domain may expose information to other domains through approved interfaces, events, and read models. This does not transfer ownership or authority.

The platform MUST distinguish:

1. Authoritative records.
2. Derived projections.
3. Cached data.
4. Imported information.
5. External references.
6. Analytical datasets.
7. AI-generated information.
8. Audit and provenance evidence.

These categories have different integrity, authorization, lifecycle, and retention requirements.

### 2.1 Foundational rules

1. Every authoritative record MUST have an identifiable owning authority.
2. Every authoritative record MUST have a responsible domain.
3. Technical hosting MUST NOT imply data ownership.
4. Data access MUST NOT imply permission to modify.
5. Data modification MUST require the responsible domain's authorization.
6. Derived data MUST NOT silently become authoritative.
7. Corrections MUST preserve required historical evidence.
8. Duplicate detection MUST NOT automatically establish that two records represent the same person or entity.
9. Data sharing MUST preserve ownership and recipient obligations.
10. Data retention and deletion MUST follow approved policy.
11. Data models MUST preserve the distinction between source facts and derived interpretations.
12. All data handling MUST respect UEP constitutional and security requirements.

## 3. Scope

### 3.1 Included areas

This architecture covers:

- Data ownership and accountability.
- Domain data boundaries.
- Canonical identifiers.
- Record relationships.
- Authoritative data sources.
- Data lifecycle.
- Data quality.
- Data lineage and provenance.
- Data classification.
- Data synchronization.
- Data consistency.
- Data duplication and reconciliation.
- Read models and projections.
- Analytical data.
- Data exports and imports.
- Data migration.
- Data governance.
- Data access and correction.
- Data deletion and retention.
- AI-derived information.

### 3.2 Excluded areas

This document does not replace:

- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Data Portability and Export decisions.
- Domain-specific business rules.

Those documents remain authoritative within their respective scopes.

## 4. Data authority model

### 4.1 Authoritative record

An authoritative record is a record maintained by the domain or institution authorized to establish its official meaning and lifecycle.

Examples include:

- An official learner enrollment.
- An approved academic result.
- An institutional fee obligation.
- A posted financial ledger entry.
- An authorized safeguarding case.
- An official admission decision.
- An approved staff appointment.
- An institutional governance decision.

An authoritative record MUST have a defined owner and domain authority.

### 4.2 Domain authority

The domain responsible for a record MUST define:

- Its meaning.
- Its canonical schema.
- Its permitted lifecycle.
- Its creation rules.
- Its modification rules.
- Its correction rules.
- Its authorization requirements.
- Its validation rules.
- Its retention requirements.
- Its authoritative status.

Other domains MUST NOT independently redefine these rules.

### 4.3 Technical storage authority

A database, data warehouse, object store, search index, cache, or cloud provider is a storage or processing mechanism.

Its technical control does not establish institutional authority.

An infrastructure administrator MUST NOT gain unrestricted institutional data access merely through storage administration privileges.

### 4.4 Record ownership

Every authoritative record MUST identify its record-owning institution where an institutional owner exists.

The platform MUST distinguish:

- `record_owner_institution_id`
- `tenant_id`
- `subject_person_id`
- `responsible_domain_id`
- `custodian_id`
- `controller_or_accountable_party_id`
- `created_by_actor_id`
- `source_system_id`

The applicable fields and meanings MUST follow UEP contracts.

A shared tenant MUST NOT collapse independent institutional ownership.

### 4.5 Ownership changes

Record ownership transfer MUST be an explicit, authorized operation.

It MUST preserve:

- Previous owner.
- New owner.
- Effective date.
- Transfer authority.
- Transfer reason.
- Record identity.
- Historical provenance.
- Applicable restrictions.
- Transfer evidence.

A change in membership, employment, custody, or hosting provider MUST NOT automatically transfer record ownership.

## 5. Domain-oriented data architecture

### 5.1 Domain ownership

Each OmniEd domain MUST own its authoritative data contracts.

A domain MUST define the records it creates, maintains, validates, and exposes.

Examples include:

- People and identity.
- Admissions and enrollment.
- Institutional governance.
- Learning and curriculum.
- Assessment and academic records.
- Attendance.
- Safeguarding.
- Finance.
- Communications.
- Human resources.
- Facilities and resources.
- Workflow and case management.

The canonical domain catalogue MUST be reconciled with the OmniEd Master Blueprint and Domain Map before implementation boundaries are finalized.

Existing domain identifiers MUST NOT be renumbered merely to make the documents appear consistent.

### 5.2 Bounded contexts

Each domain SHOULD maintain a clear bounded context.

A bounded context defines:

- Domain terminology.
- Authoritative entities.
- Business rules.
- State transitions.
- Data ownership.
- Integration contracts.
- Validation responsibilities.

A term used in one domain MUST NOT automatically inherit the same meaning in another domain.

### 5.3 Shared platform capabilities

Shared platform capabilities MAY provide:

- Identity references.
- Authorization.
- Event transport.
- Audit infrastructure.
- Data catalogues.
- Metadata services.
- Integration interfaces.
- Schema registries.
- Observability.

These shared capabilities MUST NOT become unauthorized owners of domain business records.

## 6. Canonical data modeling principles

### 6.1 Stable identity

Records MUST use stable identifiers independent of display names, addresses, email addresses, and other mutable attributes.

A record identifier MUST NOT be reused for a different record.

### 6.2 Person and account separation

A person MUST NOT be treated as identical to an account.

One person MAY have:

- Multiple institutional memberships.
- Multiple roles.
- Multiple accounts or credentials where approved.
- Multiple relationships.
- Different names or identity attributes in different contexts.

Account deletion MUST NOT automatically delete the person's legitimate institutional records.

### 6.3 Relationships

Relationships MUST be explicit and typed.

Examples include:

- Parent or guardian.
- Learner.
- Teacher.
- Employer.
- Sponsor.
- Emergency contact.
- Pickup authority.
- Financial contact.
- Institutional representative.

A relationship MUST NOT automatically grant every permission associated with another relationship.

### 6.4 Temporal information

The data model MUST distinguish:

- Time an event occurred.
- Time it was recorded.
- Time it was received.
- Time it became effective.
- Time it was approved.
- Time it was superseded.

These timestamps MUST NOT be treated as interchangeable.

### 6.5 Jurisdiction and localization

Canonical data MUST preserve unambiguous values and relevant jurisdictional context.

Localization MAY change presentation, but MUST NOT silently change the underlying meaning of canonical records.

Examples include:

- Dates and calendars.
- Currency and monetary precision.
- Names and scripts.
- Qualification frameworks.
- Institutional classifications.
- Units of measurement.

## 7. Data lifecycle

### 7.1 General lifecycle

Every data category MUST have a defined lifecycle appropriate to its purpose.

A general lifecycle MAY include:

1. Planned collection.
2. Collection.
3. Validation.
4. Acceptance.
5. Active use.
6. Update.
7. Correction.
8. Restriction.
9. Archival.
10. Retention review.
11. Deletion or lawful disposition.

Not every record type requires every state.

### 7.2 Creation

Record creation MUST identify:

- Responsible domain.
- Authorized creator.
- Owning institution.
- Record type.
- Source.
- Purpose.
- Creation timestamp.
- Required validation.
- Applicable classification.

A client-side form submission MUST NOT independently establish that an authoritative record has been created.

### 7.3 Modification

Modification MUST follow domain authorization and validation rules.

The system MUST preserve sufficient evidence to reconstruct material changes.

### 7.4 Correction

Corrections MUST preserve the distinction between the original assertion and its corrected state.

A correction SHOULD identify:

- Original record or value.
- Corrected record or value.
- Reason.
- Requesting actor.
- Approving authority where required.
- Supporting evidence.
- Effective date.
- Correction timestamp.
- Supersession relationship.

Correction MUST NOT silently erase required historical evidence.

### 7.5 Deletion and disposition

Deletion MUST follow UEP privacy, retention, and legal requirements.

The system MUST distinguish:

- Logical deletion.
- Restriction of access.
- Removal from active use.
- Physical deletion.
- Anonymization.
- Retention under legal hold.
- Deletion of derived copies.

An append-only event history MUST NOT justify unlimited retention of personal information.

## 8. Data classification and handling

### 8.1 Classification

Every governed data category MUST have an approved classification.

Classification MUST determine applicable:

- Access restrictions.
- Encryption requirements.
- Permitted processing.
- Disclosure rules.
- Retention.
- Export controls.
- Logging requirements.
- Offline eligibility.
- Analytics eligibility.
- AI processing eligibility.

### 8.2 Default handling

Where classification is absent or uncertain, the system MUST NOT assume that the information is public.

Sensitive information MUST receive appropriately restrictive handling until its classification is resolved.

### 8.3 Derived data classification

Derived data MUST inherit appropriate restrictions from its source information.

A dataset containing summaries or embeddings of sensitive records MUST NOT be treated as harmless merely because the original fields are absent.

### 8.4 Mixed-classification records

Where one record contains fields with different classifications, field-level restrictions MUST be applied where required.

The least restrictive field MUST NOT determine the classification of the entire record.

## 9. Data quality and validation

### 9.1 Quality dimensions

OmniEd SHOULD define data quality controls covering:

- Accuracy.
- Completeness.
- Consistency.
- Validity.
- Timeliness.
- Uniqueness.
- Provenance.
- Traceability.
- Relevance.

### 9.2 Domain validation

Each authoritative domain MUST define its own validation rules.

A platform-wide schema check MUST NOT replace domain-specific business validation.

### 9.3 Missing information

Missing information MUST remain distinguishable from:

- Unknown.
- Not applicable.
- Not collected.
- Withheld.
- Unverified.
- Pending verification.
- Invalid.
- Restricted.

A blank field MUST NOT be assigned a meaning without an explicit contract.

### 9.4 Verification status

The system MUST distinguish self-reported, imported, observed, verified, disputed, and rejected information where applicable.

A document upload MUST NOT automatically establish that its contents are genuine.

### 9.5 Quality correction

Data quality problems SHOULD be resolved through governed correction workflows.

Corrections MUST preserve provenance and required historical information.

## 10. Duplicate detection and entity resolution

### 10.1 Duplicate detection

OmniEd MAY use deterministic or probabilistic techniques to identify possible duplicate records.

Possible matching attributes include:

- Names.
- Dates.
- Institutional identifiers.
- Verified contact information.
- Approved identity documents.
- Other lawful attributes.

### 10.2 Matching is not identity proof

A matching score MUST NOT independently establish that two records represent the same real-world person.

Automated matching MUST NOT silently merge people or institutional identities.

### 10.3 Merge and split

Where record merging is supported, the process MUST be authorized, evidence-based, and traceable.

It MUST preserve:

- Original record identifiers.
- Surviving record identifier.
- Merge authority.
- Reason.
- Supporting evidence.
- Relationships.
- Historical ownership.
- Previous references.
- Correction and reversal mechanisms.

Incorrect merges MUST be capable of controlled investigation and correction.

### 10.4 Cross-institution identity

Matching a person across institutions MUST NOT automatically establish that one institution may access another institution's records.

Identity resolution and access authorization remain separate decisions.

## 11. Data consistency and transaction boundaries

### 11.1 Domain consistency

Each domain MUST define its authoritative consistency requirements.

Critical business invariants MUST be enforced at the domain authority boundary.

### 11.2 Cross-domain consistency

Cross-domain operations MAY use asynchronous events, orchestration, or reconciliation.

The platform MUST NOT assume that distributed operations are atomic merely because they appear as one user action.

### 11.3 Partial completion

Where a multi-domain operation partially succeeds, the platform MUST preserve the known outcomes.

It MUST distinguish:

- Completed.
- Rejected.
- Pending.
- Failed.
- Indeterminate.
- Reconciliation required.

### 11.4 Eventual consistency

Where eventual consistency is used, the affected domains MUST define:

- Expected propagation behavior.
- Maximum acceptable delay.
- User-visible status.
- Reconciliation behavior.
- Handling of stale projections.
- Failure escalation.

### 11.5 No silent overwrite

Conflicting authoritative submissions MUST NOT be resolved merely by choosing the latest arrival.

The owning domain MUST apply its approved conflict-resolution rules.

## 12. Read models, projections and caches

### 12.1 Derived representations

Domains MAY expose read models optimized for dashboards, reporting, search, or integration.

These representations MUST identify their source domain and freshness limitations.

### 12.2 Authority boundary

A read model MUST NOT independently authorize changes to its source record.

Updates MUST be submitted through the authoritative domain's approved interface.

### 12.3 Staleness

The system SHOULD expose appropriate freshness information for material projections.

A stale projection MUST NOT be presented as a current authoritative record.

### 12.4 Cache restrictions

Caches MUST follow the same applicable security and privacy boundaries as their source data.

Cache expiration MUST NOT be the only mechanism for enforcing access revocation or data deletion.

### 12.5 Rebuildability

Where feasible, derived projections SHOULD be rebuildable from authorized authoritative sources and retained evidence.

Rebuilding MUST preserve deletion, restriction, ownership, and version rules.

## 13. Data lineage and provenance

### 13.1 Lineage

OmniEd MUST preserve sufficient lineage to explain where material information originated and how it was transformed.

### 13.2 Provenance attributes

Where relevant, provenance SHOULD identify:

- Source system.
- Source record identifier.
- Source institution.
- Record owner.
- Responsible domain.
- Creating actor.
- Processing actor.
- Device.
- Event identifier.
- Transformation.
- Source version.
- Recording time.
- Verification status.

### 13.3 Derived information

Derived information MUST identify its source data and transformation method where required.

A summary, prediction, classification, or generated description MUST NOT be represented as an original source fact.

### 13.4 Imported data

Imported information MUST preserve source and import provenance.

Importing information MUST NOT automatically make it an authoritative OmniEd record.

The receiving domain MUST validate and accept it according to its own rules.

## 14. Data exchange and integration

### 14.1 Approved interfaces

Data exchange MUST use approved, versioned contracts.

Direct writes into another domain's authoritative storage MUST NOT be used as a normal integration mechanism.

### 14.2 Minimum disclosure

Data exchange MUST disclose only the information necessary for the approved purpose.

### 14.3 Recipient obligations

Where data is disclosed to another institution or processor, the applicable contract MUST define:

- Permitted purpose.
- Permitted use.
- Onward disclosure.
- Retention.
- Security.
- Incident notification.
- Correction handling.
- Deletion or disposition.
- Evidence of compliance.

### 14.4 Exchange outcomes

Data exchange MUST distinguish successful transmission from successful acceptance.

An incomplete transfer or timeout MUST NOT be represented as a completed exchange.

### 14.5 External sources

External information MUST retain its source identity and verification status.

External provider availability MUST NOT determine the authority of unrelated institutional records.

## 15. Data portability and migration

### 15.1 Portability

OmniEd MUST support governed export of authorized institutional data using documented formats.

Export MUST preserve relevant:

- Record identities.
- Ownership.
- Provenance.
- Relationships.
- Timestamps.
- Versions.
- Corrections.
- Restrictions.
- Classification.
- Completeness information.

### 15.2 Migration

Migration MUST define:

- Source authority.
- Destination authority.
- Record mapping.
- Schema transformation.
- Identity mapping.
- Validation.
- Ownership handling.
- Reconciliation.
- Exception management.
- Rollback constraints.

### 15.3 Import validation

Imported records MUST be validated before becoming authoritative.

A technically successful import MUST NOT automatically establish institutional acceptance.

### 15.4 Portability versus ownership

Exporting a record MUST NOT transfer ownership.

Ownership transfer MUST follow its own authorized process.

## 16. Analytical and reporting data

### 16.1 Analytical datasets

OmniEd MAY create analytical datasets for institutional planning, reporting, operational improvement, and approved research.

These datasets MUST remain subject to source-data classification and governance.

### 16.2 Observations versus interpretations

Reports MUST distinguish:

- Directly observed facts.
- Calculated measures.
- Aggregated statistics.
- Estimates.
- Predictions.
- Recommendations.

### 16.3 Aggregation

Aggregation MUST NOT be assumed to eliminate privacy risk.

Small groups, rare characteristics, or combinations of attributes may still identify individuals.

### 16.4 Reporting authority

A report MUST identify its reporting scope, source, effective period, and relevant freshness limitations.

A dashboard number MUST NOT silently replace an authoritative financial, academic, attendance, or safeguarding record.

### 16.5 Secondary use

Using institutional data for a new analytical purpose MUST require appropriate authority and privacy review.

## 17. AI-derived and machine-generated data

### 17.1 Classification

AI-generated information MUST be distinguishable from human-authored and authoritative domain records.

### 17.2 Source grounding

AI-generated summaries and recommendations SHOULD preserve source references and relevant model provenance.

### 17.3 No automatic promotion

AI-generated output MUST NOT automatically become an authoritative record.

The responsible domain MUST apply its approval and validation requirements before accepting any material outcome.

### 17.4 Model and processing provenance

Where required, AI-derived records SHOULD identify:

- Model or service.
- Model version.
- Processing time.
- Input source references.
- Processing purpose.
- Human reviewer.
- Approval status.
- Applicable policy.
- Confidence or uncertainty information where meaningful.

### 17.5 AI data lifecycle

AI-related data governance MUST cover:

- Prompts.
- Uploaded documents.
- Retrieved content.
- Embeddings.
- Vector indexes.
- Model outputs.
- Feedback.
- Evaluation datasets.
- Logs.
- Caches.
- Training data.
- Fine-tuning datasets.

Inference, training, analytics, and product improvement MUST remain distinct processing purposes.

### 17.6 Human accountability

High-impact institutional decisions MUST remain subject to the applicable human accountability and review requirements.

## 18. Data governance responsibilities

### 18.1 Governance roles

OmniEd SHOULD distinguish:

- Institutional data owner.
- Domain data steward.
- Data custodian.
- Privacy or data protection authority.
- Security authority.
- Technical platform operator.
- Processor or service provider.
- Records management authority.

One person MAY hold multiple responsibilities where permitted, but incompatible duties MUST be controlled.

### 18.2 Data owner responsibilities

The accountable data owner SHOULD define:

- Data purpose.
- Authorized uses.
- Quality expectations.
- Access policy.
- Retention.
- Sharing conditions.
- Correction processes.
- Governance escalation.

### 18.3 Data stewardship

Data stewards MAY manage metadata, quality, classifications, and approved correction workflows.

Stewardship MUST NOT independently confer authority to change institutional decisions.

### 18.4 Governance catalogue

OmniEd SHOULD maintain a governed data catalogue containing:

- Dataset or record category.
- Owning domain.
- Record-owning institution scope.
- Classification.
- Purpose.
- Data owner.
- Custodian.
- Source.
- Retention.
- Access requirements.
- Integration contracts.
- Quality expectations.
- Lineage.
- Version.

The catalogue itself MUST be access-controlled.

## 19. Metadata and schema governance

### 19.1 Schema ownership

Every canonical schema MUST have an identified owner.

### 19.2 Schema identity

Schemas MUST be versioned and traceable.

### 19.3 Compatibility

Changes MUST define whether they are backward compatible, forward compatible, or breaking.

A syntactically compatible change MUST NOT be assumed semantically or security compatible.

### 19.4 Required metadata

Governed schemas SHOULD define:

- Identifier.
- Record type.
- Owning domain.
- Ownership reference.
- Classification.
- Version.
- Lifecycle status.
- Effective timestamp.
- Creation timestamp.
- Update timestamp.
- Provenance.
- Required authorization context.

Not every field applies to every record type; each domain MUST define its contract.

### 19.5 Unknown fields and extensions

Unknown fields MUST be handled according to the relevant versioning and security profile.

Extensions MUST NOT silently alter the meaning of canonical fields.

## 20. Offline data and synchronization

### 20.1 Offline records

Offline data MUST remain distinguishable from centrally accepted authoritative records.

### 20.2 Local persistence

Local data MUST use approved device identity, storage protection, and authorization controls.

### 20.3 Synchronization

Synchronization MUST validate:

- Identity.
- Tenant and institutional scope.
- Record ownership.
- Event identity.
- Schema version.
- Integrity.
- Event-time authorization.
- Idempotency.
- Conflict rules.
- Retention and deletion requirements.

### 20.4 Conflict handling

Conflicting records MUST be handled by the responsible domain's approved rules.

Arrival order MUST NOT independently determine authority.

### 20.5 Offline deletion

Deletion and restriction evidence MUST propagate to authorized offline replicas and caches.

A restored or reconnected device MUST NOT silently reintroduce data that has been lawfully deleted or restricted.

## 21. Privacy and data rights

All data operations MUST comply with UEP Privacy and Data Protection Architecture and applicable law.

The data architecture MUST support distinct operations for:

- Access.
- Correction.
- Portability.
- Restriction.
- Objection.
- Erasure.
- Ownership transfer.
- Legal hold.
- Lawful retention.

These operations MUST NOT be collapsed into one generic delete or export function.

### 21.1 Backups

Backup restoration MUST preserve applicable deletion and restriction evidence.

A deleted record MUST NOT automatically reappear merely because an older backup is restored.

### 21.2 Legal holds

Legal holds MUST be scoped to the relevant records and purposes.

A legal hold MUST NOT automatically suspend unrelated retention and deletion schedules.

### 21.3 Derived copies

Data rights and deletion processes MUST account for applicable derived copies, including search indexes, embeddings, analytics, caches, and downstream processors.

## 22. Security and access control

Data access MUST follow UEP authorization and policy architecture.

### 22.1 Least privilege

Access MUST be restricted to the minimum information and operations necessary for the approved purpose.

### 22.2 Separation of duties

Data administration, institutional approval, privacy review, security administration, and audit functions SHOULD be separated where required by risk.

### 22.3 Privileged access

Database administration MUST NOT automatically grant permission to read or modify institutional records.

Privileged access MUST be scoped, justified, monitored, and auditable.

### 22.4 Integrity

Authoritative data modifications MUST preserve required integrity evidence.

Cryptographic integrity mechanisms MUST NOT be represented as proof of real-world truth or authorization.

### 22.5 Security incidents

Data compromise MUST trigger the applicable incident response, containment, investigation, notification, and recovery processes.

## 23. Reliability and recovery

The data architecture MUST support reliable operation and recovery.

Requirements include:

- Durable authoritative writes.
- Integrity-checked backups.
- Restore testing.
- Schema compatibility.
- Event replay controls.
- Idempotent recovery.
- Projection rebuilding.
- Deletion-marker preservation.
- Key and credential recovery.
- Reconciliation of indeterminate operations.

A successful backup MUST NOT be treated as proof of recoverability.

Recovery MUST verify that ownership, authorization, provenance, and privacy requirements remain intact.

## 24. Data architecture observability

OmniEd SHOULD monitor:

- Schema validation failures.
- Data quality exceptions.
- Duplicate detection outcomes.
- Unresolved identity matches.
- Indexing and projection lag.
- Cross-domain reconciliation backlog.
- Failed imports.
- Failed exports.
- Ownership inconsistencies.
- Unauthorized access attempts.
- Deletion propagation.
- Data retention exceptions.
- Backup and restoration outcomes.
- Offline synchronization conflicts.

Observability MUST NOT expose unnecessary sensitive content.

Operational telemetry MUST be governed separately from authoritative domain records.

## 25. Verification and conformance

Implementations MUST demonstrate the following behaviors.

### 25.1 Ownership and authority

- Every authoritative record MUST have a responsible domain.
- An institution MUST NOT modify another institution's record without authority.
- Hosting a record MUST NOT confer ownership.
- A shared tenant MUST NOT collapse institutional ownership.
- A membership change MUST NOT automatically transfer record ownership.
- A derived projection MUST NOT become authoritative without an approved domain process.

### 25.2 Identity and entity resolution

- A matching name MUST NOT automatically merge two people.
- An automated similarity score MUST NOT establish identity.
- Incorrect merges MUST be traceable and correctable.
- Cross-institution identity matching MUST NOT grant cross-institution access.

### 25.3 Integrity and lifecycle

- Corrections MUST preserve required historical evidence.
- Older source versions MUST NOT silently overwrite newer records.
- Duplicate event processing MUST NOT create duplicate material records.
- Indeterminate cross-domain operations MUST be reconciled.
- Imported information MUST NOT become authoritative without validation.

### 25.4 Privacy and retention

- Sensitive information MUST NOT become publicly searchable through derived data.
- Deletion MUST propagate to applicable derived copies.
- Backup restoration MUST respect deletion and restriction evidence.
- Legal holds MUST be scoped.
- Analytics MUST NOT expose restricted individual records.

### 25.5 Interoperability and portability

- Exports MUST preserve ownership and provenance.
- Imports MUST validate source and authority.
- Ownership transfer MUST be distinct from export.
- Schema migration MUST preserve required record identities.
- Third-party integrations MUST NOT write directly into unrelated authoritative stores.

### 25.6 AI and derived data

- AI-generated output MUST remain distinguishable from authoritative records.
- Embeddings MUST inherit appropriate source restrictions.
- Unauthorized source data MUST NOT enter model retrieval.
- AI-generated recommendations MUST NOT automatically alter institutional records.
- AI data retention MUST follow approved purpose and retention rules.

### 25.7 Offline and recovery

- Offline records MUST preserve provenance.
- Conflicting offline submissions MUST be reconciled.
- Revoked authorization MUST be respected.
- Deleted information MUST NOT silently reappear after synchronization or restoration.
- Recovery MUST preserve required ownership and audit evidence.

## 26. Alternatives considered

### 26.1 One global database as the sole authority

Rejected.

A common database can provide infrastructure efficiency, but it does not solve institutional ownership, domain boundaries, authorization, or lifecycle semantics.

### 26.2 Independent data models with no common governance

Rejected.

Completely disconnected domain models would create inconsistent identity references, duplicated data, incompatible exports, and unreliable cross-domain processes.

### 26.3 Central platform ownership of every institutional record

Rejected.

OmniEd is a platform, not the universal institutional owner of all data stored within it.

### 26.4 Treat every projection as an authoritative copy

Rejected.

Read models, caches, search indexes, and analytical datasets cannot independently establish the authority of their source records.

### 26.5 Automatically merge records using AI

Rejected.

Automated matching can assist investigation, but identity resolution and institutional record merging require controlled authority and evidence.

## 27. Consequences

### Positive consequences

- Institutional ownership remains explicit.
- Domain boundaries become enforceable.
- Data sharing becomes safer.
- Corrections and historical records remain traceable.
- Duplicate and conflicting information can be managed systematically.
- Derived data remains distinguishable from authoritative records.
- Interoperability becomes more reliable.
- Privacy and data rights extend across the data lifecycle.
- AI-generated information remains governed.
- Independent implementations can use compatible data contracts.

### Costs and trade-offs

- Domain ownership requires governance and operational responsibility.
- Cross-domain reporting requires derived projections and reconciliation.
- Fine-grained data classification increases implementation effort.
- Data lineage requires metadata and evidence storage.
- Portability and migration require validation and mapping.
- Offline synchronization increases consistency complexity.
- Retention and deletion must account for multiple copies and processors.

These costs are accepted to protect institutional integrity and data accountability.

## 28. Open questions requiring governance

1. What canonical domain catalogue and domain identifiers will be approved for OmniEd?
2. What platform-wide record metadata is mandatory?
3. Which data classification vocabulary will OmniEd adopt from UEP?
4. What minimum data quality standards apply to core domains?
5. Which entity-resolution operations require human approval?
6. What data catalogue format and governance process will be adopted?
7. Which cross-domain projections are approved for shared platform use?
8. What consistency and freshness guarantees are required by domain?
9. Which data migration and portability formats will be mandatory?
10. What evidence is required to demonstrate deletion across derived copies?
11. Which analytical uses require additional institutional approval?
12. What AI-derived data categories may be retained, and for how long?
13. What data residency and jurisdictional profiles must be supported?
14. Which data governance responsibilities may be delegated to institutions or tenants?

No open question authorizes weakening UEP constitutional, authorization, privacy, or safeguarding requirements.

## 29. Approval and change control

This document is proposed for architecture review.

It MUST NOT be represented as formally approved until the designated governance authority records:

- Approval decision.
- Approving authority.
- Approval date.
- Approved version.
- Conditions or exceptions.
- Related UEP dependencies.
- Required conformance changes.

Changes affecting institutional ownership, identity, privacy, security, retention, interoperability, or constitutional requirements MUST receive the appropriate governance review.

## 30. Final architectural rule

**OmniEd may coordinate, process, exchange, analyze, and derive information across institutions, but every authoritative record must retain a clearly defined owner, responsible domain, lawful purpose, controlled lifecycle, and traceable provenance. Technical storage, data access, analytics, and AI processing must never silently become institutional authority.**