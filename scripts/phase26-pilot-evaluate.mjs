#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { evaluatePhase26Pilot, PHASE26_DECISIONS } from "../src/pilot/phase26-independent-pilot.mjs";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--dossier") args.dossier = argv[++i];
    else if (token === "--out") args.out = argv[++i];
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.dossier) {
  console.error("Usage: node scripts/phase26-pilot-evaluate.mjs --dossier <path> [--out <report.json>]");
  process.exit(2);
}

const dossier = JSON.parse(readFileSync(resolve(args.dossier), "utf8"));
const report = evaluatePhase26Pilot(dossier);

if (args.out) {
  const outPath = resolve(args.out);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(report, null, 2)}
`, "utf8");
}

console.log(JSON.stringify(report, null, 2));
process.exit(report.decision === PHASE26_DECISIONS.GO ? 0 : 1);
