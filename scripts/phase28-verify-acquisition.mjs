#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { verifyPhase28Package, PHASE28_STATUS } from "../src/acquisition/phase28-partner-acquisition.mjs";

const args = process.argv.slice(2);
let docsDir = resolve("docs/phase-28-partner-acquisition");
let candidatePath = null;

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--docs-dir") docsDir = resolve(args[++i]);
  else if (args[i] === "--candidate") candidatePath = resolve(args[++i]);
}

const candidate = candidatePath ? JSON.parse(readFileSync(candidatePath, "utf8")) : null;
const result = verifyPhase28Package({ docsDir, candidate });
console.log(JSON.stringify(result, null, 2));

if (result.status === PHASE28_STATUS.LAUNCH_BLOCKED) {
  process.exit(1);
}
