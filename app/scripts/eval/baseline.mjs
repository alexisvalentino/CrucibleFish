// Free engine baseline scorecard: the full validity harness, run on the rule
// policy with no provider and no network.
//
//   node app/scripts/eval/baseline.mjs
//
// Writes docs/validity/<date>-baseline.md. See
// docs/phases/phase-0-foundations.md P0-10 and phase-4-tick-engine.md P4-17.
//
// This measures the engine, not a model's judgement: every decision is the
// deterministic rule policy. That is the point — it is the floor a model policy
// has to beat, and it runs on any machine.

import "./../test-env.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { REPO_ROOT } from "../../lib/env.mjs";
import { runValidity, renderScorecard } from "./harness.mjs";
import { FIXTURES } from "./fixtures.mjs";
import { runEngineBrief } from "./from-engine.mjs";

const seeds = [1, 2, 3];
const TICKS = 30;
const AGENTS = 100;

async function runSimulation(brief, options = {}) {
  return runEngineBrief(brief, { seed: options.seed, ticks: TICKS, count: AGENTS, intervention: options.intervention });
}

async function main() {
  const { results, passed } = await runValidity({
    runSimulation, fixtures: FIXTURES, seeds,
    onCheck: (result) => console.log(`${result.pass ? "PASS" : "FAIL"} ${result.id} ${result.name}: ${result.detail}`),
  });

  const provenance = [
    "",
    "## Provenance",
    "",
    `- Policy: rule (\`createRulePolicy\`), deterministic. ${AGENTS} agents over ${TICKS} days, seeds ${seeds.join(", ")}.`,
    "- No provider call was made. This is the free floor; the paid harness measures the model policy.",
    "- Segments are the neutral four-way split: assumption only, no evidence. P2/P3 replace them.",
    passed ? "- All measured tests pass on the engine baseline." : "- At least one test fails on the engine baseline. That is information, not a build error.",
    "",
  ].join("\n");

  const directory = path.join(REPO_ROOT, "docs", "validity");
  await fs.mkdir(directory, { recursive: true });
  const file = path.join(directory, `${new Date().toISOString().slice(0, 10)}-baseline.md`);
  await fs.writeFile(file, `${renderScorecard(results, { seeds })}${provenance}`, "utf8");
  console.log(`\nWrote ${path.relative(REPO_ROOT, file)}`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
