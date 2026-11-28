# Phase 7 · Watch mode and calibration

| | |
|---|---|
| Status | Not started |
| Size | L |
| Depends on | Phases 2, 4, 5 |
| Milestone | **M6 · Tracks reality** |
| Progress | 0 / 9 |

## Goal

Keep the simulator connected to the world after the first run: refresh signals, notice when trends move, re-run when it matters, and score past predictions against what happened. This is the phase that makes "improve the swarm with real data" continuous.

## Tasks

- [ ] **P7-01 · Workspaces** — M
  - A brief with a persistent evidence set, a history of worlds and runs, and a prediction ledger.
  - Done when: runs, evidence and predictions are grouped and listed per workspace.

- [ ] **P7-02 · Signal refresh and diff** — M
  - Manual refresh, plus an in-process schedule while the server is running. Diff trend cards and theme shares against the previous collection.
  - Done when: a refresh shows what changed since last time, with sources.

- [ ] **P7-03 · Drift rules** — S
  - Define what counts as material: a trend label flips, a new theme crosses a share threshold, a competitor price changes. Surface it in the UI; offer a re-run with the cost stated.
  - Done when: fixture diffs trigger exactly the intended alerts.

- [ ] **P7-04 · Prediction ledger** — M
  - Each run pins dated, checkable statements: about observable signals (for example theme share next month) and, where the founder supplies actuals, about funnel metrics.
  - Done when: predictions are immutable once pinned and carry the run and evidence digests.

- [ ] **P7-05 · Scoring** — M
  - Compare pinned predictions with later signals or actuals. Calibration plot: how often did reality land inside the stated range?
  - Done when: a workspace shows its track record.

- [ ] **P7-06 · Actuals over time** — M
  - Repeated import of cohort and payment exports (P2-07). Update base-rate bands; show before and after.
  - Done when: importing actuals narrows or moves a band and records why.

- [ ] **P7-07 · Parameter fitting** — L
  - Fit activation, decay and calibration shift to the founder's actuals for a segment, using rule-policy runs for search. Hold out part of the data.
  - Done when: fitted parameters beat defaults on the held-out part, or the fit is rejected and says so.

- [ ] **P7-08 · Trend view** — M
  - Real-world trend series beside simulated trajectories on a shared time axis.
  - Done when: a real spike and its simulated consequence can be read together.

- [ ] **P7-09 · Backtest protocol** — S
  - Document and automate V8. Use the founder's own later data or cases after the model's knowledge cutoff; record the leakage caveat for famous historical launches the model may already know.
  - Done when: `docs/validity/` contains a backtest report with its method and limits.

## Exit criteria

- A workspace can be refreshed, shows drift, and can re-run on drift.
- Past predictions are scored, and the score is visible beside new results.
- Founder actuals measurably change bands and, where data allows, parameters.

## Out of scope

Push notifications, hosted scheduling, multi-user sharing.

## Risks

| Risk | Mitigation |
|---|---|
| A local app is not always running | Refresh is manual-first; the schedule is a convenience while the server is up. |
| Few founders have actuals | Signal-based predictions still score; fitting is optional and gated on data volume. |
| Overfitting to small actuals | Hold-out check in P7-07; reject fits that do not generalise. |
| Scores are unflattering | Show them anyway. A visible track record is the product's credibility. |

## Progress log

_Add dated notes here as tasks close._
