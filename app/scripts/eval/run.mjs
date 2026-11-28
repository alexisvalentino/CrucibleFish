// Paid validity run. Never part of `npm test`.
//
//   node app/scripts/eval/run.mjs --confirm-cost
//
// Prints the planned model calls before spending any, then writes
// docs/validity/<date>-<label>.md. See docs/phases/phase-0-foundations.md P0-09
// and phase-4-tick-engine.md P4-17.
//
// The engine decides day by day, so a simulated run costs `ticks × batches`
// calls, not three. The estimate below is the same arithmetic the server uses.

import "./../test-env.mjs";
import fs from "node:fs/promises";
import path from "node:path";
import { REPO_ROOT, env } from "../../lib/env.mjs";
import { requestJson } from "../../lib/openai.mjs";
import { createModelPolicy } from "../../lib/engine/policies/llm.mjs";
import { runEngineBrief } from "./from-engine.mjs";
import { runValidity, renderScorecard } from "./harness.mjs";
import { FIXTURES, plannedCallCount } from "./fixtures.mjs";

const args = process.argv.slice(2);
const confirmed = args.includes("--confirm-cost");
const numberArg = (name, fallback) => {
  const found = args.find((arg) => arg.startsWith(`--${name}=`));
  const value = found ? Number(found.split("=")[1]) : NaN;
  return Number.isInteger(value) && value > 0 ? value : fallback;
};
const labelArg = args.find((arg) => arg.startsWith("--label="));
const label = labelArg ? labelArg.split("=")[1] : "run";
const seedArg = args.find((arg) => arg.startsWith("--seeds="));
const seeds = seedArg ? seedArg.split("=")[1].split(",").map(Number).filter(Number.isInteger) : [1, 2, 3];
const ticks = numberArg("ticks", 30);
const agents = numberArg("agents", 100);
const batchSize = numberArg("batch", 30);

const settings = {};
const apiKey = env("OPENAI_API_KEY");
const model = env("OPENAI_FAST_MODEL") || env("OPENAI_MODEL") || "gpt-4o-mini";
const plan = plannedCallCount({ seeds, ticks, agents, batchSize });

let spentCalls = 0;

async function runSimulation(brief, options = {}) {
  const policy = createModelPolicy({
    requestJson, settings, model, batchSize,
    // One run can never spend more than this. The engine records a degraded
    // tick when the cap bites, and the scorecard still measures what happened.
    ceiling: plan.callsPerRun,
  });
  const result = await runEngineBrief(brief, {
    seed: options.seed, ticks, count: agents, intervention: options.intervention, policy,
  });
  spentCalls += policy.calls;
  return result;
}

async function main() {
  console.log(`Planned: ${plan.runs} simulated runs of ${ticks} days and ${agents} agents, up to ${plan.calls} model calls (${plan.callsPerRun} per run).`);
  console.log(`Model: ${model}. Seeds: ${seeds.join(", ")}. Output: docs/validity/${new Date().toISOString().slice(0, 10)}-${label}.md`);
  if (!apiKey) {
    console.error("No OPENAI_API_KEY configured. Set one in .env to run the paid harness, or run `npm run eval:baseline` for the free engine baseline.");
    process.exit(2);
  }
  if (!confirmed) {
    console.error("Refusing to spend money without --confirm-cost. Re-run with --confirm-cost once you accept the estimate above.");
    process.exit(2);
  }

  const { results } = await runValidity({
    runSimulation,
    fixtures: FIXTURES,
    seeds,
    onCheck: (result) => console.log(`${result.pass ? "PASS" : "FAIL"} ${result.id} ${result.name}: ${result.detail}`),
  });

  const withUsage = `${renderScorecard(results, { seeds })}\n## Usage\n\n- Policy: model (\`${model}\`), batched at ${batchSize} agents per call.\n- Calls actually made: ${spentCalls} of a planned ${plan.calls}.\n`;
  const directory = path.join(REPO_ROOT, "docs", "validity");
  await fs.mkdir(directory, { recursive: true });
  const file = path.join(directory, `${new Date().toISOString().slice(0, 10)}-${label}.md`);
  await fs.writeFile(file, withUsage, "utf8");
  console.log(`\nWrote ${path.relative(REPO_ROOT, file)} (${spentCalls} calls)`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
