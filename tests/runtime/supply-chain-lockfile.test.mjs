import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { verifyLockfileSupplyChain, verifyDeploymentReproducibility } from "../../src/runtime/deployment-assurance.mjs";

// Item 73: deployment checks verified integrity only for direct dependencies.
// Transitive packages, their sources and install scripts were never checked,
// and nothing confirmed that what is installed matches the lockfile.

const good = { version: "1.0.0", resolved: "https://registry.npmjs.org/a/-/a-1.0.0.tgz", integrity: "sha512-abc" };
const lockWith = (packages) => ({ lockfileVersion: 3, packages: { "": { name: "x" }, ...packages } });

test("every locked package, including transitive ones, needs sha512 integrity and an https source", () => {
  const findings = verifyLockfileSupplyChain(lockWith({
    "node_modules/a": good,
    "node_modules/a/node_modules/b": { ...good, integrity: "sha1-xyz" },
    "node_modules/c": { ...good, resolved: "git+ssh://git@example.com/c.git" },
    "node_modules/d": { ...good, resolved: undefined, integrity: undefined },
  }));
  assert.deepEqual(findings.map((f) => `${f.package}:${f.issue}`).sort(), [
    "b:INTEGRITY_NOT_SHA512",
    "c:SOURCE_NOT_HTTPS_REGISTRY",
    "d:INTEGRITY_NOT_SHA512",
    "d:SOURCE_NOT_HTTPS_REGISTRY",
  ]);
});

test("install scripts are refused unless explicitly allowed", () => {
  const lock = lockWith({ "node_modules/e": { ...good, hasInstallScript: true } });
  assert.deepEqual(verifyLockfileSupplyChain(lock).map((f) => f.issue), ["INSTALL_SCRIPT_NOT_ALLOWED"]);
  assert.deepEqual(verifyLockfileSupplyChain(lock, { allowedInstallScripts: ["e"] }), []);
});

test("an installed package that differs from the locked version is reported", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "uep-supply-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "node_modules", "a"), { recursive: true });
  writeFileSync(join(dir, "node_modules", "a", "package.json"), JSON.stringify({ name: "a", version: "9.9.9" }));
  const findings = verifyLockfileSupplyChain(lockWith({ "node_modules/a": good }), { rootDir: dir });
  assert.deepEqual(findings.map((f) => f.issue), ["INSTALLED_VERSION_MISMATCH"]);
});

test("this repository's lockfile and installed packages pass", () => {
  const verified = verifyDeploymentReproducibility();
  assert.equal(verified.status, "reproducible");
  assert.ok(verified.lockedPackagesChecked > verified.productionDependencies.length, "transitive packages are checked too");
});
