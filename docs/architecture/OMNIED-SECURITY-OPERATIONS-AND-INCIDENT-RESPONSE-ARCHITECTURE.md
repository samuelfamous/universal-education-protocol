# OmniEd Security Operations and Incident Response Architecture

**Document ID:** OMNIED-ARCH-SECOPS-001
**Document title:** OmniEd Security Operations and Incident Response Architecture
**Version:** 0.1.0
**Document status:** Proposed for architecture review
**Decision status:** Proposed architecture; not formally approved
**Date proposed:** 2026-11-18
**Date decided:** Not yet decided
**Owner:** OmniEd platform architecture and security architecture
**Approver:** OmniEd security and architecture governance authority; not yet assigned
**Authority scope:** OmniEd application and platform security operations, subject to the Universal Education Protocol (UEP)

---

## 1. Purpose

This document establishes the architecture for security operations, security monitoring, incident detection, investigation, containment, response, recovery, vulnerability management, and security assurance across OmniEd.

OmniEd may process highly sensitive information relating to learners, children, parents, guardians, educators, employees, institutions, financial transactions, academic records, and safeguarding activities.

A security failure may affect:

- Learner safety.
- Institutional confidentiality.
- Academic integrity.
- Financial integrity.
- Identity and access systems.
- Institutional operations.
- Legal and regulatory obligations.
- Trust between institutions and their communities.

Security therefore cannot be treated as a one-time implementation activity. It must operate continuously throughout the platform lifecycle.

## 2. Architectural position

Security operations are a continuous institutional and platform responsibility.

The architecture MUST support prevention, detection, investigation, containment, recovery, and learning.

Security operations MUST preserve the separation between:

- Platform security authority.
- Infrastructure operations.
- Tenant administration.
- Institutional governance.
- Domain-specific authority.
- Independent investigation and oversight.

An infrastructure administrator MUST NOT automatically become an institutional data authority.

A security analyst MUST NOT automatically gain unrestricted access to learner records.

A security alert MUST NOT automatically establish that a person committed misconduct.

### 2.1 Foundational rules

1. Security controls MUST be designed into the platform rather than added only after deployment.
2. Every security-sensitive operation MUST have an identifiable actor or service identity.
3. Privileged access MUST be explicitly authorized, limited, monitored, and reviewable.
4. Security evidence MUST preserve integrity and provenance.
5. Incident response MUST protect institutional and tenant boundaries.
6. Containment MUST avoid unnecessarily destroying evidence.
7. Recovery MUST restore trustworthy operation, not merely application availability.
8. Security monitoring MUST minimize unnecessary personal-data exposure.
9. Security incidents MUST have accountable owners and defined response procedures.
10. Critical safeguarding and institutional operations MUST have approved continuity procedures.
11. External providers and extensions MUST remain within their approved trust boundaries.
12. Security controls MUST be independently verifiable.

## 3. Scope

### 3.1 Included capabilities

This architecture covers:

- Security monitoring.
- Security event collection.
- Threat detection.
- Alert triage.
- Incident classification.
- Incident response.
- Incident containment.
- Evidence preservation.
- Digital investigation.
- Privileged access monitoring.
- Vulnerability management.
- Patch management.
- Security configuration management.
- Credential compromise response.
- Device compromise response.
- Supply-chain incidents.
- Third-party security incidents.
- Data breach response.
- Recovery and restoration.
- Security testing.
- Security exercises.
- Lessons learned.
- Institutional security reporting.

### 3.2 Excluded capabilities

This document does not independently define:

- UEP cryptographic primitives.
- UEP identity semantics.
- UEP authorization policy.
- Jurisdiction-specific breach notification deadlines.
- Law-enforcement powers.
- Institutional disciplinary procedures.
- Domain-specific safeguarding investigation rules.

Those remain governed by UEP specifications, applicable law, and authorized institutional policies.

## 4. Security responsibility model

### 4.1 Platform security authority

Responsible for platform-level security architecture, security controls, vulnerability coordination, platform incident management, and security assurance.

### 4.2 Infrastructure operator

Responsible for approved infrastructure operations, availability, infrastructure monitoring, and technical containment within its authorized scope.

Infrastructure operation MUST NOT imply institutional ownership of hosted information.

### 4.3 Tenant administrator

Responsible for approved tenant-level configuration and administration.

Tenant administration MUST NOT automatically grant access to every institution or learner record within a tenant.

### 4.4 Institutional security authority

Responsible for institution-specific security policy, institutional incident coordination, and decisions requiring institutional authority.

### 4.5 Domain owner

Responsible for the integrity, security requirements, and incident consequences of records and processes owned by that domain.

### 4.6 External providers

External processors and service providers MUST have documented security responsibilities and incident notification obligations.

### 4.7 Independent oversight

Where required by law, policy, or risk, investigations MUST involve an appropriately independent authority.

## 5. Security governance

### 5.1 Governance responsibilities

Security governance SHOULD establish:

- Security policies.
- Risk ownership.
- Control requirements.
- Security roles.
- Incident escalation.
- Vulnerability response expectations.
- Exception approval.
- Security assurance.
- Audit requirements.
- Third-party security obligations.

### 5.2 Risk acceptance

Security risk MUST be accepted by an authorized accountable authority.

Developers, infrastructure operators, and individual administrators MUST NOT silently accept institutional or regulatory risks outside their authority.

### 5.3 Security exceptions

Exceptions MUST identify:

- Control affected.
- Reason.
- Scope.
- Risk assessment.
- Compensating controls.
- Approving authority.
- Start date.
- Expiry date.
- Review date.
- Revocation conditions.

Exceptions MUST NOT weaken UEP constitutional or mandatory safeguarding requirements.

### 5.4 Separation of duties

Sensitive security operations SHOULD require independent approval or review.

The same person SHOULD NOT independently request, approve, execute, and certify a high-impact security exception.

## 6. Security monitoring architecture

### 6.1 Monitoring objectives

Security monitoring SHOULD identify:

- Unauthorized access.
- Privilege escalation.
- Credential compromise.
- Unusual authentication behavior.
- Cross-tenant access attempts.
- Cross-institution access attempts.
- Data exfiltration.
- Unusual bulk exports.
- Suspicious administrative operations.
- Policy bypass attempts.
- Device compromise indicators.
- Cryptographic failures.
- Malicious integrations.
- Extension abuse.
- Data integrity anomalies.
- Service disruption.
- Backup and recovery manipulation.

### 6.2 Monitoring sources

Approved monitoring sources MAY include:

- Authentication events.
- Authorization decisions.
- Audit records.
- API gateway events.
- Application security events.
- Infrastructure events.
- Database security events.
- Device and endpoint security events.
- Network telemetry.
- Key-management events.
- Integration events.
- Extension execution events.
- Backup and recovery events.
- Security scanner findings.

### 6.3 Source identity

Every collected security event SHOULD identify its originating service, device, actor, tenant or institutional context where appropriate, event time, and collection time.

### 6.4 Monitoring integrity

Security telemetry MUST be protected against unauthorized modification, deletion, and unauthorized access.

### 6.5 Monitoring limitations

Absence of an alert MUST NOT be interpreted as proof that no security incident occurred.

## 7. Security event and alert classification

### 7.1 Security event

A recorded occurrence relevant to security monitoring.

### 7.2 Security alert

A signal indicating that an event or pattern may require investigation.

### 7.3 Security finding

An assessed observation supported by evidence.

### 7.4 Security incident

An event or series of events that has been assessed as causing or presenting a material threat to confidentiality, integrity, availability, safety, or compliance.

### 7.5 Security breach

A confirmed unauthorized disclosure, alteration, destruction, loss, or access event, as defined by applicable policy and law.

### 7.6 Classification

Incidents SHOULD be classified by:

- Severity.
- Scope.
- Affected assets.
- Affected institutions.
- Data sensitivity.
- Safety implications.
- Operational impact.
- Confidence.
- Containment urgency.
- Legal and regulatory implications.

### 7.7 Severity

Severity classes SHOULD be defined through governance.

A high-volume event is not necessarily high severity, and a single exposed safeguarding record may be critical.

## 8. Security incident lifecycle

An incident MAY progress through:

1. Detected.
2. Reported.
3. Triage.
4. Classified.
5. Assigned.
6. Investigating.
7. Containment in progress.
8. Contained.
9. Eradication in progress.
10. Recovery in progress.
11. Monitoring.
12. Resolved.
13. Closed.
14. Reopened.

### 8.1 State semantics

- **Detected:** A potential security concern has been identified.
- **Reported:** A person or system has submitted an incident report.
- **Triage:** The event is being assessed for credibility, scope, and urgency.
- **Classified:** An authorized assessment has assigned an incident category and severity.
- **Assigned:** An accountable response owner has been designated.
- **Investigating:** Evidence is being collected and assessed.
- **Containment in progress:** Approved actions are being taken to limit impact.
- **Contained:** Immediate uncontrolled impact has been limited according to the response plan.
- **Eradication in progress:** The underlying cause or malicious presence is being removed.
- **Recovery in progress:** Trusted services and operations are being restored.
- **Monitoring:** Recovery is being observed for recurrence or residual impact.
- **Resolved:** Required response and recovery criteria have been met.
- **Closed:** Authorized closure and required review have been completed.
- **Reopened:** New evidence or recurrence requires further investigation.

### 8.2 No automatic closure

An alert MUST NOT be closed merely because:

- The triggering service restarted.
- A user changed a password.
- An external provider reported recovery.
- A monitoring signal stopped.
- A system became reachable.

Closure MUST follow defined criteria and preserve supporting evidence.

## 9. Incident reporting and intake

### 9.1 Reporting channels

OmniEd SHOULD support approved reporting by:

- Security monitoring systems.
- Institutional administrators.
- Staff.
- Learners or guardians where appropriate.
- External providers.
- Security researchers.
- Internal support teams.
- Independent auditors.

### 9.2 Report identity

The system SHOULD preserve the reporter identity where known and permitted.

Anonymous reporting MAY be supported where appropriate.

### 9.3 Report validation

Reports MUST be assessed before being treated as confirmed findings.

### 9.4 Confidentiality

Security reports MUST be accessible only to authorized personnel.

### 9.5 Reporter protection

Institutions SHOULD define protections against retaliation for good-faith security reporting, subject to applicable law and policy.

## 10. Incident triage and investigation

### 10.1 Triage

Triage SHOULD determine:

- What happened.
- When it may have happened.
- Which systems are affected.
- Which institutions may be affected.
- Whether personal information is involved.
- Whether learner safety is at risk.
- Whether compromise is ongoing.
- Whether evidence may be lost.
- What containment authority is required.

### 10.2 Investigation scope

Investigations MUST be limited to an authorized purpose and scope.

### 10.3 Evidence handling

Evidence MUST preserve:

- Source.
- Collection actor or service.
- Collection time.
- Relevant event time.
- Integrity information.
- Chain-of-custody information where required.
- Access history.
- Handling actions.
- Known limitations.

### 10.4 Investigation access

Investigators MUST receive only the access necessary for their assigned investigation.

Security investigation access MUST NOT become unrestricted general access to institutional records.

### 10.5 Independent review

High-impact investigations SHOULD receive independent review where required by risk, governance, or law.

### 10.6 Attribution

An alert or technical indicator MUST NOT be treated as conclusive proof that a named person committed an act.

Identity attribution MUST account for shared devices, stolen credentials, compromised accounts, delegated access, service identities, and technical uncertainty.

## 11. Containment architecture

### 11.1 Containment authority

Containment actions MUST be authorized according to their scope and impact.

### 11.2 Available controls

Approved controls MAY include:

- Revoking credentials.
- Suspending accounts.
- Restricting devices.
- Blocking integrations.
- Disabling compromised extensions.
- Isolating services.
- Restricting network access.
- Suspending data exports.
- Revoking signing keys.
- Rotating secrets.
- Restricting affected workflows.
- Suspending compromised deployment artifacts.

### 11.3 Scope limitation

Containment MUST be limited to the smallest safe scope where practical.

A single institution's incident SHOULD NOT automatically disrupt unrelated institutions unless a shared risk justifies broader action.

### 11.4 Safety-preserving containment

Containment MUST consider learner safety and institutional continuity.

Disabling a service MUST NOT silently remove mandatory safeguarding protections.

### 11.5 Emergency containment

Emergency containment MAY use pre-approved authority for urgent threats.

Such actions MUST preserve justification, actor identity, time, scope, and post-action review.

## 12. Credential, identity and key compromise

### 12.1 Credential compromise

Suspected compromised credentials MUST be assessed and restricted according to risk.

### 12.2 Device compromise

Compromised devices MUST be suspended or restricted according to the relevant device lifecycle.

### 12.3 Signing-key compromise

Key compromise MUST trigger the approved key lifecycle and trust-recovery procedures.

### 12.4 Revocation

Revocation MUST account for:

- Affected key or credential.
- Scope.
- Effective time.
- Distribution.
- Observed enforcement.
- Offline devices.
- Previously accepted evidence.
- Retrospective verification.

### 12.5 Historical evidence

Compromise MUST NOT silently rewrite previously accepted audit or event history.

Affected evidence MUST be assessed and, where necessary, marked for investigation or revalidation.

### 12.6 Recovery

Credential restoration MUST require the approved identity verification and authorization process.

## 13. Data breach and privacy incident response

### 13.1 Data breach assessment

The responsible authority MUST assess:

- Information involved.
- Affected individuals.
- Affected institutions.
- Data sensitivity.
- Exposure duration.
- Unauthorized recipients.
- Possible misuse.
- Jurisdiction.
- Applicable notification obligations.
- Containment and remediation.

### 13.2 Institutional ownership

The institution or legally accountable party MUST retain its responsibilities for institutional data.

Hosting or processing information MUST NOT automatically transfer breach accountability.

### 13.3 Notification authority

External notifications MUST be authorized by the responsible legal or institutional authority.

The platform MAY assist with evidence, affected-record identification, and notification workflows.

### 13.4 Notification evidence

Where notification is required, the system SHOULD preserve the authority, recipient, date, channel, content version, and delivery evidence.

### 13.5 No premature assurances

The platform MUST NOT describe a suspected incident as resolved or harmless before the required assessment is complete.

## 14. Vulnerability management

### 14.1 Vulnerability sources

Vulnerabilities MAY be identified through:

- Security testing.
- Code analysis.
- Dependency scanning.
- Infrastructure scanning.
- Penetration testing.
- External advisories.
- Vendor notifications.
- Security researchers.
- Incident investigations.

### 14.2 Vulnerability record

Each material vulnerability SHOULD record:

- Vulnerability ID.
- Affected component.
- Affected versions.
- Discovery source.
- Severity.
- Exploitability.
- Exposure.
- Potential impact.
- Mitigation.
- Remediation owner.
- Target date.
- Verification evidence.
- Closure status.

### 14.3 Risk-based prioritization

Remediation priority SHOULD consider exploitability, exposure, affected data, institutional impact, safety implications, and available mitigations.

### 14.4 Remediation

Fixes MUST be tested and verified before being represented as resolved.

### 14.5 Exceptions

Unremediated vulnerabilities MUST have an accountable risk owner, compensating controls, expiry, and review.

### 14.6 Disclosure

Vulnerability disclosure MUST follow an approved coordinated disclosure process.

## 15. Secure development and change operations

### 15.1 Secure development lifecycle

Development MUST incorporate security requirements, design review, code review, testing, and release verification.

### 15.2 Software supply chain

Production artifacts SHOULD have verifiable provenance.

The platform SHOULD maintain dependency inventories and assess third-party component risk.

### 15.3 Build integrity

Production releases MUST be protected against unauthorized modification.

### 15.4 Deployment authorization

Production deployment MUST require authorized approval and appropriate separation of duties.

### 15.5 Configuration security

Security-sensitive configuration MUST be versioned, access-controlled, and auditable.

### 15.6 Rollback

Rollback MUST NOT silently downgrade security controls, restore revoked credentials, or reintroduce known compromised artifacts.

## 16. Privileged access and administrative operations

### 16.1 Privileged identities

Privileged identities MUST be distinct from ordinary user identities where appropriate.

### 16.2 Least privilege

Privileged permissions MUST be limited by purpose, scope, duration, and accountable role.

### 16.3 Just-in-time access

High-impact administrative access SHOULD be time-limited and approved.

### 16.4 Privileged session monitoring

Privileged operations SHOULD be logged and monitored according to lawful and proportionate policy.

### 16.5 Break-glass access

Emergency access MUST:

- Have a defined trigger.
- Require justification.
- Be limited in scope and duration.
- Preserve actor and action evidence.
- Trigger appropriate review.
- Revoke temporary privileges when no longer required.

### 16.6 Database and infrastructure administrators

Infrastructure and database administrators MUST NOT automatically acquire permission to read, modify, or export protected institutional information.

### 16.7 Privileged credential protection

Privileged credentials MUST use approved secure storage, rotation, and access controls.

## 17. Third-party and supply-chain incident response

### 17.1 Provider dependencies

OmniEd MUST maintain an inventory of material third-party dependencies and their security responsibilities.

### 17.2 Provider incident notification

Contracts or approved integration terms SHOULD require timely notification of relevant security incidents.

### 17.3 Provider compromise

Provider compromise MUST trigger assessment of:

- Data disclosed.
- Credentials shared.
- Integration permissions.
- Affected institutions.
- Available containment.
- Retention and deletion obligations.
- Downstream processors.

### 17.4 Extension compromise

A compromised extension MUST be capable of being disabled or revoked without granting it further access during shutdown.

### 17.5 Replacement

Provider replacement MUST preserve evidence and follow secure credential and integration lifecycle procedures.

## 18. Security incident response and safeguarding

### 18.1 Safety impact

Security incidents affecting safeguarding functions MUST be assessed as potential safety incidents, not merely IT service disruptions.

### 18.2 CST integrity

Compromise of a Classroom Safeguarding Terminal MUST trigger the approved device, credential, room coverage, and safeguarding fallback procedures.

### 18.3 Coverage

Loss of CST health or trust MUST be visible to the responsible institution and operational authority.

### 18.4 No unsafe fallback

A security incident MUST NOT cause the system to silently bypass learner handover verification or authorize release.

### 18.5 Physical and local operation

Approved local safeguarding controls MUST continue according to their dedicated operational profile during central service or network failure.

### 18.6 Reconciliation

Offline safeguarding evidence MUST be preserved and reconciled after recovery.

## 19. Recovery and restoration

### 19.1 Recovery objectives

Recovery MUST restore trustworthy operation, not merely service availability.

### 19.2 Recovery stages

Recovery SHOULD include:

1. Incident containment.
2. Trust and credential validation.
3. Infrastructure validation.
4. Configuration verification.
5. Data integrity verification.
6. Policy and authorization restoration.
7. Service restoration.
8. Queue and event reconciliation.
9. Domain validation.
10. Controlled resumption.
11. Post-recovery monitoring.

### 19.3 Backup integrity

Backup availability MUST NOT be treated as proof of backup integrity.

Restoration MUST verify the integrity and provenance of restored data and configuration.

### 19.4 Revoked credentials

Restoration MUST NOT reactivate revoked or compromised credentials.

### 19.5 Deletion and legal holds

Restoration MUST reapply applicable deletion, restriction, and legal-hold requirements.

### 19.6 Indeterminate transactions

Recovery MUST reconcile uncertain financial, academic, safeguarding, and other material operations before unsafe retries.

### 19.7 Recovery approval

High-impact restoration MUST require appropriate validation and authorization.

## 20. Security exercises and testing

### 20.1 Exercise types

The platform SHOULD support:

- Incident response tabletop exercises.
- Penetration testing.
- Vulnerability assessments.
- Access-control testing.
- Disaster recovery exercises.
- Key compromise simulations.
- Provider outage simulations.
- Cross-tenant isolation testing.
- Social engineering exercises where lawful and approved.
- Supply-chain compromise exercises.

### 20.2 Scope

Testing MUST have defined authorization, scope, timing, and safety controls.

### 20.3 Findings

Material findings MUST have accountable owners and remediation evidence.

### 20.4 Independence

High-risk environments SHOULD receive independent security assessment.

## 21. Security communications

### 21.1 Internal communication

Incident communications MUST be restricted to authorized recipients.

### 21.2 External communication

External statements MUST be authorized by the responsible authority.

### 21.3 Accuracy

Incident communications MUST distinguish confirmed facts, suspected impact, unknowns, and planned actions.

### 21.4 Sensitive information

Incident communications MUST minimize disclosure of personal, security-sensitive, and investigative information.

### 21.5 Communication lifecycle

Dispatch, provider acceptance, delivery, acknowledgement, and completion MUST remain distinct.

## 22. Security evidence and audit

### 22.1 Evidence preservation

Material security events MUST preserve sufficient evidence for investigation, accountability, and required review.

### 22.2 Audit separation

Security monitoring records and ordinary application activity MUST retain their distinct purposes and access controls.

### 22.3 Integrity

Security evidence MUST be protected against unauthorized alteration and deletion.

### 22.4 Access logging

Access to sensitive incident evidence MUST itself be auditable.

### 22.5 Retention

Security evidence MUST follow approved retention schedules and applicable legal obligations.

### 22.6 Evidence limitation

Cryptographic integrity MUST NOT be represented as proof that the underlying event was truthful or that the actor was authorized.

## 23. Security operations and service continuity

### 23.1 Operational ownership

Security operations MUST have defined ownership, escalation contacts, and coverage arrangements appropriate to the deployment profile.

### 23.2 Monitoring continuity

Loss of security monitoring MUST be detectable.

### 23.3 Degraded monitoring

When monitoring capabilities are degraded, the platform MUST communicate the limitation to the responsible authority.

### 23.4 Institutional continuity

Security containment and recovery MUST consider educational operations, learner safety, critical communications, and mandatory safeguarding controls.

### 23.5 Service restoration

Service restoration MUST follow approved recovery and authorization procedures.

## 24. Privacy and data protection

### 24.1 Monitoring minimization

Security monitoring MUST collect only information necessary for approved security purposes.

### 24.2 Sensitive monitoring data

Security logs may themselves contain personal or sensitive information and MUST be protected accordingly.

### 24.3 Purpose limitation

Security telemetry MUST NOT automatically be reused for employee productivity scoring, learner behavior profiling, or unrelated analytics.

### 24.4 Retention

Monitoring and incident records MUST have approved retention schedules.

### 24.5 Access

Investigative and monitoring data MUST be accessible only to authorized roles and processes.

### 24.6 Legal obligations

Data protection and incident response MUST account for applicable jurisdictional requirements.

## 25. Verification and conformance

Implementations MUST demonstrate the following behaviors.

### 25.1 Access and isolation

- Unauthorized privileged access MUST be denied and recorded.
- Tenant administration MUST NOT automatically grant institution-level record access.
- Cross-tenant access attempts MUST be detected or recorded according to the security profile.
- Investigators MUST receive only approved investigation scope.
- Break-glass use MUST be justified and reviewed.

### 25.2 Incident handling

- Material security alerts MUST have an accountable triage process.
- Incident state changes MUST preserve actor and time evidence.
- Incident closure MUST require defined criteria.
- Containment actions MUST preserve evidence where practical.
- Incident reopening MUST preserve prior history.

### 25.3 Credential and device security

- Revoked credentials MUST not regain authority after recovery.
- Compromised devices MUST follow the approved restriction lifecycle.
- Key compromise MUST trigger trust and evidence reassessment.
- Offline devices MUST not bypass revocation and freshness requirements.

### 25.4 Privacy and data breach

- Data breach assessment MUST preserve affected scope and evidence.
- Unauthorized access to incident evidence MUST be prevented.
- External breach notification MUST require responsible authority.
- Monitoring data MUST not be exposed through ordinary application reporting.

### 25.5 Recovery

- Restored systems MUST validate data integrity.
- Recovery MUST not reactivate compromised credentials.
- Deletion and legal-hold requirements MUST survive restoration.
- Indeterminate transactions MUST be reconciled before unsafe retry.
- Security monitoring restoration MUST be verified.

### 25.6 Safeguarding

- CST compromise MUST trigger the approved safeguarding fallback.
- Network failure MUST not authorize learner release.
- Loss of required CST coverage MUST be detected.
- Security containment MUST not silently remove mandatory safeguarding controls.

### 25.7 Supply chain

- Compromised extension credentials MUST be revocable.
- Untrusted production artifacts MUST be rejected.
- Vulnerability remediation MUST have verification evidence.
- Unauthorized deployment MUST be detectable.

## 26. Alternatives considered

### 26.1 Treat security as an infrastructure-only responsibility

Rejected.

Application, identity, institutional, data, device, and operational security are interconnected.

### 26.2 Allow unrestricted administrator access during incidents

Rejected.

Emergency response requires bounded authority, evidence, and review.

### 26.3 Automatically disable all institutions after one security incident

Rejected.

Containment MUST be proportionate to the affected trust boundary and risk unless broader containment is necessary.

### 26.4 Treat every alert as a confirmed incident

Rejected.

Alerts require triage, investigation, and evidence-based classification.

### 26.5 Restore services immediately after infrastructure recovery

Rejected.

Restoration without trust, integrity, policy, and credential validation may reintroduce compromise.

## 27. Consequences

### Positive consequences

- Security responsibilities become explicit.
- Incident handling becomes consistent and auditable.
- Privileged access receives stronger controls.
- Security evidence is preserved.
- Recovery includes trust restoration.
- Institutional boundaries remain protected.
- Safeguarding continuity is considered during security incidents.
- Third-party and supply-chain risk becomes manageable.
- Security assurance becomes measurable.

### Costs and trade-offs

- Continuous monitoring requires operational resources.
- Investigation requires trained personnel.
- Evidence preservation creates storage and privacy obligations.
- Independent testing increases cost.
- Containment may temporarily restrict legitimate operations.
- Recovery requires validation beyond basic service availability.
- Multi-institution deployments require coordinated incident responsibilities.

These costs are accepted because security failure can affect learners, institutions, and the integrity of the entire education platform.

## 28. Open questions requiring governance

1. Which incident severity classification will be standardized?
2. What minimum security monitoring capabilities are mandatory for each deployment profile?
3. Which incident response time objectives apply to critical services?
4. What independent security assessment frequency is required?
5. What evidence-retention periods apply to security incidents?
6. Which privileged operations require dual approval?
7. What third-party security assurance is mandatory?
8. Which breach notification responsibilities remain with institutions versus platform operators?
9. What minimum security operations coverage is required for hosted and self-managed deployments?
10. Which security events require automatic containment?
11. What evidence standards apply to forensic investigations?
12. What minimum CST security monitoring and recovery requirements must be standardized?

No open question authorizes weakening UEP constitutional, privacy, authorization, cryptographic, or safeguarding requirements.

## 29. Dependencies and related documents

### UEP foundational specifications

- UEP Constitution.
- UEP Identity and Tenancy Architecture.
- UEP Authorization and Policy Architecture.
- UEP Event and Audit Architecture.
- UEP Offline and Synchronization Architecture.
- UEP Privacy and Data Protection Architecture.
- UEP Threat Model and Security Risk Register.
- UEP Deployment and Infrastructure Architecture.
- UEP Reliability and Resilience Architecture.
- UEP Safeguarding Architecture.
- UEP Conformance and Verification Specification.

### UEP architecture decisions

- UEP-ADR-005 — Authorization Policy Evaluation and Decision Evidence.
- UEP-ADR-007 — Offline Authorization Grant Format and Freshness Limits.
- UEP-ADR-008 — Cryptographic Key and Device Credential Lifecycle.
- UEP-ADR-009 — Privacy Classification and Retention Schedules.
- UEP-ADR-011 — Classroom Safeguarding Terminal Enrollment and Health Contract.
- UEP-ADR-012 — Local Runtime and Edge Deployment Profile.
- UEP-ADR-014 — Extension Sandbox and Permission Model.
- UEP-ADR-015 — Reliability SLO, RPO and RTO Profiles.
- UEP-ADR-018 — Production Deployment Topology and Trust Boundaries.

### OmniEd architecture specifications

- OmniEd Institutional Governance and Organization Architecture.
- OmniEd Data Architecture and Information Governance.
- OmniEd API and Integration Architecture.
- OmniEd Workflow and Case Management Architecture.
- OmniEd Notification and Communication Architecture.
- OmniEd Reporting, Analytics and Institutional Intelligence Architecture.
- OmniEd Search and Discovery Architecture.
- OmniEd Safeguarding implementation architecture.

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

Material changes affecting incident authority, privileged access, breach handling, safeguarding continuity, or security evidence MUST receive appropriate governance review.

## 31. Final architectural rule

**OmniEd security operations must continuously protect institutional information, identities, devices, services, and workflows through controlled monitoring, evidence-based investigation, proportionate containment, and verified recovery. No administrator, investigator, provider, or automated security process may bypass institutional authority, privacy, or mandatory safeguarding requirements merely because a security incident has occurred.**