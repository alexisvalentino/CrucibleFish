# Phase 5 · Branches and ensembles

| | |
|---|---|
| Status | In progress (fork, changes, ranges and compare built; sweep and harness scoring open) |
| Size | M |
| Depends on | Phase 4 |
| Milestone | **M4 · Has error bars** |
| Progress | 6 built, 3 not started |

## Goal

Turn "test a change" into forking the world at any day, and turn single runs into ranges. After this phase no headline number is shown as a single point.

## Tasks

- [x] **P5-01 · Fork at a tick** — M
  - New: `app/lib/engine/branch.mjs`. Copy the snapshot at tick T into a new run directory with `parentRunId` and `forkTick`. Events before T are referenced, not duplicated.
  - Done when: a fork with no intervention reproduces the parent exactly from T onward.
  - Built: `app/lib/engine/branch.mjs`. The prefix log is **copied**, not referenced: every reader in this codebase treats a run's log as self-contained, and a cross-run reference would make metrics and cause chains depend on a second file being present. The manifest carries the lineage (`parentRunId`, `forkTick`, `branch`). Test: `branch.test.mjs` compares days 10–13 of a no-op fork with its parent, field by field.

- [x] **P5-02 · Interventions** — M
  - Structured types: price, feature added or removed, channel push, message change, external shock. Free text is parsed by one model call into these types and shown for confirmation. Recorded as `intervention.applied`.
  - Done when: every intervention is visible as a marker and as a cause in affected agents' chains.
  - Built: `app/lib/engine/interventions.mjs` with five kinds (`price`, `feature`, `channel`, `message`, `shock`), bounded parameters and an explicit window. Applied interventions are recorded as `intervention.applied` and appear in every later decision's `cause`, so `unjustifiedReturns` stays at zero. **A message change has no numeric effect under the rule policy and says so in its own recorded detail** rather than inventing one. Free-text parsing into these types is not built; the interface asks for the kind and one size directly.

- [x] **P5-03 · Common random numbers** — S
  - A branch reuses the parent's random streams, so differences come from the intervention and not from luck.
  - Done when: the no-op fork test in P5-01 passes with the model policy and cached responses.

- [x] **P5-04 · Ensemble runner** — M
  - New: `app/lib/engine/ensemble.mjs`. N replicates with different seeds, queued, sharing one cost ceiling. Replicates reuse the world and vary activation, sampling and calibration draws.
  - Done when: five replicates of Standard complete within the stated budget.
  - Built: `app/lib/engine/ensemble.mjs` (`runEnsemble`), in memory, rule policy, no disk per replicate. Each replicate gets its **own deep copy of the population**: the engine writes stage, memory and reflection onto the agents it is given, and without the copy replicate two starts where replicate one stopped — and cites events that never existed. Found by a test.

- [x] **P5-05 · Aggregation** — S
  - Median and interval per metric per tick. Per-agent outcome frequency across replicates.
  - Done when: aggregation is a pure tested function over run directories.
  - Built: `aggregateRuns`, `band`, `quantile`, `compareEffect`, all pure over finished runs. Every aggregate carries `n`. `compareEffect` reports a delta inside the replicate band as **no effect**, with the sentence saying so. Persisted as `ensemble.json` per run and exposed in the view model.

- [x] **P5-06 · Branch and band UI** — L
  - Branch selector and tree in the run bar. Timeline overlays branches with bands. Fork button at the scrubber. Diff lens: agents whose outcome differs between two branches.
  - Done when: baseline and a branch are comparable on one screen without leaving the world view.
  - Built: a Fork control in the world head (day, one change, a size slider, a note), a branch badge in the run bar, a Branch section and a Range-across-N-runs table in the inspector, and an ensemble strip under the Flow lens **on its own labelled axis** rather than over the stacked chart.
  - Also built: a **Compare** toggle that fetches `/api/runs/:id/compare` and shows the four headline metrics with their deltas, then the agents whose final stage differs, each naming both runs' stages. The branch badge is a button back to the parent, and the run list marks a child as `branch · day N`.
  - Decision: the branch overlay lives in **the Flow lens as its own strip** rather than on the timeline — and the strip plots **the difference from the baseline in points**, filled against a marked zero, with its axis range printed in the caption. Two near-identical levels on one axis showed nothing; the spread is the finding. The timeline stacks stages on a share-of-population axis; a second series over it would be two scales in one rectangle. Recorded here and in DESIGN.md's One-Scale Rule.
  - Not built: a drawn branch tree. Lineage is a badge, a run-list label and a compare panel, which is what the screen actually needs.

- [ ] **P5-07 · Sensitivity sweep** — M (the rule policy already accepts weight overrides)
  - Vary one parameter (price, reach, graph density) across values with the rule or hybrid policy; show the response curve.
  - Done when: a sweep of five values runs from one action and reports its cost first.

- [ ] **P5-08 · Automate placebo and monotonicity** — S
  - V3 and V4 run as branches inside the harness.
  - Done when: both appear in the scorecard with effect size against replicate spread.

- [ ] **P5-09 · Remove the old pivot path** — S
  - Delete `/api/runs/:id/pivot`, `applyRound3Deltas` and the intervention dock. Legacy pivots remain readable.
  - Done when: the only way to test a change is to fork.

## Exit criteria

- Fork from any tick works and is exact for a no-op.
- Every headline metric is displayed as a range with the replicate count.
- A branch effect is reported with whether it exceeds replicate spread.
- Scorecard committed with V2 measured from real ensembles.

## Out of scope

Explaining why branches differ in language (Phase 6).

## Risks

| Risk | Mitigation |
|---|---|
| Replicates multiply cost | Shared ceiling, cache, rule-policy sweeps, replicate count shown with its price before running. |
| Ranges are wide and feel unhelpful | That is information. Show what would narrow them (more evidence, founder data). |
| Free-text interventions parsed wrongly | Parsed structure is shown and must be confirmed before the fork runs. |

## Progress log

- **2026-11-28** · Fork, interventions, common random numbers, ensemble and aggregation built and tested (191 tests, no network). Two decisions worth recording: the prefix log is copied rather than referenced, for the reason given under P5-01; and snapshots are now written **every day by default**, so "fork at any day" is literal. A run may still ask for a coarser grid with `snapshotEvery`, and then a fork at a day with no snapshot is refused with the reason instead of being approximated from the nearest one.
- **2026-11-28** · Riding along: `driveRun` is now the one run loop, shared by a new run and a fork; the fork and ensemble routes reuse it, so a day is written, flushed and snapshotted in one place.
- **2026-11-28** · Compare shipped with the engine work: `/api/runs/:id/compare` returns aligned active share, four metric deltas and the agents whose outcome differs. Days before the fork are asserted identical, which is the property that makes the comparison worth reading.
- **2026-11-28** · Deferred: P5-07, P5-08 and P5-09. The old pivot route was deleted in P4-16, so P5-09 has nothing left to remove except the intervention dock, which no longer exists.
