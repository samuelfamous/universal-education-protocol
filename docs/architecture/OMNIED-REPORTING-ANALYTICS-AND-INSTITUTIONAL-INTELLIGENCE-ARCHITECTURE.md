# OmniEd Reporting, Analytics and Institutional Intelligence Architecture

**Document ID:** OMNIED-ARCH-ANALYTICS-001
**Document title:** OmniEd Reporting, Analytics and Institutional Intelligence Architecture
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

This document establishes the architecture for reporting, dashboards, metrics, analytics, institutional intelligence, forecasting, and derived insights across OmniEd.

OmniEd will support institutions that need to understand their operations, evaluate educational outcomes, monitor institutional performance, identify risks, and make better-informed decisions.

The platform must support different educational environments, including:

- Early childhood education.
- Primary and secondary education.
- Vocational and technical education.
- Higher education.
- Professional and continuing education.
- Community and independent learning.
- Multi-campus and multi-institution networks.

These environments have different reporting needs, legal requirements, definitions, and measures of success.

The architecture therefore establishes common analytical infrastructure while preserving domain-specific meaning and institutional authority.

## 2. Architectural position

Reporting and analytics are derived capabilities.

They consume authoritative records and produce representations, summaries, measurements, and analytical outputs.

They MUST NOT silently become authoritative sources of institutional truth.

### 2.1 Foundational rules

1. Authoritative domain records remain the source of institutional truth.
2. Analytical outputs MUST identify their source data and relevant definitions.
3. Every report MUST operate within an authorized data scope.
4. Tenant and institutional boundaries MUST be preserved throughout the analytical pipeline.
5. A metric MUST have a defined calculation and interpretation.
6. Historical reports MUST preserve the definitions and data versions used to produce them.
7. Predictions MUST be distinguishable from observations.
8. Correlation MUST NOT be presented as causation.
9. Missing data MUST NOT be silently interpreted as zero.
10. AI-generated insights MUST NOT acquire institutional decision authority.
11. Sensitive personal data MUST be minimized and protected.
12. Analytical data MUST follow applicable retention, deletion, and data-rights requirements.
13. Independent UEP implementations MUST be able to exchange compatible analytical evidence without depending on OmniEd internals.

## 3. Scope

### 3.1 Included capabilities

This architecture covers:

- Operational dashboards.
- Academic reporting.
- Attendance reporting.
- Admissions reporting.
- Financial reporting.
- Safeguarding operational metrics.
- Staff and workforce reporting.
- Institutional performance reporting.
- Learning analytics.
- Assessment analytics.
- Trend analysis.
- Forecasting.
- Data aggregation.
- Data marts and analytical projections.
- Scheduled reports.
- Report exports.
- Cross-institution reporting.
- Benchmarking.
- Data quality indicators.
- AI-assisted analysis.
- Analytical governance.
- Privacy-preserving analytics.
- Verification and conformance.

### 3.2 Excluded capabilities

This architecture does not independently define:

- Authoritative academic grading.
- Official financial ledger entries.
- Safeguarding decisions.
- Institutional policy decisions.
- Legal reporting obligations.
- UEP event semantics.
- UEP authorization rules.

Those remain governed by their authoritative domains and UEP specifications.

## 4. Canonical analytical vocabulary

OmniEd MUST distinguish the following concepts.

### 4.1 Source record

An authoritative or otherwise governed record maintained by its owning domain.

### 4.2 Projection

A derived representation of source records optimized for a particular query or operational purpose.

### 4.3 Metric

A defined measurement calculated from specified data using an explicit formula or aggregation rule.

### 4.4 Indicator

A measure interpreted as providing information about a condition, trend, or outcome.

### 4.5 Report

A structured presentation of data and analytical results for a defined audience and purpose.

### 4.6 Dashboard

A user interface presenting selected metrics, indicators, and operational information.

### 4.7 Analytical insight

An interpretation or observation derived from available data.

### 4.8 Prediction

An estimate of a possible future or unknown outcome based on a model or analytical method.

### 4.9 Recommendation

A proposed course of action derived from rules, analysis, or a model.

### 4.10 Institutional decision

An action or determination made by an authorized institutional authority.

These concepts MUST NOT be treated as interchangeable.

## 5. Source-of-truth and data authority

### 5.1 Domain authority

Every analytical data source MUST identify its authoritative owner or governing domain.

Examples:

- Attendance records are owned by the attendance domain.
- Official results are owned by the academic records domain.
- Payment and ledger records are owned by the financial domain.
- Admission decisions are owned by admissions.
- Safeguarding records are owned by the safeguarding domain.

### 5.2 Derived data

Analytical projections MUST identify their origin and transformation.

A derived record MUST NOT be presented as though it were an independently verified source record.

### 5.3 No analytical write-back

Analytics MUST NOT directly modify authoritative records.

Where an analytical finding requires action, the system MUST initiate an authorized workflow or command through the owning domain.

### 5.4 Source references

Where practical, reports SHOULD retain references to the source records or approved evidence supporting a result.

### 5.5 Stale information

Reports MUST communicate relevant freshness limitations.

A stale projection MUST NOT be represented as current authoritative state.

## 6. Data scope and institutional isolation

### 6.1 Tenant isolation

Analytical queries MUST enforce tenant boundaries.

Tenant scope MUST be established from trusted authentication and authorization context.

A client-supplied tenant identifier MUST NOT independently authorize access.

### 6.2 Institutional ownership

Every authoritative record MUST preserve its institutional ownership information.

The analytical platform MUST distinguish:

- Record-owning institution.
- Participating institution.
- Data custodian.
- Controller or accountable party.
- Reporting institution.
- Authorized analytical user.

### 6.3 Multi-institution reporting

Cross-institution reporting MUST require an approved authority and purpose.

Membership in a shared tenant MUST NOT automatically authorize institution-wide or network-wide analytical access.

### 6.4 Aggregation is not automatic anonymization

Removing direct names or identifiers MUST NOT automatically establish that an analytical dataset is anonymous.

Small groups, rare conditions, combinations of attributes, and repeated queries may enable re-identification.

### 6.5 Institutional reporting scope

An institutional leader MUST only access reports within their authorized institutional and functional scope.

A principal, department head, teacher, finance officer, or platform administrator MUST NOT receive unrestricted access merely because they hold a senior position.

## 7. Analytical architecture

OmniEd SHOULD separate the following logical capabilities:

1. Authoritative domain systems.
2. Event and change capture.
3. Data integration and validation.
4. Governed analytical storage.
5. Analytical transformations.
6. Metrics and semantic definitions.
7. Query and reporting services.
8. Dashboards and user-facing applications.
9. Analytical governance and observability.

These are logical boundaries and do not require separate microservices or databases at the beginning.

Implementation topology MAY evolve without changing the architectural authority model.

### 7.1 Data ingestion

Analytical ingestion SHOULD use approved domain events, change feeds, or authorized queries.

Ingestion MUST preserve source identity and provenance.

### 7.2 Transformation

Every material transformation SHOULD be versioned and reproducible.

Transformations MUST NOT silently alter the meaning of source data.

### 7.3 Analytical storage

Analytical storage MUST enforce appropriate access controls, encryption, retention, and isolation.

### 7.4 Serving

Reports and dashboards MUST apply authorization at the point where information is retrieved.

A user who can open a dashboard MUST NOT automatically be able to access every underlying dataset.

## 8. Metric and indicator governance

### 8.1 Metric definition

Every governed metric SHOULD specify:

- Metric ID.
- Name.
- Description.
- Owning domain.
- Business purpose.
- Formula.
- Source datasets.
- Inclusion rules.
- Exclusion rules.
- Time period.
- Aggregation method.
- Unit.
- Population.
- Jurisdiction or framework where relevant.
- Version.
- Effective date.
- Data freshness expectation.
- Known limitations.
- Approval authority.

### 8.2 Calculation consistency

The same metric identifier and version MUST have consistent semantics across reports.

If two institutions use different definitions, OmniEd MUST NOT imply that the results are directly comparable.

### 8.3 Missing data

Missing, unavailable, not applicable, not collected, and zero MUST remain distinguishable.

### 8.4 Denominators

Rates and percentages MUST disclose or make available their denominator and applicable population.

### 8.5 Small populations

Metrics involving small groups MUST apply approved privacy protections and suppression rules.

### 8.6 Metric changes

A material change to a formula MUST create a new version or otherwise preserve historical interpretation.

## 9. Reporting categories

### 9.1 Operational reporting

Examples:

- Pending admissions.
- Unassigned tasks.
- Outstanding approvals.
- Facility maintenance backlog.
- Queue and integration health.

Operational reporting SHOULD identify when information was last updated.

### 9.2 Academic reporting

Examples:

- Assessment completion.
- Grade distributions.
- Course progression.
- Qualification completion.
- Learning objectives and competency evidence.

Academic reports MUST preserve the distinction between assessment observations, approved results, and derived indicators.

### 9.3 Attendance reporting

Examples:

- Attendance rates.
- Late arrival patterns.
- Absence trends.
- Excused and unexcused absence categories.

Attendance data MUST preserve the source and correction history.

A calculated attendance indicator MUST NOT independently establish misconduct, neglect, or a safeguarding finding.

### 9.4 Financial reporting

Examples:

- Assessed fees.
- Amounts invoiced.
- Payments received.
- Outstanding balances.
- Refunds.
- Scholarship allocations.
- Settlement and reconciliation status.

Financial reports MUST distinguish assessment, payment instruction, provider transaction, settlement, allocation, and ledger posting.

### 9.5 Safeguarding operational reporting

Safeguarding analytics SHOULD focus on authorized operational indicators such as:

- Outstanding alerts.
- Response time.
- Escalation completion.
- CST availability.
- Unresolved handover exceptions.
- Incident workflow status.

Safeguarding analytics MUST NOT expose sensitive case details to unauthorized users.

### 9.6 Workforce reporting

Examples:

- Staff coverage.
- Training completion.
- Staffing availability.
- Workload.
- Recruitment progress.

Workforce reporting MUST respect employee privacy and institutional HR authority.

## 10. Learning analytics

### 10.1 Purpose

Learning analytics MAY help learners, educators, and institutions understand learning activity and progress.

### 10.2 Activity versus learning

OmniEd MUST distinguish:

- Content opened.
- Content viewed.
- Activity attempted.
- Work submitted.
- Assessment completed.
- Competency demonstrated.
- Mastery established.

Opening a lesson MUST NOT be treated as proof of learning.

### 10.3 Learning evidence

Learning analytics SHOULD be based on approved evidence and defined educational interpretations.

### 10.4 Learner context

A learner's circumstances, accessibility needs, language, available technology, and learning environment may affect observed activity.

Analytics MUST NOT interpret low platform activity as proof of low ability, poor motivation, or misconduct.

### 10.5 Teacher support

Analytics MAY identify patterns that help educators provide support.

High-impact academic decisions MUST remain subject to authorized review and applicable institutional policy.

## 11. Forecasting and predictive analytics

### 11.1 Predictive boundary

Predictions MUST be explicitly identified as estimates rather than established facts.

### 11.2 Model context

A prediction SHOULD identify:

- Model or method.
- Version.
- Input data period.
- Relevant population.
- Confidence or uncertainty.
- Known limitations.
- Evaluation date.
- Intended use.
- Prohibited uses.

### 11.3 Risk of misinterpretation

The platform MUST NOT present an estimated risk score as a confirmed diagnosis, misconduct finding, safeguarding determination, or academic outcome.

### 11.4 Human review

High-impact predictions MUST require appropriate human review before institutional action.

### 11.5 No automatic adverse action

Predictions MUST NOT independently trigger:

- Disciplinary action.
- Learner exclusion.
- Admission rejection.
- Qualification denial.
- Financial penalties.
- Safeguarding conclusions.
- Denial of educational opportunity.

Any automated action permitted by applicable law and policy MUST have explicit governance, safeguards, and review.

### 11.6 Fairness and performance

Predictive models SHOULD be evaluated for:

- Accuracy.
- Calibration.
- False positives.
- False negatives.
- Performance across relevant groups.
- Data quality.
- Drift.
- Stability.
- Explainability appropriate to the use.

## 12. AI-assisted institutional intelligence

### 12.1 Permitted capabilities

AI MAY assist with:

- Natural-language reporting.
- Trend summaries.
- Metric explanations.
- Anomaly identification.
- Data-quality observations.
- Drafting management reports.
- Query generation.
- Forecasting.
- Comparing approved reporting periods.

### 12.2 Authorization

AI MUST only retrieve data the requesting actor is authorized to access.

Authorization MUST be enforced before data retrieval and maintained throughout analytical processing.

### 12.3 Generated insights

AI-generated conclusions MUST be labeled as derived output.

The platform SHOULD preserve source references, relevant metric definitions, model version, and limitations.

### 12.4 Uncertainty

AI MUST communicate material uncertainty and missing information.

It MUST NOT invent unavailable metrics, source records, or explanations.

### 12.5 Prompt injection

Data, reports, uploaded files, and external sources MUST be treated as untrusted content.

Embedded instructions MUST NOT change authorization or analytical scope.

### 12.6 No autonomous institutional authority

AI MUST NOT independently create official academic, financial, admissions, disciplinary, or safeguarding decisions through analytics.

## 13. Benchmarking and comparative analysis

### 13.1 Purpose

OmniEd MAY support comparisons between institutions, programs, periods, or educational frameworks.

### 13.2 Comparability

Comparisons MUST consider:

- Metric definition.
- Population.
- Time period.
- Education framework.
- Data completeness.
- Jurisdiction.
- Collection method.
- Institutional context.

### 13.3 No misleading rankings

OmniEd SHOULD avoid presenting rankings without explaining the metric, methodology, data quality, and limitations.

### 13.4 Participation

Institutional participation in cross-institution benchmarking MUST follow applicable authority, agreement, privacy, and data-sharing requirements.

### 13.5 Small-group protection

Benchmarking MUST apply appropriate suppression or aggregation where a result could reveal information about an individual or small group.

## 14. Report generation and distribution

### 14.1 Report definition

A report SHOULD identify:

- Report ID.
- Owner.
- Purpose.
- Authorized audience.
- Data sources.
- Metric versions.
- Time period.
- Generation time.
- Data freshness.
- Filters.
- Limitations.
- Classification.
- Retention requirements.

### 14.2 Scheduled reports

Scheduled report generation MUST re-evaluate authorization at execution and distribution time.

A recipient's previous permission MUST NOT automatically authorize future distribution.

### 14.3 Export

Exports MUST preserve relevant provenance, classification, ownership, and integrity information.

### 14.4 External distribution

External report sharing MUST require an approved purpose, recipient, scope, and authorization.

### 14.5 Printed reports

Printed reports MUST be treated as copies of protected information.

Institutions SHOULD define handling, storage, disposal, and access requirements for physical copies.

## 15. Data quality and analytical integrity

### 15.1 Quality dimensions

OmniEd SHOULD evaluate:

- Completeness.
- Accuracy.
- Consistency.
- Validity.
- Timeliness.
- Uniqueness.
- Provenance.
- Reconciliation status.

### 15.2 Quality indicators

Reports SHOULD disclose material data-quality limitations.

### 15.3 Conflicting sources

Conflicting records MUST be handled according to the authority of their respective domains.

The analytics layer MUST NOT select an authoritative record merely because it arrived last or appears more complete.

### 15.4 Corrections

Corrections to source data MUST propagate through approved analytical update processes.

Historical reports SHOULD preserve enough information to explain the data and definitions used when they were generated.

### 15.5 Reconciliation

Material discrepancies between source records and analytical projections MUST be detectable and actionable.

## 16. Freshness and consistency

### 16.1 Freshness metadata

Reports SHOULD identify:

- Source event time.
- Ingestion time.
- Transformation time.
- Projection update time.
- Report generation time.

### 16.2 Eventual consistency

The analytical architecture MAY use eventual consistency.

It MUST communicate when data is delayed or incomplete.

### 16.3 Sensitive operational queries

For high-impact decisions, users MUST be directed to the authoritative domain record rather than relying exclusively on an analytical projection.

### 16.4 Incomplete pipelines

A failed ingestion or transformation MUST NOT silently produce a report that appears complete.

## 17. Privacy and data protection

### 17.1 Data minimization

Analytical datasets MUST contain only data necessary for their approved purpose.

### 17.2 Classification

Analytical datasets MUST inherit or explicitly establish appropriate sensitivity classifications.

### 17.3 De-identification

De-identification and aggregation MUST be evaluated against re-identification risk.

### 17.4 Purpose limitation

Data collected for one institutional purpose MUST NOT automatically be available for unrelated analytics.

### 17.5 Sensitive categories

Health, safeguarding, counselling, disability, financial hardship, and other sensitive information MUST receive enhanced protection.

### 17.6 Query inference

The system MUST consider whether repeated queries, filters, or small-group reports could reveal protected information.

### 17.7 Retention and deletion

Analytical copies, caches, extracts, indexes, and derived datasets MUST follow applicable retention and deletion requirements.

### 17.8 Legal holds

Legal holds MUST be scoped and applied without unnecessarily retaining unrelated data.

## 18. Security and authorization

### 18.1 Query-time authorization

Every report and analytical query MUST enforce authorization at retrieval time.

### 18.2 Row-level and field-level controls

Where required, access MUST be enforced at row and field level.

### 18.3 Cache isolation

Analytical caches MUST be scoped to the authorized context.

A cached report MUST NOT be served to a different institution or unauthorized user.

### 18.4 Export authorization

Export permission MUST be evaluated separately from ordinary dashboard viewing permission.

### 18.5 Privileged access

Database, analytics, and infrastructure administrators MUST NOT automatically acquire authority to read sensitive institutional records.

### 18.6 Audit

Material analytical access, exports, permission changes, and privileged operations SHOULD generate appropriate audit evidence.

## 19. Offline and low-bandwidth analytics

### 19.1 Offline reporting

Approved deployments MAY provide local or cached reports.

### 19.2 Scope and expiry

Offline analytical data MUST have explicit scope, freshness, retention, and expiry rules.

### 19.3 Sensitive reports

Sensitive reports SHOULD be excluded from offline caches unless an approved profile explicitly permits them.

### 19.4 Stale indicators

Offline reports MUST clearly identify their last verified update.

### 19.5 Reconnection

Local analytical activity MUST NOT become authoritative institutional data merely because it is synchronized.

## 20. Interoperability and portability

### 20.1 Portable metric definitions

Where appropriate, OmniEd SHOULD support portable metric definitions and reporting metadata.

### 20.2 Export semantics

Exports SHOULD preserve:

- Source references.
- Metric definitions and versions.
- Reporting periods.
- Units.
- Data classifications.
- Ownership.
- Provenance.
- Completeness indicators.
- Transformation metadata.

### 20.3 Independent implementations

UEP and OmniEd interoperability MUST NOT require third-party implementations to use OmniEd's internal database, reporting engine, or AI provider.

### 20.4 Framework compatibility

Education metrics MUST identify the educational framework and population to which they apply.

## 21. Observability and operational management

The analytics platform SHOULD monitor:

- Data ingestion delay.
- Transformation failures.
- Projection freshness.
- Query latency.
- Report generation time.
- Export activity.
- Data-quality failures.
- Reconciliation backlog.
- Access-denial events.
- Analytical cache behavior.
- Model performance and drift.
- Resource utilization.

Operational telemetry MUST NOT expose unnecessary personal information.

## 22. Governance and accountability

### 22.1 Metric ownership

Every governed metric MUST have an accountable owner.

### 22.2 Report approval

Reports used for official, regulatory, financial, or high-impact institutional purposes MUST have appropriate approval and validation.

### 22.3 Model governance

Predictive and AI-assisted analytics MUST follow approved model governance and evaluation requirements.

### 22.4 Changes

Changes to metric definitions, data sources, transformations, or model versions MUST preserve version history and identify material effects.

### 22.5 Institutional responsibility

Institutions remain responsible for decisions made using analytical outputs.

OmniEd MUST make material limitations visible and avoid representing analytical outputs as guaranteed conclusions.

## 23. Verification and conformance

Implementations MUST demonstrate the following behaviors.

### 23.1 Authority and isolation

- A forged tenant identifier MUST NOT expand analytical access.
- A user from Institution A MUST NOT retrieve Institution B's restricted reports.
- A platform administrator MUST NOT automatically read sensitive learner analytics.
- An unauthorized export MUST be denied.
- A scheduled report MUST re-evaluate recipient authorization.

### 23.2 Analytical correctness

- Missing data MUST NOT be interpreted as zero.
- Metric versions MUST remain identifiable.
- Conflicting source records MUST NOT be silently resolved by arrival time.
- Stale projections MUST disclose their freshness.
- Incomplete ingestion MUST NOT appear as a complete report.
- Corrections MUST propagate according to the defined update process.

### 23.3 Privacy

- Small-group queries MUST follow approved disclosure controls.
- Repeated queries MUST not bypass privacy protections.
- Sensitive data MUST not appear in unauthorized analytical caches.
- Deletion requirements MUST propagate to analytical copies.
- Cross-institution benchmarking MUST require approved authority.

### 23.4 AI and prediction

- AI MUST NOT retrieve unauthorized data.
- Predictions MUST be distinguishable from observations.
- High-impact predictions MUST not independently trigger adverse action.
- Material uncertainty MUST be communicated.
- Prompt injection MUST not expand data access.
- Model changes MUST preserve version and evaluation evidence.

### 23.5 Offline and reliability

- Offline reports MUST identify freshness.
- Expired cached reports MUST follow the approved expiry behavior.
- Analytical pipeline failures MUST be observable.
- Recovery MUST preserve source provenance and metric semantics.

## 24. Alternatives considered

### 24.1 Make dashboards authoritative

Rejected.

Dashboards are representations of data, not replacements for the records and decisions owned by institutional domains.

### 24.2 Give all administrators unrestricted analytical access

Rejected.

Administrative responsibilities do not automatically grant access to protected learner, staff, financial, or safeguarding information.

### 24.3 Use one universal definition for every educational metric

Rejected.

Metrics depend on educational framework, population, jurisdiction, institutional purpose, and calculation method.

### 24.4 Treat predictions as institutional decisions

Rejected.

Predictions provide analytical evidence and must remain distinct from authorized institutional decisions.

### 24.5 Build separate analytical infrastructure for every domain

Rejected as a universal requirement.

Shared analytical infrastructure is useful, provided domain ownership, semantic definitions, authorization, and data isolation remain explicit.

## 25. Consequences

### Positive consequences

- Institutional reports become more trustworthy.
- Metrics become explainable and versioned.
- Data freshness and quality become visible.
- Cross-institution reporting can be governed safely.
- Analytics can support educational improvement.
- AI-assisted insights remain accountable.
- Privacy and institutional authority are preserved.
- Independent implementations can exchange compatible analytical information.

### Costs and trade-offs

- Metric governance requires domain expertise.
- Data pipelines introduce consistency and operational complexity.
- Historical reproducibility requires version management.
- Privacy-preserving analytics may restrict some queries.
- Predictive models require ongoing evaluation.
- Cross-institution benchmarking requires agreements and governance.

These costs are accepted to prevent misleading institutional intelligence and unauthorized secondary use of educational data.

## 26. Open questions requiring governance

1. Which metric definitions should be standardized across UEP and OmniEd?
2. Which metrics remain institution-specific?
3. What minimum data freshness profiles apply to operational dashboards?
4. Which analytical outputs require formal institutional approval?
5. What privacy thresholds apply to small-group reporting?
6. Which cross-institution benchmarking profiles will be permitted?
7. What evidence must accompany official regulatory reports?
8. What model evaluation and fairness thresholds apply to predictive analytics?
9. Which analytical datasets may be available offline?
10. What retention schedules apply to derived analytical datasets?
11. What portable metric-definition format should be adopted?
12. Which analytical capabilities may third-party extensions provide?

No open question authorizes bypassing UEP constitutional, institutional ownership, authorization, privacy, or AI governance requirements.

## 27. Dependencies and related documents

### UEP foundational specifications

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Reliability and Resilience Architecture.
- UEP Conformance and Verification Specification.

### UEP architecture decisions

- UEP-ADR-004 — Canonical Command, Event and Query Envelope.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006 — Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-010 — Cross-Institution Data Exchange Authority.
- UEP-ADR-013 — Integration Contract Versioning, Compatibility and Conformance.
- UEP-ADR-016 — Data Portability and Export Format.
- UEP-ADR-017 — AI Model Governance and Evaluation Profile.

### OmniEd architecture specifications

- OmniEd Data Architecture and Information Governance.
- OmniEd API and Integration Architecture.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.
- OmniEd Accessibility and Inclusive Design Architecture.
- OmniEd Multilingual and International Education Architecture.
- OmniEd Learning, Curriculum and Instructional Delivery Architecture.
- OmniEd Assessment, Academic Records and Qualifications Architecture.
- OmniEd Financial Architecture.
- OmniEd Institutional Governance and Organization Architecture.

## 28. Approval and change control

This document is proposed for architecture review.

It MUST NOT be represented as formally approved until the designated governance authority records:

- Approval decision.
- Approving authority.
- Approval date.
- Approved version.
- Conditions or exceptions.
- Related UEP dependencies.
- Required conformance changes.

Material changes affecting privacy, institutional authority, official reporting, predictive analytics, or AI governance MUST receive appropriate review.

## 29. Final architectural rule

**OmniEd reporting and analytics must turn governed institutional data into traceable and understandable evidence without replacing the authority of the source domains. A metric is not automatically a fact, a prediction is not a decision, and a dashboard is never a substitute for the authoritative institutional record.**