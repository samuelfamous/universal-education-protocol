# UEP Production Deployment and Operational Assurance

## 1. Runtime & Dependency Integrity
- **Node.js Engine**: Requires Node.js `>=22.5.0` (Node 22 LTS+ with built-in `node:sqlite`, `node:test`, and `jose`).
- **Deterministic Installation**: Install dependencies exclusively via `npm ci --ignore-scripts` against committed `package-lock.json`.
- **Pre-Start Verification**: Run `npm run verify:deployment`, `npm test`, and `npm run test:protocol` before promoting a build artifact.

## 2. Production Configuration Contract (`NODE_ENV=production`)
All production settings are validated fail-closed by `createDeploymentConfig` before opening SQLite files or binding network sockets:
- `NODE_ENV=production` (required; implicit defaults are forbidden)
- `HOST`: Explicit bind address (e.g., `127.0.0.1` behind TLS reverse proxy)
- `PORT`: Explicit TCP port (`1`–`65535`)
- `DATABASE_PATH`: Explicit filesystem path (`:memory:` and implicit defaults are rejected)
- `DATABASE_BUSY_TIMEOUT_MS`: Bounded SQLite busy timeout (`1`–`120000` ms)
- `OIDC_ISSUER`: HTTPS issuer URL (localhost and `example.*` domains rejected)
- `OIDC_AUDIENCE`: Expected API audience identifier
- `OIDC_JWKS_URI`: HTTPS JWKS endpoint URL without credentials or fragments
- `OIDC_ALGORITHMS`: Comma-separated asymmetric algorithms (`RS256`, `ES256`, `PS256`, `EdDSA`, etc.; `none` and `HS*` rejected)
- **Prohibited Secret Variables**: `OIDC_CLIENT_SECRET`, `PRIVATE_KEY`, `JWT_SECRET`, and `SIGNING_KEY` are rejected in production because the UEP API verifies asymmetric OIDC tokens via public JWKS keys.

## 3. Secret Lifecycle & Diagnostic Hygiene
- **Public vs. Secret Separation**: The UEP API holds zero long-lived IdP client secrets or signing private keys. Signing keys remain isolated in the external IdP and rotate via JWKS `kid` rollover.
- **Diagnostic & HTTP Redaction**: `sanitizeDiagnosticMessage` and `redactSensitiveValue` strip Bearer headers, JWTs, URL credentials, query parameters, and sensitive keys from stderr, startup failures, and `/health/ready` diagnostics.
- **Repository Hygiene**: Never commit `.env` files, SQLite database files (`*.sqlite*`), or private keys; `verifyDeploymentReproducibility()` fails closed if unignored secret or database files appear in the repository root.

## 4. Process Lifecycle, Backup & Isolated Recovery
- **Graceful Termination**: `SIGINT` and `SIGTERM` trigger idempotent HTTP draining (`503 server_shutting_down` + `Connection: close` for new requests while active requests complete within `SHUTDOWN_TIMEOUT_MS`), followed by repository release and SQLite closure (`exit 0`).
- **Online Point-in-Time Backup**: Use `createSqliteBackup(db, destinationPath)` (`VACUUM INTO`) to capture consistent WAL snapshots without blocking readers, followed automatically by `verifySqliteBackup` (`PRAGMA integrity_check`, `PRAGMA foreign_key_check`, and `uep_schema_migrations` version check).
- **Isolated Restore & Recovery Drill**: Use `restoreSqliteBackup(backupPath, targetPath)` to restore a verified snapshot into a distinct staging path without overwriting any live database file. Re-verify `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, `uep_schema_migrations`, preserved event identity baselines, disposition history, and tenant authority revisions before resuming fenced writes.

## 5. Health Planes & Operational Alerting
- **`GET /health/live`**: Process liveness only (`200` when event loop is alive and not shutting down).
- **`GET /health/ready`**: Evaluates four independent planes (`liveness`, `persistence`, `application`, `authorization`).
- **Alerting Policy**:
  - Page immediately if `/health/live` fails or `persistence.ready` is `false`.
  - Alert with high priority if `authorization.ready` is `false` (`authorization_provider_degraded` / JWKS outage) while `persistence.ready` remains `true` — `POST /api/v1/events` remains fail-closed (`503`) until JWKS recovery and verified authentication restore readiness.
