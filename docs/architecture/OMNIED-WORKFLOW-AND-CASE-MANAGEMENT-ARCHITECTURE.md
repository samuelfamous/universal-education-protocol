# OmniEd Workflow and Case Management Architecture

**Document ID:** OMNIED-ARCH-WORKFLOW-001
**Document title:** OmniEd Workflow and Case Management Architecture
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

This document establishes the architecture for workflow orchestration and case management across OmniEd.

OmniEd supports institutions with different governance structures, operational procedures, regulatory environments, staffing arrangements, and educational models.

These institutions need a reliable way to coordinate work involving multiple people, roles, departments, institutions, services, and external parties.

Examples include:

- Student admissions.
- Enrollment and withdrawal.
- Attendance correction.
- Academic appeals.
- Examination moderation.
- Scholarship applications.
- Fee assessment and financial approvals.
- Staff onboarding and termination.
- Safeguarding incidents.
- Parent and guardian requests.
- Learner support cases.
- Document verification.
- Procurement approvals.
- Institutional complaints.
- Data access and correction requests.
- Cross-institution record exchange.
- Equipment maintenance.
- Classroom safeguarding exceptions and outage response.

The architecture defines common workflow capabilities without forcing every institution to use the same operational process.

It establishes requirements for:

- Workflow definitions.
- Case creation and ownership.
- State transitions.
- Tasks and assignments.
- Approvals and delegated authority.
- Separation of duties.
- Escalation and deadlines.
- Evidence and provenance.
- Notifications.
- Offline operation.
- Cross-institution workflows.
- Automation and AI assistance.
- Workflow versioning.
- Reliability and recovery.
- Conformance and verification.

## 2. Architectural position

Workflow orchestration coordinates work. It does not become the authority for every business decision or record involved in that work.

Each domain remains authoritative for its own records and outcomes.

For example:

- An admissions workflow coordinates an application, but the admissions domain owns the admission decision.
- A finance workflow coordinates a payment review, but the financial domain owns the ledger and settlement evidence.
- An academic appeal workflow coordinates review, but the academic domain owns the final academic decision.
- A safeguarding workflow coordinates protective actions, but the safeguarding domain owns the safeguarding case and its authoritative lifecycle.
- A data access workflow coordinates a request, but privacy and data governance rules determine what may be disclosed.

The workflow engine MUST NOT silently become an alternative source of institutional truth.

### 2.1 Core rules

1. Every workflow MUST have a defined owner and authority boundary.
2. Every case MUST have an explicit institutional and record-ownership context.
3. Every state transition MUST be governed by an authorized rule.
4. Workflow acceptance MUST NOT be confused with successful execution.
5. A task assignment MUST NOT automatically grant access to every associated record.
6. An approval MUST identify the authority and evidence supporting it.
7. High-impact operations MUST enforce applicable separation-of-duties requirements.
8. Workflow history MUST preserve material decisions and transitions.
9. Failed, delayed, disputed, and indeterminate operations MUST remain visible.
10. Automation MUST NOT create authority beyond the permissions explicitly granted to it.

## 3. Scope

### 3.1 Included capabilities

This architecture covers:

- Reusable workflow definitions.
- Workflow execution.
- Institutional cases.
- Tasks and work queues.
- Approvals and rejections.
- Delegation.
- Escalation.
- Timers and deadlines.
- Evidence collection.
- Notifications.
- Human and machine participants.
- Cross-domain coordination.
- Cross-institution coordination.
- Workflow analytics.
- Offline and degraded execution.
- Workflow recovery and reconciliation.

### 3.2 Excluded capabilities

This document does not independently define:

- UEP authorization semantics.
- Institutional governance structures.
- Domain-specific business rules.
- Academic decision rules.
- Financial accounting rules.
- Safeguarding policies.
- Data retention schedules.
- AI model governance.

Those requirements remain governed by their respective architecture documents.

## 4. Foundational concepts

OmniEd MUST distinguish the following concepts.

| Concept | Meaning |
|---|---|
| Workflow definition | Versioned specification describing an approved process |
| Workflow instance | One execution of a workflow definition |
| Case | Managed matter requiring coordinated work or decisions |
| Task | A unit of work assigned to an actor or authorized group |
| Assignment | Allocation of responsibility for a task |
| Approval | An authorized decision allowing a defined operation or transition |
| Evidence | Information supporting a decision or confirming an action |
| Event | A recorded fact or occurrence |
| Notification | Communication about a workflow or event |
| Escalation | Transfer of attention or responsibility under a defined rule |
| Outcome | The authoritative result established by the responsible domain |
| Closure | Completion of the case-management process under approved closure conditions |

These concepts MUST NOT be treated as interchangeable.

## 5. Workflow definition architecture

### 5.1 Definition ownership

Every workflow definition MUST have an accountable owner.

The owner is responsible for:

- Process purpose.
- Scope.
- Authorized participants.
- State transitions.
- Required evidence.
- Approval rules.
- Deadlines.
- Escalation behavior.
- Failure handling.
- Version lifecycle.
- Applicable policy references.

A platform administrator MUST NOT automatically become the owner of institutional workflows.

### 5.2 Workflow definition identity

Each workflow definition MUST have:

- Stable workflow definition identifier.
- Human-readable name.
- Description.
- Owning domain.
- Owning institution or approved platform scope.
- Version.
- Effective date.
- Status.
- Definition owner.
- Applicable policy references.
- Required permissions.
- Required evidence.
- Compatibility requirements.

### 5.3 Versioning

Workflow definitions MUST be versioned.

An existing workflow instance MUST retain the version under which it was initiated unless an explicitly approved migration is performed.

Changing a workflow definition MUST NOT silently alter the meaning of an already completed approval or decision.

Migration MUST preserve:

- Workflow instance identity.
- Case identity.
- Existing task history.
- Approval evidence.
- Actor identities.
- Timestamps.
- Domain record references.
- Prior definition version.
- Migration authority and rationale.

### 5.4 Workflow publication

A workflow MUST NOT be available for production execution until it passes the required validation and approval process.

Validation SHOULD include:

- State transition completeness.
- Authorization checks.
- Required evidence.
- Failure paths.
- Escalation behavior.
- Deadline behavior.
- Separation of duties.
- Privacy and data classification.
- Accessibility.
- Offline behavior where applicable.
- Conformance tests.

## 6. Workflow lifecycle

### 6.1 General lifecycle

A workflow instance MAY use the following lifecycle:

1. Draft.
2. Submitted.
3. Validating.
4. Accepted.
5. Active.
6. Suspended.
7. Completed.
8. Rejected.
9. Cancelled.
10. Failed.
11. Indeterminate.

Not every workflow requires every state.

The owning domain MUST define valid transitions and their meaning.

### 6.2 State transition requirements

Every material state transition MUST identify:

- Workflow instance.
- Previous state.
- Requested next state.
- Actor or service principal.
- Authorization decision.
- Applicable workflow definition version.
- Event timestamp.
- Recording timestamp.
- Required evidence.
- Reason or justification where applicable.
- Result.

A transition MUST NOT be accepted solely because a client submits a desired status value.

### 6.3 Terminal states

A workflow terminal state MUST be explicitly defined.

A terminal state does not necessarily mean the underlying institutional obligation or record can never change.

For example, a closed complaint may later be reopened through an authorized process.

A completed workflow MUST preserve its history if a subsequent correction, appeal, or reopening occurs.

## 7. Case management architecture

### 7.1 Case identity

Every case MUST have a stable identifier.

The identifier MUST remain stable across assignment changes, escalation, reassignment, and approved workflow migration.

### 7.2 Case ownership

Every case MUST have an accountable owner.

Case ownership MUST identify:

- Record-owning institution.
- Responsible domain.
- Accountable institutional unit.
- Assigned case owner.
- Applicable data custodian where relevant.
- Participating institutions where relevant.

A case may involve multiple institutions without transferring record ownership.

### 7.3 Case classification

Cases SHOULD be classified by:

- Domain.
- Purpose.
- Priority.
- Sensitivity.
- Risk.
- Status.
- Applicable jurisdiction.
- Required response time.
- Escalation policy.

Classification MUST be governed by approved policy.

### 7.4 Case confidentiality

Case access MUST be restricted according to the relevant authorization policy.

Membership in an institution or department MUST NOT automatically grant access to every case.

Sensitive cases MUST use narrower access scopes.

### 7.5 Case relationships

Cases MAY be related to:

- People.
- Institutional memberships.
- Applications.
- Academic records.
- Financial obligations.
- Safeguarding records.
- Documents.
- Communications.
- Other cases.
- External references.

A relationship between a case and a record MUST NOT automatically grant permission to access the related record.

## 8. Task management

### 8.1 Task definition

A task represents a specific unit of work within a workflow or case.

A task MUST define:

- Task identifier.
- Owning workflow or case.
- Description.
- Required action.
- Responsible actor or authorized group.
- Required permission.
- Due date or timing rule where applicable.
- Required evidence.
- Completion criteria.
- Escalation policy.
- Status.

### 8.2 Task lifecycle

A task MAY use:

- Created.
- Available.
- Assigned.
- Accepted.
- In progress.
- Blocked.
- Submitted for review.
- Completed.
- Rejected.
- Cancelled.
- Expired.

The workflow owner MUST define the valid transitions.

### 8.3 Assignment versus authority

Assignment is not authorization.

A task assigned to a user MUST NOT automatically grant permission to access every record associated with the case.

The task system MUST evaluate access independently under UEP authorization policy.

### 8.4 Reassignment

Task reassignment MUST preserve:

- Previous assignee.
- New assignee.
- Reassigning actor.
- Reason.
- Time.
- Authorization evidence.

Reassignment MUST NOT erase previous responsibility or completed actions.

## 9. Approval and decision architecture

### 9.1 Approval authority

Every approval requirement MUST identify the authority permitted to approve it.

The approval rule MUST define:

- Authorized role or principal.
- Institutional scope.
- Resource scope.
- Permitted action.
- Purpose.
- Delegation conditions.
- Validity period.
- Required evidence.
- Separation-of-duties restrictions.

A job title alone MUST NOT establish approval authority.

### 9.2 Approval outcomes

Approval outcomes SHOULD distinguish:

- Approved.
- Rejected.
- Returned for additional information.
- Deferred.
- Withdrawn.
- Expired.
- Indeterminate.

The owning domain MUST define the meaning and consequences of each outcome.

### 9.3 Approval evidence

An approval MUST preserve:

- Approval identifier.
- Decision-maker identity.
- Decision timestamp.
- Relevant workflow and case.
- Applicable policy version.
- Authority basis.
- Delegation evidence where relevant.
- Decision outcome.
- Rationale where required.
- Supporting evidence references.

### 9.4 Approval is not execution

An approval authorizes a defined action. It does not prove that the action was executed.

For example:

- Approved refund does not mean money was returned.
- Approved admission does not mean enrollment is complete.
- Approved pickup does not mean the learner was transferred.
- Approved academic correction does not mean the authoritative record was updated.
- Approved payment does not mean settlement occurred.

The responsible domain MUST establish and record the actual outcome.

## 10. Separation of duties and dual control

### 10.1 General requirements

Workflows involving high-impact institutional decisions MUST enforce applicable separation-of-duties policies.

A single actor MUST NOT perform incompatible roles merely because the workflow engine allows the assignment.

### 10.2 Examples

Potentially incompatible duties include:

- Requesting and approving a refund.
- Creating and approving a scholarship award.
- Entering and independently verifying a financial adjustment.
- Creating and approving an academic result correction.
- Initiating and approving a privileged access grant.
- Requesting and authorizing sensitive data disclosure.
- Recording and independently confirming a high-risk safeguarding action.

### 10.3 Dual control

Where dual control is required, the workflow MUST verify that the required approvals come from distinct authorized actors.

Multiple accounts controlled by the same principal MUST NOT automatically satisfy independence requirements.

The applicable policy MUST define acceptable independence evidence.

## 11. Delegation and temporary responsibility

Delegation MUST follow UEP authorization and policy rules.

A delegation MUST define:

- Delegating authority.
- Delegate identity.
- Institution.
- Resource or case scope.
- Permitted actions.
- Purpose.
- Start and expiration.
- Revocation conditions.
- Applicable policy.
- Required evidence.

A delegate MUST NOT receive broader authority than the delegator possesses.

Temporary task assignment MUST NOT be interpreted as permanent delegation of institutional authority.

Expired or revoked delegation MUST NOT authorize subsequent transitions.

## 12. Deadlines, timers and escalation

### 12.1 Deadline definition

A workflow MAY define deadlines for:

- Task acceptance.
- Task completion.
- Approval.
- Evidence submission.
- Review.
- Response.
- Escalation.
- Case resolution.

Each deadline MUST define its clock basis and applicable calendar.

### 12.2 International and institutional calendars

Deadline calculations MUST account for the approved institutional calendar, jurisdiction, time zone, holidays, and applicable business-day rules.

A client device's local clock MUST NOT independently determine authoritative deadline status.

### 12.3 Escalation

Escalation MUST identify:

- Trigger condition.
- Responsible authority.
- Recipient.
- Escalation level.
- Deadline.
- Required action.
- Evidence.
- Failure behavior.

Escalation MUST NOT silently transfer institutional decision authority to an unauthorized person.

### 12.4 Unacknowledged escalation

Sending a notification MUST NOT be treated as successful escalation.

The workflow MUST distinguish:

- Notification created.
- Notification dispatched.
- Notification delivered.
- Notification acknowledged.
- Responsibility accepted.
- Required action completed.

Critical workflows MUST define fallback and further escalation when acknowledgement or action does not occur.

## 13. Workflow evidence and provenance

### 13.1 Evidence requirements

Material workflow decisions and transitions MUST be supported by appropriate evidence.

Evidence MAY include:

- Signed approval.
- Verified document.
- Domain event reference.
- System-generated observation.
- Human attestation.
- External authority response.
- Communication acknowledgement.
- Physical handover confirmation.
- Financial provider evidence.

### 13.2 Evidence provenance

Evidence MUST preserve applicable provenance, including:

- Source.
- Actor or service principal.
- Institution.
- Device where relevant.
- Source record identifier.
- Event identifier.
- Timestamp.
- Verification status.
- Applicable authorization.
- Integrity information.

### 13.3 Evidence is not automatically truth

The existence of an uploaded document, signed message, notification, or external response MUST NOT automatically establish that the underlying institutional action occurred.

The responsible domain determines whether evidence satisfies its acceptance criteria.

### 13.4 Rejected and disputed evidence

Rejected, disputed, or quarantined evidence MUST be handled according to the relevant domain policy.

Material evidence MUST NOT be silently erased merely because it was rejected.

## 14. Notifications and communication

### 14.1 Notification boundary

Notifications communicate workflow information.

They do not independently execute workflow transitions or establish institutional outcomes.

### 14.2 Notification states

The platform MUST distinguish:

- Created.
- Queued.
- Dispatched.
- Delivered.
- Acknowledged.
- Failed.
- Expired.
- Escalated.

Where relevant, a separate state MUST indicate whether the recipient accepted responsibility or completed the requested action.

### 14.3 Privacy

Notifications MUST disclose only the minimum information required for their purpose.

Sensitive case details SHOULD NOT appear in unprotected notification previews.

### 14.4 Duplicate delivery

Notification delivery MUST support idempotency and duplicate handling.

A repeated notification MUST NOT create duplicate approvals, payments, case transitions, or other material effects.

## 15. Cross-domain workflow orchestration

### 15.1 Domain authority

A workflow MAY coordinate multiple authoritative domains.

It MUST NOT directly mutate another domain's authoritative records outside the approved domain interface.

### 15.2 Domain contracts

Every participating domain MUST define:

- Supported commands.
- Accepted events.
- Required authorization.
- Ownership boundary.
- Idempotency requirements.
- Response semantics.
- Error behavior.
- Reconciliation behavior.

### 15.3 Distributed workflow

Long-running workflows MAY use asynchronous orchestration and compensating actions.

The workflow engine MUST distinguish:

- Request submitted.
- Transport acknowledged.
- Domain accepted responsibility.
- Domain processing.
- Domain completed successfully.
- Domain rejected.
- Outcome indeterminate.

A timeout MUST NOT be interpreted as proof that an action failed.

### 15.4 Compensation

Where a multi-domain workflow partially succeeds, the workflow definition MUST specify whether compensation is possible.

Compensation MUST be a new authorized action with its own evidence.

It MUST NOT silently erase a previously accepted event or financial effect.

### 15.5 Reconciliation

Indeterminate operations MUST enter a reconciliation process.

The system MUST NOT blindly retry operations that could create duplicate material effects.

## 16. Cross-institution workflows

Cross-institution workflows MUST preserve institutional authority boundaries.

They MUST identify:

- Initiating institution.
- Participating institutions.
- Record-owning institution.
- Authorized initiating actor.
- Receiving authority.
- Permitted purpose.
- Data categories.
- Disclosure authorization.
- Recipient obligations.
- Effective period.
- Evidence and audit requirements.

A shared workflow instance MUST NOT imply that every participant can view the complete case.

Each institution MUST receive only the information and authority explicitly permitted.

Record ownership changes MUST follow the separate ownership-transfer process.

## 17. Safeguarding-critical workflows

Safeguarding workflows MUST comply with the UEP Constitution, UEP Safeguarding Architecture, and applicable safeguarding decisions.

### 17.1 Authority and confidentiality

Safeguarding cases MUST have restricted access and explicit accountability.

Ordinary workflow configuration MUST NOT weaken safeguarding requirements.

### 17.2 Classroom and learner handover

Classroom safeguarding workflows MUST preserve the distinction between:

- Scheduled handover.
- Authorized pickup.
- Arrival of the receiving party.
- Identity and authorization verification.
- Acceptance of responsibility.
- Actual transfer.
- Exception or escalation.

A scheduled pickup MUST NOT be treated as completed transfer.

An acknowledgement MUST NOT be treated as proof of handover.

### 17.3 Persistent alerts and dedicated terminal

Where required by UEP safeguarding architecture, the dedicated Classroom Safeguarding Terminal (CST) MUST maintain the required persistent visual alert behavior.

A workflow notification or transient mobile message MUST NOT replace a required physical room-level safeguarding alert.

### 17.4 Outages and exceptions

Network, identity-provider, workflow-engine, or cloud-service failure MUST NOT automatically authorize learner release or transfer.

Approved fallback procedures MUST preserve the required identity checks, authority checks, responsibility evidence, escalation, and reconciliation.

### 17.5 Independent evidence

A workflow's successful completion state MUST be supported by the required safeguarding evidence from the responsible domain.

## 18. Offline and degraded workflow execution

### 18.1 Offline workflow eligibility

Only workflows approved for offline execution MAY continue operating offline.

Each workflow MUST declare which actions may be performed without central connectivity.

### 18.2 Offline authorization

Offline authorization MUST follow UEP-ADR-007.

A cached role, previous login, task assignment, or device possession MUST NOT independently authorize an offline action.

### 18.3 Offline evidence

Offline workflow actions MUST preserve:

- Workflow and case identifiers.
- Actor and device identity.
- Institution and tenant scope.
- Workflow definition version.
- Local event identity.
- Local ordering evidence.
- Authorization grant evidence.
- Time uncertainty where relevant.
- Required supporting evidence.

### 18.4 Reconciliation

Upon reconnection, the system MUST validate offline evidence against applicable policy, ownership, authorization, integrity, version, and idempotency rules.

An offline action MUST NOT become authoritative solely because it was successfully queued.

### 18.5 High-impact restrictions

High-impact financial, identity, academic, and safeguarding operations MUST require online authorization unless an explicitly approved high-assurance offline profile permits the action.

## 19. Automation and AI-assisted workflows

### 19.1 Automation boundary

Automation MAY:

- Route tasks.
- Check completeness.
- Validate document formats.
- Calculate deadlines.
- Detect missing evidence.
- Generate summaries.
- Recommend assignments.
- Identify possible workflow delays.
- Prepare draft communications.
- Suggest next actions.

Automation MUST NOT acquire authority merely by participating in a workflow.

### 19.2 AI decision support

AI MAY assist authorized human decision-makers.

AI output MUST remain distinguishable from:

- Human approval.
- Official institutional decisions.
- Verified source evidence.
- Authoritative domain events.

### 19.3 High-impact decisions

AI MUST NOT independently make high-impact institutional decisions where human accountability or legally required review applies.

Examples include:

- Admission rejection.
- Academic misconduct findings.
- Disciplinary outcomes.
- Safeguarding determinations.
- Scholarship withdrawal.
- Financial penalties.
- Access restrictions affecting fundamental learner participation.

Applicable laws and approved institutional policies may impose additional restrictions.

### 19.4 Tool execution

An AI model MUST NOT execute workflow actions using ambient permissions.

Every proposed action MUST be evaluated under the normal UEP authorization model.

Human approval MUST be required where policy classifies the action as requiring human control.

### 19.5 Auditability

AI-assisted actions MUST preserve the model identity, relevant version, source references, recommendation or output, human review, authorization, and resulting domain action where required.

## 20. Workflow analytics and reporting

Workflow analytics MAY report:

- Active cases.
- Task backlog.
- Time to acceptance.
- Time to completion.
- Escalation rates.
- Approval delays.
- Rejection rates.
- Indeterminate outcomes.
- Reconciliation backlog.
- Service performance.

Analytics MUST distinguish operational observations from interpretations and predictions.

Performance metrics MUST NOT automatically become disciplinary judgments about staff or learners.

Reports MUST respect the same authorization and privacy boundaries as source records.

## 21. Privacy, retention and data protection

Workflow and case records MUST follow UEP privacy and retention requirements.

The architecture MUST distinguish:

- Case metadata.
- Task metadata.
- Supporting documents.
- Sensitive evidence.
- Approval records.
- Audit records.
- Notification content.
- Analytics.
- Derived summaries.

Retention MUST be defined by record category and applicable legal requirements.

Closing a case MUST NOT automatically delete records that must be retained.

Conversely, workflow history MUST NOT justify indefinite retention of unnecessary personal information.

Legal holds, correction, erasure, restriction, and portability MUST follow the relevant UEP privacy architecture.

## 22. Security and privileged administration

Workflow administration MUST use least privilege.

The following powers MUST be separately controlled where risk requires:

- Defining workflows.
- Publishing workflows.
- Changing approval rules.
- Assigning privileged roles.
- Reassigning sensitive cases.
- Viewing restricted evidence.
- Overriding a blocked transition.
- Closing or reopening critical cases.
- Exporting case records.
- Modifying escalation policies.

Privileged overrides MUST be justified, time-limited where appropriate, and audited.

A tenant administrator MUST NOT automatically gain institutional decision authority or unrestricted case access.

## 23. Reliability, recovery and operational continuity

### 23.1 Durable execution

Workflow state transitions and material evidence MUST be durably recorded according to the relevant reliability profile.

A user interface MUST NOT report an operation as completed merely because the client submitted a request.

### 23.2 Failure handling

The workflow engine MUST define behavior for:

- Duplicate commands.
- Delayed responses.
- Service timeouts.
- Partial domain completion.
- Queue failures.
- Invalid evidence.
- Expired authorization.
- Policy changes.
- Infrastructure outages.
- Corrupt workflow state.
- Failed notifications.

### 23.3 Recovery

Recovery MUST preserve workflow identity, domain events, authorization evidence, and prior decisions.

The system MUST reconcile indeterminate operations before declaring material workflows complete.

### 23.4 Queue management

Asynchronous workflow queues MUST support:

- Durable message handling.
- Idempotent processing.
- Bounded retries.
- Dead-letter preservation.
- Authorized replay.
- Backlog monitoring.
- Ordering requirements where applicable.
- Duplicate and collision detection.

Replaying a workflow message MUST NOT create duplicate financial, academic, safeguarding, or other material effects.

## 24. Interoperability and extensibility

Workflow definitions and execution contracts MUST be documented and versioned.

External integrations MUST NOT bypass authorization, institutional ownership, or domain validation.

Third-party workflow extensions MUST use approved interfaces and scoped permissions.

Extensions MUST NOT:

- Modify constitutional rules.
- Disable mandatory safeguarding controls.
- Grant themselves institutional authority.
- Bypass separation of duties.
- Read unrelated cases.
- Directly modify authoritative records outside approved contracts.

Independent implementations MUST be able to integrate with UEP-compatible workflow interfaces without depending on OmniEd source code.

## 25. Verification and conformance

Implementations MUST demonstrate the following behaviors.

### 25.1 Identity and authority

- An unassigned actor MUST NOT access a restricted case.
- A task assignment MUST NOT automatically grant record access.
- An expired delegation MUST NOT authorize approval.
- A tenant administrator MUST NOT gain institutional decision authority by default.
- A user from Institution A MUST NOT mutate Institution B's case.
- A service principal MUST NOT impersonate a human approver.

### 25.2 Workflow integrity

- Invalid state transitions MUST be rejected.
- A client-supplied completion status MUST NOT establish authoritative completion.
- A workflow version change MUST NOT rewrite prior approval evidence.
- Duplicate commands MUST NOT create duplicate material effects.
- An indeterminate domain response MUST trigger reconciliation.
- A rejected or disputed transition MUST preserve required evidence.

### 25.3 Approvals and separation of duties

- An unauthorized actor MUST NOT approve a restricted operation.
- The same actor MUST NOT satisfy dual-control requirements where distinct actors are required.
- A delegate MUST NOT exceed the delegator's authority.
- Revoked delegation MUST prevent subsequent approval.
- Approval MUST NOT be represented as proof of execution.

### 25.4 Safeguarding

- Scheduled pickup MUST NOT be represented as completed handover.
- Acknowledgement MUST NOT be treated as completed transfer.
- Required persistent CST alerts MUST remain active until the defined resolution conditions are met.
- Network outage MUST NOT automatically authorize learner release.
- Missing required safeguarding evidence MUST prevent unauthorized completion.

### 25.5 Offline and reliability

- Expired offline authorization MUST reject or quarantine the relevant action according to policy.
- Duplicate offline submissions MUST NOT create duplicate effects.
- Conflicting offline transitions MUST be reconciled.
- A timeout MUST NOT be treated as confirmed failure.
- Recovery MUST preserve audit and workflow history.

### 25.6 Privacy and data rights

- Restricted case content MUST NOT appear in unauthorized notifications.
- Case exports MUST respect institutional authority.
- Retention and deletion rules MUST apply to workflow attachments and derived summaries.
- Legal holds MUST be respected.
- Search and analytics MUST not expose restricted case information.

### 25.7 AI and automation

- AI MUST NOT bypass the approval process.
- Unauthorized tool execution MUST be denied.
- AI-generated recommendations MUST remain distinguishable from official decisions.
- High-impact decisions MUST follow the required human-review policy.
- Prompt injection MUST NOT create unauthorized workflow actions.

## 26. Alternatives considered

### 26.1 One universal workflow for every institution

Rejected.

Institutions differ in governance, legal obligations, academic structures, and operational processes.

OmniEd should provide reusable workflow primitives and governed templates rather than impose one universal business process.

### 26.2 Allow every domain to implement unrelated workflow engines

Rejected as the default.

Independent domain workflows may be necessary, but the platform needs consistent contracts for identity, authorization, evidence, lifecycle, notifications, and interoperability.

### 26.3 Treat workflow status as authoritative domain status

Rejected.

Workflow completion and domain outcomes are separate concepts. Treating them as interchangeable creates significant integrity and accountability risks.

### 26.4 Allow administrators to override every transition

Rejected.

Administrative authority does not automatically include authority to bypass domain policy, separation of duties, or safeguarding controls.

### 26.5 Let AI autonomously execute all workflow actions

Rejected.

Automation must remain within explicit delegated authority and cannot independently establish institutional accountability.

## 27. Consequences

### Positive consequences

- Institutional processes become reusable and auditable.
- Work ownership and accountability become explicit.
- Approval and execution are distinguishable.
- Cross-domain coordination becomes more reliable.
- Cross-institution collaboration can occur without erasing authority boundaries.
- Offline workflows can preserve evidence without falsely claiming authoritative completion.
- AI and automation remain within defined permission boundaries.
- Workflow failure and recovery become observable.

### Costs and trade-offs

- Workflow definitions require governance and version control.
- Complex approvals increase process overhead.
- Cross-domain orchestration requires reconciliation.
- Fine-grained permissions increase implementation complexity.
- Evidence retention requires storage and privacy controls.
- Offline execution requires explicit risk classification.
- Institutions must maintain accountable workflow owners.

These costs are accepted to preserve institutional accountability and reliable execution.

## 28. Open questions requiring governance

1. Which workflow capabilities are mandatory in the minimum OmniEd deployment profile?
2. Which standard workflow templates should OmniEd provide?
3. What workflow definition format should be adopted?
4. What migration rules apply to active workflow instances?
5. Which workflows require dual control by default?
6. Which workflow categories may be executed offline?
7. What deadlines and escalation profiles should be standardized?
8. What constitutes sufficient evidence for workflow completion in each domain?
9. What level of workflow administration may be delegated to tenant operators?
10. Which AI-assisted workflow actions require mandatory human approval?
11. What conformance tests are mandatory for independent implementations?
12. How should cross-institution workflow participation be represented in interoperable contracts?

These questions do not authorize weakening UEP constitutional, privacy, authorization, or safeguarding requirements.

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

Changes affecting institutional authority, privacy, safeguarding, financial accountability, academic decisions, or constitutional requirements MUST receive the appropriate governance review.

## 30. Final architectural rule

**OmniEd workflow orchestration coordinates authorized work; it does not create institutional authority or manufacture successful outcomes. Every material decision, approval, execution, and completion must be established by the responsible authority and supported by appropriate evidence.**