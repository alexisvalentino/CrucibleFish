# Phase 5 · Branches and ensembles

| | |
|---|---|
| Status | Not started |
| Size | M |
| Depends on | Phase 4 |
| Milestone | **M4 · Has error bars** |
| Progress | 0 / 9 |

## Goal

Turn "test a change" into forking the world at any day, and turn single runs into ranges. After this phase no headline number is shown as a single point.

## Tasks

- [ ] **P5-01 · Fork at a tick** — M
  - New: `app/lib/engine/branch.mjs`. Copy the snapshot at tick T into a new run directory with `parentRunId` and `forkTick`. Events before T are referenced, not duplicated.
  - Done when: a fork with no intervention reproduces the parent exactly from T onward.

- [ ] **P5-02 · Interventions** — M
  - Structured types: price, feature added or removed, channel push, message change, external shock. Free text is parsed by one model call into these types and shown for confirmation. Recorded as `intervention.applied`.
  - Done when: every intervention is visible as a marker and as a cause in affected agents' chains.

- [ ] **P5-03 · Common random numbers** — S
  - A branch reuses the parent's random streams, so differences come from the intervention and not from luck.
  - Done when: the no-op fork test in P5-01 passes with the model policy and cached responses.

- [ ] **P5-04 · Ensemble runner** — M
  - New: `app/lib/engine/ensemble.mjs`. N replicates with different seeds, queued, sharing one cost ceiling. Replicates reuse the world and vary activation, sampling and calibration draws.
  - Done when: five replicates of Standard complete within the stated budget.

- [ ] **P5-05 · Aggregation** — S
  - Median and interval per metric per tick. Per-agent outcome frequency across replicates.
  - Done when: aggregation is a pure tested function over run directories.

- [ ] **P5-06 · Branch and band UI** — L
  - Branch selector and tree in the run bar. Timeline overlays branches with bands. Fork button at the scrubber. Diff lens: agents whose outcome differs between two branches.
  - Done when: baseline and a branch are comparable on one screen without leaving the world view.

- [ ] **P5-07 · Sensitivity sweep** — M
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

_Add dated notes here as tasks close._
