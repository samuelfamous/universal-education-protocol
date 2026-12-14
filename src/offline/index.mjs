export {
  LOCAL_ACTION_STATE,
  isLocalActionState,
  isTerminalLocalActionState,
  getAllowedLocalActionTransitions,
  assertLocalActionTransition
} from "./local-action-lifecycle.mjs";

export {
  LOCAL_ACTION_REPOSITORY_METHODS,
  LOCAL_ACTION_REPOSITORY_RESULT,
  assertLocalActionScope,
  assertLocalActionRecord,
  assertLocalActionJournalRepository,
  assertLocalActionRepositoryTransition
} from "./local-action-journal-repository.mjs";

export {
  initializeLocalDeviceJournalDatabase,
  createSqliteLocalActionJournalRepository
} from "./sqlite-local-action-journal-repository.mjs";

export {
  LOCAL_ACTION_SCOPE,
  computePayloadDigest,
  createLocalActionJournalService
} from "./local-action-journal.mjs";

export {
  buildSynchronizationCommandEnvelope,
  createOfflineSynchronizationService
} from "./synchronization-service.mjs";

export {
  deriveProgressActionIdentity,
  createLearningProgressWorkflow
} from "./learning-progress-workflow.mjs";

export {
  ALLOWED_ATTENDANCE_STATUSES,
  deriveAttendanceActionIdentity,
  createClassroomAttendanceWorkflow
} from "./classroom-attendance-workflow.mjs";

export {
  SERVER_DISPOSITION_PROOF_DOMAIN,
  buildCanonicalDispositionPayload,
  signServerDispositionProof,
  createCryptographicServerDispositionVerifier
} from "./server-disposition-verifier.mjs";

export {
  defineDomainActionContract,
  createContractOfflineWorkflow
} from "./domain-action-contract.mjs";

export {
  AT_REST_CIPHER_ALGORITHM,
  buildRecordAad,
  encryptLocalRecordAtRest,
  decryptLocalRecordAtRest
} from "./device-at-rest-cipher.mjs";
export { DEVICE_TRUST_STATE,
  createDeviceTrustManager, WRAPPING_KEY_RETENTION_POLICY, DEVICE_TRUST_CAPABILITY, evaluateDeviceTrustCapability, assertDeviceTrustCapability } from "./device-trust-manager.mjs";
export {
  OFFLINE_AUTHORITY_SNAPSHOT_DOMAIN,
  buildCanonicalAuthoritySnapshotPayload,
  signOfflineAuthoritySnapshot,
  createOfflineAuthoritySnapshotVerifier,
  DEFAULT_MAX_OFFLINE_VALIDITY_MS,
  AUTHORITY_SNAPSHOT_STATUS
} from "./offline-authority-snapshot.mjs";

export {
  KEY_PROTECTION_LEVEL,
  DEVICE_KEY_STATUS,
  assertDeviceKeyProvider,
  createUnavailableDeviceKeyProvider,
  createEphemeralTestDeviceKeyProvider
} from "./device-key-provider.mjs";

export {
  LOCAL_DATA_PROTECTION_VERSION,
  LOCAL_CIPHER_ALGORITHM,
  LOCAL_DATA_CLASSIFICATION,
  buildLocalProtectionAad,
  createLocalDataProtection
} from "./local-data-protection.mjs";

export {
  DEVICE_REGISTRATION_STATE,
  isTerminalDeviceRegistrationState,
  createDeviceRegistrationService
} from "./device-registration-service.mjs";

export {
  createLocalIntegrityVerifier,
  createLocalRetentionService,
  createSecureSynchronizationBoundary
} from "./local-security-boundary.mjs";

export {
  JOURNAL_METADATA_EXPOSURE_TIER,
  JOURNAL_COLUMN_CLASSIFICATION,
  auditJournalMetadataExposure,
  minimizeJournalRecordForExport,
  enforceSqliteStorageBoundary,
  auditStorageBoundaryArtifacts,
  evaluatePlatformKeyProviderReadiness
} from "./offline-security-lifecycle-assurance.mjs";

export {
  createPlatformDeviceKeyProvider,
  createMacOsKeychainDeviceKeyProvider,
  createLinuxTpmDeviceKeyProvider
} from './platform-device-key-provider.mjs';

export {
  OFFLINE_CONFLICT_CLASSIFICATION,
  CONFLICT_RESOLUTION_DISPOSITION,
  isSafeguardingAction,
  evaluateSafeguardingSyncGuard,
  computeRetryBackoff,
  createOfflineConflictRegistry,
  createResumableSyncCoordinator
} from './synchronization-conflict-assurance.mjs';

export {
  SYNC_HEALTH_STATUS,
  sanitizeSyncDiagnosticSnapshot,
  buildIncrementalSyncBatch,
  decodeIncrementalSyncBatch,
  createBandwidthBudgetTracker,
  evaluateQueueAgeDiagnostics,
  createSyncHealthMonitor
} from "./sync-efficiency-observability.mjs";

export {
  SAFEGUARDING_EVENT_TYPES,
  childSafeguardingActionContract,
  deriveSafeguardingActionIdentity,
  createChildSafeguardingWorkflow
} from "./child-safeguarding-workflow.mjs";

export {
  ALLOWED_INGESTION_DISPOSITIONS,
  ALLOWED_INGESTION_IDENTITY_RESULTS,
  SYNC_FAILURE_REASON_CODE,
  validateIngestionResponseContract
} from "./synchronization-service.mjs";

export { createSqliteDispositionReplayStore } from "./server-disposition-verifier.mjs";
export { createSqliteAuthorityHighWaterMarkStore } from "./offline-authority-snapshot.mjs";
export {
  SYNC_FAILURE_CLASSIFICATION,
  classifySyncSubmissionError
} from "./synchronization-service.mjs";

export { HARDWARE_BRIDGE_EVIDENCE_MODE } from "./platform-device-key-provider.mjs";
export {
NETWORK_CONNECTION_PROFILE,
createSqliteBandwidthBudgetStore,
createMeteredSyncPolicyController
} from "./sync-efficiency-observability.mjs";

export {
  createAndroidKeystoreDeviceKeyProvider,
  createMacOsSecurityCliBridge,
  createHostPlatformDeviceKeyProvider
} from "./platform-device-key-provider.mjs";
export { createSqliteDeviceRegistrationStore } from "./device-registration-service.mjs";
export {
  auditOfflineStorageAndBackupBoundary,
  verifySecureDeviceWipe,
  generateDeviceValidationRecord,
  verifyDeviceValidationRecord
} from "./offline-security-lifecycle-assurance.mjs";
export { runConstrainedLowDataSimulation } from "./sync-efficiency-observability.mjs";
export { verifyClassroomSafeguardingReadiness } from "./child-safeguarding-workflow.mjs";

export {
  assessmentActionContract,
  teachingLessonPrepContract,
  collaborationActionContract,
  familyCommunicationContract,
  institutionalOperationsContract,
  UNIVERSAL_DOMAIN_CONTRACTS
} from "./universal-domain-contracts.mjs";
export {
  DOMAIN_SYNC_PRIORITY,
  OFFLINE_UX_STATUS,
  assertCrossDomainBoundary,
  projectOfflineUserExperienceState,
  createUniversalOfflineRuntime
} from "./universal-offline-runtime.mjs";
export { createOfflineHttpSyncAdapter } from "./offline-http-sync-adapter.mjs";

export {
  REAL_DEVICE_EVIDENCE_SCHEMA_VERSION,
  DEVICE_EVIDENCE_CLASSIFICATIONS,
  SUPPORTED_REAL_DEVICE_PLATFORMS,
  computeAttestationDigest,
  issueDeviceAttestationChallenge,
  createRealDeviceEvidenceRecord,
  createRealDeviceEvidenceVerifier,
} from "./real-device-evidence-protocol.mjs";
export {
  macosSecureEnclaveEvidenceAdapter,
  linuxTpmEvidenceAdapter,
  androidKeystoreEvidenceAdapter,
  getRealDeviceAdapter,
} from "./real-device-adapters.mjs";
export {
  runWave42Point3DeviceValidation,
} from "./real-device-validation-runner.mjs";
