import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const FORBIDDEN_REPO_FILES = Object.freeze([
  ".env",
  ".env.production",
  ".env.local",
  "uep.sqlite"
]);

function parseNodeVersion(versionString) {
  const parts = String(versionString).replace(/^v/, "").split(".");
  return {
    major: Number(parts[0] ?? 0),
    minor: Number(parts[1] ?? 0),
    patch: Number(parts[2] ?? 0)
  };
}

export function verifyDeploymentReproducibility({
  rootDir = process.cwd(),
  nodeVersion = process.versions.node
} = {}) {
  const resolvedRoot = resolve(rootDir);
  const packageJsonPath = resolve(resolvedRoot, "package.json");
  const lockfilePath = resolve(resolvedRoot, "package-lock.json");

  if (!existsSync(packageJsonPath)) {
    throw new Error("Missing package.json");
  }
  if (!existsSync(lockfilePath)) {
    throw new Error("Missing package-lock.json; deterministic npm ci installation cannot be guaranteed");
  }

  const parsedNode = parseNodeVersion(nodeVersion);
  const nodeSupported =
    parsedNode.major > 22 ||
    (parsedNode.major === 22 && parsedNode.minor >= 5);
  if (!nodeSupported) {
    throw new Error(`Unsupported Node.js version ${nodeVersion}; requires >=22.5.0 for built-in node:sqlite`);
  }

  const pkg = JSON.parse(readFileSync(packageJsonPath, "utf8"));
  const lock = JSON.parse(readFileSync(lockfilePath, "utf8"));

  if (!Number.isSafeInteger(lock.lockfileVersion) || lock.lockfileVersion < 3) {
    throw new Error(`Unsupported package-lock.json lockfileVersion: ${lock.lockfileVersion}`);
  }
  if (lock.name !== pkg.name || lock.version !== pkg.version) {
    throw new Error("package-lock.json name/version does not match package.json");
  }

  const rootLockEntry = lock.packages?.[""];
  if (!rootLockEntry || typeof rootLockEntry !== "object") {
    throw new Error("package-lock.json is missing root package metadata");
  }

  const declaredDeps = pkg.dependencies ?? {};
  const lockedDeps = rootLockEntry.dependencies ?? {};
  for (const [depName, spec] of Object.entries(declaredDeps)) {
    if (lockedDeps[depName] !== spec) {
      throw new Error(`Lockfile dependency mismatch for ${depName}: expected ${spec}, got ${lockedDeps[depName]}`);
    }
    const resolvedPackage = lock.packages?.[`node_modules/${depName}`];
    if (!resolvedPackage || typeof resolvedPackage.version !== "string" || typeof resolvedPackage.integrity !== "string") {
      throw new Error(`package-lock.json is missing resolved integrity entry for ${depName}`);
    }
  }

  for (const forbiddenFile of FORBIDDEN_REPO_FILES) {
    if (existsSync(resolve(resolvedRoot, forbiddenFile))) {
      throw new Error(`Forbidden unignored runtime/secret artifact present in repository root: ${forbiddenFile}`);
    }
  }

  return Object.freeze({
    status: "reproducible",
    nodeVersion,
    lockfileVersion: lock.lockfileVersion,
    productionDependencies: Object.freeze(Object.keys(declaredDeps).sort())
  });
}
