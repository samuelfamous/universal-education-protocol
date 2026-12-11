# Universal Education Protocol (UEP) — Production Operations Runbook

## 1. Deployment & Reproducibility Pre-Flight

Before starting or upgrading a production instance:

1. **Verify repository & dependency reproducibility:**
   ```bash
   npm run verify:deployment
   ```
   Confirm `status: "reproducible"`, Node.js `>=22.0.0`, lockfile v3 alignment, and zero unexpected root files.
2. **Enforce production environment invariants:**
   - `NODE_ENV=production`
   - `HOST` and `PORT` explicitly bound
   - `DATABASE_PATH` set to a dedicated persistent volume (never `:memory:` or relative paths)
   - `OIDC_ISSUER_URL` (HTTPS), `OIDC_AUDIENCE`, `OIDC_JWKS_URI` (HTTPS), and asymmetric `OIDC_ALLOWED_ALGORITHMS` (`RS256`, `ES256`, `EdDSA`) configured
   - Prohibited secret environment variables (`JWT_SECRET`, `PRIVATE_KEY`, etc.) absent
3. **Run full verification suites before cutover:**
   ```bash
   npm test
   npm run test:protocol
   ```

---

## 2. Backup & Retention Operations (Phase 20.1)

Backups are executed externally by scheduled orchestration using `createAssuredSqliteBackup`:

1. **Isolation requirement:** The backup target directory **must never** reside inside or beneath the live `DATABASE_PATH` directory. Store backups on a separate mounted volume or replicated object store.
2. **Atomic snapshot & manifest generation:**
   - Uses `VACUUM INTO` to produce a consistent point-in-time snapshot without blocking concurrent readers.
   - Computes SHA-256 checksum, records schema version and runtime version, and restricts file permissions to `0600`.
   - Verifies the written snapshot immediately via `verifyAssuredSqliteBackup` before marking `recoverable: true`.
3. **Retention enforcement:**
   - `enforceBackupRetention` prunes expired manifests/snapshots while strictly preserving `minimumVerifiedBackups` (default: 3) verified recoverable backups.
   - Failed backups (`recoverable: false`) are retained for diagnostic inspection and never counted toward the minimum recoverable floor.

---

## 3. Incident Quarantine & Isolated Restore Procedure (Phase 20.2 & 20.3)

**CRITICAL RULE:** Never restore a backup directly over a live or suspected-compromised database file.

### Step 1: Preserve Live Database for Forensic Investigation
Before stopping or modifying disk state after an incident or corruption alert:
```js
import { preserveIncidentDatabase } from "./src/persistence/database-restore-assurance.mjs";

const quarantine = preserveIncidentDatabase(
  process.env.DATABASE_PATH,
  "/var/lib/uep/quarantine"
);
// Copies .sqlite, -wal, and -shm with 0600 permissions and SHA-256 manifest
```

### Step 2: Restore into an Isolated Target Path & Verify State
```js
import { restoreAssuredSqliteBackup } from "./src/persistence/database-restore-assurance.mjs";

const result = restoreAssuredSqliteBackup(
  "/var/backups/uep/uep-latest.sqlite",
  "/var/lib/uep/recovered/uep-recovered.sqlite",
  {
    liveDatabasePath: process.env.DATABASE_PATH,
    requireActiveSigningKeys: true,
    minimumTenantRevisions: { "tenant-primary": 1 }
  }
);
```
`restoreAssuredSqliteBackup` automatically enforces:
- Backup manifest SHA-256 checksum and `0600` permission verification
- Isolated target path guard (refuses to overwrite `liveDatabasePath`)
- `PRAGMA integrity_check` and `PRAGMA foreign_key_check`
- Schema migration completeness check
- Tenant authority revision monotonicity (`>= minimumTenantRevisions`)
- Signing key & trust-anchor state check (rejects private key material leakage, unrevoked compromised keys, or trust-anchor vacuum when `requireActiveSigningKeys: true`)

### Step 3: Controlled Startup Cutover
1. Point `DATABASE_PATH` to the verified isolated target path (or atomically swap after confirming quarantine preservation).
2. Start the runtime and verify `GET /health/live` and `GET /health/ready` return `200 OK` across `persistence`, `application`, and `authorization` planes.
3. Confirm `createOperationalMonitor().collectDiagnostics().status === "healthy"`.

---

## 4. Key Compromise & Trust-Anchor Recovery

1. **Emergency compromise revocation:**
   - Invoke `transitionSigningKey` with `targetStatus: "revoked"`, `compromise: true`, and current `expectedAuthorityRevision`.
   - SQLite triggers immediately advance `tenant_authority_revisions`, invalidating all in-flight tokens/decisions bound to prior revisions.
2. **Post-compromise key enrollment:**
   - Enroll and activate a replacement public JWK via `registerSigningKey` + `transitionSigningKey` (or `bootstrapSigningKey` for a new authority) before re-enabling write traffic.
   - Verify `validateRestoredDatabaseState(dbPath, { requireActiveSigningKeys: true })` succeeds.

---

## 5. RPO & RTO Assurance & Drills

- **Honest baseline:** Unverified or untested RPO/RTO targets are treated as `unapproved_until_measured`.
- **RPO governance:** Controlled by backup schedule interval and monitored by `probeBackupHealth({ maxBackupAgeMs })`. Any backup age exceeding `maxBackupAgeMs` triggers a `critical` monitoring alert.
- **RTO certification:** Execute periodic end-to-end restore drills using `restoreAssuredSqliteBackup`, record `rtoMeasuredMs`, and archive drill outputs alongside operational audit logs.
