#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { evaluatePhase27Adoption, PHASE27_DECISIONS } from "../src/adoption/phase27-real-adoption.mjs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--input") args.input = argv[++i];
    else if (token === "--out") args.out = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.input) {
  console.error("Usage: node scripts/phase27-adoption-evaluate.mjs --input <adoption.json> [--out <report.json>]");
  process.exit(2);
}

const record = JSON.parse(readFileSync(resolve(args.input), "utf8"));
const report = evaluatePhase27Adoption(record);

if (args.out) {
  const outPath = resolve(args.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}
`, "utf8");
}

console.log(JSON.stringify(report, null, 2));
process.exit(report.decision === PHASE27_DECISIONS.GO ? 0 : 1);
