# 01 · Target design

What CrucibleFish becomes. The phase files say how to get there; this file says what "there" is, so each phase can be checked against it.

---

## 1. Product statement

> CrucibleFish is a local market simulator for product launches. It builds a population from real-world evidence, runs that population forward day by day through a social graph, and shows what happened, why, and how sure it is.

It stays a hypothesis instrument. The claim it earns over time is not "this will happen" but "this is what a population grounded in these sources does under these assumptions, across N replicates, and here is how earlier runs compared with reality".

### Principles

1. **The event log is the truth.** Every figure, chart, sentence and answer is derived from recorded events and cites them. Nothing is narrated after the fact.
2. **Evidence has provenance.** Every real-world fact carries source, URL, retrieval time and a reliability tier. Anything without provenance is labelled an assumption.
3. **Agents give relative signal; the engine sets absolute rates.** Models are good at "this person is more likely than that one" and bad at "37% will convert".
4. **Ranges, not points.** A single run is an anecdote. Headline numbers come from replicates.
5. **The world is primary.** The screen shows the population, the clock and the events. Language is a tool for interrogating them.
6. **Local, inspectable, dependency-free** unless a decision in [03-decisions.md](03-decisions.md) changes that.
7. **Limits stay visible.** The existing honesty about synthetic output is kept and made measurable.

### Non-goals

- General-purpose "predict anything" forecasting.
- Claiming synthetic agents replace customer interviews.
- Simulating identifiable real people. Evidence informs segments; it does not create replicas of individuals.
- A hosted multi-user service.

---

## 2. System architecture

```
                 ┌──────────────────────────────────────────────────────┐
                 │                    Browser (vanilla JS)              │
                 │  Setup · World view · Timeline · Inspector · Analyst │
                 └───────────────▲──────────────────────┬───────────────┘
                        SSE: ticks, events              │ REST: runs, forks, evidence
                 ┌───────────────┴──────────────────────▼───────────────┐
                 │                 Local Node server                    │
                 │                                                      │
  real world ──► │  Signal layer        World builder       Engine      │
  connectors     │  connectors          segments            tick loop   │
                 │  normalise           agents              policies    │
                 │  dedupe + cache      social graph        calibration │
                 │  trend detection     base rates          event log   │
                 │        │                  ▲                  │       │
                 │        └── evidence ──────┘                  ▼       │
                 │                                   Analyst + findings │
                 │                                   (tools over log)   │
                 └───────┬──────────────────────────────────┬───────────┘
                         ▼                                  ▼
                 data/evidence/                       data/runs/<id>/
```

### Module map (target)

| Path | Responsibility |
|---|---|
| `app/lib/signals/connectors/*.mjs` | One file per source. Fetch, normalise, never throw past the adapter boundary. |
| `app/lib/signals/store.mjs` | Evidence items, time series, cache with TTL. |
| `app/lib/signals/trends.mjs` | Rising / falling / spike / change-point detection on series; theme extraction on text. |
| `app/lib/signals/safety.mjs` | Outbound fetch guard, PII scrubbing, prompt-injection wrapping. |
| `app/lib/world/segments.mjs` | Derive segments and shares from evidence. |
| `app/lib/world/population.mjs` | Sample agent attributes from distributions with a seed; write voices. |
| `app/lib/world/graph.mjs` | Generate the social graph and communities. |
| `app/lib/world/baserates.mjs` | Reference classes with citations. |
| `app/lib/engine/rng.mjs` | Seeded PRNG. |
| `app/lib/engine/state.mjs` | Agent state machine and allowed transitions. |
| `app/lib/engine/tick.mjs` | The tick loop. |
| `app/lib/engine/policies/*.mjs` | `rule` (pure function), `llm` (batched), `hybrid`. |
| `app/lib/engine/calibrate.mjs` | Propensity → action against base rates. |
| `app/lib/engine/eventlog.mjs` | Append, read, snapshot, replay. |
| `app/lib/engine/branch.mjs` | Fork at tick, apply intervention. |
| `app/lib/engine/ensemble.mjs` | Replicates and aggregation. |
| `app/lib/analyst/tools.mjs` | Query functions over the event log and evidence. |
| `app/lib/analyst/findings.mjs` | Cascade, tipping-point and divergence detection inside a run. |
| `app/lib/runstore.mjs` | Run directories, manifests, migration from v1 sessions. |
| `app/scripts/eval/*.mjs` | Validity harness (uses a real provider; not part of `npm test`). |

---

## 3. Data model

### 3.1 Run directory (schema v2)

```
data/runs/<runId>/
  manifest.json        schemaVersion, seed, config, models, parentRunId, forkTick, status, cost
  brief.json           the founder's input
  evidence.json        IDs and digests of evidence items used, pinned at build time
  population.json      segments and agents (initial state)
  graph.json           edges, communities
  events.jsonl         append-only event log
  metrics.json         per-tick aggregates
  snapshots/tick-N.json  full state every K ticks, for scrubbing and forking
  findings.json        detected patterns with event references
```

Existing `data/sessions/*.json` files are legacy v1. They are converted on read into a three-tick v2 run and never rewritten.

### 3.2 Event

```json
{
  "seq": 1842,
  "tick": 9,
  "type": "agent.decided",
  "actor": "a042",
  "channel": "community:manila-pet-owners",
  "payload": { "action": "post_complaint", "propensity": 0.71, "reason": "Third reminder to log a walk." },
  "cause": [1790, 1803],
  "evidenceRefs": ["ev_3f2a"],
  "llmCallId": "c_0187"
}
```

Event types: `tick.started`, `tick.ended`, `signal.injected`, `agent.exposed`, `agent.decided`, `agent.state_changed`, `post.created`, `post.reacted`, `intervention.applied`, `run.forked`.

`cause` is the important field. "Why did agent 42 churn?" is answered by walking `cause` back through real events, not by asking a model to invent a rationale.

### 3.3 Agent

```json
{
  "id": "a042",
  "segmentId": "seg_lapsed_trackers",
  "attrs": { "city": "Quezon City", "age": 31, "budgetBand": "low", "incumbents": ["paper booklet"] },
  "voice": "Short persona card written once at build time.",
  "traits": { "activity": 0.35, "influence": 0.12, "priceSensitivity": 0.8, "skepticism": 0.6 },
  "state": { "stage": "unaware", "satisfaction": 0.5, "trust": 0.5, "habit": 0.0 },
  "memory": [ { "tick": 3, "text": "…", "salience": 0.7, "sourceSeq": 412 } ]
}
```

Stages and allowed transitions:

```
unaware → aware → trial → active ⇄ paying
                    │        │        │
                    └────────┴────────┴──► lapsed → churned
                                             └────► active   (only with a recorded cause)
```

`unaware` is new and essential. Today all 100 agents meet the product on Day 1. In the target, reach starts from the launch channels in the brief and spreads through the graph.

### 3.4 Evidence item

```json
{
  "id": "ev_3f2a",
  "kind": "review | post | article | series_point | statistic | document",
  "source": "itunes",
  "url": "https://…",
  "retrievedAt": "2026-11-28T03:10:00Z",
  "publishedAt": "2026-10-02",
  "locale": "PH",
  "reliability": "primary | platform | press | community | founder_supplied | model_inferred",
  "text": "Short excerpt, PII-scrubbed.",
  "metrics": { "rating": 2, "points": 14 },
  "themes": ["manual-entry-fatigue"],
  "digest": "sha256:…"
}
```

### 3.5 Series

```json
{ "id": "ts_wiki_pet_insurance", "source": "wikimedia", "unit": "views/month",
  "points": [["2026-08", 1228], ["2026-09", 855]], "trend": { "label": "falling", "slope": -0.11, "confidence": 0.7 } }
```

---

## 4. The engine

### 4.1 Tick loop

One tick is one simulated day by default.

1. **World update.** Inject scheduled signals and interventions as events.
2. **Exposure.** For each agent, build today's feed: posts from ties and communities, launch-channel touches, injected signals. Record `agent.exposed`.
3. **Activation.** Seeded draw per agent from activity level and triggers (novel exposure, usage moment, billing moment).
4. **Decision.** Activated agents are sent to the policy in batches. Each returns, per agent: a propensity for each available action, a one-line reason, and an optional memory entry.
5. **Calibration.** The engine converts propensities into actions so aggregate rates stay within the base-rate band for the segment, while preserving the ranking between agents.
6. **Apply.** State transitions are validated against the state machine. Posts enter channels. Non-activated agents follow decay rules.
7. **Record.** Events appended; metrics for the tick computed; snapshot every K ticks.
8. **Stream.** Tick summary and events pushed over SSE.

### 4.2 Policies

| Policy | What decides | Used for |
|---|---|---|
| `rule` | Pure function of state, traits and feed | Tests, the keyless demo, crowd agents |
| `llm` | Batched structured call on the fast model | Core agents |
| `hybrid` | LLM for core agents, rule for the rest, crowd copies the nearest core agent's propensity | Populations above ~150 |

Because the engine takes the policy as a dependency, the whole loop is testable with no provider, and the PawsMatch demo becomes a real seeded simulation instead of 16 KB of hardcoded data.

### 4.3 Cost budget

```
calls ≈ setup + Σ over ticks of ceil(activated / decisionBatch) + posts composed
```

| Preset | Agents | Ticks | Approx. calls | Compare |
|---|---|---|---|---|
| Quick | 60 | 7 | 15–25 | Today: 7 |
| Standard | 100 | 30 | 70–100 | |
| Deep | 300 hybrid | 60 | 200–300 | |

Controls: pre-run estimate shown before start, hard ceiling that pauses the run, response cache keyed on prompt digest, concurrency cap, resume after pause.

### 4.4 Determinism

- Graph generation, sampling, activation and calibration use one seeded PRNG stream per concern.
- Model outputs are stored with the call ID. Replay reads the log; it never calls the model.
- Same seed plus cached responses gives an identical run. Different seeds give replicates.

### 4.5 Calibration

- Each segment has a reference class with a band for awareness, trial, retention and paid conversion. Each band has a citation or is marked as an assumption.
- The policy is shown the band and asked for relative propensities.
- The engine maps propensities to actions with a seeded sampler whose rate is anchored to the band and shifted by the population's mean propensity within a bounded range.
- Results are always reported "relative to reference class X", with the band visible.
- A founder who has real numbers (analytics export) can replace the band; this is the strongest grounding available.

---

## 5. Real-world signal layer

Catalogue and verification status are in [02-data-sources.md](02-data-sources.md).

### 5.1 Pipeline

```
brief ──► query plan ──► connectors ──► normalise ──► scrub + dedupe ──► evidence store
                                                            │
                                    series ──► trend detection ──► trend cards
                                    text   ──► theme extraction ──► theme counts over time
                                                            │
                                                            ▼
                                              signal brief (pinned per run)
```

- **Query plan.** One small LLM call turns the brief into search terms, competitor names, categories and locales. The founder can edit it before anything is fetched.
- **Signal brief.** The compact, cited summary the world builder and the analyst read. Pinned by digest in the run so results are reproducible even after sources change.

### 5.2 How evidence improves the swarm

| Evidence | Becomes |
|---|---|
| Competitor apps, ratings, pricing by country | Incumbent tools agents actually use; price anchors |
| Review and forum text, themed | Segment pains and objections; agent voice |
| Search / pageview / news series | Awareness baseline; seasonal context; injected signals during the run |
| Macro indicators | Budget bands per locale |
| Founder analytics or interview exports | Base rates that replace reference classes |

### 5.3 Trend spotting

Two separate capabilities, both in scope:

1. **Real-world trends.** On each series: slope with a robust estimator, rolling z-score for spikes, simple change-point test. On themed text: share of mentions over time. Output is a trend card with the series, the label, the confidence and the sources.
2. **Emergent trends in the simulation.** Over the event log: cascades (a post's reach tree), tipping points (stage share crossing a threshold with a named trigger), segment divergence, branch divergence.

**Watch mode** (Phase 7) re-pulls signals on a schedule, diffs the trend cards, and can re-run the simulation when something material changes. Earlier predictions are scored against what the signals then did.

### 5.4 Safety and conduct

- Outbound requests go through one guard: public addresses only, IP pinned between check and connect, no TLS downgrade, size and time limits, identifiable User-Agent, per-host rate limit.
- Store excerpts and links, not bulk copies. Hash author handles. Scrub emails and phone numbers.
- Fetched text is data. It is wrapped and delimited in prompts, extraction returns structured fields only, and lengths are capped.
- Each connector records the terms it operates under; a connector that needs credentials stays off until the user supplies them.

---

## 6. Interface

### 6.1 Design thesis

The screen is an instrument for watching a population over time. Its identity comes from its anatomy — a world, a clock, an event stream, an inspector, a branch tree — not from a dark theme or sci-fi decoration. If a screenshot with the text blurred could be mistaken for a chat product or a generic analytics dashboard, it has failed.

Carry over from `DESIGN.md`: evidence-first density, active colour means action or current state, flat at rest, readable type floor, labelled synthetic output.

Retire: the centre conversation column, the avatar and greeting, suggestion chips, the run-history-as-chat-list rail, modal dialogs for inspecting customers, the model name as a header feature.

### 6.2 Layout

```
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ CrucibleFish │ PawsMatch ▸ baseline ▾ │ ◀ ▮▮ ▶ ▶▶  Day 09 / 30 │ seed 4471 │ 62 calls │
├──────┬───────────────────────────────────────────────────────┬───────────────────────┤
│ Setup│                                                       │ INSPECTOR             │
│ World│                    WORLD VIEW                         │                       │
│Signals│        lens: Network · Segments · Flow               │ nothing selected:     │
│ Finds│                                                       │   run summary, ranges │
│ Runs │   agents as nodes, coloured by stage,                 │ agent selected:       │
│      │   ties as edges, pulses on exposure,                  │   card, state, memory │
│      │   communities as clusters                             │   stream, ties, why   │
│      │                                                       │ event selected:       │
│      │                                                       │   post, reach tree    │
│      │                                                       │ signal selected:      │
│      │                                                       │   source, series      │
├──────┼───────────────────────────────────────────────────────┤                       │
│      │ TIMELINE  stacked stage shares · event markers ·      ├───────────────────────┤
│      │           branch forks · scrubber                     │ ANALYST  ⌘K           │
│      ├───────────────────────────────────────────────────────┤ ask, answers cite     │
│      │ EVENT FEED  D09 #a042 posted complaint → reached 14   │ agents/events/sources │
└──────┴───────────────────────────────────────────────────────┴───────────────────────┘
```

| Region | Job | Notes |
|---|---|---|
| Run bar | Identity, branch, transport, clock, seed, cost | Replaces the header with the model picker. Provider settings move to Setup. |
| Rail | Five places: Setup, World, Signals, Findings, Runs | Icons with labels. Not a history list. |
| World view | The primary landmark | Three lenses over the same agents. Selection is shared across lenses. |
| Timeline | Time as a continuous axis | Scrub to any tick; markers for signals, interventions, cascades; fork from the scrubber position. |
| Event feed | What just happened | Filter by type, segment, channel. Click selects the event. |
| Inspector | Detail for the current selection | Replaces the persona dialog. The world stays visible. |
| Analyst | Questions in language | Docked panel and command palette. No avatar, no bubbles. Every answer cites items that highlight in the world view. |

### 6.3 World-view lenses

- **Segments** — agents grouped by segment in labelled blocks, coloured by stage. Works on legacy runs. Replaces the ID-ordered grid.
- **Flow** — alluvial diagram of stage membership across time. Shows where people came from and went.
- **Network** — force-directed graph on canvas. Only available when the run has a real graph; never drawn from invented edges.

### 6.4 Flows

- **Setup** is a page with five steps, not a modal: Idea → Evidence → Population → World → Run plan. Each step shows what the system inferred and lets the founder correct it. Run plan shows the cost estimate and the ceiling.
- **Running** is watching: the clock advances, nodes change, the feed scrolls, the timeline fills. Pause, step and speed are real controls.
- **Intervening** is forking: scrub to a day, press Fork, describe the change, and a new branch runs from there. Branches overlay on the timeline.
- **Understanding** starts from a thing: click an agent, a spike, a post, a trend card. "Why" walks the cause chain.
- **Empty state** shows the instrument with a seeded demo already loaded and paused at Day 0, plus one clear action to start a real run.

### 6.5 Responsive

Desktop-first. Below 900px: world view full width, timeline collapses to a scrubber strip, inspector and analyst become bottom sheets, feed moves behind a tab. Keep 44px targets, 16px inputs, roving-tabindex keyboard model.

### 6.6 Accessibility

- Every lens has a table equivalent reachable from the keyboard.
- Stage is never colour alone: shape or pattern accompanies it.
- Live playback announces tick summaries politely, not every event.
- Reduced motion replaces animation with stepped updates.

---

## 7. Validity scorecard

Defined in Phase 0 and re-measured at the end of every engine phase. Results go in `docs/validity/YYYY-MM-DD.md`.

| ID | Test | Question | First available |
|---|---|---|---|
| V1 | Sensitivity | Do a strong brief and a deliberately weak brief separate by more than replicate noise? | Phase 0 |
| V2 | Stability | How wide is the spread across 5 seeds for the same brief? | Phase 0 |
| V3 | Placebo | Does an irrelevant change ("new logo colour") stay inside the noise? | Phase 0 |
| V4 | Monotonicity | Does tripling the price never increase paying share? | Phase 0 |
| V5 | Integrity | Zero impossible transitions, dangling references, identity mismatches. Automated, no model needed. | Phase 0 |
| V6 | Grounding | Share of findings citing at least one event; share of market claims citing evidence. | Phase 2 |
| V7 | Leakage | Do generic prompts produce domain-specific complaints in unrelated briefs? | Phase 0 |
| V8 | Backtest | How do pinned predictions compare with later real signals? | Phase 7 |

Baseline from saved v1 runs, before any change: V5 fails (33 of 42 thread authors mismatched; 10–28 impossible returns per run), V7 fails (7–12 agents complain about manual data entry in three of four runs for businesses that have none), V1 looks weak (Day-14 activity 42–49% across unrelated ideas in six of seven runs).
