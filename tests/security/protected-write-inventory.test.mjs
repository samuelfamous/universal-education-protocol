import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Phase 18.2 protected-write inventory: HTTP surface exposes only expected write endpoints", () => {
  const httpAppSource = fs.readFileSync("src/runtime/http-application.mjs", "utf8");
  const paths = httpAppSource
    .split("\n")
    .filter((line) => line.startsWith("const ") && line.includes("_PATH = \""))
    .map((line) => line.split("\"")[1]);

  assert.deepEqual(paths, [
    "/health/live",
    "/health/ready",
    "/api/v1/events",
    "/api/v1/authority/signing-keys",
    "/api/v1/authority/governance-envelopes",
    "/api/v1/records/exchanges",
    // Item 86: domain commands, run with server-verified identity only.
    "/api/v1/domain/commands",
    // Item 87: domain queries, same identity rules; reads only.
    "/api/v1/domain/queries",
      "/api/v1/records/reconciliation/cases"
  ]);
});

test("Phase 18.2 protected-write inventory: identity and policy SQLite repositories are strictly read-only", () => {
  const identitySource = fs.readFileSync("src/authorization/sqlite-identity-authority.mjs", "utf8");
  const policySource = fs.readFileSync("src/authorization/sqlite-policy-authority.mjs", "utf8");

  for (const [name, src] of [
    ["sqlite-identity-authority.mjs", identitySource],
    ["sqlite-policy-authority.mjs", policySource]
  ]) {
    assert.equal(src.includes("INSERT INTO"), false, `${name} must not contain INSERT INTO`);
    assert.equal(src.includes("UPDATE "), false, `${name} must not contain UPDATE`);
    assert.equal(src.includes("DELETE FROM"), false, `${name} must not contain DELETE FROM`);
  }
});

test("Phase 18.2 protected-write inventory: every SQLite write repository method executes inside BEGIN IMMEDIATE with authority revision fencing", () => {
  const keyRepoSource = fs.readFileSync("src/persistence/sqlite-key-lifecycle.mjs", "utf8");
  const ledgerRepoSource = fs.readFileSync("src/events/sqlite-event-ledger-repository.mjs", "utf8");

  const keyBeginCount = keyRepoSource.split("database.exec(\"BEGIN IMMEDIATE\")").length - 1;
  const keyFenceCount = keyRepoSource.split("assertCurrentTenantAuthorityRevision(").length - 1;
  assert.equal(keyBeginCount, 5, "Expected 5 BEGIN IMMEDIATE write transactions in sqlite-key-lifecycle.mjs");
  assert.equal(keyFenceCount, 6, "Every write transaction in sqlite-key-lifecycle.mjs must call assertCurrentTenantAuthorityRevision");

  assert.equal(
    ledgerRepoSource.split("database.exec(\"BEGIN IMMEDIATE\")").length - 1,
    1,
    "Expected shared BEGIN IMMEDIATE transaction wrapper in sqlite-event-ledger-repository.mjs"
  );
  assert.match(ledgerRepoSource, /appendFencedSubmission/);
  assert.match(ledgerRepoSource, /appendDispositionTransition/);

  const reconRepoSource = fs.readFileSync("src/records/sqlite-records-reconciliation-repository.mjs", "utf8");
  assert.equal(reconRepoSource.includes("db.exec(\"BEGIN IMMEDIATE;\")"), true, "sqlite-records-reconciliation-repository.mjs must use BEGIN IMMEDIATE");
  const reconFenceCount = reconRepoSource.split("assertCurrentTenantAuthorityRevision(").length - 1;
  assert.equal(reconFenceCount, 3, "Both write methods in sqlite-records-reconciliation-repository.mjs must call assertCurrentTenantAuthorityRevision");
});
