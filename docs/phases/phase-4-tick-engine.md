# Phase 4 · Tick engine

| | |
|---|---|
| Status | **Done** (P4-16 remains a documentation task, see below) |
| Size | XL |
| Depends on | Phase 3 (world), Phase 0 (event schema, run store) |
| Unlocks | Phases 5, 6, 7 |
| Milestone | **M3 · Is a simulator** |
| Progress | 17 / 17 |
| Tests | 167 passing in the suite today (125 when this phase closed) |

## Goal

Run the world forward one day at a time. Agents are exposed to what others did, decide, act and remember. Everything is recorded as events with causes, streamed live, and replayable.

Build order followed: the loop is correct and deterministic with no provider before any paid call is added.

## What exists now

`app/lib/engine/tick.mjs` is the loop, and `app/lib/engine/policies/rule.mjs` is the first policy. The engine owns state, exposure, activation, transitions and the log; the policy owns only the judgement. That split is what makes the same run drivable by rules (free, deterministic, used by the fixture and every test) or by a model (Phase 4's remaining work).

`app/lib/engine/state.mjs` is the transition table. It replaced the fixture's ad-hoc stage arithmetic, and it is why the engine now refuses impossible moves instead of producing them: unaware cannot jump to paying, paying cannot slide back to active, and a lapsed customer can only return with a recorded cause.

The fixture is no longer a parallel implementation. `buildFixtureRun` builds a population and graph, then calls the engine. Tuning the engine tunes the fixture, and the studio is now showing engine output.

Measured on the fixture at seed 20260101: 100 agents, 401 edges, 2,816 events, activity climbing from 0 to 46% across 30 days, 10 paying, 11 lapsed, 31 churned, and **zero unjustified returns**.

## Status by task

- [x] **P4-01 · Tick loop with a stub policy** — `createEngine` + `runTicks`. The eight steps are in place with the policy injected. Deterministic under test: the same seed and policy produce byte-identical events.
- [x] **P4-02 · Exposure** — feeds built from the previous tick's posts and from channel membership. Exposure lands the tick after the post that caused it, and the exposure event cites that post in `cause`. An agent with no ties and no channel never hears about anything.
- [x] **P4-03 · Activation** — a seeded draw weighted by `traits.activity`; an unreached unaware agent is never activated, so no decision can happen without reach.
- [x] **P4-04 · Rule policy and decay** — `createRulePolicy(weights)` with named weights, so Phase 5's sensitivity sweeps can vary them. Habit reduces lapse; skepticism raises it. A test raises churn and lapse weights and asserts final activity falls, proving the policy responds to its parameters.
- [x] **P4-11 · Run control on the server** — `POST /api/runs` starts a real engine run from any brief: neutral segments, a sampled population, a graph, then tick-by-tick execution with a progress event per day. It writes to the store as it goes, so a completed run is readable through `/api/runs/:id/view`. Cancel is honoured between days, and a cancelled run is stored and marked rather than discarded. The setup page now defaults to **Rules — 30 days, instant, free** and keeps **Model — 7 calls, three checkpoints** as the alternative. **Not built:** pause, resume, step, and restart-from-snapshot.
- [x] **P4-05 · Model policy** — `createModelPolicy`. Batched structured calls on the fast model, one decision per agent, strict schema with the post flattened to a kind/text pair. The engine still owns the transition table, so an illegal answer is *recorded and refused*, never obeyed. Unknown actions, invented ids and omitted agents all degrade to `ignore`; a propensity is only kept when the action was usable. The prompt carries the market, the day and each agent's stage, traits, incumbents and last two memories.
- [x] **P4-12 · Live playback** — a run is readable from the moment its id is returned. The server writes the manifest, population and graph before responding, then flushes one day at a time (one appended chunk plus one small metrics write per tick). The studio polls the view every 1.2 s while a run is `running`, follows the latest day, and switches the badge to **Live · following**. Scrubbing by hand sets **Live · paused scrub** and stops the clock following the engine; Play is disabled while the engine owns the day.
  - Verified live: a 60-day, 120-agent run was observed in **11 distinct intermediate states** (1, 5, 13, 18, 24, 29, 34, 45, 50, 56, 60 days) before completing. `app/scripts/verify-live.mjs` reproduces that check by hand.
- [x] **P4-13 · Presets, estimate and ceiling** — three presets (`quick` 60/7, `standard` 100/30, `deep` 300/60) resolve to a complete bounded plan. `GET /api/runs/plan` returns the resolved plan with an estimated call count and whether the cap will bite, without spending anything. The setup page shows the estimate from that endpoint instead of a hardcoded sentence. Sizes are bounded even when requested absurdly.
- [x] **P4-14 · Hybrid policy** — `createHybridPolicy`. The model judges the most connected and active agents (a stable core chosen once per run); rules carry the crowd. One contract, three policies, no branching in the engine.
- [x] **P4-16 · Retire the v1 pipeline** — deleted, not hidden. `simulation.mjs`, `prompts.mjs`, `telemetry.mjs`, `demo.mjs` and `demo-data.mjs` are gone, along with `/api/simulate`, `/api/chat`, `/api/demo`, `/api/demo/reset` and the pivot route. A test asserts each retired route answers 404. Legacy sessions on disk are still readable: they are converted on read (`sessionToView`) and never rewritten, per D10. `simulation.test.mjs` was replaced by `brief.test.mjs`, because the only thing that test file still owned was brief validation, which now lives in its own module.
- [x] **P4-10 · Event log writing, snapshots, replay** — `replayTo` and `summariseRun` reproduce every live metric from the log alone. `engine.snapshot(tick)` writes the world as plain JSON, **including the position of both random streams**, so a restored run continues the same run rather than a similar one: a test snapshots at day 5, restores, and asserts day 6 matches exactly. The server writes a snapshot every `snapshotEvery` days (default 10) and serves them at `/api/runs/:id/snapshots` and `/api/runs/:id/snapshots/:tick`. Forking itself is Phase 5.
- [x] **P4-06 · Model-composed posts** — `composePosts: true` adds one batched `day_posts` call per day that writes what the speakers say, in their own voice. It can replace post text and nothing else: a test proves a composed run moves no agent, and that an exhausted ceiling leaves the templated line in place, records `policy.degraded`, and spends nothing.
- [x] **P4-07 · Memory and reflection** — memory is capped at six entries, newest wins, each citing the decision that produced it. After three memories an agent reflects: a one-line conclusion derived from the actions in its own record, recorded as `agent.reflected` with the memory it summarises as its cause. A reflection cannot contradict the log because it is computed from it, not written separately.
- [x] **P4-08 · Calibration against base rates** — `world/baserates.mjs` holds three reference classes (consumer app, B2B tool, marketplace) with bands for awareness, trial, retention and paid conversion. Every band is either cited with a URL and date or explicitly marked an assumption; a validator throws on anything else. `engine/calibrate.mjs` turns the day's propensities into an allowance per band and refuses the overflow. A policy that answers "everyone pays" is visibly refused: the decision stays in the log with `refusedByRate: true` and the agent stays where it was. Lapse and churn are never rate-limited, so a run can still decay. The engine also reads the brief's price (`world/price.mjs`): a price above the reference band lowers the odds of paying and makes paying brittle, which is what makes V4 pass for a real reason rather than by accident.
- [x] **P4-09 · Signal injection** — `POST /api/runs/:id/signal` queues a signal into a live run; the loop drains it at the start of the next day, records `signal.injected` with its reach, and uses that `seq` as a cause. A lapsed customer can therefore return — but only when a signal actually reached them, and the transition names it. A finished run answers 409 rather than pretending to apply it.
- [x] **P4-15 · Demo as a real simulation** — the demo *is* the fixture: `buildFixtureRun` on the engine at seed 20260101, stored once as `fixture-pawsmatch`, labelled a fixture in the view, the report and the run list. `demo-data.mjs` (16 KB of hardcoded personas) is deleted, per D12.
- [x] **P4-17 · Re-measure validity** — `npm run eval:baseline` now runs the full harness on the real engine with no provider. Current result: V2, V3, V4, V5, V7 pass; **V1 fails honestly** (4 points of separation against 9 points of replicate spread). The rule policy is blind to the brief's words by construction — it reads traits, not text — so separating a strong brief from a weak one is the model policy's job, and that needs a key. The scorecard says so instead of hiding it.
- [x] **P3-06 · State machine** *(built early; it was a hard dependency of the loop)* — one table, cause-aware, used by both the engine and the validator.
- [x] **P3-03 · Attribute sampling** *(dependency)* — `app/lib/world/sample.mjs` samples attributes and traits from segment distributions with the seed, guarantees unique names, keeps the exact mix, and shuffles so IDs are not striped.
- [x] **P3-05 · Trait model** *(dependency)* — activity, influence, price sensitivity and skepticism are drawn per segment with jitter, documented in `segments.mjs`, unit-tested for range and for segment disposition.
- [x] **P3-07 · Social graph** *(dependency)* — homophilous ties with hubs, communities derived from the segments' channels, no dangling edges and no duplicates.

## Still to build in Phase 4

Nothing. Forking a run from a snapshot is Phase 5, but the snapshot it forks from is written here.

## Verification

- `engine.test.mjs` (13): the transition table refuses illegal moves and cause-less returns; an isolated population never becomes aware; a channel alone is enough; an inert policy changes nothing; a policy asking for an illegal move is recorded and refused; posts reach ties the next tick citing the post; every event validates with strictly increasing `seq`; each tick opens and closes once; replay equals live metrics; an abort does nothing; identical seeds give identical logs.
- `engine-phase4.test.mjs` (9): a signal is recorded once with its reach; a lapsed customer returns only when the signal reached them, and the transition cites it; calibration caps paying at the band while the decision stays in the log; lapse is never rate-limited; a snapshot restored with its prefix log and both random-stream positions continues the original run exactly; a snapshot that does not match its population is refused; reflection appears only after enough change and cites a real decision; composed posts replace text without moving anyone; an exhausted composer degrades and spends nothing.
- `engine-signals.test.mjs` (14): every band cited or flagged, and the validator throwing otherwise; reference-class sorting; founder rates replacing a band, nonsense ignored; target counts anchoring to band and propensity; calibration preserving ranking; a "everyone pays" policy physically unable to make everyone pay; price parsing across currencies and cadences; price fit bounded and ordered; a one-time fee amortised; memory capping at six and forgetting the oldest; reflections derived from the record; signal targeting reproducible and scoped to the segment.
- `policy.test.mjs` (8): batching by size; an illegal model answer refused while recorded; unknown actions, invented ids and omissions degrade to ignore with the propensity discarded; a post only kept for an agent who could post; the ceiling never exceeded and reported once per tick; the hybrid sends exactly the core set and the core is measurably more influential; core selection stable and bounded; a model-driven run reaches only legal states.
- `world.test.mjs` (6), `studio.test.mjs` (19): sampling, graph, contract and rendering.
- `brief.test.mjs` (5): only a name, a customer and a real pitch are required; "TBD" is accepted as an untested price; feature lists validated item by item; validation never mutates the caller's object.
- `http.test.mjs` (18): an engine run from a brief; a model run through an injected provider recording its real call count; a zero ceiling spending nothing; an invalid brief, an unknown policy and a missing key refused before anything is written; a mid-run view serving the days completed so far; the plan endpoint resolving presets, estimating calls, bounding absurd requests and falling back on nonsense; **the retired v1 routes answering 404**; **a signal injected mid-run landing in that run's log, and a finished run refusing a new one with 409**; **snapshots written every K days and served, with a missing day answering 404**.
- `npm test` when the phase closed: 125 passing, no network, no provider call. `npm run check`: 51 modules. The suite has since grown to 167 with Phase 2 and Phase 6.

## Honest position

The **model policy has still never been run against a real provider** — every test injects one. Its prompt, batching, composed posts and cost have been reasoned about and unit-tested, not observed. The rule path is exercised live.

**V1 (sensitivity) fails on the engine baseline and that is expected.** The rule policy reads traits, not text, so two different briefs produce statistically identical runs. Only a model policy can separate them, and that needs a key. The failure is in the committed scorecard rather than hidden.

Segments remain a neutral placeholder for any brief, flagged `assumptionOnly` and disclosed in the inspector. The reference classes in `baserates.mjs` are also assumptions — wide, labelled, and waiting for Phase 2 evidence.

**P4-08 calibration is a guard rail, not a measurement.** It stops a policy from producing implausible aggregate rates; it does not make those rates true. A band with an assumption flag means the run is anchored to a guess.

## Progress log

- **2026-11-28** — State machine, engine loop, rule policy, fixture refactor. 78 → 92 tests.
- **2026-11-28** — Curve shape changed from peak-and-decline to a smooth climb once the real transition table was in place. The test was rewritten to assert the shape properties that matter (bounded, smooth, still engaged at the end) plus parameter sensitivity, rather than a specific arc.
- **2026-11-28** — Shared samplers (`world/sample.mjs`, `world/segments.mjs`), `seedLaunch`, and `POST /api/runs`: any brief can now be simulated day by day with no model call. Setup defaults to that path. 92 → 100 tests.
- **2026-11-28 — P4-16 finished.** The v1 pipeline is deleted rather than hidden, which is why this file's status changed twice: the interface stopped pointing at it first, then the code left. One test now asserts the retired routes answer 404, so the removal cannot quietly regress.
- **2026-11-28 — V4 first failed for a diagnostic reason.** Tripling the price raised paying share on one seed because nothing in the engine read the price at all: the policy had no way to notice. Fixing it was two changes — read the price into a `priceFit` multiplier, and let a bad price make paying brittle, not merely rarer. A guard rail that only lowers the odds is not enough when a small population makes an extra conversion look like an effect.
- **2026-11-28 — calibration refuses by record, not by rewrite.** The first implementation replaced a refused action with `ignore` before logging it, which erased the difference between "the model was wrong" and "the rate overruled the model". Now the decision is logged as asked, with `refusedByRate: true`, and only the move is blocked.
- **2026-11-28 — a snapshot without its random streams is not a snapshot.** Restoring state alone reproduced the world but not the next day, because activation draws continued from a fresh stream. The seed of the run is not the seed of its sixth day. `rng.position()` and `seek()` fixed it; the test asserts day 6 matches rather than day 6 looks similar.
- **2026-11-28 — process note.** A PowerShell heredoc mangled `fixture-run.mjs` (it wrote the script text into the file) and several UTF-8 files lost em dashes to a `Get-Content`/`Set-Content` round-trip. Both were repaired, and a repo-wide scan now confirms no mojibake. Lesson: use the file tools for source edits, not PowerShell string splicing.
