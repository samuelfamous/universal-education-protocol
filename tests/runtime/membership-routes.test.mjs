import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { SQLITE_MIGRATIONS } from "../../src/persistence/migrations.mjs";
import { runSqliteMigrations } from "../../src/persistence/sqlite-migration-runner.mjs";
import { createSqliteIdentityAuthorityRepository } from "../../src/authorization/sqlite-identity-authority.mjs";
import { createProductionDomainPlatform } from "../../src/domain/index.mjs";

// Item 96: membership capabilities are bound only when the platform has a
// writer to the identity authority; without one they stay unbound.

const T = "2026-12-03T00:00:00.000Z";
const permit = async ({ domain_id, action }) => ({ permitted: true, decision: "PERMIT", evidence_ref: `ev-${domain_id}-${action}` });
const membership = ["identity_and_access.register_membership", "identity_and_access.revoke_membership", "identity_and_access.get_actor_membership"];

async function withRepository(run) {
  const dir = mkdtempSync(join(tmpdir(), "uep-membership-routes-"));
  const db = new DatabaseSync(join(dir, "authority.sqlite"));
  try {
    runSqliteMigrations(db, SQLITE_MIGRATIONS);
    await run({ repository: createSqliteIdentityAuthorityRepository(db), dir });
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("without a membership writer the membership capabilities stay unbound", async () => {
  await withRepository(async ({ repository, dir }) => {
    const platform = await createProductionDomainPlatform({ env: {}, dataDir: dir, authorizeUepAction: permit, identityAuthorityRepository: repository });
    for (const key of membership) assert.ok(!platform.bound_capabilities.includes(key), key);
  });
});

test("with a membership writer they are bound, and a malformed writer is refused", async () => {
  await withRepository(async ({ repository, dir }) => {
    const writer = { applyMembershipStatus() { return {}; } };
    const platform = await createProductionDomainPlatform({ env: {}, dataDir: dir, authorizeUepAction: permit, identityAuthorityRepository: repository, membershipAuthorityWriter: writer });
    for (const key of membership) assert.ok(platform.bound_capabilities.includes(key), key);
    await assert.rejects(createProductionDomainPlatform({ env: {}, dataDir: dir, authorizeUepAction: permit, identityAuthorityRepository: repository, membershipAuthorityWriter: {} }), /MEMBERSHIP_AUTHORITY_INVALID/);
  });
});
