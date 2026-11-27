# OmniEd Notification and Communication Architecture

**Document ID:** OMNIED-ARCH-NOTIFICATION-001
**Document title:** OmniEd Notification and Communication Architecture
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

This document establishes the architecture for notifications, messaging, institutional communications, alerts, reminders, announcements, and communication workflows across OmniEd.

OmniEd must support communication between educational institutions and their authorized communities while preserving privacy, safeguarding, institutional authority, accessibility, and accountability.

Communication must work across different devices, networks, languages, jurisdictions, and levels of digital access.

The architecture defines:

- Notification categories and priorities.
- Communication identities and recipient resolution.
- Authorization and consent.
- Delivery channels.
- Message lifecycle and delivery evidence.
- Acknowledgement and action completion.
- Critical safeguarding alerts.
- Escalation and fallback.
- Parent, guardian, learner, and staff communication.
- Institutional announcements.
- Secure messaging.
- Offline and low-bandwidth communication.
- Multilingual communication.
- Privacy and retention.
- External communication providers.
- Communication audit and observability.
- Verification and conformance.

## 2. Architectural position

Communication is a platform capability, but communication authority belongs to the responsible institutional domain and authorized actor.

OmniEd MUST distinguish a communication request from the business event or action that caused it.

A notification MUST NOT independently establish that:

- A person received information.
- A person read information.
- A person understood information.
- A person acknowledged information.
- A person accepted responsibility.
- A safeguarding handover occurred.
- An institutional decision was completed.
- A requested action was performed.

### 2.1 Foundational rules

1. Every communication MUST have an identifiable purpose and initiating authority.
2. Every protected recipient MUST be resolved through trusted identity and relationship information.
3. A relationship MUST NOT automatically grant unrestricted communication access.
4. Communication MUST respect tenant and institutional boundaries.
5. Sensitive content MUST use an approved communication channel.
6. Delivery status MUST NOT be confused with acknowledgement or completion.
7. Critical alerts MUST have defined escalation and fallback behavior.
8. Communication failure MUST NOT silently erase the underlying business obligation.
9. Recipients MUST be able to distinguish official institutional communications from unverified external messages.
10. Communication preferences MUST NOT override mandatory safeguarding or legally required notices.
11. All material communication activity MUST preserve appropriate provenance.
12. AI-generated communication MUST remain subject to human and institutional accountability.

## 3. Scope

### 3.1 Included capabilities

This architecture covers:

- Push notifications.
- In-application notifications.
- SMS.
- Email.
- Voice notifications where approved.
- Institutional announcements.
- Secure direct messaging.
- Group communications.
- Reminders.
- Workflow notifications.
- Safeguarding alerts.
- Emergency communications.
- Delivery tracking.
- Acknowledgement.
- Escalation.
- Communication preferences.
- Templates.
- Translation and localization.
- Communication history.
- External communication providers.
- Offline notification queues.

### 3.2 Excluded capabilities

This document does not independently define:

- UEP event semantics.
- UEP authorization policy.
- Institutional safeguarding procedures.
- Legal notice requirements.
- Domain-specific workflow decisions.
- External telecommunications regulation.

Those remain governed by the relevant UEP and OmniEd specifications and applicable law.

## 4. Communication categories

OmniEd MUST classify communications by purpose, sensitivity, urgency, and required recipient action.

### 4.1 Operational notifications

Examples:

- Application status changes.
- Enrollment reminders.
- Schedule changes.
- Assignment deadlines.
- Routine administrative updates.

### 4.2 Academic communications

Examples:

- Assessment availability.
- Results publication.
- Teacher feedback.
- Learning progress.
- Academic calendar updates.

Academic communications MUST respect the responsible institution's authority over official academic records.

### 4.3 Financial communications

Examples:

- Fee assessments.
- Payment instructions.
- Receipts.
- Outstanding balances.
- Refund updates.
- Scholarship decisions.

A payment reminder MUST NOT be treated as proof that an obligation is valid or that payment is outstanding. The financial domain remains authoritative.

### 4.4 Safeguarding communications

Examples:

- Authorized pickup requests.
- Learner handover alerts.
- Missing learner escalation.
- Approved emergency contacts.
- Safety-related notifications.

Safeguarding communications MUST follow the dedicated UEP safeguarding architecture and applicable institutional procedures.

### 4.5 Emergency communications

Examples:

- Campus evacuation.
- Immediate safety instructions.
- Severe operational disruption.
- Emergency closure.

Emergency communications MUST use an approved priority and escalation profile.

### 4.6 General announcements

Examples:

- Institutional notices.
- Events.
- Calendar updates.
- Policy announcements.
- Community information.

General announcements MUST NOT expose restricted recipient lists or private information.

## 5. Communication authority and ownership

### 5.1 Initiating authority

Every communication MUST identify the actor, domain, or approved system process that initiated it.

The initiating authority MUST have permission to issue the relevant communication.

### 5.2 Institutional ownership

Communications sent on behalf of an institution MUST identify the responsible institution.

A platform operator MUST NOT independently issue institutional decisions or impersonate institutional officials.

### 5.3 Domain ownership

The domain that owns the underlying business process MUST define the meaning and conditions of its notifications.

Examples:

- Admissions owns admission status communications.
- Finance owns payment obligation communications.
- Academic records owns official result publication.
- Safeguarding owns safeguarding workflow notifications.
- Attendance owns attendance-related communications.

The notification service MUST NOT invent domain outcomes.

### 5.4 Platform responsibility

The communication platform MAY manage:

- Channel selection.
- Message formatting.
- Delivery attempts.
- Retry behavior.
- Provider routing.
- Delivery evidence.
- Communication preferences.
- Escalation orchestration.

It MUST NOT independently change the authoritative business state.

## 6. Recipient identity and relationship resolution

### 6.1 Recipient identity

Recipients MUST be resolved using trusted identity and contact information.

The system MUST distinguish:

- Person.
- Account.
- Device.
- Contact address.
- Communication endpoint.
- Institutional membership.
- Relationship.
- Authorized representative.

### 6.2 Parent and guardian relationships

Parent, guardian, legal guardian, emergency contact, pickup authority, and financial sponsor MUST remain distinct relationship types.

Possessing one relationship MUST NOT automatically authorize every communication category.

### 6.3 Learner-specific scope

Access to communications about a learner MUST be governed by the applicable learner relationship, institutional authority, age-related rules, privacy restrictions, and jurisdictional requirements.

A guardian's authority over one learner MUST NOT automatically extend to unrelated learners.

### 6.4 Multiple institutions

A person may belong to multiple institutions.

Communication authorization MUST be evaluated independently for each institutional context.

Membership in Institution A MUST NOT grant access to private communications from Institution B.

### 6.5 Recipient changes

Changes to relationships, memberships, legal authority, contact details, or communication permissions MUST affect future communication eligibility according to applicable policy.

Revocation MUST be propagated to queued and scheduled communications where required.

## 7. Communication authorization

### 7.1 Authorization requirement

Every protected communication MUST be authorized before dispatch.

The authorization decision SHOULD consider:

- Initiating actor.
- Responsible institution.
- Recipient identity.
- Recipient relationship.
- Communication category.
- Resource or learner scope.
- Purpose.
- Sensitivity.
- Applicable consent or legal basis.
- Current policy.
- Delegation.
- Channel restrictions.

### 7.2 Consent and lawful basis

Consent MUST NOT be treated as the only possible legal basis for every institutional communication.

The system MUST distinguish consent, legal obligation, institutional responsibility, legitimate purpose, emergency authority, and other applicable lawful bases.

The relevant institution or accountable authority MUST determine the applicable basis.

### 7.3 Communication preferences

Users MAY manage permitted preferences such as:

- Preferred language.
- Preferred channel.
- Quiet hours.
- Nonessential announcements.
- Routine reminder frequency.
- Accessibility preferences.

Preferences MUST NOT suppress communications that applicable law, safeguarding policy, or an approved emergency profile requires.

### 7.4 Sensitive communications

Sensitive communications MUST use approved channels and appropriate recipient verification.

The system SHOULD avoid placing unnecessary sensitive information in SMS, email subject lines, push notification previews, or shared-device lock screens.

### 7.5 Shared devices

Where a device may be shared, notification previews MUST minimize exposure of private information.

## 8. Communication channels

### 8.1 In-application notifications

In-application notifications SHOULD provide a secure destination for detailed information.

Opening a notification MUST trigger a fresh authorization check before protected content is displayed.

### 8.2 Push notifications

Push notifications MAY provide timely alerts.

They MUST NOT be treated as reliable proof of delivery, reading, or acknowledgement.

Sensitive payloads SHOULD be minimized and direct users to authenticated content.

### 8.3 SMS

SMS MAY support low-bandwidth and basic-device communication.

Sensitive information MUST NOT be disclosed through SMS unless an approved risk and privacy profile explicitly permits it.

SMS delivery reports MUST NOT establish that the intended person read or understood the message.

### 8.4 Email

Email MAY support formal notices and routine communications.

Sensitive content SHOULD be delivered through authenticated links or approved secure attachments where appropriate.

Email delivery MUST NOT automatically establish legal receipt or acknowledgement.

### 8.5 Voice communication

Voice calls or automated voice notifications MAY be supported for approved use cases.

The system MUST distinguish call initiation, connection, answer, message playback, recipient confirmation, and action completion where evidence is available.

### 8.6 Physical and local alerts

Certain safeguarding and operational alerts require physical, locally observable behavior.

A digital push notification MUST NOT replace mandatory dedicated Classroom Safeguarding Terminal (CST) functionality.

The CST's persistent visual or LED alert requirements MUST remain governed by the UEP safeguarding architecture.

## 9. Message lifecycle and delivery evidence

### 9.1 Lifecycle

A communication MAY use the following lifecycle:

1. Drafted.
2. Validated.
3. Authorized.
4. Queued.
5. Dispatched.
6. Provider accepted.
7. Delivered, where verifiable.
8. Acknowledged, where required.
9. Action completed, where applicable.
10. Failed, expired, cancelled, or escalated.

Not every communication requires every state.

### 9.2 State meanings

- **Dispatched:** OmniEd initiated delivery through a channel.
- **Provider accepted:** The external or internal delivery provider accepted the request.
- **Delivered:** The channel provided evidence of delivery to an endpoint, within the limits of that channel.
- **Acknowledged:** An authorized recipient performed the required acknowledgement action.
- **Action completed:** The responsible domain established that the requested action occurred.
- **Failed:** The communication could not be delivered under the defined delivery policy.
- **Indeterminate:** Available evidence cannot establish the outcome.

### 9.3 No false completion

A notification MUST NOT be marked acknowledged merely because:

- It was dispatched.
- A provider accepted it.
- A device received a push payload.
- An email server accepted it.
- An SMS provider reported delivery.
- A recipient opened an unrelated application screen.

### 9.4 Acknowledgement identity

Where acknowledgement is required, the system MUST preserve the identity of the acknowledging actor and the relevant communication.

Acknowledgement MUST be authorized and traceable.

### 9.5 Action completion

Action completion MUST be established by the domain responsible for that action.

A communication service MUST NOT independently declare a safeguarding transfer, payment, academic approval, or other business operation complete.

## 10. Priority and escalation

### 10.1 Priority classes

OmniEd SHOULD define communication priority classes such as:

- Informational.
- Routine.
- Important.
- Urgent.
- Critical.

The responsible domain MUST define the appropriate classification.

### 10.2 Priority behavior

Priority MAY determine:

- Channel selection.
- Delivery retry frequency.
- Escalation timing.
- Recipient routing.
- Monitoring.
- Acknowledgement requirements.
- Fallback behavior.

Priority MUST NOT bypass recipient authorization or privacy restrictions.

### 10.3 Escalation

Critical and selected urgent communications MUST have explicit escalation policies.

An escalation policy SHOULD define:

- Triggering condition.
- Responsible authority.
- Escalation recipient.
- Time threshold.
- Alternate channel.
- Fallback procedure.
- Completion criteria.
- Audit evidence.

### 10.4 Escalation authority

The communication platform MAY execute an approved escalation workflow.

It MUST NOT independently invent an emergency contact or grant a person access to restricted information.

### 10.5 Unacknowledged communications

Where acknowledgement is required, failure to acknowledge within the defined period MUST trigger the applicable escalation or safe fallback.

The absence of acknowledgement MUST NOT be interpreted as consent or approval.

## 11. Safeguarding and learner handover communications

### 11.1 Safeguarding priority

Safeguarding communication MUST follow the mandatory UEP safeguarding architecture.

It MUST NOT be reduced to an ordinary notification or messaging feature.

### 11.2 Pickup and handover

The system MUST distinguish:

- Pickup scheduled.
- Authorized person present.
- Identity and authority verified.
- Receiving party accepted responsibility.
- Transfer completed.
- Cancelled.
- Rejected.
- Exception or escalation.

A pickup notification MUST NOT establish that a learner has been released.

A recipient acknowledgement MUST NOT establish completed handover.

### 11.3 CST integration

CST-related alerts MUST remain connected to the room's mandatory safeguarding workflow.

The communication platform MUST preserve the required persistent visual or LED alert behavior and the approved operational fallback.

### 11.4 Outage behavior

Loss of network, notification provider, or central application MUST NOT automatically authorize learner release.

The institution MUST use its approved fallback procedure, preserve required evidence, and reconcile offline activity when connectivity returns.

### 11.5 Escalation evidence

Safeguarding escalation MUST preserve:

- Learner and institution scope.
- Initiating actor.
- Recipient or attempted recipient.
- Authorization evidence.
- Communication channel.
- Delivery attempts.
- Acknowledgement evidence.
- Escalation steps.
- Final domain outcome.

## 12. Secure messaging

### 12.1 Scope

OmniEd MAY support direct and group messaging for authorized institutional purposes.

### 12.2 Access control

Messaging access MUST be governed by:

- Institutional membership.
- Relevant relationship.
- Group membership.
- Communication purpose.
- Resource scope.
- Applicable privacy restrictions.

### 12.3 Group messaging

Group membership MUST be explicitly managed.

A user MUST NOT automatically gain access to historical private messages merely by joining a group unless the applicable policy permits it.

### 12.4 Attachments

Attachments MUST be subject to:

- File validation.
- Malware scanning where applicable.
- Access controls.
- Retention policy.
- Classification.
- Size limits.
- Secure storage.
- Download authorization.

### 12.5 Message integrity

The system SHOULD preserve message identity, author, timestamps, relevant edits, and delivery evidence.

Material corrections or removals MUST follow approved retention and audit requirements.

### 12.6 Moderation and safeguarding

Institutional messaging MUST support approved reporting, moderation, safeguarding escalation, and evidence-preservation workflows.

Monitoring MUST remain lawful, proportionate, transparent where required, and access-controlled.

## 13. Templates and institutional identity

### 13.1 Templates

Communication templates SHOULD be versioned and governed.

Templates MUST identify their owning institution or platform authority.

### 13.2 Variable substitution

Dynamic fields MUST be validated and escaped according to the output channel.

Template rendering MUST NOT allow untrusted content to inject executable instructions or unauthorized links.

### 13.3 Official identity

Institutional communications SHOULD identify the issuing institution and approved communication origin.

OmniEd MUST NOT make unverified external messages appear officially endorsed.

### 13.4 Template approval

Templates used for sensitive, financial, legal, emergency, or safeguarding communications MUST receive the required institutional approval.

### 13.5 Template changes

Changes MUST preserve version history and identify the version used for a material communication.

## 14. Multilingual and accessible communication

### 14.1 Language selection

Communication language SHOULD follow approved recipient preferences and institutional policy.

The platform MUST NOT assume that a person's language is determined by their name, nationality, location, or institution.

### 14.2 Translation

Translated communications MUST preserve the meaning and authority of the original message.

Material legal, academic, financial, or safeguarding communications SHOULD use reviewed translations where required.

### 14.3 AI translation

AI-generated translation MUST NOT silently alter institutional decisions, legal meaning, or safeguarding instructions.

High-impact translations MUST follow an approved review process.

### 14.4 Accessibility

Communication MUST support applicable accessibility requirements.

This includes:

- Screen reader compatibility.
- Keyboard navigation.
- Clear language.
- Captions or transcripts where appropriate.
- Sufficient contrast.
- Accessible links and controls.
- Non-color-only status indicators.
- Alternative communication formats.

### 14.5 Alternative channels

Where a recipient cannot use a particular channel, the institution SHOULD provide an approved alternative.

## 15. Offline and low-bandwidth communication

### 15.1 Low-bandwidth design

Communication payloads SHOULD be efficient and avoid unnecessary attachments or repeated content.

### 15.2 Offline queues

The system MAY queue authorized communications while offline.

Queued communications MUST preserve their original authority, recipient scope, and intended delivery conditions.

### 15.3 Authorization freshness

Queued communications MUST be re-evaluated before dispatch when required by sensitivity, expiry, revocation, or policy changes.

### 15.4 Expired communications

Time-sensitive messages MUST have explicit expiry or validity rules.

An expired message MUST NOT be delivered as though it were current.

### 15.5 Offline acknowledgement

Offline acknowledgement MUST preserve actor, device, time evidence, communication identity, and relevant authorization context.

It MUST be reconciled according to UEP offline and synchronization rules.

### 15.6 Local alerts

Critical local safeguarding alerts MUST remain functional according to their approved local operational profile even when central connectivity is unavailable.

## 16. External communication providers

### 16.1 Provider integration

OmniEd MAY integrate with SMS, email, push, voice, and other communication providers.

### 16.2 Provider-neutral boundary

Provider-specific interfaces MUST remain behind controlled adapters.

The authoritative communication lifecycle MUST remain defined by OmniEd and the responsible domain.

### 16.3 Provider data disclosure

Providers MUST receive only the data necessary to deliver the authorized communication.

Provider access MUST follow applicable processor, retention, security, and data protection obligations.

### 16.4 Provider failure

Provider failure MUST be visible and handled through bounded retries or approved fallback channels.

The system MUST NOT claim delivery when the provider outcome is unknown.

### 16.5 Provider substitution

Replacing a provider MUST NOT change institutional authority, message identity, retention rules, or acknowledgement semantics.

## 17. Privacy, security and retention

### 17.1 Data minimization

Communications MUST contain only information necessary for their purpose.

### 17.2 Confidentiality

Private communications MUST be protected in transit and at rest according to approved security profiles.

### 17.3 Access control

Message history MUST be subject to current authorization.

A previously authorized recipient MUST NOT retain unrestricted future access after their authority is revoked.

### 17.4 Communication logs

Communication logs SHOULD record sufficient metadata to establish operational and accountability evidence without unnecessarily duplicating sensitive message content.

### 17.5 Retention

Message content, delivery evidence, attachments, and audit records MUST have appropriate retention rules.

An append-only audit trail MUST NOT justify retaining all message content indefinitely.

### 17.6 Legal and institutional holds

Where lawful and authorized, communications may be subject to preservation requirements.

Holds MUST be scoped and reviewed.

### 17.7 Security incidents

Unauthorized disclosure, compromised accounts, provider breaches, and message tampering MUST trigger approved incident response procedures.

## 18. Abuse prevention and recipient protection

OmniEd MUST protect recipients against misuse of communication capabilities.

Controls SHOULD include:

- Sender authorization.
- Rate limits.
- Anti-spam controls.
- Duplicate suppression.
- Suspicious link detection.
- Attachment validation.
- Impersonation protection.
- Reporting mechanisms.
- Block and restriction controls where appropriate.
- Abuse investigation.
- Emergency override governance.

Bulk messaging MUST require explicit scope and authority.

The platform MUST NOT allow an integration or extension to use institutional communication privileges for unrelated advertising or unauthorized data collection.

## 19. Communication reliability and observability

### 19.1 Reliability

Each communication category SHOULD define service expectations appropriate to its urgency and risk.

No universal delivery guarantee SHOULD be assumed across all external channels.

### 19.2 Metrics

The platform SHOULD monitor:

- Messages queued.
- Dispatch success.
- Provider acceptance.
- Delivery evidence.
- Delivery latency.
- Failed attempts.
- Retry volume.
- Acknowledgement rates.
- Escalation rates.
- Expired messages.
- Provider health.
- Offline queue depth.
- Critical alert status.

### 19.3 Critical alert monitoring

Critical safeguarding communications MUST have operational monitoring appropriate to their risk.

### 19.4 Correlation

Related communications MUST support correlation with their originating workflow or event.

Correlation identifiers MUST NOT replace unique communication or event identities.

### 19.5 Incident response

Communication incidents MUST preserve evidence of attempted delivery, provider responses, retries, and escalation outcomes.

## 20. Verification and conformance

Implementations MUST demonstrate the following behaviors.

### 20.1 Authorization and recipient scope

- An unrelated guardian MUST NOT receive a learner's restricted communications.
- A relationship in one institution MUST NOT authorize access in another institution.
- Revoked membership MUST prevent unauthorized future communication.
- A forged recipient identifier MUST NOT expand access.
- A platform administrator MUST NOT automatically gain access to private messages.
- An extension MUST NOT send institutional communications outside its approved scope.

### 20.2 Delivery and acknowledgement

- Provider acceptance MUST NOT be represented as confirmed delivery.
- Delivery MUST NOT be represented as acknowledgement.
- Acknowledgement MUST NOT be represented as action completion.
- Duplicate delivery MUST NOT create duplicate business effects.
- Unknown provider outcomes MUST remain indeterminate.

### 20.3 Safeguarding

- A pickup notification MUST NOT authorize learner release.
- Acknowledgement MUST NOT complete a handover.
- Loss of connectivity MUST NOT bypass mandatory safeguarding verification.
- Missing or unhealthy CST coverage MUST be detected and escalated.
- Critical local alerts MUST follow their approved offline profile.
- Unacknowledged critical alerts MUST trigger defined escalation.

### 20.4 Privacy and security

- Sensitive content MUST NOT be exposed in unauthorized push previews.
- Shared-device notifications MUST follow approved privacy controls.
- Unauthorized recipients MUST NOT retrieve message history.
- Expired or revoked communication authority MUST be enforced.
- Provider integrations MUST receive minimum required data.
- Communication secrets MUST NOT appear in logs.

### 20.5 Reliability

- Failed delivery MUST be observable.
- Retries MUST be bounded.
- Expired communications MUST NOT be sent as current.
- Offline acknowledgements MUST preserve provenance.
- Provider substitution MUST preserve communication semantics.

### 20.6 Accessibility and localization

- Critical information MUST be available through accessible formats.
- Language selection MUST respect approved preferences and policy.
- Translations MUST preserve material meaning.
- Communication status MUST NOT depend solely on color or sound.

## 21. Alternatives considered

### 21.1 Treat every notification as a completed action

Rejected.

Notification delivery is not proof of business completion.

### 21.2 Use one communication channel for everything

Rejected.

Different recipients, risks, networks, and purposes require different approved channels.

### 21.3 Allow platform-wide unrestricted messaging

Rejected.

Communication must remain institutionally scoped and authorized.

### 21.4 Depend entirely on external providers

Rejected.

Provider delivery is useful but does not replace institutional workflow, local safeguarding requirements, or authoritative lifecycle evidence.

### 21.5 Allow communication preferences to suppress every message

Rejected.

Mandatory notices and critical safeguarding or emergency communications may require delivery under applicable policy and law.

## 22. Consequences

### Positive consequences

- Communication authority remains explicit.
- Delivery evidence becomes meaningful.
- Critical alerts receive defined escalation.
- Safeguarding remains separate from ordinary messaging.
- Recipient privacy is protected.
- Multiple channels can be supported without changing domain authority.
- Low-bandwidth and offline communication are possible.
- Provider substitution becomes safer.
- Communication outcomes become auditable.

### Costs and trade-offs

- Multiple delivery channels increase operational complexity.
- Delivery evidence differs between providers.
- Recipient preferences require governance.
- Critical escalation requires reliable operational procedures.
- Message retention requires careful privacy controls.
- Multilingual communication requires translation governance.
- Offline messaging requires authorization freshness and reconciliation.

These costs are accepted to preserve communication reliability and institutional accountability.

## 23. Open questions requiring governance

1. Which communication priority profiles will be standardized?
2. What delivery and acknowledgement guarantees apply to each priority?
3. Which channels are approved for each sensitive data category?
4. What communication retention schedules apply to message content and metadata?
5. What minimum provider security assurance is required?
6. What mandatory escalation profiles apply to safeguarding and emergency alerts?
7. Which communications require verified recipient acknowledgement?
8. What rules govern communications to minors and guardians across jurisdictions?
9. Which translation workflows require human review?
10. What official sender verification mechanisms will be supported?
11. What offline communication capabilities are mandatory for institutional deployments?
12. What provider outage fallback profiles must institutions maintain?

No open question authorizes weakening UEP constitutional, authorization, privacy, or safeguarding requirements.

## 24. Approval and change control

This document is proposed for architecture review.

It MUST NOT be represented as formally approved until the designated governance authority records:

- Approval decision.
- Approving authority.
- Approval date.
- Approved version.
- Conditions or exceptions.
- Related UEP dependencies.
- Required conformance changes.

Changes affecting safeguarding, recipient authority, privacy, emergency communications, or institutional accountability MUST receive appropriate governance review.

## 25. Final architectural rule

**OmniEd communication must preserve the difference between sending, delivery, acknowledgement, acceptance of responsibility, and completion of the underlying action. No message, notification, provider response, or digital acknowledgement may independently replace the authoritative institutional process it communicates.**