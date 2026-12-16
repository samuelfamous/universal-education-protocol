import { createRuntimeBootstrap } from "./bootstrap.mjs";
import { createRuntimeConfig } from "./runtime-config.mjs";
import { createDeploymentConfig } from "./production-config.mjs";
import { sanitizeDiagnosticMessage } from "../security/diagnostic-sanitizer.mjs";
import { createRuntimeReadiness } from "./runtime-readiness.mjs";
import { createOperationalMonitor } from "./operational-monitoring.mjs";
import { createApplicationComposition } from "./application-composition.mjs";
import { createDatabaseLifecycle } from "../persistence/database-lifecycle.mjs";
import { createSqliteMembershipAuthorityWriter } from "../authorization/sqlite-membership-authority-writer.mjs";
import { createEventLedgerLifecycle } from "../persistence/event-ledger-lifecycle.mjs";
import { createIdentityAuthorityLifecycle } from "../persistence/identity-authority-lifecycle.mjs";
import { createPolicyAuthorityLifecycle } from "../persistence/policy-authority-lifecycle.mjs";
import { createKeyLifecycleLifecycle } from "../persistence/key-lifecycle-lifecycle.mjs";
import { createApplicationPersistenceLifecycle } from "../persistence/application-persistence-lifecycle.mjs";
import { SQLITE_MIGRATIONS } from "../persistence/migrations.mjs";
import {
  PROVENANCE_KIND,
  assertProductionProvenance,
  registerProductionProvenance
} from "../security/production-provenance.mjs";

const REQUIRED_APPLICATION_SCHEMA_VERSION =
  SQLITE_MIGRATIONS.at(-1).version;

function isObject(value) {
  return value !== null &&
    typeof value === "object" &&
    !Array.isArray(value);
}

/**
 * Coordinates the complete backend runtime per ADR-021:
 * 1. Starts persistence lifecycles (database -> event ledger -> identity -> policy).
 * 2. In production mode (or strictProvenance), enforces unforgeable
 *    construction provenance and shared SQLite ownership across all repositories
 *    and security providers.
 * 3. Separates four operational readiness planes:
 *    - liveness
 *    - persistence
 *    - application
 *    - authorization
 *    So healthy persistence never implies healthy authorization.
 */
export function createServerRuntime({
  env = process.env,
  cwd = process.cwd(),
  config,
  migrations = SQLITE_MIGRATIONS,
  applicationCompositionFactory = createApplicationComposition,
  applicationCompositionOptions = null,
  // Item 90: optional factory for the OmniEd domain platform. It is called
  // once the identity authority repository exists, with the domain data
  // directory from UEP_DOMAIN_DATA_DIR, and its result is composed as the
  // domain platform behind the domain routes.
  domainPlatformFactory = null,
  distributedConsistency = null,
  operationalMonitor = null,
  operationalMonitorOptions = null,
  strictProvenance,
  serverFactory
} = {}) {
  if (
    applicationCompositionOptions !== null &&
    typeof applicationCompositionOptions !== "function" &&
    !isObject(applicationCompositionOptions)
  ) {
    throw new TypeError(
      "applicationCompositionOptions must be an object, a factory function, or null"
    );
  }

  if (typeof applicationCompositionFactory !== "function") {
    throw new TypeError("applicationCompositionFactory must be a function");
  }

  if (domainPlatformFactory !== null && typeof domainPlatformFactory !== "function") {
    throw new TypeError("domainPlatformFactory must be a function or null");
  }

  if (
    distributedConsistency !== null &&
    (!isObject(distributedConsistency) || typeof distributedConsistency.evaluatePreCommit !== "function")
  ) {
    throw new TypeError(
      "distributedConsistency must be null or an object with an evaluatePreCommit function"
    );
  }

  const deploymentConfig = createDeploymentConfig(env, { cwd });
  const deploymentRuntimeConfig = deploymentConfig.runtime;

  if (config !== undefined) {
    if (
      deploymentRuntimeConfig.isProduction ||
      config?.nodeEnv === "production"
    ) {
      const err = new TypeError(
        "Production runtime configuration must be derived from the validated deployment environment; config overrides are not permitted."
      );
      err.code = "invalid_configuration";
      throw err;
    }

    if (!isObject(config)) {
      throw new TypeError("config must be a runtime configuration object");
    }

    if (config.nodeEnv !== deploymentRuntimeConfig.nodeEnv) {
      throw new TypeError(
        "Runtime config nodeEnv must match the deployment environment."
      );
    }
  }

  if (strictProvenance !== undefined && typeof strictProvenance !== "boolean") {
    throw new TypeError("strictProvenance must be a boolean when provided");
  }
  if (
    operationalMonitor !== null &&
    (!isObject(operationalMonitor) || typeof operationalMonitor.collectDiagnostics !== "function")
  ) {
    throw new TypeError("operationalMonitor must be null or an object with collectDiagnostics()");
  }
  if (operationalMonitorOptions !== null && !isObject(operationalMonitorOptions)) {
    throw new TypeError("operationalMonitorOptions must be null or an object");
  }

  const runtimeConfig = config ?? deploymentRuntimeConfig;
  const isProduction = deploymentRuntimeConfig.isProduction;

  if (isProduction && strictProvenance === false) {
    const err = new TypeError(
      "Production runtime requires strictProvenance to remain enabled; strictProvenance cannot be disabled in production."
    );
    err.code = "invalid_configuration";
    throw err;
  }

  const enforceProvenance = strictProvenance ?? isProduction;

  if (isProduction && applicationCompositionOptions === null) {
    const err = new TypeError(
      "Production runtime requires explicit applicationCompositionOptions with complete security dependencies."
    );
    err.code = "missing_configuration";
    throw err;
  }

  if (isProduction && applicationCompositionFactory !== createApplicationComposition) {
    throw new TypeError(
      "Production runtime does not permit overriding applicationCompositionFactory."
    );
  }

  const databaseLifecycle = createDatabaseLifecycle({
    env,
    cwd,
    migrations
  });

  const eventLedgerLifecycle = createEventLedgerLifecycle({
    databaseLifecycle
  });

  const identityAuthorityLifecycle = createIdentityAuthorityLifecycle({
    databaseLifecycle
  });

  const policyAuthorityLifecycle = createPolicyAuthorityLifecycle({
    databaseLifecycle
  });

  const keyLifecycleLifecycle = createKeyLifecycleLifecycle({
    databaseLifecycle
  });

  const persistenceLifecycle = createApplicationPersistenceLifecycle({
    eventLedgerLifecycle,
    identityAuthorityLifecycle,
    policyAuthorityLifecycle,
    keyLifecycleLifecycle
  });

  const runtimeReadiness = createRuntimeReadiness();
  const compositionConfigured = applicationCompositionOptions !== null;
  const activeMonitor =
    operationalMonitor ??
    (operationalMonitorOptions !== null
      ? createOperationalMonitor({
          database: {
            prepare(sql) {
              return databaseLifecycle.getDatabase().prepare(sql);
            }
          },
          backupDirectory: operationalMonitorOptions.backupDirectory ?? null,
          storagePaths: operationalMonitorOptions.storagePaths ?? [
            deploymentConfig.database.path,
            ...(operationalMonitorOptions.backupDirectory ? [operationalMonitorOptions.backupDirectory] : [])
          ],
          ...(operationalMonitorOptions.maxBackupAgeMs !== undefined
            ? { maxBackupAgeMs: operationalMonitorOptions.maxBackupAgeMs }
            : {}),
          ...(operationalMonitorOptions.warnFreeRatio !== undefined
            ? { warnFreeRatio: operationalMonitorOptions.warnFreeRatio }
            : {}),
          ...(operationalMonitorOptions.criticalFreeRatio !== undefined
            ? { criticalFreeRatio: operationalMonitorOptions.criticalFreeRatio }
            : {}),
          readinessProvider: () => ({
            ready: runtimeReadiness.getSnapshot().overall.ready
          })
        })
      : null);
  let composedApplication = null;
  let compositionFailure = null;

  const coordinatedLifecycle = Object.freeze({
    async start() {
      await persistenceLifecycle.start();
      runtimeReadiness.setPersistenceReady(true);

      if (!compositionConfigured) {
        return persistenceLifecycle.getState();
      }

      try {
        const database = databaseLifecycle.getDatabase();
        const eventLedgerRepository = eventLedgerLifecycle.getRepository();
        const identityAuthorityRepository = identityAuthorityLifecycle.getRepository();
        const policyAuthorityRepository = policyAuthorityLifecycle.getRepository();
        const keyLifecycleRepository = keyLifecycleLifecycle.getRepository();

        if (enforceProvenance) {
          assertProductionProvenance(databaseLifecycle, {
            expectedKind: PROVENANCE_KIND.DATABASE_LIFECYCLE,
            label: "databaseLifecycle"
          });
          assertProductionProvenance(eventLedgerRepository, {
            expectedKind: PROVENANCE_KIND.EVENT_LEDGER_REPOSITORY,
            requiredOwnerToken: database,
            label: "eventLedgerRepository"
          });
          assertProductionProvenance(identityAuthorityRepository, {
            expectedKind: PROVENANCE_KIND.IDENTITY_AUTHORITY_REPOSITORY,
            requiredOwnerToken: database,
            label: "identityAuthorityRepository"
          });
          assertProductionProvenance(policyAuthorityRepository, {
            expectedKind: PROVENANCE_KIND.POLICY_AUTHORITY_REPOSITORY,
            requiredOwnerToken: database,
            label: "policyAuthorityRepository"
          });
          assertProductionProvenance(keyLifecycleRepository, {
            expectedKind: PROVENANCE_KIND.KEY_LIFECYCLE_REPOSITORY,
            requiredOwnerToken: database,
            label: "keyLifecycleRepository"
          });
        }

        const resolvedOptions =
          typeof applicationCompositionOptions === "function"
            ? await applicationCompositionOptions({
                database,
                eventLedgerRepository,
                identityAuthorityRepository,
                policyAuthorityRepository,
                keyLifecycleRepository,
                config: runtimeConfig
              })
            : applicationCompositionOptions;

        if (!isObject(resolvedOptions)) {
          throw new TypeError(
            "applicationCompositionOptions factory must return an options object"
          );
        }

        if (
          resolvedOptions.strictProvenance !== undefined &&
          typeof resolvedOptions.strictProvenance !== "boolean"
        ) {
          throw new TypeError("applicationCompositionOptions.strictProvenance must be a boolean");
        }

        if (isProduction && resolvedOptions.strictProvenance === false) {
          const err = new TypeError(
            "Production runtime cannot disable strictProvenance inside applicationCompositionOptions."
          );
          err.code = "invalid_configuration";
          throw err;
        }

        let effectiveOidcOptions = resolvedOptions.oidcOptions;
        if (deploymentConfig.oidc !== null) {
          if (effectiveOidcOptions === undefined) {
            effectiveOidcOptions = deploymentConfig.oidc;
          } else if (isProduction) {
            if (
              !isObject(effectiveOidcOptions) ||
              effectiveOidcOptions.issuer !== deploymentConfig.oidc.issuer ||
              effectiveOidcOptions.audience !== deploymentConfig.oidc.audience ||
              effectiveOidcOptions.jwksUri !== deploymentConfig.oidc.jwksUri
            ) {
              const err = new TypeError(
                "Production runtime oidcOptions must match the validated OIDC deployment environment."
              );
              err.code = "invalid_configuration";
              throw err;
            }
          }
        }

        const effectiveDistributedConsistency =
          distributedConsistency ?? resolvedOptions.distributedConsistency ?? null;

        let domainPlatform = null;
        if (domainPlatformFactory !== null) {
          const dataDir = typeof env?.UEP_DOMAIN_DATA_DIR === "string" && env.UEP_DOMAIN_DATA_DIR.trim() !== "" ? env.UEP_DOMAIN_DATA_DIR.trim() : null;
          if (isProduction && dataDir === null) {
            const err = new TypeError("UEP_DOMAIN_DATA_DIR is required in production when a domain platform is configured.");
            err.code = "missing_configuration";
            throw err;
          }
          // The membership writer shares the identity authority's database, so
          // membership changes made through the domain routes change who is
          // accepted at sign-in (items 95 and 96).
          const membershipAuthorityWriter = createSqliteMembershipAuthorityWriter(database);
          domainPlatform = await domainPlatformFactory({ identityAuthorityRepository, membershipAuthorityWriter, dataDir, env });
        }

        const candidateApplication = await applicationCompositionFactory({
          ...resolvedOptions,
          ...(effectiveOidcOptions !== undefined ? { oidcOptions: effectiveOidcOptions } : {}),
          ...(effectiveDistributedConsistency !== null
            ? { distributedConsistency: effectiveDistributedConsistency }
            : {}),
          strictProvenance: enforceProvenance,
          eventLedgerRepository,
          identityAuthorityRepository,
          policyAuthorityRepository,
          keyLifecycleRepository,
          ...(domainPlatform !== null ? { domainPlatform } : {})
        });

        if (enforceProvenance) {
          assertProductionProvenance(candidateApplication, {
            expectedKind: PROVENANCE_KIND.APPLICATION_COMPOSITION,
            requiredOwnerToken: database,
            label: "composedApplication"
          });
          if (typeof candidateApplication.getAuthorizationStatus !== "function") {
            throw new TypeError(
              "composedApplication must expose getAuthorizationStatus() under strict provenance"
            );
          }
        }

        composedApplication = candidateApplication;
        compositionFailure = null;
        runtimeReadiness.setApplicationReady(true);
        readinessCheck();
        return persistenceLifecycle.getState();
      } catch (error) {
        if (activeMonitor !== null && typeof activeMonitor.recordStartupFailure === "function") {
          activeMonitor.recordStartupFailure("application_composition", error);
        }
        composedApplication = null;
        const rawMsg = String(error?.message ?? "");
        const category =
          error?.code === "missing_configuration"
            ? "missing_configuration"
            : /provenance|test fixture|owner|authority|verifier/i.test(rawMsg)
              ? "verification_failed"
              : /unavailable|sqlite|database|closed/i.test(rawMsg)
                ? "authority_unavailable"
                : "invalid_configuration";
        compositionFailure = Object.freeze({
          category,
          code: category,
          name: error?.name ?? "Error",
          message: sanitizeDiagnosticMessage(`Application composition failed: ${category}`)
        });

        try {
          runtimeReadiness.setApplicationReady(false);
          runtimeReadiness.setPersistenceReady(false);
        } catch {
          // Ignore if runtime is already stopped.
        }

        try {
          await persistenceLifecycle.close();
        } catch {
          // Preserve the composition failure.
        }

        throw error;
      }
    },

    async close() {
      runtimeReadiness.stop();
      composedApplication = null;
      return persistenceLifecycle.close();
    },

    getState() {
      return persistenceLifecycle.getState();
    }
  });

  function readinessCheck() {
    const databaseState = databaseLifecycle.getState();
    const ledgerState = eventLedgerLifecycle.getState();
    const identityState = identityAuthorityLifecycle.getState();
    const policyState = policyAuthorityLifecycle.getState();
    const keyLifecycleState = keyLifecycleLifecycle.getState();
    const persistenceState = persistenceLifecycle.getState();

    const migrationVersion =
      databaseState.migrationResult?.currentVersion ?? null;

    const schemaVersionReady =
      migrationVersion !== null &&
      migrationVersion >= REQUIRED_APPLICATION_SCHEMA_VERSION;

    const persistenceReady =
      databaseState.ready === true &&
      ledgerState.ready === true &&
      identityState.ready === true &&
      policyState.ready === true &&
      keyLifecycleState.ready === true &&
      persistenceState.ready === true &&
      schemaVersionReady;

    const applicationReady =
      compositionConfigured && composedApplication !== null;

    let authorizationStatus = null;
    let authorizationReady = false;
    let authorizationReason = null;

    if (!compositionConfigured) {
      authorizationReason = "application_composition_unconfigured";
    } else if (composedApplication === null) {
      authorizationReason = "application_not_composed";
    } else if (typeof composedApplication.getAuthorizationStatus === "function") {
      try {
        authorizationStatus = composedApplication.getAuthorizationStatus();
        authorizationReady = authorizationStatus?.ready === true;
        if (!authorizationReady) {
          authorizationReason = "authorization_provider_degraded";
        }
      } catch {
        authorizationReady = false;
        authorizationReason = "authorization_status_unavailable";
      }
    } else {
      authorizationReady = true;
    }

    const initialSnapshot = runtimeReadiness.getSnapshot();
    if (initialSnapshot.liveness.ready) {
      runtimeReadiness.setPersistenceReady(persistenceReady);
      if (persistenceReady) {
        runtimeReadiness.setApplicationReady(applicationReady);
        if (applicationReady) {
          runtimeReadiness.setAuthorizationReady(authorizationReady);
        }
      }
    }

    const snapshot = runtimeReadiness.getSnapshot();
    const ready = snapshot.overall.ready;

    return {
      ready,

      overall: snapshot.overall,

      liveness: {
        ...snapshot.liveness,
        live: snapshot.liveness.ready
      },

      persistence: {
        ...snapshot.persistence,
        ready: snapshot.persistence.ready
      },

      application: {
        ...snapshot.application,
        configured: compositionConfigured,
        ready: snapshot.application.ready,
        failure: compositionFailure
      },

      authorization: {
        ...snapshot.authorization,
        configured: compositionConfigured,
        ready: snapshot.authorization.ready,
        reason: authorizationReason,
        providers: authorizationStatus?.providers ?? null,
        probe: authorizationStatus?.probe ?? null
      },

      database: {
        status: databaseState.state,
        migration_version: migrationVersion,
        required_schema_version: REQUIRED_APPLICATION_SCHEMA_VERSION,
        application_schema_ready: persistenceReady
      },

      event_ledger: {
        status: ledgerState.state,
        ready: ledgerState.ready
      },

      identity_authority: {
        status: identityState.state,
        ready: identityState.ready
      },

      policy_authority: {
        status: policyState.state,
        ready: policyState.ready
      },

      key_lifecycle: {
        status: keyLifecycleState.state,
        ready: keyLifecycleState.ready
      },

      application_persistence: {
        status: persistenceState.state,
        ready: persistenceState.ready
      },

      application_composition: {
        configured: compositionConfigured,
        ready: applicationReady,
        failure: compositionFailure
      }
    };
  }

  const bootstrap = createRuntimeBootstrap({
    env,
    config: runtimeConfig,
    lifecycle: coordinatedLifecycle,
    readinessCheck,
    operationalMonitor: activeMonitor,
    ...(serverFactory !== undefined ? { serverFactory } : {}),
    ...(compositionConfigured
      ? {
          authenticateRequest: async (request) => {
            if (composedApplication === null) {
              return Object.freeze({
                status: "unavailable",
                reason: "application_not_composed"
              });
            }

            return composedApplication.authenticateRequest(request);
          },
          submitEvent: async (input) => {
            if (composedApplication === null) {
              return Object.freeze({
                status: "unavailable",
                reason: "application_not_composed"
              });
            }

            return composedApplication.submitEvent(input);
          },
          ...(typeof composedApplication?.manageSigningKey === "function" || compositionConfigured
            ? {
                manageSigningKey: async (input) => {
                  if (composedApplication === null || typeof composedApplication.manageSigningKey !== "function") {
                    return Object.freeze({
                      status: "unavailable",
                      reason: "application_not_composed"
                    });
                  }
                  return composedApplication.manageSigningKey(input);
                }
              }
            : {}),
          ...(typeof composedApplication?.recordGovernanceEnvelope === "function" || compositionConfigured
            ? {
                recordGovernanceEnvelope: async (input) => {
                  if (composedApplication === null || typeof composedApplication.recordGovernanceEnvelope !== "function") {
                    return Object.freeze({
                      status: "unavailable",
                      reason: "application_not_composed"
                    });
                  }
                  return composedApplication.recordGovernanceEnvelope(input);
                }
              }
            : {}),
          ...(typeof composedApplication?.manageRecordsExchange === "function" || compositionConfigured
            ? {
                manageRecordsExchange: async (input) => {
                  if (composedApplication === null || typeof composedApplication.manageRecordsExchange !== "function") {
                    return Object.freeze({
                      status: "unavailable",
                      reason: "application_not_composed"
                    });
                  }
                  return composedApplication.manageRecordsExchange(input);
                }
              }
            : {}),
          ...(typeof composedApplication?.manageRecordsReconciliation === 'function' || compositionConfigured
            ? {
                manageRecordsReconciliation: async (input) => {
                  if (composedApplication === null || typeof composedApplication.manageRecordsReconciliation !== 'function') {
                    return Object.freeze({ status: 'unavailable', reason: 'application_not_composed' });
                  }
                  return composedApplication.manageRecordsReconciliation(input);
                }
              }
            : {}),
          // Item 88: domain routes. Unavailable until the composition has a
          // domain platform; identity is never taken from the request body.
          ...(typeof composedApplication?.executeDomainCommand === "function" || compositionConfigured
            ? {
                executeDomainCommand: async (input) => {
                  if (composedApplication === null || typeof composedApplication.executeDomainCommand !== "function") {
                    return Object.freeze({ status: "unavailable", code: "application_not_composed" });
                  }
                  return composedApplication.executeDomainCommand(input);
                },
                executeDomainQuery: async (input) => {
                  if (composedApplication === null || typeof composedApplication.executeDomainQuery !== "function") {
                    return Object.freeze({ status: "unavailable", code: "application_not_composed" });
                  }
                  return composedApplication.executeDomainQuery(input);
                }
              }
            : {})
        }
      : {})
  });

  return registerProductionProvenance(
    Object.freeze({
      start: bootstrap.start,
      async stop() {
        try {
          return await bootstrap.stop();
        } finally {
          runtimeReadiness.stop();
        }
      },
      get state() {
        return bootstrap.state;
      },
      get config() {
        return bootstrap.config;
      },
      get address() {
        return bootstrap.address;
      },
      getReadiness() {
        return readinessCheck();
      },
      getDatabase() {
        return databaseLifecycle.getDatabase();
      },
      getOperationalDiagnostics() {
        return activeMonitor !== null ? activeMonitor.collectDiagnostics() : null;
      }
    }),
    {
      kind: PROVENANCE_KIND.SERVER_RUNTIME,
      sourceModule: "src/runtime/server-runtime.mjs",
      ownerToken: databaseLifecycle
    }
  );
}
