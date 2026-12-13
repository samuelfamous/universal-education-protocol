# Device-Local Security Architecture

Status: Proposed engineering architecture
Scope: OmniEd local-first platform and UEP-connected device workflows
Dependency: UEP identity, authorization, policy authority, event evidence,
and the existing Local Action Journal and synchronization foundation.

## 1. Purpose

Define the security boundary for educational and operational data stored
on devices that may operate offline for extended periods.

The architecture must protect locally stored information without creating
a new institutional authority, weakening UEP authorization, or treating
offline device possession as proof of permission.

This is a shared platform capability. It applies to learner, educator,
family, institutional, safeguarding, attendance, learning-progress,
transportation, and other authorized domain workflows.

## 2. Security invariants

1. A device is not an institution and cannot independently grant
   institutional authority.
2. A device identity is not a human identity.
3. Authentication does not imply authorization.
4. Local possession of a record, token, key, QR code, or cached permission
   does not establish current authority.
5. Local capture records an attempted action; it does not establish
   institutional acceptance.
6. Server disposition evidence must be independently verified.
7. Missing, expired, revoked, unverifiable, or stale authority fails closed
   for operations that require current authority.
8. Offline operation must not silently convert uncertainty into approval.
9. High-impact actions require domain-specific controls and cannot rely
   solely on a device's cached state.
10. Security controls must preserve tenant and institution boundaries.
11. Sensitive data must not be stored in plaintext merely because a device
    is offline.
12. No cryptographic key may be stored in the same local database as data
    it protects.
13. No insecure software-only fallback may silently replace a required
    platform-backed key provider.
14. A successful synchronization request is not proof of institutional
    acceptance.

## 3. Threat model

The design must account for:

- Lost or stolen devices.
- Shared classroom and institutional devices.
- Unauthorized users gaining access to an unlocked device.
- Malware or a compromised application process.
- Local database copying and offline filesystem access.
- Database modification, deletion, rollback, or replacement.
- Key extraction or misuse.
- Replayed, duplicated, reordered, or modified synchronization requests.
- Stale authority snapshots and delayed revocation delivery.
- Clock manipulation and unreliable device time.
- Interrupted synchronization and process crashes.
- Backups exposing data outside the application's security boundary.
- Staff turnover, device reassignment, and institutional ownership changes.
- Cross-tenant or cross-institution data access.
- Sensitive child and safeguarding information being exposed through
  notifications, logs, caches, or shared-device interfaces.

The architecture reduces exposure but does not claim to defeat a fully
compromised operating system or a malicious actor with unrestricted control
of the device.

## 4. Device identity and lifecycle

A device must have a server-recognized device registration record.

The lifecycle must distinguish:

- UNREGISTERED
- PROVISIONING
- ACTIVE
- RESTRICTED
- REVOCATION_PENDING
- REVOKED
- RETIRED

The device registration record must be scoped to the appropriate tenant
and institution and include:

- Stable device reference.
- Registration and provisioning evidence.
- Assigned institution and permitted operational scope.
- Device credential/key reference.
- Credential version and status.
- Registration time and last verified authority time.
- Revocation or retirement evidence where applicable.

Device registration is not a substitute for user authentication or
authorization. Every action must still identify its actor and satisfy the
applicable UEP policy.

Reassignment must invalidate the previous operational context, remove
previously accessible institutional data according to retention policy,
and provision a new authorized context.

A revoked device must not regain authority merely by restoring an old
database backup.

## 5. Key management boundary

Define a platform interface named DeviceKeyProvider.

Its responsibilities are:

- Create or provision device-protection keys.
- Protect keys using platform-supported secure storage.
- Release cryptographic operations only to authorized application code.
- Support key rotation and retirement.
- Report provider capability and key status.
- Fail closed when required protection is unavailable.

The interface must not require callers to read raw private key material
when the platform can perform the cryptographic operation internally.

Private keys and data-encryption keys must not be stored in:
- The local action journal database.
- Application preferences or ordinary configuration files.
- Source code or bundled assets.
- Logs, crash reports, or analytics events.
- Plaintext backups.

The implementation must not invent a portable secure-enclave guarantee.
The concrete provider must be selected and validated for each supported
runtime and operating system.

If platform-backed key protection is unavailable, the application must
apply an explicitly approved restricted mode. It must not silently
downgrade to a plaintext key file or hard-coded secret.

## 6. Local data encryption

Sensitive local data must be encrypted at rest.

The implementation must define:
- Data classification.
- Encryption boundary and database/file coverage.
- Data-encryption key generation and wrapping.
- Key rotation and migration behavior.
- Recovery behavior when a key is unavailable.
- Backup and export protection.
- Failure behavior for corrupted or incomplete encrypted records.

The data-encryption key must be protected by the DeviceKeyProvider.
Encryption must use a reviewed, authenticated encryption construction
provided by a maintained cryptographic library or platform API.

Do not implement custom cryptographic algorithms.

Encryption at rest does not protect data while the application is
authorized to decrypt and use it. Application access controls, session
controls, process security, and data minimization remain necessary.

## 7. Local integrity and recovery

The platform must detect and handle:

- Invalid record structure.
- Broken append-only transition history.
- Duplicate action identifiers with different content.
- Modified payloads.
- Missing or inconsistent integrity metadata.
- Unexpected database replacement or rollback where detectable.
- Incomplete writes and interrupted migrations.

Local integrity evidence is not institutional acceptance evidence.

The journal must preserve its existing deterministic identity behavior:
FIRST_SEEN, DUPLICATE, and INTEGRITY_CONFLICT.

Recovery must never silently convert a damaged or unverifiable action
into an accepted action. Uncertain records must remain recoverable for
authorized investigation and reconciliation.

## 8. Offline authority snapshots

Offline authorization requires a bounded, verifiable authority snapshot.

A snapshot must identify:
- Tenant and institution scope.
- Relevant subject, actor, device, and resource scope.
- Issuing authority and verification evidence.
- Policy reference and version.
- Authority revision.
- Issued-at and expiry timestamps.
- Cryptographic signature or authenticated provenance.
- Permitted offline operations and restrictions.

A snapshot is a bounded statement of previously verified authority.
It is not proof that authority remains current.

The system must distinguish:
- Authority verified and within its permitted offline validity.
- Authority expired.
- Authority revoked.
- Authority revision stale.
- Authority unavailable.
- Authority evidence invalid.

Each domain must define which operations are allowed under a valid
offline snapshot, which require a fresh server check, and which are
prohibited while disconnected.

High-impact actions must fail closed when their required authority
cannot be established.

Device time alone must not be treated as a trusted clock. The design
must account for clock rollback and uncertainty, using verified time
observations and conservative expiry handling.

## 9. Revocation and lost-device response

The platform must support:
- Device credential revocation.
- User session invalidation.
- Key retirement.
- Institution reassignment.
- Lost or stolen device reporting.
- Device replacement and re-provisioning.
- Remote wipe where supported by the deployment environment.
- Local data expiry and deletion policies.

Remote wipe is a best-effort operational control, not the only protection.
A disconnected device may not receive a revocation command immediately.

Therefore, sensitive offline access must be limited by explicit validity
windows, local session controls, data minimization, and domain-specific
offline restrictions.

## 10. Synchronization security

Synchronization must preserve the existing UEP trust model.

Every submitted local action must retain:
- Stable action identity.
- Original actor and local capture evidence.
- Tenant, institution, and device scope.
- Original occurrence time and separately recorded submission time.
- Payload integrity and schema version.
- Stable retry identity.
- Relevant authority evidence.

The synchronization service must:
- Authenticate the submitting principal and device.
- Re-evaluate current authorization and policy.
- Enforce scope and authority revision fences.
- Detect duplicate and conflicting submissions.
- Preserve retry identity across interruption and restart.
- Independently verify server disposition evidence.
- Reject caller-supplied claims of server acceptance.
- Preserve PENDING, ACCEPTED, REJECTED, QUARANTINED,
  RETRY_REQUIRED, and CONFLICTED as distinct outcomes.

A network response, HTTP status, or successful upload must never be
interpreted as institutional acceptance by itself.

## 11. Shared-device and child-safeguarding requirements

Shared classroom devices require explicit user and staff session boundaries.

The implementation must prevent one user's session from exposing another
user's private data through navigation state, caches, notifications,
recent-item views, or retained form content.

Child safeguarding and transportation workflows require stronger,
domain-specific authorization and verification.

A device, QR code, pickup token, cached guardian permission, or location
signal is evidence only. None independently grants authority to release
a child.

Offline child handover must follow a separately approved procedure that
defines the locally verifiable evidence, validity limits, required staff
checks, escalation path, and behavior when verification is uncertain.

When the required evidence cannot be verified, the handover must not
proceed on the assumption that connectivity failure implies permission.

## 12. Retention, deletion, and privacy

Each domain must define:
- Data classification and purpose.
- Minimum locally required data.
- Maximum offline retention period.
- Expiry and deletion behavior.
- Legal or institutional retention constraints.
- Backup and export treatment.
- Audit evidence retained after data deletion.
- Handling of device reassignment and retirement.

Logs and diagnostics must not expose credentials, private keys, session
tokens, sensitive learner information, or child safeguarding details.

Deletion of local data must not falsify or erase required institutional
audit history.

## 13. Required implementation interfaces

The platform should expose explicit contracts for:

- DeviceKeyProvider
- DeviceRegistrationService
- LocalDataProtection
- LocalIntegrityVerifier
- OfflineAuthoritySnapshotVerifier
- DeviceRevocationHandler
- LocalRetentionService
- SecureSynchronizationBoundary

These interfaces must compose with existing UEP identity, policy,
authorization, evidence, and event submission services.

They must not become an independent source of institutional authority.

## 14. Acceptance criteria

The device-local security boundary is not complete until tests demonstrate:

1. Sensitive local data is encrypted at rest using the selected provider.
2. No plaintext key material is stored in the journal database or ordinary
   application files.
3. Missing key-provider capability fails closed or enters an approved
   restricted mode.
4. A revoked or retired device cannot regain authority through database
   restoration.
5. Tenant and institution scope is enforced on every relevant operation.
6. Expired, stale, revoked, malformed, or invalid authority snapshots are
   rejected.
7. Clock rollback cannot extend offline authority.
8. Tampered local records are detected and never promoted to acceptance.
9. Interrupted writes and synchronization recover without changing action
   identity or fabricating success.
10. Replayed submissions remain idempotent.
11. Shared-device session changes do not expose prior user data.
12. Sensitive child workflows reject uncertain or insufficient evidence.
13. Retention and deletion behavior is tested.
14. Existing UEP protocol, authorization, records, and offline regression
    suites remain green.

## 15. Deployment and evidence limits

A passing unit or integration test does not establish hardware-backed
key protection on every supported device.

A production claim requires evidence for each supported runtime:
- Selected key provider and platform security guarantees.
- Actual encrypted storage configuration.
- Backup and restore behavior.
- Device provisioning and revocation operation.
- Lost-device response.
- Security testing on representative devices.
- Recovery and migration procedures.

Until that evidence exists, describe this architecture as proposed or
implemented-but-unverified as appropriate. Do not claim universal
hardware-backed security, complete device compromise resistance, or
independent institutional acceptance.

## 16. Implementation order

1. Define and test the DeviceKeyProvider contract.
2. Identify supported application runtimes and platform-backed providers.
3. Implement encrypted local persistence without changing UEP authority.
4. Add device registration, credential lifecycle, and revocation contracts.
5. Add integrity and rollback handling.
6. Implement verified offline authority snapshots and conservative expiry.
7. Harden synchronization restart, replay, and revocation behavior.
8. Add shared-device and child-safeguarding security tests.
9. Validate backup, restore, retention, and deletion.
10. Re-run the complete regression and release gates.

The implementation must remain modular and must not place device-local
secrets or local journal data into the central server database.
