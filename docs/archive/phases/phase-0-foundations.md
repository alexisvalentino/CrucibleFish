# Phase 0 · Foundations and truth fixes

| | |
|---|---|
| Status | **Done** (two items carry a scoped note) |
| Size | M |
| Depends on | Nothing |
| Unlocks | Phase 1, Phase 2 |
| Progress | 11 / 11 |
| Tests | 59 passing (was 28) |

## Goal

Stop the current engine from producing results that contradict themselves, and lay the two seams everything later plugs into: a versioned run store with an event log, and a validity harness that can score any engine.

## What actually changed

- The v1 pipeline stopped inventing findings. Prompts carry no product category, population mix is enforced per ID from a seed, thread authors are bound to real profiles, and duplicate names are repaired deterministically.
- Telemetry has one definition of "active", reports reactivations instead of counting them as retention, and withholds a friction headline the run cannot support.
- The demo funnel was rebuilt: 86% → 83% → 71% with zero reactivations. It previously showed 24% at Day 14 rising to 71% at Day 30, which is the exact flaw this phase exists to remove.
- A v2 run store, an event log with validated causes, and a v1→v2 converter exist and are tested, but the UI still reads v1 runs. That is deliberate: converting v2 back into the v1 result shape would be thrown away in Phase 4.
- A validity harness exists with six checks, a hermetic test that proves it detects each failure mode, and an offline baseline measured from the seven saved runs.

## Tasks

- [x] **P0-01 · Confirm direction and update product documents** — done. All twelve decisions accepted and recorded in [../03-decisions.md](../03-decisions.md). `PRODUCT.md` rewritten to the simulator thesis (guide becomes a citing analyst, branching replaces the Round-3-only rule, platform value corrected to `web`). `ROADMAP.md` points at `docs/` and restates scope. `docs/interfaces.md` froze the contracts.

- [x] **P0-02 · Remove PawsMatch assumptions from generic prompts and schemas** — done. Critic laws replaced with category-neutral ones; swarm rules no longer presume event check-ins, manual entry or social feeds; `(Vets, Sitters, Organizers)` removed. Enums generalised: `KILL_MANUAL_UI`→`REMOVE_LOW_VALUE_WORK`, `PHASE_1_AI_BUILD`→`PHASE_1_BUILD`, `PHASE_2_ODM_OR_MARKETPLACE`→`DEFER_TO_LATER_PHASE`, `HIGH_DAILY_MANUAL`→`HIGH_RECURRING`, `LOCAL_REGIONAL_SEA_PH`→`LOCAL_REGIONAL`. Legacy values still render, so old runs keep working.
  - Test: `generic prompts carry no product-category assumptions` asserts none of vet/sitter/organizer/QR/OCR/ODM/BLE/pet/manual entry/social feed/health record/wearable/tiktok appears in any prompt.

- [x] **P0-03 · Make telemetry internally consistent** — done. `activeAt(persona, day)` is the single definition used for every day. `cleanliness` reports customers who return without a cause. `topChurnTrigger` carries `share` and `confident`; a headline is suppressed unless the top friction clears a count floor scaled to the inactive cohort and holds at least 20% of it. GMV renamed to stated willingness to pay, with read aliases kept. The grid headline and the guide's opening message both use the new sentences.
  - Tests: reactivation reported, clean run reports clean, scattered and `N/A` complaints withhold the headline.

- [x] **P0-04 · Make thread authors real** — done. `bindThreadAuthors` rebinds name and archetype to the persona holding that ID, promotes the author to a speaking role, and leaves the input ontology untouched.
  - Test: a mis-signed thread is repaired and the original object is not mutated.

- [x] **P0-05 · Seeded randomness, unique names, unbiased IDs** — done. `app/lib/engine/rng.mjs` provides seeded streams. `buildArchetypePlan(seed)` shuffles the 15/35/20/20/10 mix so the grid is no longer an archetype stripe chart. Each batch is told the archetype for every ID and a non-compliant batch is rejected after one repair. `ensureUniqueNames` inserts a deterministic middle initial.
  - Tests: same seed gives the same mix and no stripe; duplicates repaired identically twice; a batch that ignores its assignments is rejected.

- [x] **P0-06 · Run store v2** — done. `app/lib/runstore.mjs`: run directories, `manifest.json` with `schemaVersion: 2`, JSONL events, async writes, an index that listing reads instead of the run files, rebuild on a missing index, id validation that blocks path traversal, delete.
  - Tests: round-trip, index used then rebuilt, invalid id, duplicate create, delete, event filtering.

- [x] **P0-07 · Convert v1 sessions on read** — done, with a scope note. `app/lib/migrate/v1-to-v2.mjs` converts a session into manifest, brief, population, three metrics ticks and a synthesised event log; `migrateSessionsDir` writes them into the store, skips ids that exist, and reports a broken file instead of throwing. `data/sessions/` is never modified.
  - **Note:** the converter is not yet on the UI read path. Wiring it there means mapping v2 back into the v1 result shape, which Phase 4 deletes. Instead the server exposes `POST /api/legacy/migrate` and `GET /api/runs/v2`. Read-path wiring happens in P4-16.
  - Test: a real saved session converts with strictly increasing seq, every cause resolved, 100 agents, three ticks, and an unchanged source file.

- [x] **P0-08 · Event schema and validator** — done. `app/lib/engine/eventlog.mjs`: type set, `validateEvent`, `nextEvent`, tick filters, `causeChain` (oldest-first, cycle-safe), `stageCountsAfter`, `unjustifiedReturns`, `metricsForTick`.
  - Tests: rejection of unknown types, bad seq, forward cause, missing actor, invalid stage; cycle terminates; a justified return is not flagged.

- [x] **P0-09 · Validity harness** — done. `app/scripts/eval/harness.mjs` implements V1, V2, V3, V4, V5, V7 over an injected `runSimulation`, with `renderScorecard`. `fixtures.mjs` holds a strong brief, a deliberately vague one, two unrelated briefs, a placebo change and a 3× price change. `plannedCallCount` computes the spend before anything runs. `run.mjs` prints the estimate, refuses without `--confirm-cost`, and writes `docs/validity/`.
  - Tests: a well-behaved engine passes all six; a brief-blind engine fails V1; a leaky engine fails V7; a price-blind engine fails V4; duplicate names fail V5; forward causes and mis-signed threads are caught; the cost estimate matches the run count.

- [x] **P0-10 · Record the baseline scorecard** — done for everything measurable offline. [../validity/2026-11-28-baseline.md](../validity/2026-11-28-baseline.md), produced by `npm run eval:baseline` from the seven saved runs:
  - **V5 FAIL:** 113 of 700 customers return to activity with no recorded cause; 33 of 42 threads are signed by a name that does not hold that ID; 8–16 duplicate names per run.
  - **V7 FAIL:** five of seven runs import a category the brief never mentioned.
  - **V1 NOT MEASURED:** needs the paid harness.
  - **Outstanding:** V1–V4 need credentials. `npm run eval -- --confirm-cost --label baseline`.

- [x] **P0-11 · Run lifecycle on the server** — done. A running simulation writes a `.partial.json` marker; a restart settles stale markers to `interrupted` and lists them; `/api/runs` shows them; `POST /api/runs/:id/cancel` marks a run cancelled and discards its result rather than saving it.
  - Tests: a stalled marker is reported as interrupted and settled idempotently; a cancelled run returns `result: null`, writes no finished file, and 404s for an unknown id.

## Exit criteria

| Criterion | State |
|---|---|
| `npm test` and `npm run check` pass | **Met.** 59 tests, 34 modules syntax-checked. |
| New runs pass V5 with zero violations | **Met in code and tests.** Enforcement is tested; a live paid run is still outstanding. |
| V7 leakage zero on the three unrelated fixtures | **Not yet measured.** Needs a provider; the harness and fixtures are ready. |
| All legacy sessions open via the converter | **Met.** Verified against the real files by the migration test. |
| A dated baseline scorecard is committed | **Met**, with V1–V4 explicitly marked unmeasured. |

Two exit criteria need a provider key before Phase 0 can be called fully closed out. They do not block Phase 1.

## Out of scope (as planned)

New UI, connectors, the tick engine. The three-round pipeline still runs; it just stopped lying about itself.

## Risks that materialised

| Risk | What happened | Response |
|---|---|---|
| Archetype enforcement makes runs flakier | It does reject a non-compliant batch. | One repair with the assignment list restated, then a clear error. Cost is unchanged at 7 calls unless repair fires. |
| The demo had to change for its funnel to be honest | Its Day-14 number moved 24% → 83%, so four assertions changed. | The new funnel is 86 → 83 → 71, which is a believable shape; the old one asserted a rise with no cause. |
| Delegation | A subagent produced nothing in 40 minutes on the storage layer. | Cancelled it and wrote the three modules directly. No work was lost. |

## Progress log

- **2026-11-28** — Phase 0 opened. Twelve decisions accepted; contracts frozen in `docs/interfaces.md`.
- **2026-11-28** — Truth fixes landed (P0-02…P0-05). Tests 28 → 36.
- **2026-11-28** — Offline baseline generated. V5 and V7 fail, which is the expected result and the starting line.
- **2026-11-28** — Storage layer (P0-06…P0-08) written directly after the delegated attempt stalled. Tests 36 → 57.
- **2026-11-28** — Lifecycle and cancel (P0-11). Tests 57 → 59. Phase 0 closed except two provider-dependent measurements.
