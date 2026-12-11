#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluatePhase29Discovery, PHASE29_OUTCOME } from "../src/discovery/phase29-partner-discovery.mjs";

const args = process.argv.slice(2);
let docsDir = resolve("docs/phase-29-partner-discovery");
let recordPath = null;

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--docs-dir") docsDir = resolve(args[++i]);
  else if (args[i] === "--record") recordPath = resolve(args[++i]);
}

const record = recordPath ? JSON.parse(readFileSync(recordPath, "utf8")) : null;
const result = evaluatePhase29Discovery({ docsDir, record });
console.log(JSON.stringify(result, null, 2));

if (result.outcome === PHASE29_OUTCOME.NO_GO) {
  process.exit(1);
}
