# UEP-ADR-003 — Mandatory Classroom Safeguarding Terminal Coverage

**Document ID:** UEP-ADR-003
**Title:** Mandatory Classroom Safeguarding Terminal Coverage
**Record status:** Canonical source decision record
**Decision status:** Established mandatory safeguarding requirement — formal ADR approval unverified
**Version:** 0.1.0
**Date proposed:** 2026-11-19 (canonical record creation; original proposal date not established)
**Date decided:** Not formally decided
**Owner:** UEP protocol architecture; governance assignment pending
**Approver:** UEP governance authority; not yet constituted
**Authority scope:** UEP protocol safeguarding requirements
**Primary source:** UEP-SAFEGUARDING-ARCHITECTURE.md, Section 20.4, ADR-003
**Related specifications:** UEP Constitution; Safeguarding Architecture; Identity and Tenancy; Authorization and Policy; Event and Audit; Reliability Architecture
**Supersedes:** None
**Superseded by:** None

---

## 1. Purpose

This record establishes the canonical decision record for the mandatory requirement that every classroom and supervised activity room where students are present has its own dedicated, trusted Classroom Safeguarding Terminal (CST).

The CST provides a room-bound safeguarding endpoint for persistent visual alerts, staff interaction, handover coordination, offline evidence preservation and device-health monitoring.

This requirement is a safeguarding control, not a user-interface preference or optional deployment feature.

This ADR records the existing architectural requirement. It does not claim that a formal UEP governance authority has approved the decision.

## 2. Context and problem

Safeguarding workflows can fail when critical alerts depend only on personal phones, ordinary application notifications, staff memory, intermittent connectivity or informal communication.

A notification delivered to an individual device does not establish that the responsible room received the alert.

A staff acknowledgement does not establish that a required action or physical handover occurred.

A room without a functioning safeguarding endpoint can become invisible to centralized monitoring and escalation.

The architecture therefore requires a dedicated, trusted endpoint for each in-scope classroom and supervised activity room.

## 3. Established mandatory requirement

Every classroom and supervised activity room where students are present MUST have its own dedicated, trusted Classroom Safeguarding Terminal.

The requirement is room-specific.

A terminal assigned to one room does not satisfy the coverage requirement for another room.

A shared staff phone, personal device, browser tab, ordinary computer notification or general-purpose application interface does not substitute for the dedicated terminal.

The requirement applies to the safeguarding coverage of the room, not merely to the existence of a device somewhere within the institution.

## 4. Required terminal capabilities

Each CST must provide the following capabilities:

1. **Room-bound identity:** The terminal has an enrolled identity associated with its assigned classroom or supervised activity room.
2. **Persistent visual notification:** Safeguarding alerts remain visibly presented until the applicable workflow permits their resolution.
3. **Dedicated physical indicator:** The terminal provides a physical LED or equivalent dedicated visible hardware indicator for relevant safeguarding alerts.
4. **Authenticated staff interaction:** Staff actions are attributable to authenticated actors and evaluated against the applicable institutional and workflow authorization.
5. **Acknowledgement distinction:** Acknowledging an alert is not represented as completing the underlying action or handover.
6. **Offline evidence preservation:** Connectivity loss does not silently discard locally captured safeguarding evidence or convert an unknown state into a completed state.
7. **Health monitoring:** The platform can determine and report terminal enrollment, availability and relevant health status.
8. **Secure enrollment and updates:** Terminal enrollment, identity, configuration and software updates are controlled and auditable.
9. **Controlled manual fallback:** A documented fallback process exists for terminal failure, outage, maintenance or other exceptional conditions.

These capabilities are cumulative. A device that lacks one of the required capabilities does not satisfy the complete CST contract merely because it can display a notification.

## 5. Coverage and deployment semantics

CST coverage is measured against the actual set of classrooms and supervised activity rooms where students are present.

The institution must maintain an authoritative mapping between:

- The institution and relevant campus or site.
- The classroom or supervised activity room.
- The room identity and operational status.
- The assigned CST identity.
- The terminal enrollment and health state.
- The responsible institutional authority.
- Applicable fallback and escalation procedures.

A room must not be counted as covered solely because a terminal is registered in the institution inventory.

The terminal must be correctly assigned, securely enrolled, operational and capable of performing the required safeguarding functions.

Room reassignment, terminal replacement, decommissioning and temporary room use must preserve coverage and auditability.

## 6. Alert lifecycle and human responsibility

The CST supports a safeguarding workflow. It does not replace the responsibility of authorized staff.

The system must distinguish at least:

- Alert created.
- Alert delivered or presented to the relevant room.
- Alert acknowledged by an authenticated actor.
- Required action initiated.
- Required action completed with appropriate evidence.
- Alert resolved under the applicable workflow.

These states are not interchangeable.

In particular:

- Sending is not delivery.
- Delivery is not acknowledgement.
- Acknowledgement is not action.
- Action initiation is not completion.
- Completion requires the evidence and authorization defined by the applicable workflow.

An alert must remain visible or escalate according to the applicable safeguarding policy until the required resolution conditions are met.

## 7. Handover and transfer safety

Where a safeguarding workflow involves the transfer of a student between responsible persons, the platform must distinguish the relevant lifecycle states.

The architecture must not collapse scheduled handover, physical presence, authorization, acceptance and completed transfer into one status.

At minimum, the workflow must distinguish:

1. Scheduled.
2. Present.
3. Authorized.
4. Accepted.
5. Transferred.

A scheduled handover is not a completed transfer.

An acknowledgement is not proof that the receiving person accepted responsibility.

The system must retain the evidence required to establish who authorized, accepted and completed the transfer, under the applicable policy and authorization rules.

The CST provides the room-level safeguarding endpoint through which relevant alerts and staff interactions can be presented and recorded. The terminal itself does not grant authority to release or receive a student.

## 8. Outage, offline operation and fallback

A terminal outage, power interruption, network failure or service disruption does not make the coverage requirement optional.

The institution must have a documented and operational fallback process that:

- Identifies the affected room and terminal.
- Makes the degraded safeguarding state visible.
- Identifies the responsible staff and escalation path.
- Preserves required evidence and timestamps.
- Prevents an unavailable or unknown state from being represented as completed.
- Defines the permitted manual procedures and their authorization.
- Records actions taken during the outage.
- Requires reconciliation after service restoration.
- Verifies that normal terminal coverage has been restored.

Offline operation must preserve evidence without treating locally recorded actions as automatically authoritative. Synchronization must apply identity, authorization, provenance, integrity and conflict-validation rules.

The system must not silently discard conflicting or unverifiable evidence.

## 9. Security and trust requirements

Each CST must have a controlled device identity and enrollment lifecycle.

Implementations must distinguish:

- Device identity from human identity.
- Device trust from actor authorization.
- Successful authentication from permission to perform an action.
- A valid cryptographic signature from proof that the action was authorized.
- A terminal health signal from proof that the safeguarding workflow completed.

Terminal credentials must be protected and revocable.

Device replacement, loss, compromise, reassignment and decommissioning must trigger the applicable security and audit procedures.

A compromised or untrusted terminal must not be allowed to impersonate another room or silently submit authoritative safeguarding actions.

## 10. Health monitoring and operational assurance

The institution and platform must be able to identify:

- Missing room coverage.
- Unenrolled terminals.
- Incorrect room assignments.
- Offline or unreachable terminals.
- Failed or degraded hardware indicators.
- Stale health signals.
- Failed updates or enrollment.
- Unreconciled offline evidence.
- Unresolved safeguarding alerts.

Monitoring must distinguish a confirmed healthy state from an unknown or stale state.

A terminal must not be treated as operational merely because its last known health report was successful.

Operational dashboards and alerts must support escalation to responsible institutional personnel.

## 11. Configuration and exception boundaries

Ordinary institutional configuration, application settings, user preferences or deployment convenience must not disable the mandatory CST coverage requirement.

A configuration option may select among permitted implementation choices only where those choices preserve the required safeguarding outcome.

A room-specific exception, where legally and operationally permissible, must not be invented by an application administrator or silently inferred from missing device inventory.

Any lawful exception process must be explicitly defined by the applicable governing authority, narrowly scoped, justified, time-bounded where appropriate, documented and auditable.

No exception may be treated as approved merely because the platform permits a configuration change.

## 12. Decision and approval status

The Safeguarding Architecture identifies ADR-003 as a mandatory rule requiring a dedicated CST for every classroom and supervised activity room where students are present.

The repository evidence reviewed for this canonical record does not establish a constituted UEP approving authority or a formal approval record for this ADR.

Accordingly:

- The mandatory CST requirement remains established in the current safeguarding architecture.
- UEP-ADR-003 is the canonical identifier for this decision subject.
- The requirement is not an optional feature or ordinary deployment preference.
- No formal approval date or approving authority is asserted.
- This ADR does not retrospectively approve its source specification.
- The absence of formal ADR approval evidence does not convert the substantive safeguarding requirement into an optional control.

**Decision status:** Established mandatory safeguarding requirement — formal ADR approval unverified.

## 13. Verification and conformance implications

An implementation or conformance assessment should verify that:

1. Every in-scope classroom and supervised activity room has its own dedicated CST.
2. A terminal assigned to one room cannot satisfy coverage for another room.
3. A staff phone or ordinary application notification cannot substitute for the CST.
4. The CST has a room-bound identity and controlled enrollment.
5. Persistent visual alerts and a dedicated physical indicator function as specified.
6. Staff interactions are authenticated and authorized.
7. Acknowledgement cannot be mistaken for action completion.
8. Handover states remain distinct and evidence-based.
9. Outage activates the required fallback and escalation process.
10. Offline evidence is preserved and validated before acceptance.
11. Terminal health monitoring distinguishes healthy, degraded, unavailable and unknown states.
12. Ordinary configuration cannot disable mandatory room coverage.
13. Device replacement and revocation preserve room identity and audit history.
14. Missing or failed CST coverage is detected and escalated.

These are verification requirements. This ADR does not claim that an implementation has passed them or that certification has been granted.

## 14. Dependencies and relationships

- UEP Constitution and its authority hierarchy.
- UEP Safeguarding Architecture, Section 20.4, ADR-003.
- UEP Identity and Tenancy.
- UEP Authorization and Policy.
- UEP Event and Audit.
- UEP Reliability Architecture.
- UEP Offline and Synchronization contracts.
- UEP-ADR-002, tenant and institutional ownership semantics.
- UEP-ADR-015, reliability and continuity requirements.

This ADR does not replace detailed CST device, workflow, event, authorization, offline or reliability contracts.

## 15. Review and change control

This record must be reviewed when:

- The CST coverage model changes.
- A safeguarding assessment identifies a gap in room-level protection.
- Terminal identity, enrollment or hardware indicator requirements change.
- Handover lifecycle semantics change.
- Offline or outage procedures change.
- Applicable law or safeguarding obligations change.
- Conformance testing identifies an unsafe ambiguity.
- A proposed exception or alternative implementation is considered.

Changes must preserve the mandatory safeguarding outcome, identify affected specifications and implementations, and retain the approval evidence required by the applicable governance process.

## 16. Final rule

Every classroom and supervised activity room where students are present MUST have its own dedicated, trusted Classroom Safeguarding Terminal.

A phone is not a substitute.

A notification is not proof of delivery.

An acknowledgement is not completion.

A scheduled handover is not a transfer.

An outage does not remove the safeguarding obligation.

A configuration setting cannot silently disable mandatory coverage.

The CST requirement is a foundational UEP safeguarding control.

---

**End of UEP-ADR-003 — Mandatory Classroom Safeguarding Terminal Coverage**
