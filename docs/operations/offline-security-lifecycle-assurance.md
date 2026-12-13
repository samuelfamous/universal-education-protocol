# Offline Security Lifecycle Assurance Specification

## Purpose and Assurance Boundary
This operational specification defines the six end-to-end security lifecycle invariants enforced across the Universal Education Protocol (UEP) offline runtime (`src/offline/`). While passing automated verification maintains the `ENGINEERING_FOUNDATION_VERIFIED` classification, production deployment at an institution still requires independent hardware keystore integration and institutional acceptance evidence (`PENDING_INDEPENDENT_EVIDENCE` until independently verified).

---

## 1. Key Lifecycle Invariants
- **Provisioning & Non-Exportability:** Every `DeviceKeyProvider` must enforce `exportable_private_keys === false` and bind wrapping/signing operations to `(tenant_id, institution_id, device_id)`.
- **Rotation (`ROTATED_DECRYPT_ONLY`):** Rotating to a new wrapping key transitions the predecessor to `ROTATED_DECRYPT_ONLY` so historical records remain readable until rewrapped, while blocking any new DEK wrapping under the superseded key.
- **Retirement & Compromise Revocation:** Calling `retireKey({ key_id, compromised })` transitions the key to `RETIRED` or `COMPROMISED_REVOKED`, immediately zeroizes key material, and fails closed on subsequent decrypt attempts.
- **Device Replacement, Revocation & Lost-Device Crypto-Shredding:** `DEVICE_TRUST_STATE.REVOKED` and `REPLACED` permit local `READ` and `RETAIN` audit operations while blocking `WRITE` and `SYNC`. `LOST_WIPED` zeroizes all retained DEKs, revokes device signing keys, sets `cryptoShredded: true`, and blocks `READ`, `WRITE`, and `SYNC`.

## 2. Offline Authority Lifecycle Invariants
- **Cryptographic Scope Binding:** Offline authority snapshots (`uep.offline.authority_snapshot.v1`) bind Ed25519 signatures to `tenant_id`, `institution_id`, `device_id`, `actor_ref`, `allowed_operations`, `authority_revision`, and bounded `[issued_at, expires_at]` windows.
- **Membership Removal & Policy Revision Lag:** Any change in `actor_ref` or increase in `minimum_authority_revision` invalidates stale snapshots (`SCOPE_OR_OPERATION_DENIED` or `STALE_REVISION`).
- **Offline Revocation & Clock Rollback Protection:** Revoked snapshot IDs or signing keys fail closed (`REVOKED`), and monotonic high-water-mark tracking blocks clock rollback attacks.

## 3. Crash, Corruption & Synchronization Recovery Invariants
- **Atomic Journal Persistence:** Schema initialization and journal mutations execute inside `BEGIN IMMEDIATE` transactions with immutable identity triggers and append-only transition logs.
- **Interrupted Synchronization Recovery:** Actions interrupted in `SUBMITTING` state persist with `authoritative_acceptance: false` across process termination and WAL reopen, transitioning cleanly to `RETRY_REQUIRED` rather than assuming server acceptance.
- **Ciphertext & Digest Tamper Detection:** Corrupted AEAD envelopes or mismatched payload digests cause `LocalIntegrityVerifier.verifyScopeIntegrity()` to fail closed (`CORRUPT_JOURNAL_READ` or `INTEGRITY_ANOMALY_DETECTED`).

## 4. Metadata Protection & Minimization Rules
- **Explicit Column Classification (`JOURNAL_COLUMN_CLASSIFICATION`):**
  - `encrypted_at_rest`: `payload_json`, `event_json` (must contain `__local_data_protection` or legacy `__encrypted_at_rest` envelopes).
  - `integrity_chain_anchor`: `device_sequence`, `payload_digest`, `prev_chain_hash`, `chain_hash`, `authority_revision`.
  - `routing_and_scope_plaintext`: `action_id`, `tenant_id`, `record_scope`, `record_owner_institution_id`, `platform_system_scope`, `domain`, `operation_type`, `action_schema_version`, `event_id`, `authority_expires_at`, `lifecycle_state`, `server_submission_id`, `server_disposition`, `authoritative_acceptance`, `occurred_at`, `captured_at`, `updated_at`.
  - `pseudonymize_on_export`: `actor_ref`, `device_id` (salted SHA-256 `anon:<16-hex>` via `minimizeJournalRecordForExport`).
  - `strip_on_export`: `idempotency_key`, `correlation_id`, `causation_id`, `attempt_count`, `last_message_id`, `last_server_evidence_ref`.
- **Exposure Auditing:** `auditJournalMetadataExposure(rawRow)` fails compliance if any `encrypted_at_rest` column holds plaintext JSON or if unclassified columns appear.

## 5. Storage Boundary Invariants
- **POSIX Directory & Sidecar Hardening:** `enforceSqliteStorageBoundary(dbPath)` enforces `0700` permissions on the parent directory and `0600` permissions on the primary SQLite database file as well as `-wal`, `-shm`, `-journal`, and declared export/backup artifacts.
- **Residual Artifact Detection:** `auditStorageBoundaryArtifacts(dbPath)` fails compliance if any artifact exposes group/other permissions (`mode & 0o077 !== 0`) or if unscrubbed temporary/backup files (`.tmp`, `.bak`, `.dump`, `.sql`) remain in the protected storage directory.

## 6. Platform Keystore & Hardware Readiness Contract
- **Fail-Closed Default:** Hosts without a platform keystore adapter must instantiate `createUnavailableDeviceKeyProvider()`, which fails closed on all key operations and never falls back to plaintext key files on disk.
- **Test vs. Production Boundary:** `createEphemeralTestDeviceKeyProvider()` reports `protection_level: "ephemeral_test_memory"` and is rejected by `createLocalDataProtection()` unless `allowEphemeralTestProvider: true` is explicitly passed. `evaluatePlatformKeyProviderReadiness(provider)` returns `production_ready: true` only for non-exportable `os_keychain` (with `keychain_service`) or `hardware_backed` (`hardware_backed: true`) providers.

## Phase 19 Device-Key Lifecycle Audit Invariants
- **Atomic Key Rotation & Pair Validation (`rotateKeys`):** Rotation validates that `new_signing_keypair` is a matching Ed25519 pair and copies caller-supplied DEKs (optionally zeroizing caller buffers via `zeroizeCallerBuffers: true`) before mutating state. Prior active DEKs and signing keys transition explicitly to `ROTATED_DECRYPT_ONLY`, and `DEVICE_KEYS_ROTATED` audit events record structured `previous_dek_id`, `new_dek_id`, `previous_signing_key_id`, and `new_signing_key_id` metadata.
- **Historical Verification vs. Current Device Authority:** `verifyDeviceAssertion()` fails closed (`false`) once a signing key or device is revoked/replaced. `verifyHistoricalDeviceAssertion()` evaluates historical audit signatures independently and returns `{ cryptographically_valid, key_id, key_status, currently_authorized, device_trust_state }`, allowing historical evidence verification without granting present device authority (`currently_authorized: false`).
- **Explicit Trust-to-Provider Wrapping-Key Retention Policy (`WRAPPING_KEY_RETENTION_POLICY`):** `createDeviceTrustManager()` coordinates wrapping-key lifecycle with `deviceKeyProvider` under an explicit `historicalDecryptionPolicy` (`RETAIN_DECRYPT_ONLY` default on `REVOKED`/`REPLACED` to preserve historical audit readability, or `RETIRE_ALL` to immediately retire tracked wrapping keys).
- **Honest `LOST_WIPED` Key-Destruction Boundary:** Calling `declareLostAndCryptoShred()` zeroizes the trust manager DEK ring, retires all tracked provider wrapping keys (`compromised: true`), and returns a structured `crypto_shred_boundary` report explicitly distinguishing `MANAGER_AND_PROVIDER_BOUNDARY` vs. `MANAGER_DEK_RING_ONLY` while disclosing that external backups and other processes are outside the in-process wipe boundary (`external_backups_and_other_processes_not_wiped: true`).
- **Phase 19 Verification Reference:** `src/offline/device-trust-manager.mjs` & `tests/offline/phase19-device-key-lifecycle-audit.test.mjs`

## Verification References
- Implementation: `src/offline/offline-security-lifecycle-assurance.mjs`
- Verification Suite: `tests/offline/offline-security-lifecycle-assurance.test.mjs`
- Release Gate: `npm run release:gate` & `npm run smoke:test`
