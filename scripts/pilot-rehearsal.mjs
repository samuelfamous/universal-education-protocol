#!/usr/bin/env node
// Runs the end-to-end pilot rehearsal with test stand-in values (item 85).
// The output is REHEARSAL_NOT_EVIDENCE. It is refused under NODE_ENV=production.
import { runPilotRehearsal } from "../src/pilot-rehearsal/pilot-rehearsal.mjs";

try {
  const report = await runPilotRehearsal();
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
}
