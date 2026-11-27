
import { createRuntimeBootstrap } from "./runtime/bootstrap.mjs";
import { createDatabaseLifecycle } from "./persistence/database-lifecycle.mjs";
import { SQLITE_MIGRATIONS } from "./persistence/migrations.mjs";

const REQUIRED_APPLICATION_SCHEMA_VERSION = 1;

const databaseLifecycle = createDatabaseLifecycle({
  migrations: SQLITE_MIGRATIONS
});

const runtime = createRuntimeBootstrap({
  databaseLifecycle,

  readinessCheck: () => {
    const databaseState = databaseLifecycle.getState();
    const migrationVersion =
      databaseState.migrationResult?.currentVersion ?? null;

    const applicationSchemaReady =
      databaseState.ready &&
      migrationVersion !== null &&
      migrationVersion >= REQUIRED_APPLICATION_SCHEMA_VERSION;

    return {
      ready: applicationSchemaReady,
      database: {
        status: databaseState.state,
        migration_version: migrationVersion,
        required_schema_version: REQUIRED_APPLICATION_SCHEMA_VERSION,
        application_schema_ready: applicationSchemaReady
      }
    };
  }
});

let shutdownPromise = null;

async function shutdown(signal) {
  if (shutdownPromise !== null) {
    return shutdownPromise;
  }

  shutdownPromise = (async () => {
    process.stdout.write(`Received ${signal}; shutting down\n`);

    try {
      await runtime.stop();
      process.exitCode = 0;
    } catch (error) {
      process.stderr.write(
        `Runtime shutdown failed: ${error.message}\n`
      );
      process.exitCode = 1;
    }
  })();

  return shutdownPromise;
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

try {
  const address = await runtime.start();

  process.stdout.write(
    `UEP backend listening on ${address.address}:${address.port}\n`
  );
} catch (error) {
  process.stderr.write(
    `UEP backend startup failed: ${error.message}\n`
  );

  process.exitCode = 1;
}
