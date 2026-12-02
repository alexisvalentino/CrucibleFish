# CrucibleFish roadmap

The end-to-end build plan, with task IDs and progress, now lives in **[docs/](docs/)**. Start at [docs/README.md](docs/README.md).
The requirements and terminal-reference overlay is tracked in [docs/requirements-build-tracker.md](docs/requirements-build-tracker.md).

This file records direction only. Where it disagrees with `docs/`, the plan wins.

## Product direction

Help founders pressure-test an idea before they commit time and money. The simulator builds a population from real-world evidence, runs it forward day by day through a social graph, and reports what happened, why, and how sure it is.

Scope is deliberately narrow: **launching a product to a population**. A narrow domain is what makes calibration and backtesting possible. "Predict anything" is out of scope.

## Where we are going

1. **A real simulation.** State, a clock, a social graph, an awareness funnel, and an event log where every outcome records its causes. Built in phases 0, 3 and 4 of the plan.
2. **A grounded world.** Segments, agents, a graph and base rates derived from cited evidence instead of a fixed cast of archetypes. Phase 3.
3. **A continuous signal layer.** Connectors with provenance, trend detection over time series, and a cited signal brief pinned per run. Phases 2 and 7.
4. **An instrument, not a chat.** World view, timeline, inspector, docked analyst. Phase 1.
5. **Uncertainty by default.** Branches, replicates and ranges, so no headline number is a single point. Phase 5.
6. **Explanations that point at data.** Findings and analyst answers cite events, agents and sources. Phase 6.
7. **A visible track record.** Predictions pinned per run and scored against later signals or the founder's own actuals. Phase 7.

## What changes from the previous direction

- The conversation is no longer the primary surface. The guide becomes a docked analyst with citations.
- The fixed five-archetype cast and the archetype plan are replaced by segments derived from evidence.
- The Day-30-only scenario is replaced by forking at any tick, with ensembles for ranges.
- Sequential simulation passes, previously parked for latency and cost, are now the engine. Presets, a pre-run estimate and a hard call ceiling manage the cost.
- External memory services remain out of scope: the store is local. Large populations are supported locally through a hybrid policy.
- The old Evidence Log and Calibration ideas return as founder-supplied data and cited base rates.

## Guardrails

- Simulation output is a hypothesis, never real customer evidence, a revenue forecast, verified market sizing, or investor interest.
- Every real-world fact carries a source and a reliability tier; anything else is labelled an assumption.
- Model-generated market figures are marked `model_inferred` and styled unlike evidence.
- No paid provider calls and no network calls in automated tests.
- A user-authored intervention must preserve the unchanged baseline for comparison.
