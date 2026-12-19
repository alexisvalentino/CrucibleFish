# Crucible Fish research archive

This page keeps the current platform's short README connected to the earlier
CrucibleFish research without duplicating that archive into the product guide.

## Version lineage

The current project is **V6 Crucible Fish**: a local desktop research platform
driven from Harness chat. It builds on the earlier experiments, but it is not a
claim that every earlier feature or model is still active.

| Version | What we learned | What carried forward |
|---|---|---|
| **V1** | AI-written customers repeatedly converged toward the model's own priors, so realistic stories were not independent market evidence | Customer stories remain optional illustrations, never a verdict |
| **V2** | AI deciding every customer's daily move was expensive, difficult to test and still biased by the language model | Numeric results stay in the local seeded engine; the Harness handles language and orchestration |
| **V3** | Evidence-grounded personas and surveys could not overcome sparse or missing historical evidence | Source-linked evidence, explicit gaps and approval boundaries |
| **V4** | A fast, inspectable rules engine made reproducibility, backtests and assumption comparisons possible | Seeded simulation, fixed rules, sensitivity, historical reference checks and real-test planning |
| **V5 direction** | The workbench was reorganized around adaptive customer studies, source separation and a local desktop instrument panel | The current adaptive study, Harness workflow and evidence-separated workspace |
| **V6** | Per-run geography, populations, metrics, special requests and completion gates make each study reviewable without pretending it is universal | Crucible Fish as the current platform architecture |

The earlier research archive says there was no formal V5 release in the old
repository: V4 was changed in place. This repository uses **V6** as the product
milestone for the adaptive desktop platform, while preserving that historical
distinction.

## Research principles

These principles are the bridge between the old work and V6:

1. **Rules set the numbers.** Language models may extract, explain, research and
   write scenarios, but they do not freely invent plotted values or customer
   outcomes.
2. **A simulation is a hypothesis generator.** Repeated synthetic profiles are
   useful for inspecting assumptions and stress-testing software. They are not
   interviews, a survey sample or observed demand.
3. **Freeze before observing.** Keep the saved baseline and later real-world
   evidence separate. An approved evidence-informed scenario is linked; the
   original prediction remains unchanged.
4. **Compare like with like.** Align geography, population, dates, definitions,
   horizons and eligible denominators before comparing two numbers.
5. **Abstain when evidence is missing.** An explicit unsupported or unavailable
   result is better than an unrelated analog, an invented date or a fabricated
   metric.
6. **Real observations come before model complexity.** More parameters, agents or
   attractive charts do not establish accuracy. Improve the evaluation set and
   real-test loop before adding complexity.
7. **Advice is not evidence.** The Audit and Action plan can recommend what to do;
   they must label advice and cite the stored facts that motivated it.

## What the earlier archive contains

The earlier `experimentalcrucible` project is a separate checkout. These paths are relative to that project, not included in this repository:

| Topic | Archive document |
|---|---|
| Plain-language system behavior and formulas | `docs/how-it-works.md` |
| Full version history, theories and experiments | `docs/research-study.md` |
| Experiment-by-experiment findings | `docs/experiments.md` |
| Algorithms, psychology ideas and future methods | `docs/roadmap/science-and-methods.md` |
| Product and technical roadmap | `ROADMAP.md` |
| Product requirements and design principles | `cruciblefish_final_solution_requirements_design_system.md` |
| Technical/API/configuration reference | `docs/reference.md` |
| Known limits and removed features | `docs/limitations.md` |
| First real-world test checklist | `docs/first-real-test.md` |
| Historical case coding and backtest rules | `backtest/README.md` and `backtest/CODING.md` |

The current repository's implementation-specific documentation is the authority
for V6 behavior. The external archive is historical context and a research record;
its older numbers, screens, routes and feature claims must not be assumed to be
active in this project.

## Methods that are active in V6

The V6 implementation currently uses:

- Seeded finite-state and adaptive journey simulation
- Profile-level stochastic transitions with explicit weights and denominators
- Seeded repeats and Monte Carlo variation checks
- Hand-set log-odds effects and sigmoid transition probabilities in the rules engine
- Ridge logistic regression for the historical idea check
- Bootstrap refitting and PCA for historical sensitivity and display
- Deterministic weighted matching for direct, adjacent and structural analogs
- Source-linked evidence, explicit approvals and frozen linked scenarios
- Harness language orchestration with fact IDs and answer checks

The following are **research directions or archive material**, not silently active
V6 features: neural-network buyer prediction, reinforcement learning, learned
embeddings for analog selection, automatic self-training, Bass diffusion fitting,
survival calibration, Bayesian pooling of founder outcomes, bandits and brain-model
signals. See [Methods](methods.md) and [PLAN.md](../PLAN.md) for the current
implementation boundary and roadmap.

## Why the archive matters

The project changed direction because earlier versions showed that a more vivid
simulation can be less trustworthy. V6 therefore keeps the useful quant-style
discipline—explicit assumptions, reproducible baselines, sensitivity checks,
frozen comparisons and backtests—while keeping the claims narrow:

> Simulate to decide what to investigate. Use the market to decide what to believe.
