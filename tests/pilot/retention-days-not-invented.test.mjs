import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { createInstitutionalDataGovernanceService } from "../../src/pilot/institutional-data-governance.mjs";

// Item 30: the pilot governance policy no longer imposes an invented 30 to
// 3650 day retention range (UEP-ADR-009 5.5). It still refuses a period that
// is not a positive whole number.

function withDb(fn) {
  const dir = mkdtempSync(join(tmpdir(), "uep-retention-"));
  const db = new DatabaseSync(join(dir, "t.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    return fn(createInstitutionalDataGovernanceService(db));
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const base = { tenantId: "t", institutionId: "i", dataControllerName: "Controller", actorRef: "a", authorityRef: "auth" };

test("retention periods outside the old invented range reach the institution checks", () => {
  withDb((governance) => {
    for (const retentionDays of [7, 5000]) {
      // The period is accepted; the call then stops at the institution check.
      assert.throws(() => governance.setInstitutionalGovernancePolicy({ ...base, retentionDays }), /requires a verified or active institution/);
    }
  });
});

test("a period that is not a positive whole number is still refused", () => {
  withDb((governance) => {
    for (const retentionDays of [0, -1, 1.5, "30", null]) {
      assert.throws(() => governance.setInstitutionalGovernancePolicy({ ...base, retentionDays }), /positive whole number/);
    }
  });
});
