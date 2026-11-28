# Phase 8 · Hardening and release

| | |
|---|---|
| Status | Not started |
| Size | M |
| Depends on | All earlier phases in scope |
| Milestone | **v2.0.0** |
| Progress | 0 / 8 |

## Goal

Make the new system dependable for someone who did not build it.

## Tasks

- [ ] **P8-01 · Performance** — M
  - 1,000 agents with the hybrid policy. Network lens smooth at 500 nodes. Event log paged and streamed, never loaded whole.
  - Done when: measured figures are recorded in the QA report.

- [ ] **P8-02 · Failure handling** — M
  - Provider errors mid-tick, partial ticks, resume, a full disk, a corrupt run directory, a connector that hangs.
  - Done when: each has a test and a clear recovery action in the UI.

- [ ] **P8-03 · Security review** — M
  - Outbound fetch guard, content security policy, key handling, prompt-injection fixtures, path handling for run and evidence directories, request size limits.
  - Done when: findings are fixed or listed with reasons.

- [ ] **P8-04 · Accessibility audit** — M
  - Keyboard-only complete run, screen-reader pass on world view tables and live playback announcements, contrast, reduced motion.
  - Done when: an audit report is saved under `qa/`.

- [ ] **P8-05 · Documentation** — M
  - Rewrite `README.md`. Rewrite the limits dialog around the validity scorecard. New onboarding for the instrument. Final `PRODUCT.md` and `DESIGN.md`.
  - Done when: a new user can run the demo and a real run from the README alone.

- [ ] **P8-06 · Data management** — S
  - Export and import a run bundle, delete runs and evidence, show storage used.
  - Done when: an exported run opens on another machine and replays identically.

- [ ] **P8-07 · Cross-browser and device QA** — S
  - Current desktop browsers; one phone and one tablet size.
  - Done when: the QA report lists what was tested and what was not.

- [ ] **P8-08 · Release** — S
  - Final scorecard, changelog, version 2.0.0.
  - Done when: `npm test`, `npm run check` and the harness all pass on a clean clone.

## Exit criteria

- All tests and checks pass on a clean clone with no credentials.
- The final scorecard is committed and linked from the README and the limits dialog.
- Known limitations are written down.

## Progress log

_Add dated notes here as tasks close._
