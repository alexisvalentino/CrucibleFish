# TODO — CrucibleFish research build

This is the short continuation list. The detailed statuses, acceptance checks, and evidence live in the [requirements-to-build tracker](docs/requirements-build-tracker.md); update that file when work is completed. The reusable product brief is [SOLUTION_REQUIREMENTS.md](SOLUTION_REQUIREMENTS.md).

## Already in the product

- [x] Rule-based, AI-assisted, and customer-data run modes.
- [x] A bounded JSON customer-data path that aggregates approved fields and initializes fictional profiles. It does not replay individual customers.
- [x] Saved runs, source-linked public information, charts, a feature/pivot comparison path, and decision-oriented web/PDF report content.
- [x] A small repeat-run ensemble and robust trend/spike/change-point detection.

These are implementation facts, not claims that the product has been validated against real customer outcomes.

## Continue in this order

1. [ ] **Close the example and report contract** — keep PawsMatch, Tallyline, the live report, and printed PDF in sync; show the same decision, feature actions, next test, evidence, and limits everywhere. Track under R0-01, R0-02, R0-06, and R2-06.
2. [ ] **Complete a founder's run end to end** — verify required inputs, missing-answer warnings, all three modes, visible progress, failure/retry/cancel behavior, and that results only open when the run is ready. Track under R1-01 through R1-06 and R5-02.
3. [ ] **Make every result decisive and inspectable** — lead with a next action; for each current feature say keep, fix, trim, test removal, or do not cut yet; name the recorded evidence and denominator; give a real-customer task and pass rule. Keep “what to do next” firm while keeping the evidence strength honest. Track under R2-01 through R2-03.
4. [ ] **Finish the responsive and plain-language pass** — setup → progress → decision → report at desktop, tablet/iPad, and mobile widths; then review Customers, Public info, Patterns, Report, keyboard use, and PDF page flow. Track under R3-01 through R3-04.
5. [ ] **Decide whether to expand customer-data import** — retain the current strict JSON contract unless CSV/CRM support has a specific research benefit, field map, consent and retention plan, safe preview, and proof that new fields add signal. Reject identifiers and raw ticket text by default. Track under R1-07.
6. [ ] **Build the validation dataset before predictive claims** — define outcomes and windows, record consented actual results, save predictions before outcomes, and compare rules, AI, and customer-data runs with a simple historical-rate baseline on later held-out cohorts. Track under R4-04, R4-05, and R4-07.
7. [ ] **Gate finance-inspired signals** — publish and test any sentiment-index formula and coverage; compare regression with robust trend and simple baselines; keep public discussion, customer outcomes, and synthetic behavior separate. Track under R2-04 and R2-05.
8. [ ] **Measure capacity before scaling** — benchmark the existing 100–400 profile range, event size, runtime, memory, cancellation, and AI-call ceiling before considering 1,000–5,000 profiles. Track under R4-03.
9. [ ] **Complete the release gate** — keep provider/source tests mocked by default, document unverified provider behavior, and close browser, PDF, responsive, privacy, and failure-path checks. Track under R5-01 through R5-04.

## Research guardrails

- The current ensemble repeats stochastic runs with different seeds; its percentiles describe run-to-run simulation variation, not a calibrated probability that real customers will adopt.
- The current customer-data mode uses grouped summaries to set up fictional profiles. It does not establish that those profiles behave like the people in the file.
- Fear & Greed scoring, linear-regression adoption forecasts, raw CRM ingestion, ticket-text RAG, 1,000–5,000 agents, and validated human-behavior prediction are future research proposals, not current capabilities.
- A simulated branch is a scenario comparison, not a causal experiment. Use a randomized or defensible real-world comparison when claiming a feature caused an outcome.

## Source material

- [Customer Simulation Platform solution requirements](SOLUTION_REQUIREMENTS.md) — interpreted as a proposal and acceptance guide.
- [Requirements-to-build tracker](docs/requirements-build-tracker.md) — status and evidence for every requirement.
- [Customer prediction roadmap](docs/customer-prediction-roadmap.md) — outcome definitions, backtesting, and model gates.

