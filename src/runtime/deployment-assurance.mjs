import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const FORBIDDEN_REPO_FILES = Object.freeze([
  ".env",
  ".env.production",
  ".env.local",
  "uep.sqlite"
]);

const FORBIDDEN_ROOT_EXTENSIONS = Object.freeze([
  ".sqlite",
  ".sqlite-wal",
  ".sqlite-shm",
  ".bak",
  ".pem",
  ".key"
]);

const FORBIDDEN_PACKAGE_FILE_PATTERNS = Object.freeze([
  /^.env/i,
  /.sqlite/i,
  /.pem$/i,
  /.key$/i,
  new RegExp("^tests/", "i")
]);

function parseNodeVersion(versionString) {
  const parts = String(versionString).replace(/^v/, "").split(".");
  return {
    major: Number(parts[0] ?? 0),
    minor: Number(parts[1] ?? 0),
    patch: Number(parts[2] ?? 0)
  };
}

// Supply-chain checks over every package in the lockfile, not only direct
// dependencies: each must be pinned by a sha512 integrity hash and fetched over
// https, and none may run install scripts unless explicitly allowed. A package
// already installed under node_modules must be the version the lockfile pins.
export function verifyLockfileSupplyChain(lock, { rootDir = null, allowedInstallScripts = [] } = {}) {
  const findings = [];
  const allowed = new Set(allowedInstallScripts);
  for (const [path, entry] of Object.entries(lock?.packages ?? {})) {
    if (path === "" || entry?.link === true) continue;
    const name = path.replace(/^.*node_modules\//, "");
    if (typeof entry.integrity !== "string" || !entry.integrity.startsWith("sha512-")) {
      findings.push({ package: name, issue: "INTEGRITY_NOT_SHA512" });
    }
    if (typeof entry.resolved !== "string" || !entry.resolved.startsWith("https://")) {
      findings.push({ package: name, issue: "SOURCE_NOT_HTTPS_REGISTRY" });
    }
    if (entry.hasInstallScript === true && !allowed.has(name)) {
      findings.push({ package: name, issue: "INSTALL_SCRIPT_NOT_ALLOWED" });
    }
    if (rootDir !== null) {
      const installedManifest = resolve(rootDir, path, "package.json");
      if (existsSync(installedManifest)) {
        const installed = JSON.parse(readFileSync(installedManifest, "utf8"));
        if (installed.version !== entry.version) {
          findings.push({ package: name, issue: "INSTALLED_VERSION_MISMATCH", locked: entry.version, installed: installed.version });
        }
      }
    }
  }
  return Object.freeze(findings.map((f) => Object.freeze(f)));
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

  if (!pkg.engines || typeof pkg.engines.node !== "string" || pkg.engines.node.trim().length === 0) {
    throw new Error("package.json must declare supported engines.node");
  }
  if (!pkg.scripts || pkg.scripts.start !== "node src/server.mjs") {
    throw new Error("package.json must define production startup script: node src/server.mjs");
  }
  if (!Array.isArray(pkg.files) || pkg.files.length === 0) {
    throw new Error("package.json must define bounded deployment files manifest");
  }
  for (const entry of pkg.files) {
    if (typeof entry !== "string" || entry.trim().length === 0) {
      throw new Error("package.json files entries must be non-empty strings");
    }
    for (const pattern of FORBIDDEN_PACKAGE_FILE_PATTERNS) {
      if (pattern.test(entry.trim())) {
        throw new Error(`package.json files includes disallowed artifact pattern: ${entry}`);
      }
    }
  }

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

  const supplyChainFindings = verifyLockfileSupplyChain(lock, { rootDir: resolvedRoot });
  if (supplyChainFindings.length > 0) {
    const first = supplyChainFindings[0];
    throw new Error(
      `Supply-chain check failed for ${supplyChainFindings.length} lockfile entr${supplyChainFindings.length === 1 ? "y" : "ies"}; first: ${first.package} ${first.issue}`
    );
  }

  for (const forbiddenFile of FORBIDDEN_REPO_FILES) {
    if (existsSync(resolve(resolvedRoot, forbiddenFile))) {
      throw new Error(`Forbidden unignored runtime/secret artifact present in repository root: ${forbiddenFile}`);
    }
  }

  for (const entry of readdirSync(resolvedRoot)) {
    if (entry.startsWith(".env") && entry !== ".env.example") {
      throw new Error(`Forbidden environment file in repository root: ${entry}`);
    }
    for (const ext of FORBIDDEN_ROOT_EXTENSIONS) {
      if (entry.endsWith(ext)) {
        throw new Error(`Forbidden runtime/key artifact in repository root: ${entry}`);
      }
    }
  }

  return Object.freeze({
    status: "reproducible",
    nodeVersion,
    declaredEngine: pkg.engines.node,
    startupCommand: pkg.scripts.start,
    packagedFiles: Object.freeze([...pkg.files]),
    lockfileVersion: lock.lockfileVersion,
    lockedPackagesChecked: Object.keys(lock.packages ?? {}).filter((p) => p !== "").length,
    productionDependencies: Object.freeze(Object.keys(declaredDeps).sort())
  });
}
