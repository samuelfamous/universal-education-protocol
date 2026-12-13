# OmniEd Local-First Platform Architecture

Status: Proposed — foundational architecture specification
Governing documents:
- PRODUCT-CONSTITUTION.md
- IMPLEMENTATION-INVENTORY.md
- DOMAIN-DEPENDENCY-ARCHITECTURE.md

## 1. Purpose

Define the common local-first architecture that allows OmniEd to operate
reliably in environments with:

- Expensive mobile data.
- Intermittent or unavailable internet.
- Low-bandwidth connections.
- Modest Android devices.
- Limited device storage and memory.
- Unreliable electricity.
- Shared institutional devices.
- Rural and underserved connectivity conditions.

Nigeria is an important design environment, but this architecture must
also serve other African countries and underserved communities globally.

Offline-first is a platform requirement, not a separate product feature.

The architecture must preserve institutional authority, security, privacy,
safeguarding, and data integrity when devices disconnect.

## 2. Core architectural decision

OmniEd applications must be able to perform approved work locally and
synchronize with authoritative services when connectivity becomes available.

The cloud is an important coordination and shared-service environment.
It must not be a prerequisite for every routine educational activity.

However, local availability does not automatically establish institutional
acceptance or authority.

The architecture distinguishes:

1. Local execution.
2. Local persistence.
3. Synchronization.
4. Authoritative evaluation.
5. Authoritative acceptance or rejection.

These are separate operations.

## 3. Logical architecture

### 3.1 Experience layer

Applications and interfaces:
- Learner application.
- Educator application.
- Classroom application.
- Guardian application.
- Institutional administration.
- Safeguarding and reception application.
- Transport staff application.
- Partner and developer interfaces.

Requirements:
- Remain responsive on modest devices.
- Display local, pending, synchronized, and rejected states clearly.
- Avoid requiring continuous network calls for routine navigation.
- Provide accessible and localized interfaces.
- Allow approved offline workflows.

### 3.2 Local application services

Responsibilities:
- Local application rules.
- Local workflow execution.
- Input validation.
- Local authorization checks.
- Local notifications and reminders.
- Local search and cached reference information.
- Queuing of permitted operations.

Local validation does not replace authoritative server validation.

### 3.3 Protected local data layer

Responsibilities:
- Encrypted local databases.
- Protected files and media.
- Local event and action queues.
- Cached reference data.
- Synchronization checkpoints.
- Device-specific security metadata.
- Retention and cleanup.

Requirements:
- Use platform-supported secure storage.
- Protect encryption keys using available device security facilities.
- Avoid storing unnecessary sensitive information.
- Apply access controls to shared devices.
- Protect local data when devices are lost or stolen.
- Define backup, restore, and device replacement behavior.
- Avoid placing secrets or sensitive data in logs.

The implementation must assess storage security on supported Android and
other target platforms rather than assume equivalent device protections.

### 3.4 Synchronization engine

Responsibilities:
- Detect connectivity availability.
- Queue permitted local operations.
- Transfer data incrementally.
- Resume interrupted transfers.
- Prioritize important synchronization.
- Track delivery and authoritative responses.
- Apply accepted remote changes.
- Detect incompatible changes.
- Expose synchronization health to the user and institution.

Synchronization must be idempotent and safe to retry.

A network timeout must not be interpreted as proof that the remote operation
failed. The client must be able to discover the authoritative outcome before
creating a new operation that could duplicate the original.

### 3.5 Authority and conflict layer

Responsibilities:
- Verify institutional and tenant scope.
- Validate current authority and policy evidence.
- Enforce operation-specific permissions.
- Detect stale authority.
- Detect conflicting evidence.
- Apply domain-specific conflict rules.
- Quarantine or reject unsafe submissions.
- Preserve a traceable decision history.

No last-write-wins rule may silently resolve authoritative conflicts.

### 3.6 Central services

Responsibilities:
- Shared identity and authority.
- Institutional coordination.
- Authoritative domain services.
- Policy and governance.
- Interoperability.
- Evidence and audit.
- Cross-institution workflows.
- Aggregated institutional reporting.
- Shared intelligence services where authorized.

Central services remain authoritative for operations assigned to them.

## 4. Local operation contract

Every domain must document an explicit local operation contract.

For each operation, define:

- Whether it is available offline.
- Whether it is read-only or modifies state.
- What local data is required.
- What authorization evidence is required.
- Whether local execution is provisional.
- Whether human approval is required.
- Whether connectivity is mandatory.
- Maximum permitted offline duration.
- Synchronization priority.
- Conflict resolution policy.
- User-visible status.
- Failure and recovery behavior.

Operations must be classified individually.

Do not label an entire domain simply "offline capable" without identifying
which actions are safe and permitted offline.

## 5. Local action and evidence model

Every locally recorded operation must preserve enough information for
later verification and reconciliation.

The conceptual action envelope includes:

- Unique action identifier.
- Distinct event identifier where applicable.
- Idempotency identifier where required.
- Correlation identifier where required.
- Tenant and institutional scope.
- Authenticated principal reference.
- Device reference.
- Domain and operation type.
- Local creation time.
- Monotonic local sequence or equivalent ordering evidence.
- Relevant policy and authority references.
- Payload integrity digest.
- Required provenance.
- Synchronization state.
- Authoritative decision reference when available.

These identifiers serve different purposes and must not be conflated.

Client-supplied identity, device metadata, timestamps, and policy references
are evidence to validate. They are not self-authenticating authority.

The server must independently validate scope, identity, authority, policy,
integrity, and domain rules.

## 6. Synchronization lifecycle

The following is a conceptual client lifecycle. It must be mapped to
existing UEP submission and event contracts rather than replace them.

### LOCAL_ONLY
The information or action exists locally and has not been submitted.

### QUEUED
The action is durably stored and waiting for synchronization.

### SUBMITTED
The action has been transmitted for authoritative evaluation.

### ACCEPTED
An authoritative service has accepted the operation.

### REJECTED
An authoritative service has rejected the operation.

### QUARANTINED
The operation requires investigation or controlled resolution.

### CONFLICTED
Incompatible evidence or state has been detected.

### RETRY_REQUIRED
A temporary delivery or processing condition requires a safe retry or
outcome lookup.

A timeout must not cause the client to invent a new operation identity
or assume rejection.

A locally completed workflow must not be presented as institutionally
accepted unless authoritative evidence supports that claim.

## 7. Conflict and reconciliation rules

Different data types require different reconciliation policies.

### Append-only evidence
Preserve individual evidence records and their provenance.
Do not overwrite one record with another.

### User drafts
Allow user-controlled conflict resolution where safe.
Preserve recoverable versions.

### Institutional records
Require authorized correction, version checks, and explicit resolution.
Never silently overwrite an authoritative institutional record.

### Assessment submissions
Preserve submission identity and evidence.
Apply institutional deadlines and authorization rules.
Handle duplicate and conflicting submissions explicitly.

### Attendance
Preserve source, time, responsible actor, and correction history.
Distinguish local capture from authoritative acceptance.

### Financial operations
Use explicit idempotency, provider references, and reconciliation.
Never interpret an offline request or queued payment as settlement.

### Safeguarding and child handover
Preserve all relevant evidence and responsibility transfers.
Do not resolve contradictory handover evidence automatically.
Escalate uncertainty through approved safeguarding procedures.

A generic conflict engine may identify conflicts and coordinate workflow.
It must not invent domain-specific authority or resolution rules.

## 8. Offline authorization and device trust

Offline authorization must be explicit, scoped, and time-bounded.

The design must consider:
- Authenticated user identity.
- Institution and tenant scope.
- Device registration and trust status.
- Role and relationship evidence.
- Policy version and authority revision.
- Credential expiration.
- Last successful authority refresh.
- Revocation freshness.
- Operation risk.
- Device security posture.
- Offline validity limits.

The architecture must distinguish low-risk offline activity from high-risk
operations.

Examples of potentially suitable offline activity:
- Reading previously downloaded lessons.
- Drafting lesson plans.
- Completing permitted learning exercises.
- Recording provisional attendance.
- Preparing assignments for later submission.

Examples requiring stricter rules:
- Changing institutional authority.
- Releasing a child to a collector.
- Changing custody or safeguarding restrictions.
- Approving high-impact institutional decisions.
- Authorizing financial operations.

If required authority information is stale or cannot be validated,
the system must follow the operation's explicit fail-safe policy.

It must not silently extend authorization indefinitely.

## 9. Child safeguarding and offline operation

Child safeguarding requires a separate high-risk operating contract.

The system must support:
- Dedicated devices in every classroom and activity room.
- Secure delivery of pickup alerts.
- Clear child and authorized collector information for permitted staff.
- Staff acknowledgment.
- Independent collector identity verification.
- Child-specific authorization.
- Custody and restriction checks.
- Recorded handover and responsibility transfer.
- Escalation when alerts are not acknowledged.
- Emergency and manual fallback procedures.

A QR code, token, location signal, notification, or device cannot independently
authorize child release.

When central connectivity is unavailable:
- Use only explicitly approved local safeguarding procedures.
- Use locally available, appropriately current authority evidence.
- Require independent identity checks.
- Require additional staff verification where policy demands it.
- Escalate uncertainty rather than bypassing restrictions.
- Record the action, people involved, and evidence.
- Reconcile and review when connectivity returns.

If the required authority cannot be established, the normal release workflow
must not proceed. Emergency exceptions must follow documented institutional
procedures and be auditable.

Transport workflows must similarly distinguish planned manifests,
local boarding evidence, journey status, and authoritative handover.

## 10. Low-data and bandwidth-aware operation

The platform must minimize unnecessary data consumption.

Required design controls:

### Text-first interaction
- Prefer efficient text-based workflows.
- Avoid unnecessary media on routine screens.
- Keep core operations usable with limited bandwidth.

### Media management
- Offer compressed media.
- Provide selectable download quality.
- Allow users and institutions to control automatic downloads.
- Support downloadable learning resources.
- Reuse cached media where permitted.
- Respect content licensing and expiry.

### Synchronization
- Send only changed data where practical.
- Compress suitable payloads.
- Resume interrupted transfers.
- Batch low-priority synchronization.
- Prioritize security and safeguarding updates.
- Avoid repeated full synchronization.

### User control
- Show synchronization status.
- Provide data-usage estimates where practical.
- Allow configurable Wi-Fi-only media downloads.
- Allow institutional data policies.
- Make background synchronization behavior understandable.

### Device efficiency
- Minimize background processing.
- Control battery-intensive work.
- Handle constrained memory and storage.
- Clean up expired cache data safely.
- Avoid requiring expensive hardware for routine use.

The engineering team must define measurable data budgets and test them
on representative constrained connections and devices.

## 11. Synchronization priority

Priority must be based on safety, authority, and operational consequence.

The exact priority policy must be configurable and documented.

The architecture must ensure that:
- Security and credential revocation information is prioritized.
- Safeguarding alerts and critical status changes receive appropriate priority.
- Authority and policy updates are not indefinitely delayed.
- Routine learning synchronization can be deferred.
- Large optional media downloads do not block critical operations.
- A low-priority queue cannot starve critical traffic.

Priority does not authorize bypassing validation or policy enforcement.

## 12. Device lifecycle

The platform must define:

### Enrollment
- Register a device under an authorized institutional process.
- Establish device identity and permitted purpose.
- Associate appropriate users and scopes.
- Record the device's trust status.

### Normal operation
- Protect local data.
- Apply application and security updates.
- Monitor storage, synchronization, and device health.
- Respect shared-device session boundaries.

### Loss or theft
- Revoke device trust where supported.
- Revoke or expire credentials.
- Limit access to locally stored information.
- Record the incident.
- Reconcile any outstanding local actions.

### Replacement and retirement
- Transfer only authorized data.
- Verify the replacement device.
- Revoke retired device credentials.
- Apply secure data deletion and retention requirements.

### Shared classroom devices
- Support controlled staff access.
- Prevent one user's session from exposing another user's information.
- Record staff acknowledgment and device activity.
- Restrict access to sensitive learner and safeguarding information.

## 13. Reliability and recovery

The local-first architecture must tolerate:
- Network loss during a request.
- Device restart during synchronization.
- Application termination.
- Duplicate message delivery.
- Partial upload and download.
- Expired credentials.
- Revoked authority.
- Device loss.
- Storage exhaustion.
- Corrupt local data.
- Conflicting updates.
- Server unavailability.

The system must preserve durable local work where possible and clearly
identify operations that could not be saved.

It must never claim successful synchronization without authoritative
confirmation.

Recovery procedures must be tested, not merely documented.

## 14. Privacy and data protection

Offline storage increases the importance of device security.

Requirements:
- Data minimization.
- Encryption at rest where supported.
- Protected credentials and keys.
- Purpose-based access.
- Retention and deletion policies.
- Secure session handling.
- No sensitive information in diagnostic logs.
- Restricted safeguarding data access.
- Controlled exports and backups.
- Incident handling for lost devices.

Local caching must not create a permanent uncontrolled copy of institutional
or learner information.

## 15. Proposed implementation modules

These are logical modules, not a commitment to separate microservices.

1. Device Identity and Enrollment.
2. Secure Local Storage.
3. Local Application State.
4. Offline Authorization Context.
5. Local Action and Evidence Queue.
6. Synchronization Coordinator.
7. Transfer and Retry Manager.
8. Authority and Revocation Refresh.
9. Conflict Detection.
10. Domain Reconciliation Adapters.
11. Bandwidth and Data Budget Manager.
12. Device Health and Lifecycle.
13. Local Audit and Recovery.
14. Synchronization Observability.

Each module must have documented contracts and tests.

## 16. Testing requirements

### Connectivity tests
- Fully offline operation.
- Intermittent connectivity.
- Slow and high-latency connections.
- Connection loss during upload.
- Connection loss during download.
- Reconnection after prolonged disconnection.

### Integrity tests
- Duplicate submissions.
- Changed payload under an existing identity.
- Conflicting versions.
- Partial synchronization.
- Reordered delivery.
- Retry after unknown outcome.
- Corrupt local evidence.

### Authority tests
- Expired authorization.
- Revoked credentials.
- Stale policy authority.
- Cross-tenant access attempts.
- Unauthorized institutional scope.
- Device revocation.
- Unauthorized local user access.

### Device tests
- Application restart.
- Device restart.
- Shared-device user switching.
- Storage exhaustion.
- Device replacement.
- Lost-device response.

### Safeguarding tests
- Unacknowledged classroom alert.
- Unauthorized collector.
- Expired pickup authorization.
- Conflicting guardian permissions.
- Stale custody restriction information.
- Network loss during handover.
- Missing transport boarding evidence.
- Emergency fallback and reconciliation.

### Performance and affordability tests
- Modest Android hardware.
- Constrained memory and storage.
- Battery consumption.
- Small data payloads.
- Resumable media transfer.
- Data consumption under representative usage.
- Accessibility under constrained conditions.

## 17. Acceptance criteria

The foundation cannot be considered implemented until:

1. Approved local workflows operate without continuous connectivity.
2. Local data is protected.
3. Local actions have durable identities and evidence.
4. Retries do not create duplicate authoritative operations.
5. Unknown outcomes are not falsely represented as failures or successes.
6. Authority and revocation rules are enforced.
7. Conflicts are explicit and never silently resolved by last-write-wins.
8. Domain-specific reconciliation is supported.
9. Data usage is measurable and controllable.
10. Interrupted transfers can resume safely.
11. Shared-device sessions are isolated.
12. Lost-device procedures are defined and tested.
13. High-risk safeguarding operations have approved offline procedures.
14. Every classroom and activity room is included in the device architecture.
15. Tests cover constrained connectivity and modest hardware.
16. User-visible states distinguish local, queued, submitted, and accepted work.
17. The architecture integrates with UEP rather than bypassing it.

## 18. Implementation status

This document specifies the target architecture.

It does not establish that:
- A general-purpose offline synchronization engine exists.
- All OmniEd applications operate offline.
- Device enrollment and management are implemented.
- Offline authorization is production-ready.
- Child handover is operationally deployed.
- Low-data performance has been measured on real devices.

These claims require repository implementation and validation evidence.

## 19. Change control

Changes to local authorization, synchronization, conflict resolution,
device trust, or safeguarding behavior require documented architecture
review and security impact analysis.

PRODUCT-CONSTITUTION.md remains the authority for complete product scope.
