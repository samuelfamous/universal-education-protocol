import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { verifyExternalSignoffPromotion } from "../../scripts/phase25-verify-signoff.mjs";

function createHardenedPilotSqliteDb(baseDir, { institutionId, tenantId, institutionStatus = "ACTIVE", includeAllTriggers = true } = {}) {
  const secureDir = join(baseDir, "secure-db");
  mkdirSync(secureDir, { mode: 0o700 });
  chmodSync(secureDir, 0o700);

  const dbPath = join(secureDir, "pilot.sqlite");
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE institutions (
      institution_id TEXT PRIMARY KEY,
      tenant_id TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE audit_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      detail TEXT NOT NULL
    );
    CREATE TABLE event_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      payload TEXT NOT NULL
    );
    CREATE TABLE disposition_transitions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      state TEXT NOT NULL
    );
  `);

  db.exec(`
    CREATE TRIGGER trg_audit_no_update BEFORE UPDATE ON audit_events BEGIN SELECT RAISE(ABORT, 'append-only'); END;
    CREATE TRIGGER trg_audit_no_delete BEFORE DELETE ON audit_events BEGIN SELECT RAISE(ABORT, 'append-only'); END;
    CREATE TRIGGER trg_sub_no_update BEFORE UPDATE ON event_submissions BEGIN SELECT RAISE(ABORT, 'append-only'); END;
    CREATE TRIGGER trg_sub_no_delete BEFORE DELETE ON event_submissions BEGIN SELECT RAISE(ABORT, 'append-only'); END;
  `);

  if (includeAllTriggers) {
    db.exec(`
      CREATE TRIGGER trg_disp_no_update BEFORE UPDATE ON disposition_transitions BEGIN SELECT RAISE(ABORT, 'append-only'); END;
      CREATE TRIGGER trg_disp_no_delete BEFORE DELETE ON disposition_transitions BEGIN SELECT RAISE(ABORT, 'append-only'); END;
    `);
  }

  db.prepare("INSERT INTO institutions (institution_id, tenant_id, status) VALUES (?, ?, ?)").run(
    institutionId,
    tenantId,
    institutionStatus
  );
  db.close();

  chmodSync(dbPath, 0o600);
  return { secureDir, dbPath };
}

function buildValidSignoffBundle() {
  return {
    independentInstitutionId: "inst-chesapeake-cc",
    tenantId: "tenant-chesapeake-cc",
    attestation: {
      attestedBy: "registrar@chesapeake.edu",
      attestationRole: "Chief Registrar & Institutional Data Steward",
      attestedAt: "2026-12-11T19:30:00.000Z",
      attestationStatement: "Chesapeake Community College independently verified SIS ingestion, OIDC isolation, and cross-institution record verification.",
      evidenceDigest: "a".repeat(64),
    },
    criteriaResults: {
      provisional_to_verified_independent_approval: true,
      scoped_oidc_admin_binding: true,
      append_only_sqlite_audit_trail: true,
      canonical_sis_adapter_conformance: true,
      cross_institution_issuance_and_verification: true,
      adversarial_cross_tenant_isolation: true,
      backup_and_recovery_rto_rpo: true,
      operational_security_posture: true,
    },
    valueMetrics: {
      recordsIssued: 42,
      crossInstitutionVerifications: 18,
      manualVerificationMinutesSaved: 540,
      unauthorizedAccessIncidents: 0,
    },
  };
}

function buildValidConfig() {
  return {
    institutionId: "inst-chesapeake-cc",
    tenantId: "tenant-chesapeake-cc",
    oidcIssuer: "https://idp.chesapeake.edu",
    oidcSubject: "oidc-sub-registrar-01",
    sisEndpointUrl: "https://sis.chesapeake.edu/api/uep/v1/records",
  };
}

describe("Phase 25 external institutional signoff & promotion verifier", () => {
  it("promotes to GO_PRODUCTION_PILOT when external attestation, metrics, config, and SQLite posture pass", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "uep-p25-signoff-pass-"));
    try {
      const { dbPath } = createHardenedPilotSqliteDb(tempDir, {
        institutionId: "inst-chesapeake-cc",
        tenantId: "tenant-chesapeake-cc",
      });
      const signoffPath = join(tempDir, "signoff.json");
      const configPath = join(tempDir, "config.json");
      writeFileSync(signoffPath, JSON.stringify(buildValidSignoffBundle(), null, 2));
      writeFileSync(configPath, JSON.stringify(buildValidConfig(), null, 2));

      const result = verifyExternalSignoffPromotion({ signoffPath, configPath, dbPath });
      assert.equal(result.status, "GO_PRODUCTION_PILOT");
      assert.equal(result.promoted, true);
      assert.equal(result.institutionId, "inst-chesapeake-cc");
      assert.equal(result.sqlite.triggerCount, 6);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("fails closed (HOLD_PENDING_EVIDENCE) on unattested templates, self-approval, insecure endpoints, or missing SQLite triggers", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "uep-p25-signoff-fail-"));
    try {
      const { dbPath } = createHardenedPilotSqliteDb(tempDir, {
        institutionId: "inst-chesapeake-cc",
        tenantId: "tenant-chesapeake-cc",
        institutionStatus: "PROVISIONAL",
        includeAllTriggers: false,
      });

      const badSignoff = buildValidSignoffBundle();
      badSignoff.attestation.attestedBy = "admin@omnied.org";
      badSignoff.criteriaResults.backup_and_recovery_rto_rpo = false;
      badSignoff.valueMetrics.recordsIssued = 0;

      const badConfig = buildValidConfig();
      badConfig.oidcIssuer = "http://idp.chesapeake.edu";

      const signoffPath = join(tempDir, "bad-signoff.json");
      const configPath = join(tempDir, "bad-config.json");
      writeFileSync(signoffPath, JSON.stringify(badSignoff, null, 2));
      writeFileSync(configPath, JSON.stringify(badConfig, null, 2));

      const result = verifyExternalSignoffPromotion({ signoffPath, configPath, dbPath });
      assert.equal(result.status, "HOLD_PENDING_EVIDENCE");
      assert.equal(result.promoted, false);
      assert.ok(result.reasons.some((r) => r.includes("Self-approval blocked")));
      assert.ok(result.reasons.some((r) => r.includes("backup_and_recovery_rto_rpo")));
      assert.ok(result.reasons.some((r) => r.includes("recordsIssued >= 1")));
      assert.ok(result.reasons.some((r) => r.includes("must use https://")));
      assert.ok(result.reasons.some((r) => r.includes("at least 6 append-only ABORT triggers")));
      assert.ok(result.reasons.some((r) => r.includes("must be ACTIVE in SQLite")));
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("rejects overly permissive SQLite file permissions (0644 instead of 0600)", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "uep-p25-signoff-perms-"));
    try {
      const { dbPath } = createHardenedPilotSqliteDb(tempDir, {
        institutionId: "inst-chesapeake-cc",
        tenantId: "tenant-chesapeake-cc",
      });
      chmodSync(dbPath, 0o644);

      const signoffPath = join(tempDir, "signoff.json");
      const configPath = join(tempDir, "config.json");
      writeFileSync(signoffPath, JSON.stringify(buildValidSignoffBundle(), null, 2));
      writeFileSync(configPath, JSON.stringify(buildValidConfig(), null, 2));

      const result = verifyExternalSignoffPromotion({ signoffPath, configPath, dbPath });
      assert.equal(result.status, "HOLD_PENDING_EVIDENCE");
      assert.equal(result.promoted, false);
      assert.ok(result.reasons.some((r) => r.includes("file permissions must be 0600")));
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
