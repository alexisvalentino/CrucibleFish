# <img src="public/favicon.svg" width="24" height="24" alt="" /> Crucible Fish

Crucible Fish is a local research platform for deciding **what to test next** about an idea.
You describe an idea in the Harness chat. The platform turns it into a reviewed study,
simulates synthetic customers, compares the idea with historical launches, and produces
a fact-linked audit and action plan.

It is a research instrument, not a success predictor. Synthetic customers are scenarios,
not interviews. Historical scores rank coded ideas; they are not probabilities of success.
Real customer evidence remains separate and requires review.

## How it works

```mermaid
flowchart TD
  A[Describe the idea in Harness] --> B[Adaptive intake]
  B --> C[Brief, market inputs, geography and special request]
  C --> D[Study proposal]
  D --> E{User approves assumptions}
  E -- revise --> D
  E -- approve --> F[400 synthetic profiles by default]
  F --> G[Seeded customer journeys]
  C --> H[Historical idea check]
  C --> I[Relevant launch comparisons]
  G --> J[Charts, customer behavior and validation]
  H --> J
  I --> J
  J --> K[Audit and action plan]
  K --> L[Complete run workspace]
  L --> M[Real-world test or reviewed evidence]
  M --> N[Separate evidence-informed scenario]
```

Every run can be different. Its study may define a country, region, city, district,
community or hyperlocal population; custom fields, segments, channels, outcomes,
research sources, time windows and a final special request. A request such as
“compare Manila and Cebu City” is reviewed and saved as a synthetic experiment without
overwriting the baseline run.

## What you get

| Result | Plain meaning | Important boundary |
|---|---|---|
| **Simulation** | How modeled profiles move through the approved journey or rules under stated assumptions | Not observed demand or causal evidence |
| **Idea check** | How coded inputs rank against the historical reference set | Not a chance of success |
| **Customer behavior** | Profiles, paths, denominators, locations, segments and outcomes | Synthetic scenarios, not real customers |
| **Audit** | What the saved run supports, what is risky or unknown, and what follows next | Findings need stored fact IDs; advice is labeled |
| **Action plan** | A concise proposed test, decision criteria and follow-up | Advice, not proof that the test happened |
| **Real-world evidence** | User-supplied observations, intent or qualitative feedback | Reviewed and labeled separately; not automatically verified |

The finished workspace appears only after the required study, audit, action plan and
special-request resolution are complete. **Harness chat** contains the mirrored
`/runcrucible start` discussion and later run conversation. **Audit** is the separate
structured review; it is not another chart or score.

## Quick start

Node.js 22+ is recommended.

```powershell
npm install
npm run build
npm run electron
```

Then start a new Harness conversation and run:

```text
/runcrucible start
```

Answer in the Harness chat. Review the proposed population, geography, journey,
metrics, sources and special request before approving the study. The desktop app is
the local platform window; it has no model keys.

Useful commands:

| Command | Purpose |
|---|---|
| `/runcrucible start` | Intake, adaptive study, simulation, audit and plan |
| `/runcrucible status` | List runs and show the selected run |
| `/runcrucible ask <question>` | Answer from stored, cited facts |
| `/runcrucible change <change>` | Create a linked what-if without changing the parent |
| `/runcrucible charts [type]` | List or show available charts |
| `/runcrucible audit` | Save the structured audit |
| `/runcrucible realworld` | Review source-linked report evidence |
| `/runcrucible market [topic]` | Research dated market evidence |
| `/runcrucible replay [case]` | Freeze and evaluate a historical benchmark |

The app runs locally on `127.0.0.1`. `node scripts\ensure-running.mjs` starts it if
needed. Use `npm run sync:harness` after changing the project Harness skill, then start
a new chat so the updated skill is loaded.

## What the platform computes

### Synthetic customer simulation

The rules engine creates seeded profiles and moves them through finite states or an
idea-specific journey. The default rules run use 12 seeds, 400 profiles per seed and
30 days. Adaptive studies also default to 400 profiles unless the reviewed plan says
otherwise. Counts always carry their eligible denominator.

The engine uses hand-set transition rates, profile traits, market inputs and peer
effects. It uses log-odds effects and a sigmoid transition probability, then samples
seeded stochastic paths. Reusing seeds makes comparisons reproducible; it does not
remove model bias.

### Historical idea check

The reference model uses coded market answers and standardized ridge logistic
regression. It is separate from the simulation and does not use simulated active share
as a predictor. Bootstrap refits, PCA maps and nearest-launch matching explain
sensitivity and relevance; they do not create causal or success probabilities.

### Quant-style testing loop

The quant analogy is about discipline, not financial prediction:

1. Make assumptions explicit.
2. Establish a reproducible baseline.
3. Stress one assumption or geography at a time.
4. Compare compatible denominators and definitions.
5. Identify the cheapest real-world test that can distinguish competing explanations.
6. Freeze the baseline before reviewing observed evidence.

Monte Carlo explores random variation. Assumption redraws explore guessed-rate
sensitivity. Historical bootstrap explores reference-set resampling. None captures all
market uncertainty, and none turns a scenario into a probability of startup success.

## Methods and documentation

| You want to understand… | Read |
|---|---|
| Actual algorithms, formulas and implementation | [Methods](docs/methods.md) |
| The quant mindset and synthetic-customer testing loop | [Quant workbench](docs/quant-workbench.md) |
| Adaptive populations, geography and journeys | [Adaptive studies](docs/adaptive-studies.md) |
| Validation results and V1–V5 lineage | [Validation and lineage](docs/validation-and-lineage.md) |
| How historical launches are matched | [Evidence matching](docs/evidence-matching.md) |
| Market research and frozen replay | [Market and replay](docs/market-and-replay.md) |
| PDFs, surveys and reviewed observations | [Real-world evidence](docs/realworld.md) |
| Report-based linked scenarios | [Report scenarios](docs/report-scenarios.md) |
| Commands and Harness workflow | [Command guide](docs/commands.md) |
| Version history, research principles and archived roadmaps | [Crucible Fish research archive](docs/research-archive.md) |
| Product limitations and roadmap | [PLAN.md](PLAN.md) |

## Honest limits

- The simulation rates and thresholds are assumptions; the rules simulation scored at
  chance on the historical launch evaluation.
- The historical idea check is a modest ranking signal, tuned on a small and selected
  reference set; it is not a calibrated success probability.
- More synthetic profiles reduce random noise, not model bias.
- Written personas are fictional illustrations, not independent respondents.
- Survey intent is not payment, adoption or retention.
- Source quotes and user approval preserve provenance; they do not prove source truth.
- Unsupported metrics are not given fabricated model predictions.
- The platform does not automatically run field experiments, retrain itself or
  recalibrate from arbitrary uploads.

> **Simulate to decide what to investigate. Use the market to decide what to believe.**

## Development

```powershell
npm run check   # TypeScript
npm test        # Regression suite
npm run build   # UI and Electron build
```

The folder remains `C:\Users\alexi\vscode\simulatecrucible`; the product name shown
to users is **Crucible Fish**.