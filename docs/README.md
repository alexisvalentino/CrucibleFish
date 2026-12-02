# CrucibleFish build plan

Written 2026-11-28 against commit `f4a397e`.

This folder holds the analysis of the current project and the end-to-end plan for turning it from a chat-fronted persona generator into a market simulator grounded in real-world data.

## Read in this order

| File | What it is |
|---|---|
| [00-analysis.md](00-analysis.md) | What exists today, measured from the code and the seven saved runs. Why it looks like ChatGPT and why it is not yet a simulation. |
| [01-target-design.md](01-target-design.md) | What it becomes: architecture, data model, engine, signal layer, interface, validity scorecard. |
| [02-data-sources.md](02-data-sources.md) | Real-world connectors, what was verified, the connector contract. |
| [03-decisions.md](03-decisions.md) | Twelve choices made on your behalf with a recommended default each. **Review these before starting Phase 0.** |
| [phases/](phases/) | One file per phase with tasks, exit criteria and risks. |
| [requirements-build-tracker.md](requirements-build-tracker.md) | Requirement-by-requirement tracker for the customer-simulation PDF and the supplied terminal UI reference, with current gaps, acceptance checks, and build order. |

## The finding in four lines

1. Each customer's Day 1, Day 14 and Day 30 are written in one model completion. Nothing happens over time and no agent affects another.
2. The results follow the model's prior, not the idea: Day-14 activity is 42–49% for six of seven runs across three unrelated businesses, and 36–56 of 100 customers end up paying.
3. The interface is a chat product because a conversation is the only live thing the system has. There is no world, clock or event stream to show.
4. Real-world data today is one web page and a pasted text box. Market numbers are model-generated.

## Tracker

Update the Status and Done columns here when a phase file changes.

| Phase | File | Outcome | Size | Depends on | Status | Done |
|---|---|---|---|---|---|---|
| 0 | [Foundations and truth fixes](phases/phase-0-foundations.md) | Consistent numbers, v2 run store, validity baseline | M | — | **Done** | 11 / 11 |
| 1 | [Simulator shell](phases/phase-1-simulator-shell.md) | World, timeline, inspector; chat becomes a dock | L | 0 | **Done** (1 open: browser pass) | 15 / 16 |
| 2 | [Real-world signal layer](phases/phase-2-signal-layer.md) | Connectors, provenance, trend cards, signal brief | L | 0 | **Built** (screen and demonstration tape) | 10 built, 1 partial |
| 3 | [Grounded world](phases/phase-3-grounded-world.md) | Segments, agents, graph and base rates from evidence | L | 2 | **In progress** | 4 / 12 |
| 4 | [Tick engine](phases/phase-4-tick-engine.md) | Day-by-day simulation with event log and live playback | XL | 0, 3 | **Done** | 17 / 17 |
| 5 | [Branches and ensembles](phases/phase-5-branches-ensembles.md) | Fork at any day; ranges instead of points | M | 4 | **In progress** (fork, interventions, ranges, compare) | 6 built |
| 6 | [Analyst and findings](phases/phase-6-analyst-findings.md) | Cited explanations, findings, report | L | 4, 5 | **Built** (screen and route) | 5 built, 1 partial |
| 7 | [Watch mode and calibration](phases/phase-7-watch-calibration.md) | Refresh, drift, prediction scoring, fitting | L | 2, 4, 5 | Not started | 0 / 9 |
| 8 | [Hardening and release](phases/phase-8-hardening.md) | v2.0.0 | M | all | Not started | 0 / 8 |

Total: 107 tasks. Tests: 208 passing, none of which touch the network.

## Where the build is now

**Phases 0, 1, 4 and 5 are done. Phases 2 and 6 are now built end to end, screens included. Phase 3 at 4/12.**

Phase 0 removed the invented findings: prompts carry no product category, the population mix is enforced per ID from a seed, thread authors are bound to real profiles, duplicate names are repaired, and telemetry uses one definition of "active". A v2 run store, an event log with validated causes, and a v1→v2 converter are built and tested. The validity harness runs six checks with a committed offline baseline showing V5 and V7 failing — the expected starting line.

Phase 1 built the instrument and **deleted the chat application**. Open `/` and you get a 30-day run with a clock, three world lenses and their table equivalents, an inspector, an event feed, a docked analyst, a five-step setup page and a print-ready report. **Cmd/Ctrl+K opens a command palette** (the second half of D2), built as a pure module so it is tested rather than clicked through.

Phase 4 is complete. The loop is a real tick engine with a transition table, seeded determinism and exposure that lands the day after the post that caused it. **Three interchangeable policies** — rules (free), model (batched judgement), hybrid (model on the influential core, rules on the crowd) — every one under a hard call ceiling that records when it bites. Day rates are **anchored to a reference class**, so a policy answering "everyone pays" cannot make everyone pay, and the refusal is visible in the log. Agents remember what happened and **reflect** on it after three memories. Signals can be **injected into a live run**, and are the only thing that can justify a lapsed customer returning. **Snapshots** are written every K days with the position of both random streams, so a run resumes as itself rather than as something similar. **The v1 pipeline is deleted**, not hidden: `/api/simulate`, `/api/chat`, `/api/demo` and the pivot route answer 404, and a test says so.

Phase 2 has a screen. **The Signals view** shows the plan before anything is fetched, a row per source with what it returned or why it was unavailable, the brief's coverage statements verbatim, trend cards with a sparkline and a confidence, themes and incumbents with their tiers, the evidence list with a badge per row, and the brief's own text. **A demonstration tape lets it be read without a network**: the real plan, connectors, scrubbing, trend detection and brief run against recorded responses, every item is marked demo and points at example.com, the brief's own coverage line says it is a demonstration, and nothing is written to the evidence store. Building the screen found two library defects: incumbents were falling back to a discussion headline, and no connector ever set a theme, so every theme in every brief read `untagged`.

The library behind it is built and tested without a network: a **guarded fetch** that pins the resolved address, an **evidence store** that refuses an unsourced claim, three **connectors** driven by recorded fixtures, a **query plan** shown before anything is fetched, **scrubbing** that removes people and withholds injected instructions, **trend detection** with a confidence on every label, and a **cited brief** with a coverage statement and a size budget. What is missing is the screen that shows it, the remaining two connectors, and founder-file import — the last of which is the one thing that replaces a guessed band with a measurement.

Phase 6 answers questions from the log rather than from a summary. **Seven query tools** run over a loaded run; **four finding detectors** return only patterns they can point at event sequence numbers for, and return nothing on a flat log; and the analyst **plans, looks, then answers in sentences that each carry the IDs behind them**. A citation that does not resolve is dropped, not footnoted, and without a key the same detectors answer locally instead of refusing. What is missing is the screen: no findings cards, no citation chips, no report on findings.

Phase 5 is open. **A run can be forked at any day**: the child is the parent's world at that day with one recorded change, and the random streams resume where the parent stopped, so a difference is the change and not the dice. **A no-op fork reproduces its parent exactly**, and a test says so day by day. Five kinds of change are understood — price, feature, channel push, message, shock — each with bounded parameters, each recorded as `intervention.applied` and cited by every later decision. **Five replicates of a run report every headline number as a median with a p10–p90 range and its replicate count**, and a change that lands inside that spread is reported as no effect. A message change has **no numeric effect** under the rule policy, and says so rather than pretending. **Compare** puts a branch beside its parent: four metric deltas, then the agents whose final stage differs, with both runs named. The branch overlay and the replicate band both live in the Flow lens as their own labelled strips, and in the inspector. The studio's design record is now a desk reading — an ink ground, a tape of live counts, monospace figures, amber for the current state — while the printed report stays a light document.

Phase 6 has a screen too. **The Findings view** shows the patterns the log actually supports as cards: each names the event sequence numbers behind it, the agents involved, the day it starts, and the sentence describing what would settle it. Selecting a sequence number opens that event in the inspector, so a claim and its evidence are one click apart. A run whose log is flat says **No findings** and explains why that is the honest answer rather than dressing up an empty log.

**The studio ships exactly two examples and nothing else.** PawsMatch is a consumer idea in a real market; Tallyline is a worked example I wrote for software sold to small firms, where the reference class, the segments and the price behave nothing like a consumer app. Both are generated by the real engine with the rule policy, both are labelled wherever they appear, and both can be forked and replicated like any other run.

**A run is watchable from its first second.** The server writes the world before returning the id, then flushes one day at a time; the studio follows the latest day and labels itself *Live · following*.

**What is still unobserved:** the model policy has never been run against a real provider — every test injects one. Its cost, prompt, batching and composed posts are reasoned about and unit-tested, not measured. **V1 (sensitivity) fails on the free baseline** for that reason: the rule policy reads traits, not text, so it cannot tell a strong brief from a weak one. Segments for any brief are a neutral placeholder, and the reference-class bands are assumptions, both flagged in the inspector at the point of reading.

Outstanding from earlier phases: a **browser pass** (P1-16 — no browser automation in this session) and the **paid validity run** for V1–V4 and V7, which needs your provider key.

## Order and parallel work

```
Phase 0 --+--> Phase 1 (shell) -----------------+
          |                                    +--> Phase 4 --> Phase 5 --> Phase 6 --> Phase 8
          +--> Phase 2 (signals) --> Phase 3 ---+                 |
                                                                  +--> Phase 7 -----------> Phase 8
```

Phases 1 and 2 touch different code and can be built at the same time. Phase 4 is the largest and carries the most risk; do not start it until Phase 3's world is reproducible from a seed.

## Milestones

| | After phase | You can |
|---|---|---|
| M1 · Looks like a simulator | 1 | Open any run in a world-first instrument with a timeline and inspector. |
| M2 · Knows the real world | 2 | Collect cited evidence and see real trends for a brief. |
| M3 · Is a simulator | 4 | Watch a grounded population move day by day and trace any outcome to its causes. |
| M4 · Has error bars | 5 | Fork at any day and read every result as a range. |
| M5 · Explains itself | 6 | Ask why and get an answer that points at events and sources. |
| M6 · Tracks reality | 7 | Refresh signals, catch drift, and see how past predictions scored. |

If you want the earliest visible change, Phase 0 then Phase 1 gets to M1 without any engine work. If you want the earliest improvement in result quality, do P0-02 to P0-05 and then Phase 2 through P2-15.

## How to track

- Each task is a checkbox with an ID (`P4-08`). Tick it in the phase file when its "Done when" line is true.
- Use [requirements-build-tracker.md](requirements-build-tracker.md) to track alignment with the newer simulation requirements and UX/UI reference. Keep its status synchronized with the phase work; do not mark research gates complete on the strength of synthetic simulations alone.
- Update the phase's Status (`Not started` → `In progress` → `Done`) and Progress count, then the tracker table above.
- Add a dated line to the phase's Progress log for anything that changed scope or surprised you.
- A phase is done when its exit criteria hold, not when all boxes are ticked.
- Validity scorecards go in `docs/validity/YYYY-MM-DD.md`. Phases 0, 2, 3, 4, 5, 6 and 8 each end with one.

Sizes are relative effort: S is hours, M is a day or two, L is several days, XL is more than a week of focused work.

## What stays true throughout

- Local, no install, no external service required to run the demo.
- `npm test` makes no paid call and no network call.
- Synthetic output is labelled as synthetic everywhere it appears.
- Keys never enter run files.
