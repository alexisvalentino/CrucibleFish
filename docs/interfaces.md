# Interfaces

Frozen contracts. Implementations may change; these shapes may not, without a dated note here and a schema-version bump.

Purpose: every module in the plan is built against this file rather than against another module's source. It is the contract that keeps phases independently buildable.

---

## I1 · Run directory (schema v2)

```
data/runs/<runId>/
  manifest.json     required
  brief.json        required
  evidence.json     optional (ids + digests)
  population.json   required once a world exists
  graph.json        optional (absent for legacy and pre-graph runs)
  events.jsonl      required (may be empty)
  metrics.json      required
  snapshots/        optional
  findings.json     optional
```

`<runId>` matches `/^[a-zA-Z0-9-]{1,80}$/`.

### manifest.json

```js
{
  schemaVersion: 2,
  id: "uuid-or-slug",
  createdAt: "ISO-8601",
  updatedAt: "ISO-8601",
  status: "running" | "paused" | "complete" | "error" | "interrupted",
  demo: false,
  legacy: false,                       // true when converted from v1
  parentRunId: null | "id",
  forkTick: null | 0,
  branch: null | { of: "id", tick: 0, label: "", interventions: [] },
  seed: 4471,
  ticks: { completed: 9, planned: 30 },
  config: {
    preset: "quick" | "standard" | "deep",
    policy: "rule" | "llm" | "hybrid",
    model: "gpt-4o",
    fastModel: "gpt-4o-mini",
    agentCount: 100,
    decisionBatch: 20,
    callCeiling: 100
  },
  usage: { calls: 62, promptTokens: 0, completionTokens: 0, costUsd: null },
  evidenceDigest: null | "sha256:…",
  scorecard: null | { date: "YYYY-MM-DD", v1: null, v5: 0 }
}
```

### metrics.json

```js
{
  ticks: [
    {
      tick: 0,
      stageCounts: { unaware: 100, aware: 0, trial: 0, active: 0, paying: 0, lapsed: 0, churned: 0 },
      activeShare: 0,          // (active + paying) / agents
      payingShare: 0,
      postsCreated: 0,
      exposures: 0,
      calls: 0
    }
  ],
  summary: {
    day1Adoption: 0, day14Active: 0, day30Active: 0,
    day30Paying: 0, statedWillingnessToPayMonthly: 0,
    topFrictions: [{ theme: "manual-entry", count: 0, evidenceIds: [] }]
  }
}
```

`activeShare` is the **single** definition of "active" and is used for every day. There is no other definition anywhere in the codebase.

### brief.json

Exactly `StartupValidationInput` from `types/cruciblefish.d.ts`, unchanged, plus:

```js
{
  launchChannels: ["string"],
  initialReach: 0.0        // 0–1 share of the population aware at tick 0
}
```

---

## I2 · Event

```js
{
  seq: 1842,               // 1-based, strictly increasing within a run
  tick: 9,                 // 0-based simulated day
  type: "agent.decided",
  actor: "a042",           // required for agent.* and post.* types
  channel: null,           // "community:x" | "shortform:y" | null
  payload: {},             // type-specific, see below
  cause: [1790, 1803],     // seq numbers of earlier events; must be < seq
  evidenceRefs: [],        // ids from evidence.json
  llmCallId: null          // id from manifest usage ledger, when a model produced it
}
```

Types and payloads:

| type | actor | payload |
|---|---|---|
| `tick.started` | null | `{ plannedTicks }` |
| `tick.ended` | null | `{ stageCounts, activeShare, calls }` |
| `signal.injected` | null | `{ label, text, kind, targets, segmentIds, share }` |
| `agent.exposed` | required | `{ sourceSeq, channel, arrivals, signal }` |
| `agent.decided` | required | `{ action, propensity, reason, refusedByRate? }` |
| `agent.state_changed` | required | `{ from, to }` |
| `agent.reflected` | required | `{ text, good, bad, of }` |
| `post.created` | required | `{ postSeq, channel, text, kind }` |
| `post.reacted` | required | `{ postSeq, reaction }` |
| `intervention.applied` | null | `{ kind, detail }` |
| `run.forked` | null | `{ parentRunId, forkTick }` |
| `policy.degraded` | null | `{ policy, reason, calls, ceiling, skipped }` |

Validation: unknown `type`, unknown `actor`, `cause` referencing `seq >= own seq`, or non-increasing `seq` all throw.

---

## I3 · Agent and population

`population.json`:

```js
{
  seed: 4471,
  segments: [
    { id: "seg_…", name: "…", share: 0.34, evidenceIds: [], assumption: false,
      pains: ["…"], incumbents: ["…"], channels: ["…"], budgetBand: "low" | "mid" | "high" }
  ],
  agents: [
    {
      id: "a042",                    // "a" + zero-padded, 3+ digits
      segmentId: "seg_…",
      attrs: { name, ageBand, city, occupation, budgetBand, incumbents: [] },
      voice: "One short card written once.",
      traits: { activity: 0.35, influence: 0.12, priceSensitivity: 0.8, skepticism: 0.6 },
      state: { stage: "unaware", satisfaction: 0.5, trust: 0.5, habit: 0 },
      memory: [{ tick: 3, text: "…", salience: 0.7, sourceSeq: 412 }]
    }
  ]
}
```

Stages: `unaware | aware | trial | active | paying | lapsed | churned`.
Allowed transitions are declared once in `app/lib/engine/state.mjs`; any other transition throws. `lapsed → active` and `churned → active` require a `cause` event that is not `tick.ended`.

Segments must sum to 1.0 ± 0.001, and every segment carries `evidenceIds` or `assumption: true`.

---

## I4 · Connector contract

```js
export const meta = {
  id: "wikimedia",
  tier: "A",
  needs: [],
  kinds: ["series_point"],
  terms: "https://…",
  rateLimit: { perMinute: 30 },
  ttlHours: 24
};

export async function collect(query, { fetch, now, credentials, signal }) {
  return {
    items: [],    // EvidenceItem[]
    series: [],   // Series[]
    status: { ok: true, fetched: 0, skipped: 0, note: "" }
  };
}
```

Never throws past the boundary. All network access uses the injected `fetch` from `app/lib/signals/safety.mjs`. No connector imports a Node network module directly.

EvidenceItem and Series shapes: [01-target-design.md](01-target-design.md) §3.4–3.5.

---

## I5 · Engine seams

```js
// app/lib/engine/tick.mjs
export function createEngine({ manifest, brief, population, graph, config, seed, onEvent, calibrate }) -> engine
export async function runTicks(engine, { fromTick, toTick, policy, onTick, signal }) -> metrics[]
export function replayTo(events, tick, agentCount) -> metrics
export function summariseRun(events, agentCount, tick) -> { stageCounts, active, activeShare, payingShare }
export function restoreEngine({ manifest, brief, population, graph, config, seed, snapshot, events }) -> engine
```

`engine.record(fields)` appends a validated event and assigns `seq`. `engine.deliver(fromId, postEvent)` queues exposure for that agent's ties on the next tick. `engine.injectSignal({ label, kind, text, share, segmentIds })` queues something that happens to the population rather than by it; the loop records it at the start of the next day and uses its `seq` to justify a return to activity. `engine.snapshot(tick)` returns plain JSON, including the position of both random streams, so a resumed run continues the same run rather than a similar one. Everything random comes from `engine.rng` (world) and `engine.policyRng` (judgement), so a seed plus the same policy calls gives the same run.

Rates are anchored, not taken from the policy's word: `engine.bands` comes from `bandsFor(brief)` (a reference class whose every band is cited or openly an assumption), and `calibrationAllows` caps how many agents may engage, trial, adopt or pay in one day. The decision itself is never rewritten — a refused action stays in the log with `refusedByRate: true`.

The loop owns state, exposure, activation, transitions and the log. A policy owns only the judgement.

```js
// app/lib/engine/policies/{rule,llm,hybrid}.mjs
export function createRulePolicy(weights?) -> { name, weights, decide }
export function createModelPolicy({ requestJson, settings, model, batchSize, ceiling, concurrency, composePosts }) -> { name, calls, ceiling, degraded, decide }
export function createHybridPolicy({ requestJson, settings, model, batchSize, ceiling, coreShare, weights }) -> { name, calls, ceiling, degraded, coreSize, decide }

async decide({ tick, engine, agents, feed, rng }) -> [
  {
    agentId,
    action,        // engage | trial | adopt | pay | lapse | churn | ignore
    propensity,    // 0–1, for measurement
    reason,        // one line, shown in the feed and the inspector
    caused,        // true only when an intervention justifies a return
    post,          // null | { kind: "praise" | "complaint", text, channel? }
    memoryEntry,   // optional: what this agent will remember about today
    salience       // optional: 0–1, how much it will weigh later
  }
]
```

With `composePosts: true` the model policy spends one further batched call per day writing the words the speakers say (`day_posts` schema). It can replace post text and nothing else: it cannot move an agent, and an exhausted ceiling leaves the templated line in place and records `policy.degraded`.

Every policy is the same contract, so the engine cannot tell them apart and a run's policy is a configuration detail rather than a code path. The model policy degrades rather than overspends: past its `ceiling` it returns `ignore` for the rest of the tick and the engine records one `policy.degraded` event, so a run never claims to have thought about agents it skipped. The hybrid policy gives the model the most connected and active agents and lets rules carry the crowd.

The engine maps `action` to a target stage and refuses any move the state machine does not allow, so a policy cannot fake a journey. A refused move is still recorded as `agent.decided`, which is how a bad policy becomes visible rather than silent.

`app/lib/engine/state.mjs` is the single transition table:

| From | May go to |
|---|---|
| unaware | aware, churned |
| aware | trial, lapsed, churned |
| trial | active, lapsed, churned |
| active | paying, lapsed, churned |
| paying | lapsed, churned |
| lapsed | churned, and **active only with a cause** |
| churned | and **trial only with a cause** |

---

## I6 · Seeded RNG

```js
// app/lib/engine/rng.mjs
export function createRng(seed, streamName = "default") -> {
  next(): float in [0,1),
  int(maxExclusive): int,
  pick(array),
  shuffle(array),          // returns a new array
  gaussian(mean, sd): float,
  fork(name): rng          // same seed, independent stream
}
```

Same `(seed, streamName, call order)` always yields the same sequence. Streams used today: `population`, `graph`, `activation`, `calibration`, `posts`.

---

## I7 · Validity harness seam

```js
// app/scripts/eval/harness.mjs
export async function runValidity({ runSimulation, fixtures, tests }) -> {
  results: [{ id: "V1", name, value, detail, pass }],
  scorecardMarkdown: "…"
}
```

`runSimulation(brief, options)` must return `{ metrics, agents }`. In `npm test` it is a mock; with `--confirm-cost` it is the real engine.

---

## I8 · Analyst tools

```js
// app/lib/analyst/tools.mjs — all pure over a loaded run
agentsWhere(run, predicate)          -> Agent[]
eventsWhere(run, filter)             -> Event[]
causeChain(run, seq)                 -> Event[]   (backwards, depth-limited)
reachTree(run, postSeq)              -> { seq, agentId, children: [] }
segmentSeries(run, segmentId, metric)-> [{ tick, value }]
compareBranches(runA, runB)          -> { differingAgents, deltas }
evidenceSearch(evidence, query)      -> EvidenceItem[]
```

Every tool returns items carrying `seq` or `id` so the UI can select them. No tool calls a model.

---

## I9 · HTTP surface (additions)

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/runs` | List from `data/sessions/` (v1 UI, unchanged) plus stalled markers |
| GET | `/api/studio/runs` | Studio list: stored v2 runs merged with legacy sessions |
| GET | `/api/runs/:id/view` | **The studio's one shape.** v2 run or converted legacy session, from `app/lib/viewmodel.mjs` |
| GET | `/api/runs/:id/log?from=&to=&type=&limit=` | Paged events. `limit` max 50000, returns the newest slice and a `truncated` flag |
| GET | `/api/runs/:id/events` | SSE progress stream (existing; unchanged) |
| GET | `/api/runs/v2` | Raw store listing |
| POST | `/api/legacy/migrate` | Convert every session into the store |
| POST | `/api/analyst` | Cited answer. Plans with tools, answers in sentences that each carry agent, event and evidence IDs; an unresolvable citation is dropped. With no model key it answers locally from the same detectors and says so |
| POST | `/api/signals/plan` | The query plan for a brief, with nothing fetched |
| POST | `/api/signals/collect` | Collect through the guarded fetch, store the evidence, return the cited brief. If wider web search is enabled, use the server-configured Firecrawl key when present; otherwise use supported OpenAI web search from Settings. Provider results remain optional public context. |
| PUT | `/api/runs/:id/research` | Save up to 20 safe public-source citations to a completed non-example run. Stored separately from simulated customer behavior; does not change the recommendation. |
| POST | `/api/runs/:id/decision-review` | Optional typed OpenAI Decisions review of the saved brief and aggregate run results. The server builds the input, excludes raw customer and agent records, saves a separate review, and never changes the simulator verdict. Complete, non-example runs only. |
| GET | `/api/runs/:id/snapshots` | Days that have a snapshot |
| GET | `/api/runs/:id/snapshots/:tick` | One snapshot: agent state, memory, log position, random-stream position |
| POST | `/api/runs/:id/signal` | Inject a signal into a live run; 409 once it has finished |
| POST | `/api/runs` | Start a run |
| POST | `/api/runs/:id/cancel` | Cancel; the days already written are kept |
| POST | `/api/runs/:id/pause` | Pause (Phase 4) |
| POST | `/api/runs/:id/fork` | Fork at a tick: `{ tick, interventions[], label }` → 202 with the child id. 400 when that day has no snapshot, with the reason |
| GET | `/api/runs/:id/branches` | Children of this run, from the index |
| POST | `/api/runs/:id/ensemble` | `{ replicates }` → median and p10–p90 per overall metric per tick, plus each customer group's denominator and observed minimum/maximum for still-using and paying counts on every day; persisted as `ensemble.json`. Rule policy only. For a branch, replays every saved change from the original run and compares changed and original outcomes using the same customer profiles and replicate seeds; `pairedComparison.metrics` reports the median and observed minimum/maximum of changed-minus-original for each headline metric. These ranges show variation between computer runs, not a confidence interval or market forecast. |
| GET | `/api/runs/:id/findings?recompute=1` | Detector output, computed once and stored |
| GET | `/api/runs/:id/triage` | Reads `currentPlan` / `futurePlan` against one run. `planReview.current` gives each current feature a cautious verdict, rationale, optional matching finding and real-customer next step; `planReview.proposed` marks each change `NOT TESTED` and suggests a comparison. A baseline run cannot support a cut decision. Legacy `clicked`, `keep`, `narrow`, and `remove` fields remain for existing callers. No model, no second run |
| POST | `/api/intake/file` | `{ name, content, save }` → `{ kind, rates, notes, items }`. `.txt`/`.md`/`.csv`/`.tsv`/`.json`, 512 KB ceiling, no network. A named rate replaces a band; prose sets none |

`/api/simulate`, `/api/runs/:id/pivot`, `/api/chat`, `/api/demo` and `/api/demo/reset` were removed in P4-16. They answer 404, and a test asserts it. Legacy sessions on disk are still readable: they are converted on read and never rewritten.

The old `/api/runs/:id/pivot` re-ran day 30 with round-3 deltas. The current equivalent is `GET /api/runs/:id/triage`, which reads one run's log against the two plans the founder supplied at intake; a real comparison still comes from `/fork` and `/compare`.

### View model additions not in I1–I3

`/api/runs/:id/view` adds fields the studio depends on:

- `agents[].changes: [{ tick, stage }]` — the stage history, so any day can be resolved client-side without shipping the whole log.
- `capabilities: { network, playback, scrub, chat }` — what this run can actually show. A lens a run cannot support is disabled, never faked.

It also carries `findings` (an array, with each finding's `tick`), `hasPivot` (whether the brief supplied either plan), `referenceClass` (including `measured`, the bands a founder file set), `founderRates`, `publicResearch` (dated public citations, clearly separate from customer evidence), and `decisionReview` (the optional typed AI consistency check). Findings are computed and stored on first read of a finished run, so the timeline can draw a marker without the Findings screen being opened first.

The optional provider keys are server-only: `FIRECRAWL_API_KEY` selects Firecrawl for wider web search, while `OPENAI_DECISIONS_API_KEY` (or `OPENAI_API_KEY`) enables the post-run AI check. `/api/config` exposes availability booleans only, never key values.
