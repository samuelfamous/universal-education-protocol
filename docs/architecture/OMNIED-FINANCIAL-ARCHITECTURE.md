# OmniEd Financial Architecture

**Document ID:** OMNIED-ARCH-016
**Version:** 0.1.0
**Status:** Proposed for architecture review
**Decision status:** Proposed architecture baseline; not formally approved
**Owner:** OmniEd financial domain architecture
**Approver:** OmniEd architecture governance authority; not yet assigned
**Authority scope:** OmniEd financial domain operating under UEP

---

## 1. Purpose

This document defines the financial architecture for OmniEd.

It establishes how the platform manages institutional financial obligations, fees, invoices, payments, scholarships, bursaries, waivers, refunds, financial ledgers, settlement, reconciliation and financial reporting.

The architecture must support different education systems and institutional models, including:

- Early childhood education.
- Primary and secondary schools.
- Universities and colleges.
- Vocational and technical institutions.
- Training providers.
- Professional education organizations.
- Multi-campus education networks.
- Public and private institutions.
- Scholarship and sponsorship programs.

The financial architecture MUST preserve institutional accountability, accurate accounting, privacy, authorization, auditability and interoperability.

## 2. Scope and architectural boundaries

This document governs OmniEd financial domain behavior.

It does not replace:

- UEP identity and authorization requirements.
- UEP event and audit requirements.
- UEP privacy and data protection requirements.
- UEP offline and synchronization requirements.
- UEP cryptographic integrity requirements.
- UEP integration and interoperability requirements.

It does not prescribe one country's tax law, accounting framework, currency, payment provider, banking system or statutory reporting format.

Those requirements MUST be implemented through applicable jurisdictional, institutional and deployment profiles.

## 3. Foundational financial principles

### 3.1 Institutional financial authority

Financial records are institutional evidence.

The institution's authorized financial domain establishes its obligations, approvals, allocations, accounting entries and financial decisions.

A payment provider MUST NOT become the institutional financial authority merely because it processes a transaction.

### 3.2 Financial concepts remain distinct

The architecture MUST distinguish:

- Fee schedule.
- Financial obligation.
- Assessment or charge.
- Invoice.
- Payment instruction.
- Provider transaction.
- Payment confirmation.
- Settlement.
- Receipt.
- Allocation.
- Financial ledger entry.
- Reconciliation.
- Refund.
- Reversal.
- Credit.
- Scholarship.
- Waiver.
- Sponsorship.

These concepts MUST NOT be collapsed into a single payment status or database record.

### 3.3 No silent financial mutation

Posted financial ledger entries MUST NOT be silently overwritten or deleted.

Corrections MUST use authorized reversals, adjustments or compensating entries that preserve the original evidence and the reason for correction.

### 3.4 Financial operations require explicit authority

Every financial action MUST have an identifiable actor or service principal, applicable institutional authority, purpose, authorization evidence and audit trail.

An institution administrator, platform administrator or payment integration MUST NOT automatically receive unrestricted financial authority.

## 4. Financial domain architecture

The financial domain SHOULD be organized around explicit capabilities:

1. Fee and pricing management.
2. Financial obligation management.
3. Billing and invoicing.
4. Payment orchestration.
5. Provider transaction management.
6. Receipt management.
7. Scholarship and financial assistance management.
8. Credit, waiver and discount management.
9. Financial ledger.
10. Allocation and settlement.
11. Refund and reversal management.
12. Reconciliation.
13. Financial reporting.
14. Financial controls and approvals.
15. Financial integration management.

These capabilities may initially operate within a modular application. They MUST retain clear ownership boundaries and contracts.

Microservices MUST NOT be introduced merely to make the architecture appear distributed.

## 5. Canonical financial vocabulary

| Concept | Meaning |
|---|---|
| Fee schedule | Rules defining charges for a program, service, period or category |
| Obligation | Amount or non-cash requirement owed by an accountable party |
| Assessment | Authorized determination of a charge or amount due |
| Invoice | Formal statement of an amount due |
| Payment instruction | Request to transfer or collect funds |
| Provider transaction | Transaction recorded by a payment provider |
| Payment confirmation | Evidence that a provider reports a payment outcome |
| Settlement | Movement or finalization of funds between relevant accounts |
| Receipt | Evidence issued for a defined payment or collection |
| Allocation | Application of funds or credits to an obligation |
| Ledger entry | Accounting record representing a financial effect |
| Reconciliation | Comparison and resolution of independent financial records |
| Refund | Authorized return of funds |
| Reversal | Accounting correction that offsets an earlier entry |
| Scholarship | Authorized financial assistance under defined eligibility and approval rules |
| Waiver | Authorized reduction or removal of an obligation |
| Sponsorship | Financial support provided by an authorized sponsor |
| Credit note | Formal record reducing or correcting an amount previously charged |

## 6. Institutional financial ownership

Every authoritative financial record MUST have an explicit owning institution.

The architecture MUST preserve:

- `record_owner_institution_id`
- Responsible financial domain.
- Creating actor or service principal.
- Applicable tenant context.
- Financial period.
- Currency.
- Record provenance.
- Creation and recording timestamps.
- Authorization evidence.
- Related source records.

A shared tenant MUST NOT imply shared financial ownership.

A central service provider, platform operator, payment processor or software vendor MUST NOT acquire institutional financial ownership merely by hosting or processing financial records.

Cross-institution financial operations MUST use explicit agreements, authority and reconciliation.

## 7. Fee and pricing management

Institutions MAY define fees for:

- Tuition.
- Registration.
- Admission.
- Examination.
- Laboratory use.
- Accommodation.
- Transport.
- Meals.
- Learning materials.
- Technology services.
- Extracurricular activities.
- Other approved services.

Fee definitions MUST identify:

- Fee identity.
- Owning institution.
- Applicable program or service.
- Applicable learner or payer category.
- Currency.
- Amount or calculation method.
- Effective date.
- Expiry or supersession.
- Approval authority.
- Applicable jurisdictional rules.
- Refund and adjustment conditions where relevant.

Fee changes MUST preserve historical versions.

A change to a future fee schedule MUST NOT silently rewrite an already approved obligation.

## 8. Financial obligations

An obligation represents an amount or requirement recognized by an institution as due from an accountable party.

An obligation MUST be distinguishable from its invoice and payment.

It SHOULD identify:

- Obligation ID.
- Responsible institution.
- Accountable payer or responsible party.
- Beneficiary or learner where applicable.
- Source assessment.
- Original amount.
- Currency.
- Due date.
- Applicable financial period.
- Payment terms.
- Adjustments.
- Assistance or waiver references.
- Current balance.
- Lifecycle state.

An obligation MAY be paid by a parent, guardian, sponsor, employer, scholarship fund or another authorized party.

The payer MUST NOT automatically acquire access to unrelated learner records or institutional authority.

## 9. Obligation lifecycle

The financial domain MUST define obligation lifecycle states explicitly.

Possible states include:

- Draft.
- Assessed.
- Approved.
- Issued.
- Partially satisfied.
- Satisfied.
- Overdue.
- Disputed.
- Suspended.
- Cancelled.
- Written off.
- Superseded.

Not every institution must use every state.

A domain policy MUST define permitted transitions and the authority required for each transition.

An obligation marked satisfied MUST have evidence supporting the satisfaction method.

Payment is not the only possible method of satisfying an obligation. An approved scholarship, waiver, sponsorship or other authorized credit may satisfy some or all of it.

## 10. Invoicing and billing

An invoice is a formal representation of an amount due.

It MUST preserve:

- Invoice identity.
- Issuing institution.
- Payer.
- Beneficiary where relevant.
- Invoice date.
- Due date.
- Line items.
- Currency.
- Total amount.
- Applicable adjustments.
- Tax treatment where applicable.
- Referenced obligation.
- Version and correction history.

An invoice MUST NOT be treated as proof of payment.

Invoice corrections MUST preserve prior versions and establish the reason and authorization for change.

## 11. Payment orchestration

OmniEd SHOULD provide a provider-neutral payment orchestration boundary.

Supported payment methods may include:

- Bank transfer.
- Card payment.
- Mobile money.
- Wallet payment.
- Approved payment gateway.
- Direct debit where lawful.
- Cash collection.
- Institutionally approved manual payment.
- Other jurisdictionally supported methods.

The architecture MUST NOT assume that one provider, currency, payment method or banking infrastructure is available everywhere.

Payment orchestration MUST distinguish a request to pay from evidence that funds were received.

### 11.1 Payment instruction

A payment instruction SHOULD include:

- Payment instruction ID.
- Obligation or invoice reference.
- Payer identity.
- Amount.
- Currency.
- Requested payment method.
- Provider or destination.
- Expiry.
- Idempotency key.
- Initiating actor.
- Authorization evidence.

### 11.2 Provider transaction

A provider transaction MUST preserve the provider's transaction identity and relevant source evidence.

Provider transaction IDs MUST be mapped to internal transaction identities without replacing them.

The system MUST preserve enough information to investigate disputes, duplicates, reversals and reconciliation differences.

## 12. Payment lifecycle

Payment status MUST distinguish the provider's transaction lifecycle from the institution's accounting lifecycle.

Possible payment states include:

- Initiated.
- Pending.
- Requires additional action.
- Authorized.
- Confirmed.
- Failed.
- Expired.
- Reversed.
- Refunded.
- Disputed.
- Indeterminate.

A provider confirmation MUST NOT automatically mean that funds have settled.

A successful payment instruction MUST NOT automatically mean the obligation has been satisfied.

The financial domain MUST evaluate the evidence and apply the appropriate allocation and accounting rules.

## 13. Receipts and payment evidence

A receipt is evidence of a defined collection or payment event.

It MUST identify:

- Receipt ID.
- Issuing institution or authorized provider.
- Payment or collection reference.
- Payer where known.
- Amount.
- Currency.
- Date and time.
- Payment method.
- Applicable obligation or invoice.
- Issuance authority.
- Verification reference.

A receipt MUST NOT be generated merely because a payment instruction was created.

Where cash is accepted, the institution MUST define who may collect it, how the collection is evidenced and how it is reconciled.

Offline cash evidence MUST remain distinguishable from independently confirmed bank or provider settlement.

## 14. Financial ledger

The financial ledger MUST provide reliable accounting evidence.

### 14.1 Double-entry accounting

The authoritative accounting ledger SHOULD use double-entry principles.

Each posted journal entry MUST balance according to the applicable accounting currency and precision rules.

A journal entry MUST include:

- Journal ID.
- Owning institution.
- Financial period.
- Source transaction or business event.
- Posting date.
- Effective date where applicable.
- Currency.
- Debit lines.
- Credit lines.
- Account identities.
- Posting actor or service.
- Authorization evidence.
- Provenance.
- Reversal or adjustment references.

The ledger MUST reject incomplete or unbalanced entries.

### 14.2 Immutable posted entries

Posted journal entries MUST NOT be silently modified.

Corrections MUST use new authorized entries, reversals or compensating transactions.

The original entry and correction relationship MUST remain traceable.

### 14.3 Ledger authority

The payment provider, invoice service, reporting system and analytics platform MUST NOT independently overwrite the authoritative financial ledger.

Only authorized ledger posting processes may create authoritative accounting entries.

### 14.4 Separation of subledgers

The implementation MAY use subledgers for receivables, payables, cash, scholarships, deposits, refunds and other financial categories.

Subledger totals MUST reconcile with the applicable general ledger.

## 15. Currency and monetary precision

All financial amounts MUST identify their currency explicitly.

Implementations MUST NOT use binary floating-point arithmetic as the authoritative representation of monetary values.

Monetary values SHOULD use exact decimal representation or integer minor units with explicit currency precision rules.

The system MUST preserve:

- Original amount.
- Original currency.
- Currency precision.
- Exchange rate where conversion occurs.
- Rate source.
- Rate timestamp or effective date.
- Converted amount.
- Reporting currency.

An exchange-rate change MUST NOT silently rewrite historical transactions.

Currency conversion and rounding rules MUST be documented and versioned.

## 16. Taxes, levies and statutory charges

Tax and statutory charge behavior MUST be governed by the applicable jurisdiction and institutional authority.

The financial domain MUST distinguish:

- Taxable amount.
- Tax rate.
- Tax category.
- Exemption.
- Tax amount.
- Tax jurisdiction.
- Effective period.
- Applicable tax authority.

Tax calculations MUST preserve the rule version and evidence used.

OmniEd MUST NOT hardcode one country's tax assumptions into the universal financial model.

## 17. Scholarships and financial assistance

Scholarships and financial assistance MUST be distinct from payments.

Supported assistance types may include:

- Merit scholarships.
- Need-based scholarships.
- Government assistance.
- Institutional bursaries.
- Sponsor-funded assistance.
- Employer-funded education support.
- Grants.
- Emergency assistance.
- Approved fee reductions.

Each assistance award MUST identify:

- Award ID.
- Funding source.
- Owning institution or responsible authority.
- Beneficiary.
- Eligibility criteria.
- Amount or calculation.
- Currency.
- Effective period.
- Approval authority.
- Conditions.
- Disbursement or allocation rules.
- Review and termination conditions.

Eligibility assessment, approval and financial posting MUST remain distinguishable.

An AI-generated eligibility recommendation MUST NOT constitute an approved scholarship award.

## 18. Waivers, discounts and credits

Waivers, discounts and credits MUST have explicit authorization and provenance.

The system MUST distinguish:

- Permanent fee waiver.
- Conditional waiver.
- Promotional discount.
- Staff or institutional concession.
- Scholarship credit.
- Sponsorship credit.
- Credit note.
- Refund.
- Bad-debt write-off.

Each adjustment MUST identify its authority, reason, effective date and affected obligation.

Users MUST NOT be able to reduce their own financial obligations merely by editing a client-side amount or submitting an unauthorized discount field.

## 19. Refunds, reversals and chargebacks

Refunds MUST be separate authorized operations.

A refund MUST reference the original payment and applicable obligation or transaction.

It MUST record:

- Refund identity.
- Original payment identity.
- Amount and currency.
- Reason.
- Requesting actor.
- Approving authority.
- Provider transaction reference.
- Refund status.
- Settlement evidence.
- Accounting effect.

A refund request is not proof that funds were returned.

Chargebacks and disputed transactions MUST be recorded as separate financial events.

Reversals MUST preserve the original transaction and establish the accounting effect.

Duplicate refunds MUST be prevented through idempotency and reconciliation.

## 20. Allocation and settlement

Allocation determines how received funds or authorized credits satisfy financial obligations.

Settlement establishes the relevant movement or finalization of funds.

The system MUST distinguish:

1. Payment instruction created.
2. Provider transaction initiated.
3. Provider confirmation received.
4. Settlement evidence received.
5. Funds recognized under applicable accounting rules.
6. Allocation to obligation.
7. Ledger posting.
8. Reconciliation completed.

The exact sequence may vary by payment method and jurisdiction, but the meanings MUST remain distinct.

Partial payments MUST be supported where institutional policy allows them.

Overpayments, underpayments, unapplied funds and payment on behalf of another person MUST have explicit handling rules.

## 21. Financial reconciliation

The platform MUST support reconciliation between independent records, including:

- Institutional financial ledger.
- Payment provider transactions.
- Bank settlement statements.
- Cash collection records.
- Scholarships and sponsor funding.
- Refund and chargeback records.

Reconciliation outcomes SHOULD distinguish:

- Matched.
- Partially matched.
- Unmatched.
- Duplicate.
- Missing.
- Amount mismatch.
- Currency mismatch.
- Reversed.
- Disputed.
- Indeterminate.
- Manually resolved.

Reconciliation MUST preserve source evidence and the identity of the person or process resolving discrepancies.

An automated matching result MUST NOT silently authorize an accounting adjustment.

### 21.1 Indeterminate transactions

When a provider or bank response is unavailable, the financial domain MUST determine whether the transaction is:

- Confirmed.
- Rejected.
- Pending.
- Indeterminate.

An indeterminate transaction MUST be investigated or reconciled before an unsafe retry.

### 21.2 Reconciliation controls

Reconciliation MUST support:

- Duplicate detection.
- Missing transaction detection.
- Partial settlement.
- Fee and charge differences.
- Currency differences.
- Refunds.
- Reversals.
- Chargebacks.
- Manual evidence.
- Approval of adjustments.
- Audit history.

## 22. Separation of duties

Financial operations MUST support separation of duties.

Depending on institutional risk and governance, distinct responsibilities SHOULD include:

- Fee assessor.
- Fee schedule approver.
- Invoice issuer.
- Payment initiator.
- Payment verifier.
- Scholarship assessor.
- Scholarship approver.
- Ledger poster.
- Refund requester.
- Refund approver.
- Reconciliation officer.
- Financial controller.
- Auditor.

The same individual MUST NOT perform incompatible roles where dual control or separation is required.

Platform administration MUST NOT automatically grant financial approval authority.

Emergency access MUST be narrowly scoped, justified, time-limited and reviewed.

## 23. Financial authorization and approval

Every financial action MUST be authorized according to its value, risk, purpose and institutional policy.

Authorization rules MAY depend on:

- Amount.
- Currency.
- Financial category.
- Institution.
- Financial period.
- Payer or beneficiary.
- Funding source.
- Approval hierarchy.
- Delegated authority.
- Conflict of interest.
- Separation-of-duties requirements.

Approval limits MUST be explicit and versioned.

A change to an approval limit MUST NOT retroactively authorize an earlier action.

High-risk operations SHOULD support dual approval or independent verification.

## 24. Financial fraud and abuse controls

The architecture MUST support detection and investigation of:

- Duplicate payments.
- Duplicate refunds.
- Unauthorized fee changes.
- Unauthorized waivers.
- Misallocated funds.
- Forged receipts.
- Provider transaction manipulation.
- Collusion.
- Unauthorized account changes.
- Credential compromise.
- Suspicious financial adjustments.
- Unusual refund patterns.
- Unauthorized financial exports.

Fraud indicators MUST be treated as investigative evidence, not automatic proof of wrongdoing.

Automated risk scoring MUST NOT silently create irreversible financial or disciplinary outcomes.

## 25. Offline financial operations

Offline financial operations MUST be risk-classified.

Permitted local activities MAY include:

- Viewing authorized cached invoices.
- Recording a payment claim.
- Capturing cash collection evidence under approved procedures.
- Preparing a payment instruction for later submission.
- Recording an offline reconciliation observation.

High-impact financial actions, including settlement confirmation, irreversible ledger posting and sensitive account changes, MUST require online authorization or a specifically approved high-assurance offline profile.

An offline payment claim MUST NOT automatically establish settlement.

An offline receipt MUST clearly identify its evidentiary status.

On reconnection, the platform MUST validate:

- Actor identity.
- Device identity.
- Event-time authorization.
- Applicable offline grant.
- Transaction identity.
- Amount and currency.
- Duplicate status.
- Source evidence.
- Institutional ownership.
- Accounting rules.

Conflicting financial evidence MUST be preserved and reconciled.

## 26. Financial privacy and data protection

Financial information MUST be classified and protected according to UEP privacy requirements.

Access MUST be purpose-limited.

A parent or sponsor who pays a fee MUST NOT automatically gain access to unrelated academic, medical, counselling or safeguarding information.

The platform MUST distinguish financial payer rights from guardian, learner and institutional authority.

Financial exports MUST be scoped and audited.

Payment credentials, banking secrets and sensitive authentication data MUST NOT be exposed through ordinary financial APIs or logs.

Retention MUST follow applicable law, institutional requirements and approved financial record schedules.

Deletion requirements MUST account for replicas, caches, exports and processors, subject to lawful retention obligations and legal holds.

## 27. Financial integrations

External financial integrations MUST use approved, versioned contracts.

Supported integration categories may include:

- Banks.
- Payment gateways.
- Mobile money providers.
- Card processors.
- Accounting systems.
- Payroll systems.
- Scholarship administrators.
- Government funding systems.
- Tax authorities.
- Financial reporting providers.

Each integration MUST have:

- Authenticated provider identity.
- Scoped authorization.
- Contract version.
- Source transaction identity.
- Idempotency.
- Integrity protection.
- Error semantics.
- Retry behavior.
- Reconciliation process.
- Incident handling.
- Revocation.
- Audit evidence.

External systems MUST NOT directly mutate authoritative financial records outside approved domain contracts.

## 28. Financial reporting and analytics

Financial reports MUST identify:

- Owning institution.
- Reporting period.
- Currency.
- Accounting basis.
- Data freshness.
- Source ledger or subledger.
- Adjustments and exclusions.
- Report version.
- Generation time.

Reports MUST distinguish cash received, payments confirmed, settlement, allocated funds, outstanding obligations and accounting balances.

A dashboard MUST NOT present an unverified provider transaction as settled revenue.

Forecasts and financial projections MUST be distinguishable from posted accounting facts.

Access to aggregated financial information MUST still be authorized. Aggregation MUST NOT become a route to disclose restricted individual financial records.

## 29. Financial continuity and disaster recovery

Financial records require strong durability and recovery controls.

The platform MUST support:

- Protected ledger backups.
- Integrity verification.
- Controlled restoration.
- Recovery of relevant cryptographic material.
- Reconciliation after recovery.
- Duplicate prevention.
- Recovery of provider transaction references.
- Preservation of financial audit evidence.
- Legal hold and retention enforcement.

Backup success MUST NOT be treated as proof of successful recovery.

Recovery MUST NOT silently repeat payments, refunds, allocations or ledger postings.

Indeterminate financial operations MUST be reconciled against independent evidence before resuming unsafe activity.

## 30. Financial observability

Financial operations SHOULD expose operational indicators such as:

- Payment initiation success and failure.
- Provider availability.
- Settlement delay.
- Unallocated funds.
- Unmatched transactions.
- Reconciliation backlog.
- Refund backlog.
- Duplicate detection.
- Ledger posting failures.
- Financial period close status.

Operational metrics MUST NOT expose unnecessary personal or financial details.

Financial correctness MUST take precedence over superficial throughput or dashboard availability.

## 31. Verification and conformance

The implementation MUST demonstrate the following scenarios:

1. A tenant administrator cannot automatically access every institution's financial records.
2. A payer cannot access unrelated learner records solely because they paid a fee.
3. A client cannot change an invoice amount without authorized domain action.
4. A payment instruction does not create a false receipt.
5. Provider confirmation does not automatically establish settlement.
6. A duplicate payment notification does not create a duplicate ledger posting.
7. A repeated idempotency key with different content is rejected.
8. An indeterminate payment is reconciled before an unsafe retry.
9. A refund request does not automatically establish returned funds.
10. Duplicate refunds are prevented.
11. A posted ledger entry cannot be silently overwritten.
12. An accounting correction preserves the original entry and creates an authorized compensating record.
13. An unbalanced journal entry is rejected.
14. Currency conversion preserves original amount, currency, rate and evidence.
15. A scholarship award requires authorized approval.
16. An AI recommendation cannot independently approve a scholarship.
17. A waiver requires explicit authority and reason.
18. An unauthorized employee cannot both initiate and approve a restricted transaction.
19. A payment provider cannot write directly into the institutional ledger.
20. A cash collection recorded offline is not represented as independently settled bank funds.
21. A restored backup does not duplicate financial effects.
22. Reconciliation identifies missing, duplicate and mismatched transactions.
23. Financial reports distinguish confirmed payments from settled and allocated funds.
24. A financial export is denied when purpose or scope is unauthorized.
25. A financial record retains its institutional ownership across integrations.

Independent implementations MUST demonstrate financial contract behavior without requiring access to OmniEd private internals.

## 32. Alternatives considered

### 32.1 Treat payment provider records as the financial ledger

Rejected because provider records do not represent all institutional obligations, waivers, scholarships, allocations, accounting entries or reconciliation decisions.

### 32.2 Store only a balance per learner

Rejected because a mutable balance cannot provide sufficient accounting provenance, transaction history, reconciliation or correction evidence.

### 32.3 Use one universal payment provider

Rejected because financial infrastructure, regulation, availability and payment methods vary by jurisdiction.

### 32.4 Allow direct ledger edits

Rejected because silent mutation destroys accounting evidence and weakens institutional accountability.

### 32.5 Treat all payment states as one status

Rejected because initiation, confirmation, settlement, allocation and ledger posting are distinct events.

## 33. Consequences

### Positive consequences

- Stronger financial integrity.
- Reliable institutional accounting.
- Provider independence.
- Clear financial ownership.
- Better reconciliation.
- Stronger fraud controls.
- Transparent scholarship and waiver administration.
- Support for multiple currencies and jurisdictions.
- Safer offline collection evidence.
- Better audit and regulatory readiness.

### Costs and trade-offs

- More complex financial lifecycle management.
- Ledger and reconciliation implementation effort.
- Stronger approval workflows.
- Provider-specific integration work.
- More extensive testing.
- Financial governance requirements.
- Additional operational monitoring.

These costs are necessary for a platform that handles institutional financial evidence.

## 34. Open questions requiring governance

1. Which accounting standards and reporting profiles should be supported first?
2. What ledger chart-of-account templates should be available?
3. Which currencies and monetary precision profiles should be supported in the initial implementation?
4. What payment provider certification criteria should apply?
5. Which financial operations require dual approval at different risk and value thresholds?
6. Which financial records have jurisdiction-specific retention requirements?
7. What constitutes sufficient settlement evidence for each payment method?
8. Which cash collection workflows are permitted under each deployment profile?
9. What reconciliation evidence is mandatory for manual adjustments?
10. Which financial exports require additional approval?
11. What financial conformance and audit test suites should be published?
12. Which financial capabilities should be enabled for different institution types?

These questions remain open and MUST NOT be represented as approved policy.

## 35. Dependencies and related architecture

### UEP dependencies

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Reliability and Resilience Architecture.
- UEP Integration and Interoperability Architecture.
- UEP Conformance and Verification Specification.
- UEP-ADR-004 — Canonical Command, Event and Query Envelope.
- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-006 — Event Ordering, Idempotency and Conflict Semantics.
- UEP-ADR-007 — Offline Authorization Grant Format and Freshness Limits.
- UEP-ADR-008 — Cryptographic Key and Device Credential Lifecycle.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-010 — Cross-Institution Data Exchange Authority.
- UEP-ADR-013 — Integration Contract Versioning, Compatibility and Conformance.
- UEP-ADR-015 — Reliability SLO, RPO and RTO Profiles.
- UEP-ADR-016 — Data Portability and Export Format.
- UEP-ADR-018 — Production Deployment Topology and Trust Boundaries.

### OmniEd dependencies

- OmniEd Data Architecture and Information Governance.
- OmniEd API and Integration Architecture.
- OmniEd Institutional Governance and Organization Architecture.
- OmniEd People, Admissions, Enrollment and Attendance Architecture.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Reporting, Analytics and Institutional Intelligence Architecture.
- OmniEd Security Operations and Incident Response Architecture.
- OmniEd Global Configuration, Jurisdiction and Localization Architecture.

## 36. Approval and change control

This document is proposed for architecture review.

It is not formally approved.

Approval requires:

- UEP consistency review.
- Financial domain review.
- Security and privacy review.
- Accounting and reconciliation review.
- Applicable jurisdictional review.
- Conformance review.
- Governance approval by the designated authority.
- Recorded approval evidence.
- Version and change history.

No implementation may claim formal conformance solely because it follows this draft.

## 37. Final architectural rule

**OmniEd financial records represent accountable institutional financial evidence, not merely payment-provider activity or mutable balances.**

Every financial operation MUST preserve ownership, authority, provenance, currency, integrity, accounting correctness, authorization and auditability.

A payment instruction is not a payment. A provider confirmation is not necessarily settlement. Settlement is not automatically allocation. Allocation is not a substitute for accounting. A receipt is not proof of every downstream financial outcome.

OmniEd MUST maintain these distinctions so institutions can trust, reconcile, audit and independently verify their financial records.