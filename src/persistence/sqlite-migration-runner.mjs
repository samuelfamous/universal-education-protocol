import { createHash } from "node:crypto";

const MIGRATION_TABLE = "uep_schema_migrations";

function fail(message) {
  throw new Error(`SQLite migration error: ${message}`);
}

function validateDatabase(database) {
  if (
    database === null ||
    typeof database !== "object" ||
    typeof database.exec !== "function" ||
    typeof database.prepare !== "function"
  ) {
    throw new TypeError("A compatible SQLite database connection is required");
  }
}

function validateMigrations(migrations) {
  if (!Array.isArray(migrations)) {
    throw new TypeError("Migrations must be an array");
  }

  const seenVersions = new Set();

  const normalized = migrations.map((migration) => {
    if (
      migration === null ||
      typeof migration !== "object" ||
      Array.isArray(migration)
    ) {
      throw new TypeError("Each migration must be an object");
    }

    const { version, name, sql } = migration;

    if (!Number.isSafeInteger(version) || version < 1) {
      throw new TypeError("Migration version must be a positive safe integer");
    }

    if (seenVersions.has(version)) {
      throw new Error(`Duplicate migration version: ${version}`);
    }

    seenVersions.add(version);

    if (
      typeof name !== "string" ||
      !/^[a-z0-9][a-z0-9_-]{0,99}$/.test(name)
    ) {
      throw new TypeError(`Invalid migration name for version ${version}`);
    }

    if (typeof sql !== "string" || sql.trim().length === 0) {
      throw new TypeError(`Migration ${version} must contain SQL`);
    }

    const containsTransactionControl =
      /(^|;)\s*(BEGIN(?:\s+(?:DEFERRED|IMMEDIATE|EXCLUSIVE|TRANSACTION))?|COMMIT|END\s+TRANSACTION|ROLLBACK|SAVEPOINT|RELEASE)\b/i
        .test(sql);

    if (containsTransactionControl) {
      throw new Error(
        `Migration ${version} must not control its own transaction`
      );
    }

    return Object.freeze({
      version,
      name,
      sql,
      checksum: createHash("sha256").update(sql, "utf8").digest("hex")
    });
  });

  normalized.sort((left, right) => left.version - right.version);

  for (let index = 0; index < normalized.length; index += 1) {
    if (normalized[index].version !== index + 1) {
      throw new Error("Migration versions must be contiguous and start at 1");
    }
  }

  return normalized;
}

function readAppliedMigrations(database) {
  return database.prepare(`
    SELECT version, name, checksum, applied_at
    FROM ${MIGRATION_TABLE}
    ORDER BY version ASC
  `).all();
}

function validateMigrationHistory(applied, migrations) {
  const known = new Map(migrations.map((migration) => [
    migration.version,
    migration
  ]));

  for (let index = 0; index < applied.length; index += 1) {
    const record = applied[index];
    const expectedVersion = index + 1;
    const migration = known.get(record.version);

    if (record.version !== expectedVersion) {
      fail("Applied migration history contains a version gap");
    }

    if (!migration) {
      fail(`Applied migration ${record.version} is absent from the registry`);
    }

    if (record.name !== migration.name) {
      fail(`Migration ${record.version} name does not match the registry`);
    }

    if (record.checksum !== migration.checksum) {
      fail(`Migration ${record.version} checksum does not match the registry`);
    }
  }
}

function createMigrationTable(database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS ${MIGRATION_TABLE} (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      checksum TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )
  `);
}

function validateTimestamp(timestamp) {
  if (
    !(timestamp instanceof Date) ||
    !Number.isFinite(timestamp.getTime())
  ) {
    fail("Migration clock returned an invalid date");
  }

  return timestamp.toISOString();
}

export function runSqliteMigrations(
  database,
  migrations,
  { now = () => new Date() } = {}
) {
  validateDatabase(database);

  if (typeof now !== "function") {
    throw new TypeError("Migration clock must be a function");
  }

  const registry = validateMigrations(migrations);

  database.exec("PRAGMA busy_timeout = 5000");
  createMigrationTable(database);

  let appliedCount = 0;

  while (true) {
    let transactionStarted = false;

    try {
      database.exec("BEGIN IMMEDIATE");
      transactionStarted = true;

      const applied = readAppliedMigrations(database);
      validateMigrationHistory(applied, registry);

      const migration = registry[applied.length];

      if (!migration) {
        database.exec("COMMIT");
        transactionStarted = false;

        return Object.freeze({
          status: "ready",
          currentVersion: applied.length,
          appliedCount,
          migrations: Object.freeze(applied.map((record) =>
            Object.freeze({
              version: record.version,
              name: record.name,
              checksum: record.checksum,
              appliedAt: record.applied_at
            })
          ))
        });
      }

      const appliedAt = validateTimestamp(now());

      database.exec(migration.sql);

      database.prepare(`
        INSERT INTO ${MIGRATION_TABLE}
          (version, name, checksum, applied_at)
        VALUES (?, ?, ?, ?)
      `).run(
        migration.version,
        migration.name,
        migration.checksum,
        appliedAt
      );

      database.exec("COMMIT");
      transactionStarted = false;
      appliedCount += 1;
    } catch (error) {
      if (transactionStarted) {
        try {
          database.exec("ROLLBACK");
        } catch {
          // Preserve the original migration failure.
        }
      }

      throw error;
    }
  }
}
