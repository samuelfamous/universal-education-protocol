#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluatePhase31Discovery, PHASE31_DECISION } from "../src/discovery/phase31-institutional-discovery.mjs";

const args = process.argv.slice(2);
let docsDir = resolve("docs/phase-31-institutional-discovery");
let evidencePath = null;

for (let i = 0; i < args.length; i += 1) {
  if (args[i] === "--docs-dir") docsDir = resolve(args[++i]);
  else if (args[i] === "--evidence") evidencePath = resolve(args[++i]);
}

const evidence = evidencePath ? JSON.parse(readFileSync(evidencePath, "utf8")) : null;
const result = evaluatePhase31Discovery({ docsDir, evidence });
console.log(JSON.stringify(result, null, 2));

if (result.decision === PHASE31_DECISION.NO_GO) {
  process.exit(1);
}
