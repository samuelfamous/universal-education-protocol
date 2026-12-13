import test from "node:test";
import assert from "node:assert/strict";
import * as offline from "../../src/offline/index.mjs";

test("exports complete offline runtime surface from src/offline/index.mjs", () => {
  const expectedFunctions = [
    "isLocalActionState",
    "isTerminalLocalActionState",
    "getAllowedLocalActionTransitions",
    "assertLocalActionTransition",
    "assertLocalActionScope",
    "assertLocalActionRecord",
    "assertLocalActionJournalRepository",
    "assertLocalActionRepositoryTransition",
    "initializeLocalDeviceJournalDatabase",
    "createSqliteLocalActionJournalRepository",
    "computePayloadDigest",
    "createLocalActionJournalService",
    "buildSynchronizationCommandEnvelope",
    "createOfflineSynchronizationService",
    "deriveProgressActionIdentity",
    "createLearningProgressWorkflow",
    "deriveAttendanceActionIdentity",
    "createClassroomAttendanceWorkflow"
  ];

  for (const fnName of expectedFunctions) {
    assert.equal(typeof offline[fnName], "function", `Expected function export: ${fnName}`);
  }

  assert.equal(typeof offline.LOCAL_ACTION_STATE, "object");
  assert.equal(typeof offline.LOCAL_ACTION_REPOSITORY_RESULT, "object");
  assert.equal(typeof offline.LOCAL_ACTION_SCOPE, "object");
  assert.ok(Array.isArray(offline.LOCAL_ACTION_REPOSITORY_METHODS));
  assert.ok(Array.isArray(offline.ALLOWED_ATTENDANCE_STATUSES));
});

test("exports complete device-local security boundary surface from src/offline/index.mjs", () => {
  const expectedSecurityExports = [
    "KEY_PROTECTION_LEVEL",
    "DEVICE_KEY_STATUS",
    "assertDeviceKeyProvider",
    "createUnavailableDeviceKeyProvider",
    "createEphemeralTestDeviceKeyProvider",
    "LOCAL_DATA_PROTECTION_VERSION",
    "LOCAL_CIPHER_ALGORITHM",
    "LOCAL_DATA_CLASSIFICATION",
    "buildLocalProtectionAad",
    "createLocalDataProtection",
    "DEVICE_REGISTRATION_STATE",
    "isTerminalDeviceRegistrationState",
    "createDeviceRegistrationService",
    "OFFLINE_AUTHORITY_SNAPSHOT_DOMAIN",
    "DEFAULT_MAX_OFFLINE_VALIDITY_MS",
    "AUTHORITY_SNAPSHOT_STATUS",
    "buildCanonicalAuthoritySnapshotPayload",
    "signOfflineAuthoritySnapshot",
    "createOfflineAuthoritySnapshotVerifier",
    "createLocalIntegrityVerifier",
    "createLocalRetentionService",
    "createSecureSynchronizationBoundary"
];

  for (const exportName of expectedSecurityExports) {
    assert.ok(
      exportName in offline,
      `Expected security export "${exportName}" to be exposed by src/offline/index.mjs`
    );
    assert.notEqual(
      offline[exportName],
      undefined,
      `Expected security export "${exportName}" not to be undefined`
    );
  }
});
