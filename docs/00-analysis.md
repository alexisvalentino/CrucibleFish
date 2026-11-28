# 00 · Current-state analysis

Date: 2026-11-28 · Commit analysed: `f4a397e` · Tests at time of analysis: 28/28 passing (`npm test`)

This document says what CrucibleFish is today, measured from the code and from the seven live runs saved in `data/sessions/`. It answers two questions:

1. Why does it read as a chat product instead of a simulator?
2. Why is the "swarm" not yet a simulation, and what would real-world data fix?

The short answer to both is the same: **there is no world, no clock and no interaction in the system, so there is nothing simulator-shaped for the interface to show.** The UI is an honest picture of the engine. Changing the skin without changing the engine would produce a simulator costume.

---

## 1. What the product does today

| Step | What happens | Where |
|---|---|---|
| Intake | Name, pitch, target customer; optional context, features, seed text (≤ 20,000 chars) | `app/public/index.html`, `validateStartupInput` in `app/lib/simulation.mjs` |
| Auto-fill | Reads one web page's metadata; optional small LLM extraction | `app/lib/discover.mjs` |
| Ontology | One LLM call returns a knowledge graph and exactly six "social threads" | `simulation.mjs:106-109` |
| Critic | One LLM call returns diagnosis, feature triage, flywheel, 90-day plan, market sizes, VC list | `simulation.mjs:110-113` |
| Swarm | 5–20 LLM calls, each writing 5–20 complete customers | `simulation.mjs:116-135` |
| Telemetry | Counts over the returned personas | `app/lib/telemetry.mjs` |
| Scenario | Re-writes Day 30 only for a user-described change | `reSimulateRound3` |
| Guide chat | Streams answers over a summary of the result | `/api/chat` in `app/server.mjs` |

A default run is 7 provider calls. Everything is stored as one 170–186 KB JSON file per run.

---

## 2. Why it is not a simulation yet

### 2.1 Each customer's whole life is written in one completion

`buildSwarmPrompt` (`app/lib/prompts.mjs:18-32`) asks one call to invent 20 people **and** their Day 1, Day 14 and Day 30 behaviour **and** three diary entries, all at once. Nothing is carried from one day to the next because there is no "next": the model writes a short story per person. The app's own limits dialog says so: *"Day 1, Day 14, and Day 30 are written in a single model pass."*

Consequences:

- No agent ever reacts to something another agent did.
- "Day 14" is a label on a field, not a point in time the system reached.
- Nothing can be paused, stepped, replayed, forked mid-run, or explained by pointing at an earlier event.

### 2.2 Social contagion is scripted before the customers exist

The ontology call writes the six threads, including `authorPersonaId` and `influencedPersonaIds`, **before any persona has been generated** (`simulation.mjs:106-109`). The swarm batches are then asked to play along.

Measured across the seven saved runs:

| Check | Result |
|---|---|
| Influenced agents per thread | Exactly 3, for all 42 threads. At most 18 of 100 agents are ever "influenced". |
| Thread author IDs | `1, 5, 9, 13, 17, 21` in 4 of 7 runs — an arithmetic sequence, not a social structure. |
| Thread author name matches the persona that later got that ID | 9 of 42. In the UI, the post signed "#42 Cheska Ramos" usually opens a different person. |
| Influenced agents who reference the thread that influenced them | 39 of 119 by strict match on thread ID or exact title (paraphrases are undercounted, but the prompt asks for exactly this reference). |

### 2.3 The output reflects the model's prior, not the idea

Three unrelated businesses were run: an appliance conglomerate (CIC), a cleaner-booking marketplace (TrustMop) and a pet-care network (PawsMatch).

| Run | Idea | Day-1 adopt | Day-14 active | Day-30 active | Paying at Day 30 |
|---|---|---|---|---|---|
| `0e60296e` | CIC | 73% | 47% | 56% | 43 / 100 |
| `9345158c` | trustmop | 66% | 46% | 61% | 49 / 100 |
| `a59304b5` | TrustMop | 71% | 49% | 60% | 45 / 100 |
| `a56ad25a` | PawsMatch | 83% | 48% | 75% | 42 / 100 |
| `dc7defe9` | PawsMatch | 78% | 42% | 63% | 51 / 100 |
| `f1b15f12` | PawsMatch | 82% | 49% | 65% | 56 / 100 |
| `fe1a39b9` | CIC | 62% | 58% | 40% | 36 / 100 |

- **Day-14 activity lands between 42% and 49% in six of seven runs, whatever the business is.** That is the signature of a prior, not a measurement.
- **36–56 of every 100 strangers are paying by Day 30.** Freemium conversion benchmarks are usually quoted in low single digits. The swarm is agreeable by default and nothing anchors it to a reference class.
- **Everyone hears about the product on Day 1.** There is no "unaware" state, so reach, channels and word of mouth — the things that decide most launches — cannot matter.

These seven runs are not a controlled experiment (inputs and model settings varied). Phase 0 adds a validity harness that measures this properly. The pattern is strong enough to plan around.

### 2.4 The world is hardcoded, and PawsMatch leaks into every run

- **Fixed population.** Every idea gets the same five archetypes at 15 / 35 / 20 / 20 / 10 (`simulation.mjs:12-18`). The names assume a consumer urban app (`PRAGMATIC_URBAN_MAINSTREAM`).
- **Archetype decides the outcome.** Skeptics churn 15–20 of ~20 in six of seven runs; power users churn 0–5. With a fixed mix, the headline number is close to *mix × the model's opinion of the label*.
- **The mix is not even enforced.** Returned counts drift (for example 14/34/21/21/11 and 10/33/24/22/11); `validateBatch` never checks archetype.
- **Pet-care residue in generic prompts.**
  - Every swarm batch containing B2B partners is told they are "(Vets, Sitters, Organizers)" (`simulation.mjs:26`) — including the appliance company and the cleaning marketplace.
  - Swarm rule 2 presumes "event/QR signup"; rule 3 presumes "routine manual entry and empty social feeds" (`prompts.mjs:24-25`).
  - The critic's "non-negotiable laws" presume OCR, ODM hardware and social feeds (`prompts.mjs:6-16`).
  - The VC tier enum is `LOCAL_REGIONAL_SEA_PH` (`app/lib/schemas.mjs:44`).
- **The prompt writes its own finding.** None of the four CIC and TrustMop runs lists a feature that needs manual input, yet in three of them 7–12 agents complain about manual data entry (agent #41 in `a59304b5`: "I find the manual entry tedious"). The most recent run shows none, but the wording is still in the prompt. In PawsMatch, "Manual Health Analytics" or "Manual Data Entry" is the top churn trigger at 26–31 agents: the conclusion the prompt was told to look for.

### 2.5 The numbers contradict themselves

| Problem | Evidence | Cause |
|---|---|---|
| Churned customers come back with no intervention | 10–28 agents per run are inactive at Day 14 and active at Day 30 (six of seven runs). Up to 7 "bounced immediately" on Day 1 and are active at Day 30. | No state machine; Day-14 activity is derived from an action field, Day-30 activity from a status field (`telemetry.mjs:19` vs `:24`). `retentionLift` subtracts one from the other. |
| "Main friction" is noise | Reported as `N/A` twice, and as "Lack of established reputation" backed by 2 of 100 agents. | `mostCommon` takes the mode of a free-text field with 58–84 distinct values per run (`telemetry.mjs:4-12`). The guide's opening message states it as the finding. |
| Duplicate people | 5–12 duplicated full names per run. | Batches cannot see each other. |
| "GMV" | Sum of stated willingness to pay. | Stated intent is not revenue. |
| The grid encodes nothing | IDs are assigned in archetype order, so the 10×10 grid is an archetype stripe chart: top rows convert, bottom rows churn. | `ARCHETYPE_PLAN` is sorted; `views.mjs:67-70` renders in ID order. |

### 2.6 Nothing is reproducible or bounded

- No seed. One sample at temperature 0.7. No way to tell signal from run-to-run noise, and no ranges on any figure.
- The README advises "run a few variations and keep patterns that stay stable", but the tool offers no way to do it.
- A scenario re-writes Day 30 only and replaces the previous scenario; there is no branch tree to compare.

### 2.7 Real-world data is almost absent

| Today | Limit |
|---|---|
| Website auto-fill | One page, used to fill the form, not to ground the swarm. |
| Seed material | Free text pasted by the founder into every prompt. No source, date, or reliability. |
| Market sizes, CAGR, competitors, VC shortlist | Generated by the model (`schemas.mjs:43-44`). Correctly labelled as hypotheses, but this is the least defensible output in the product. |
| Trends | None. No time series of any kind enters the system. |

The Evidence Log and Calibration features that once pointed in this direction were removed (`ROADMAP.md`, "Parked").

---

## 3. Why it looks like ChatGPT

The resemblance is structural. Screenshots in `qa/2026-11-18-workbench/` predate some copy changes, but the skeleton in the current `index.html` and `styles.css` is the same.

| ChatGPT anatomy | CrucibleFish today |
|---|---|
| Left rail: "New chat" button over a history list | "+ New simulation" over "Runs" (`index.html:42-44`) |
| Model picker in the top bar | `gpt-4o ⚙` button, top right |
| Centre column is the conversation | `<main class="chat-panel">` is the page's primary landmark and middle column (`index.html:47`, `styles.css:5`). The skip link jumps to the chat input. |
| Avatar, large greeting, short paragraphs | "PawsMatch is on the table." from the guide avatar |
| Suggestion chips above a rounded composer with a send arrow | Identical |
| Fine print under the composer | "Synthetic evidence — read the limits" |
| Empty state is a greeting with two buttons | Identical; the simulation pane is blank until a run exists |

It is also written into the product's own documents: `PRODUCT.md` lists "ChatGPT-style conversation" as a reference, and the guide prompt instructs "a natural ChatGPT-style conversation" (`prompts.mjs:69`).

What is missing is everything that makes an instrument look like an instrument:

- **No world.** No space, network, or map. 100 identical dots in ID order.
- **No clock.** Time is three buttons. No timeline, scrubber, or transport.
- **No motion or events.** Nothing happens on screen. "Progress" is a bar counting API calls.
- **No inspector.** A customer opens in a modal dialog, which hides the world it belongs to.
- **Controls are forms.** Parameters, interventions and comparisons are all text boxes in dialogs.
- **The first thing read is prose.** The system's answer arrives as a chat message instead of a state you can look at.

`DESIGN.md` has the right instinct — "density must come from actual customers, memories, scores, or state transitions, never decorative dashboard machinery" — and the white-and-blue tokens are AA-verified and reusable. The problem is topology and substance, not colour.

---

## 4. What is good and should be kept

- **Honesty about limits.** Persistent disclaimer, limits dialog, labelled hypotheses. This is rare and it is the product's character.
- **Immutable baseline plus deltas.** The idea of preserving a baseline and applying a change as a separate result is correct; it generalises into branching.
- **Zero-dependency, local-first, hermetic tests.** Provider and fetch are injected, so everything is testable without paid calls.
- **Provider layer.** OpenAI-compatible, Structured Outputs with `json_object` fallback, retries, clear error messages (`app/lib/openai.mjs`).
- **SSE progress plumbing.** Reusable as the tick stream.
- **SSRF guard** on website discovery (`discover.mjs`), with gaps noted below.
- **Accessible grid.** Roving tabindex and keyboard model (`app/public/grid.mjs`).
- **Print-ready report** built locally from saved results.

---

## 5. Engineering risks to clear before building on top

| Risk | Detail |
|---|---|
| No schema version | `telemetry.mjs` and `views.mjs` already carry legacy aliases (`rawPaying`, `pivotedPaying`, `round3Day30ActionAfterPivot`). Six of seven saved runs lack `day14Paying`. |
| In-memory run registry | `runs` is a `Map` in the server process. A restart loses a running simulation; there is no cancel or resume. |
| Synchronous file I/O in request handlers | `/api/runs` parses every 170 KB+ session file on each call. |
| Monolithic front end | `app/public/app.js` is one 49 KB module; `styles.css` is 43 KB on a handful of very long lines, which makes diffs and review hard. |
| TLS downgrade on fetch | `relaxedFetch` retries with `rejectUnauthorized: false`. Tolerable for one user-typed URL; not acceptable once the app ingests many external sources. |
| DNS check is not bound to the connection | `safeUrl` resolves, then `fetch` resolves again. Rebinding risk grows with a connector layer. |
| Untrusted text enters prompts | Web text is placed in prompts with no injection handling. The signal layer multiplies this. |

---

## 6. MiroFish, and where CrucibleFish should differ

From the MiroFish README (fetched 2026-11-28): it builds a knowledge graph from uploaded seed material, generates personas, runs a dual-platform social simulation on the OASIS engine with temporal memory, lets the user inject variables from a "God's-eye view", produces a report through a tool-using ReportAgent, and lets the user chat with any agent. It needs a Python backend, a Vue front end and a Zep Cloud key.

| | MiroFish | CrucibleFish today | CrucibleFish target |
|---|---|---|---|
| Seed | Uploaded documents | Pasted text | Live connectors plus uploads, with provenance |
| World | Graph + agents on two social platforms | None | Segments, social graph, channels |
| Time | Multi-round simulation | Three labels | Tick engine, event log, replay |
| Interaction | Agents act on each other | Scripted | Exposure → decision → post |
| Intervention | Inject variables | Rewrite Day 30 | Fork at any tick, compare branches |
| Output | Prediction report | Chat + tables | Findings with citations to events and evidence |
| Validity | Not stated | Disclaimers | Disclaimers **plus** measured validity scorecard and backtests |
| Runtime | Python + Node + Zep | Node only | Node only |

Two places to deliberately go further than MiroFish:

1. **Continuous real-world grounding.** Not one upload at the start, but a signal layer that refreshes, detects trends, and can re-run the simulation when the world moves.
2. **Calibration.** Agents give relative propensities; the engine anchors absolute rates to sourced reference classes and reports ranges across replicates. That is what turns "a plausible story" into "a hypothesis with error bars".

One place to stay narrower: MiroFish aims to "predict anything". CrucibleFish should stay on **launching a product to a population**. A narrow domain is what makes calibration possible.

---

## 7. Conclusions that drive the plan

1. Build a real event-driven engine with state, a clock, a social graph and an awareness funnel. Everything else depends on it.
2. Make the event log the single source of truth. The UI, the analyst, the report and the validity tests all read from it.
3. Put the world, the timeline and the inspector at the centre of the screen and move conversation to a dock.
4. Add a signal layer with provenance, and derive the population and base rates from it instead of from a fixed list.
5. Treat trend detection as two things: trends in the real signals, and emergent trends inside the simulation.
6. Measure validity from the start, so each phase can show it made the simulator better and not just bigger.
7. Remove the PawsMatch assumptions from generic prompts first; it is cheap and it removes a known source of false findings.

The target design is in [01-target-design.md](01-target-design.md). The build order is in [README.md](README.md).
