# Phase 24.6 Operational Runbook — Controlled Institutional Pilot

**Deployment Boundary:** Single authoritative SQLite database per deployment instance.  
**Operational Scope:** Monitoring, incident containment, institutional suspension, SQLite backup/restore verification, and rollback procedures for institution-to-institution educational record verification.

## 1. Operational Health & Pilot Telemetry Monitoring
- Verify `GET /health/live` and `GET /health/ready` continuously; any persistence or authorization degradation fails closed (`503`).
- Monitor `collectPilotOperationalMetricsSqlite(db)` for:
  - Total issued records (`ISSUED`), verified exchanges (`VERIFIED_MATCH`), denials (`DENIED`), duplicates (`DUPLICATE`), and integrity conflicts (`INTEGRITY_CONFLICT`).
  - Active vs. suspended institution counts and verified turnaround latency against the manual registrar verification baseline.
- Never log raw learner claims, bearer tokens, or private key material in operational diagnostics.

## 2. Incident Containment & Immediate Institutional Suspension
- If an institution's SIS credentials or OIDC identity provider are suspected compromised:
  1. Transition the institution to `SUSPENDED` via `advancePilotInstitutionOnboardingSqlite(db, institutionId, { targetStatus: "SUSPENDED", ... })` with an incident evidence reference.
  2. Confirm that subsequent issuance and verification requests involving that institution immediately fail closed (`DENIED`).
  3. Capture a forensic SQLite snapshot using `preserveIncidentDatabase()` before remediation.

## 3. Backup, Restore & Rollback Procedure
- Before any contract or schema rollout, create an assured off-directory SQLite backup (`createAssuredSqliteBackup()`) with `0600` permissions and SHA-256 manifest verification.
- To roll back a failed pilot integration rollout:
  1. Drain and stop the HTTP runtime cleanly.
  2. Restore the last verified pre-rollout SQLite backup into an isolated database path via `restoreAssuredSqliteBackup()`.
  3. Validate trust anchors, authority revisions, and append-only audit triggers before re-enabling traffic.
