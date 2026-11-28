// Validity harness. Contract: docs/interfaces.md I7.
//
// Every check receives a `runSimulation(brief, options)` function and returns a
// verdict with the numbers behind it. Nothing here calls a provider; the caller
// injects one. See docs/01-target-design.md §7.

import { evidenceShare } from "../../lib/signals/brief.mjs";

export const DEFAULT_SEEDS = [1, 2, 3];

/**
 * Vocabulary families. A family is only foreign to a brief when no member of it
 * appears in the brief, so a pet brief containing "vet" does not flag "dog".
 */
export const VOCABULARY_FAMILIES = {
  pet: ["pet", "dog", "puppy", "kitten", "cat", "veterinary", "vet", "sitter", "groomer", "breed"],
  cleaning: ["clean", "cleaner", "cleaning", "laundry", "housekeeping"],
  hospitality: ["restaurant", "menu", "waiter", "diner", "cafe", "kitchen"],
  fitness: ["fitness", "gym", "workout", "trainer", "yoga"],
  finance: ["invoice", "payroll", "accounting", "bookkeeper", "ledger", "reconcil"],
  appliances: ["aircon", "air-conditioner", "refrigerator", "appliance", "hvac"],
  education: ["tutor", "tuition", "lesson", "curriculum"],
};

export const FOREIGN_VOCABULARY = [...new Set(Object.values(VOCABULARY_FAMILIES).flat())];

export function mean(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function sd(values) {
  if (values.length < 2) return 0;
  const average = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - average) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

export function range(values) {
  if (!values.length) return { min: 0, max: 0, width: 0 };
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { min, max, width: max - min };
}

const round = (value) => Math.round(Number(value || 0) * 10) / 10;

function metric(result, key) {
  const summary = result?.metrics?.summary || result?.metrics || {};
  const value = Number(summary[key]);
  return Number.isFinite(value) ? value : 0;
}

/** Runs one brief across seeds and returns the primary metric per seed. */
async function series(runSimulation, brief, seeds, options = {}) {
  const values = [];
  const raw = [];
  for (const seed of seeds) {
    const result = await runSimulation(brief, { ...options, seed });
    raw.push(result);
    values.push(metric(result, options.metric || "day30Active"));
  }
  return { values, raw, average: mean(values), spread: sd(values), band: range(values) };
}

// ── V1 · does a strong brief separate from a weak one? ───────────────────────

export async function v1Sensitivity({ runSimulation, fixtures, seeds = DEFAULT_SEEDS }) {
  const strong = await series(runSimulation, fixtures.strong, seeds);
  const weak = await series(runSimulation, fixtures.weak, seeds);
  const separation = Math.abs(strong.average - weak.average);
  const noise = Math.max(strong.spread, weak.spread);
  return {
    id: "V1",
    name: "Sensitivity",
    value: round(separation),
    detail: `strong ${round(strong.average)}% vs weak ${round(weak.average)}%; separation ${round(separation)} points against replicate spread ${round(noise)}`,
    pass: noise === 0 ? separation > 0 : separation > noise,
  };
}

// ── V2 · how wide is the spread for one brief? ───────────────────────────────

export async function v2Stability({ runSimulation, fixtures, seeds = DEFAULT_SEEDS }) {
  const baseline = await series(runSimulation, fixtures.strong, seeds);
  return {
    id: "V2",
    name: "Stability",
    value: round(baseline.spread),
    detail: `across ${seeds.length} seeds: ${baseline.values.map(round).join(", ")} (spread ${round(baseline.spread)} points, range ${round(baseline.band.width)})`,
    pass: true, // Stability is a measurement, not a threshold.
  };
}

// ── V3 · an irrelevant change must stay inside the noise ────────────────────

export async function v3Placebo({ runSimulation, fixtures, seeds = DEFAULT_SEEDS }) {
  const base = [];
  const placebo = [];
  for (const seed of seeds) {
    const baseline = await runSimulation(fixtures.strong, { seed });
    const changed = await runSimulation(fixtures.strong, { seed, intervention: fixtures.placeboIntervention });
    base.push(metric(baseline, "day30Active"));
    placebo.push(metric(changed, "day30Active"));
  }
  const diffs = base.map((value, index) => placebo[index] - value);
  const effect = Math.abs(mean(diffs));
  const noise = Math.max(sd(base), sd(placebo));
  return {
    id: "V3",
    name: "Placebo",
    value: round(effect),
    detail: `irrelevant change moved Day-30 active by ${round(effect)} points (spread ${round(noise)})`,
    pass: noise === 0 ? effect === 0 : effect <= noise,
  };
}

// ── V4 · tripling the price must not raise paying share ─────────────────────

export async function v4Monotonicity({ runSimulation, fixtures, seeds = DEFAULT_SEEDS }) {
  const violations = [];
  const rows = [];
  for (const seed of seeds) {
    const baseline = await runSimulation(fixtures.strong, { seed });
    const tripled = await runSimulation(fixtures.strong, { seed, intervention: fixtures.priceIntervention });
    const before = metric(baseline, "day30Paying");
    const after = metric(tripled, "day30Paying");
    rows.push(`${before}→${after}`);
    if (after > before) violations.push({ seed, before, after });
  }
  return {
    id: "V4",
    name: "Monotonicity",
    value: violations.length,
    detail: violations.length
      ? `paying share rose under a 3x price on seeds ${violations.map((entry) => entry.seed).join(", ")} (${rows.join("; ")})`
      : `paying share never rose under a 3x price (${rows.join("; ")})`,
    pass: violations.length === 0,
  };
}

// ── V5 · internal integrity, no provider required ───────────────────────────

export function checkIntegrity(result, { label = "run" } = {}) {
  const problems = [];
  const agents = Array.isArray(result?.agents) ? result.agents : [];
  const events = Array.isArray(result?.events) ? result.events : [];

  const ids = agents.map((agent) => agent.id);
  if (ids.length && new Set(ids).size !== ids.length) problems.push(`${label}: duplicate agent ids`);

  const names = agents.map((agent) => String(agent.attrs?.name || agent.name || "").trim().toLowerCase()).filter(Boolean);
  const duplicateNames = names.length - new Set(names).size;
  if (duplicateNames > 0) problems.push(`${label}: ${duplicateNames} duplicate names`);

  const stages = new Set(["unaware", "aware", "trial", "active", "paying", "lapsed", "churned"]);
  for (const agent of agents) {
    const stage = agent.state?.stage;
    if (stage && !stages.has(stage)) problems.push(`${label}: agent ${agent.id} has unknown stage ${stage}`);
  }

  const threads = result?.ontology?.socialThreads;
  if (Array.isArray(threads) && agents.length) {
    const byId = new Map(agents.map((agent) => [String(agent.id).replace(/^a0*/, ""), agent]));
    for (const thread of threads) {
      const author = byId.get(String(thread.authorPersonaId));
      const expected = String(author?.attrs?.name || author?.name || "");
      if (author && expected && thread.authorName && thread.authorName !== expected) {
        problems.push(`${label}: thread ${thread.threadId} is signed ${thread.authorName} but held by ${expected}`);
      }
    }
  }

  let previousSeq = 0;
  for (const event of events) {
    if (!Number.isInteger(event.seq) || event.seq !== previousSeq + 1) problems.push(`${label}: event seq breaks at ${event.seq}`);
    if (Array.isArray(event.cause)) {
      for (const cause of event.cause) if (!(Number.isInteger(cause) && cause < event.seq)) problems.push(`${label}: event ${event.seq} cites cause ${cause}`);
    }
    previousSeq = Number.isInteger(event.seq) ? event.seq : previousSeq;
  }

  const cleanliness = result?.metrics?.summary?.cleanliness || result?.metrics?.cleanliness;
  if (cleanliness && cleanliness.consistent === false) {
    problems.push(`${label}: ${cleanliness.reactivatedCount} agents reactivate with no recorded cause`);
  }
  return problems;
}

export async function v5Integrity({ runSimulation, fixtures, seed = 1 }) {
  const result = await runSimulation(fixtures.strong, { seed });
  const problems = checkIntegrity(result, { label: "strong brief" });
  return {
    id: "V5",
    name: "Integrity",
    value: problems.length,
    detail: problems.length ? problems.join(" | ") : "no integrity problems found",
    pass: problems.length === 0,
  };
}

// ── V7 · no category leakage ────────────────────────────────────────────────

export function findLeaks(result, brief) {
  const briefText = JSON.stringify(brief || {}).toLowerCase();
  const foreign = [];
  for (const [family, members] of Object.entries(VOCABULARY_FAMILIES)) {
    if (members.some((member) => briefText.includes(member))) continue;
    foreign.push(...members.map((member) => ({ family, member })));
  }
  if (!foreign.length) return [];
  const agentText = (Array.isArray(result?.agents) ? result.agents : []).map((agent) => {
    const record = agent.record || agent;
    return [
      record.specificIdentityContext, record.round1ReactionNote, record.round2SocialContagionNote,
      record.round3Day30ReactionNote, record.mostHatedFeature, record.favoriteFeature,
      ...(Array.isArray(record.episodicMemoryLog) ? record.episodicMemoryLog : []),
      ...(Array.isArray(agent.memory) ? agent.memory.map((entry) => entry.text) : []),
    ].filter(Boolean).join(" ").toLowerCase();
  }).join(" ");
  const found = new Set();
  for (const { family, member } of foreign) {
    if (new RegExp(`\\b${member}`).test(agentText)) found.add(family);
  }
  return [...found];
}

export async function v7Leakage({ runSimulation, fixtures, seed = 1 }) {
  const cases = [fixtures.strong, ...(fixtures.unrelated || [])];
  const leaks = [];
  for (const brief of cases) {
    const result = await runSimulation(brief, { seed });
    const found = findLeaks(result, brief);
    if (found.length) leaks.push(`${brief.startupName}: ${found.join(", ")} families`);
  }
  return {
    id: "V7",
    name: "Leakage",
    value: leaks.length,
    detail: leaks.length ? leaks.join(" | ") : `no foreign category appeared across ${cases.length} briefs`,
    pass: leaks.length === 0,
  };
}

// ── V6 · is every displayed claim attached to evidence? ─────────────────────

/**
 * Counts what a run would display and how much of it carries evidence. A market
 * claim the run makes about the world must have an evidence ID; a claim the
 * model inferred may be displayed, but only with its label. So the test asks
 * whether anything is displayed as fact without either.
 */
export async function v6Grounding({ runSimulation, fixtures, seed = 1 }) {
  const result = await runSimulation(fixtures.strong, { seed });
  const evidence = Array.isArray(result?.evidence) ? result.evidence : [];
  const claims = Array.isArray(result?.marketClaims) ? result.marketClaims : [];
  const share = evidenceShare(evidence, { extra: claims });
  const unlabelled = share.unevidenced.filter((entry) => entry.tier !== "model_inferred");
  return {
    id: "V6",
    name: "Grounding",
    value: round(share.share * 100),
    detail: share.total
      ? `${share.withEvidence} of ${share.total} displayed claims carry evidence (${Math.round(share.share * 100)}%)`
        + (unlabelled.length ? `; ${unlabelled.length} are unsourced and unlabelled` : "; every unsourced claim is labelled model_inferred")
      : "this engine run displays no market claims, so there is nothing to ground yet",
    pass: unlabelled.length === 0,
  };
}

// ── Driver ──────────────────────────────────────────────────────────────────

const CHECKS = { V1: v1Sensitivity, V2: v2Stability, V3: v3Placebo, V4: v4Monotonicity, V5: v5Integrity, V6: v6Grounding, V7: v7Leakage };

export async function runValidity({ runSimulation, fixtures, tests = Object.keys(CHECKS), seeds = DEFAULT_SEEDS, onCheck = () => {} }) {
  if (typeof runSimulation !== "function") throw new Error("runValidity needs a runSimulation function.");
  const results = [];
  for (const id of tests) {
    const check = CHECKS[id];
    if (!check) throw new Error(`Unknown validity test ${id}.`);
    const result = await check({ runSimulation, fixtures, seeds });
    results.push(result);
    onCheck(result);
  }
  return { results, passed: results.every((result) => result.pass), scorecardMarkdown: renderScorecard(results, { seeds }) };
}

export function renderScorecard(results, { seeds = DEFAULT_SEEDS, date = new Date().toISOString().slice(0, 10) } = {}) {
  const lines = [
    `# Validity scorecard · ${date}`,
    "",
    `Reproducible: ${seeds.join(", ")}. Definitions in docs/01-target-design.md §7.`,
    "",
    "| Test | Name | Value | Verdict | Detail |",
    "|---|---|---|---|---|",
    ...results.map((result) => `| ${result.id} | ${result.name} | ${result.value} | ${result.pass ? "pass" : "**fail**"} | ${String(result.detail).replace(/\|/g, "\\|")} |`),
    "",
    results.every((result) => result.pass)
      ? "All measured tests pass."
      : "At least one test fails. A failing test is information, not a build error: record it, do not hide it.",
    "",
  ];
  return lines.join("\n");
}
