# <img src="public/favicon.svg" width="24" height="24" alt="" /> Crucible Fish

**A desktop workbench for testing ideas with synthetic customers.** Stress-test a product, service, or startup idea in Harness with modeled customer journeys and historical launch benchmarks before spending months building or burning budget. Surface key risks and get a concrete next test with real people.

## Try the demos

Use **Node.js 24 LTS** and npm. From the repository root:

```powershell
npm ci
npm start
```

Bundled demo runs are intentionally included so anyone reviewing or checking out this repository can inspect complete end-to-end deep reviews right away—without setting up Harness or API keys first—and still start their own idea anytime:
- **RIKONA (Demo):** Metro Manila robotics-data cleaning startup launched from an existing cleaning agency (**400** synthetic households across 6 Metro Manila districts, 12-seed repeatability, 100 written customer & worker stories with 6 community threads, deep audit, and a 12-section action plan).
- **100XVC - Expedition 2027 (100X OS) (Demo):** Population-scale Philippine learning and credentialing cohort (**25,000** synthetic problem solvers across 10 Philippine regions over a 100-day cycle, 12-seed repeatability, 100 written customer & institutional-partner stories with 6 community threads, deep audit, and a 12-section action plan).

Deleting any demo removes your local copy; restarting won't restore it.

## Desktop workbench

**Overview — decision-led finding, sample guide, and side-by-side simulation views**

![Crucible Fish Overview](docs/screenshots/overview.png)

**Behavior — rules simulation alongside RIKONA's consent, completion, and repeat journey denominators**

![Crucible Fish Behavior](docs/screenshots/behavior.png)

**Customers — inspect all 400 synthetic journey profiles alongside 100 written customer and worker stories**

![Crucible Fish Customers](docs/screenshots/customers.png)

## Start your own study (prompt it like ChatGPT)

Run `npm run sync:harness` in a second terminal at the repository root once. This installs or replaces your user's RunCrucible skill. Then open a **new Harness chat** — **you don't need to memorize slash commands**:

- **Throw in your thoughts in one go (recommended):** Just type or paste a rough brain-dump, product URL, audience, or target cohort size directly into Harness—just like prompting ChatGPT:
  - *"Hi, I run a cleaning agency in Metro Manila and want to test equipping our cleaners with head-mounted cameras to collect robotics training data for U.S. AI labs."*
  - *"Analyze https://example.com and simulate onboarding 25,000 students and professionals across the Philippines over 100 days."*
- **Or start with `/runcrucible start` (or just say `"hi"`):** Crucible Fish opens conversationally (*"What's on your mind?"*) and guides you step by step.

Either way, Crucible Fish extracts everything you already shared (plus stated facts from any public website link), never re-asks what you already answered, and follows up cleanly with the remaining hybrid questions (2–3 per turn—say `skip` or `NA` on any you want to leave out). It then confirms your brief and proposed study before running end to end. Default cohort size is **400** synthetic profiles (scaling up to **50,000** when you specify a larger target like 25,000), while written customer stories stay fixed at **100** by default. The desktop **New simulation** button provides a quick starter command; you type in Harness.

```mermaid
flowchart TD
  A[Prompt like ChatGPT: one-go brain-dump, URL, or /runcrucible start] --> B[Extract facts, ask only missing questions & propose a study]
  B --> C[Rules simulation and historical idea check]
  B --> D{Approve the study in Harness?}
  D -->|Revise| B
  D -->|Approve| E[Simulate journeys & write 100 customer stories]
  C --> F[Review findings and risks]
  E --> F
  F --> G[Save the audit and plan and address requests]
  G --> H{Ready?}
  H -->|Missing work| F
  H -->|Yes| I[Explore the run or save a PDF]
  I --> J[Try a scenario or collect real evidence]
```

## How it works (a quant desk for testing ideas)

Quantitative trading desks don't bet capital on gut feel or one magic prediction—they **backtest** against historical regimes, run **seeded Monte Carlo simulations** to stress-test assumptions, isolate which single lever moves the outcome most, and then validate against **out-of-sample live data**. Crucible Fish applies that same [quant research loop](docs/quant-workbench.md) to product and startup ideas before you build or spend:

| Layer | Badge | Model / algorithm | What it answers (and its honest limit) |
|---|---|---|---|
| **Adaptive customer journeys** | `SIMULATED` | Seeded profile-level stochastic DAG (`mulberry32` RNG, largest-remainder location allocation, 400–50,000 profiles, 12-seed repeatability) | Maps exact funnel denominators (e.g., consent, completion, repeat) and repeatability noise under explicit assumptions. Not observed demand. |
| **Daily rules engine** | `SIMULATED` | 30-day finite-state agent model (`unaware → heard → trying → using → paying → stopped/left`) with hand-set log-odds + sigmoid transitions, contact networks, tornado sensitivity & single-lever what-ifs | Shows which assumption (price, trust, switching, frequency, supply) moves adoption most. Hand-set rates scored at chance historically (AUC 0.48), so treat it as a sensitivity probe. |
| **Historical idea check** | `FITTED` | **L2-regularized ridge logistic regression** trained on **158 coded launches** + bootstrap intervals, out-of-time tests, PCA map, and weighted analog matching | Ranks structural inputs against past launches (held-out **AUC 0.67**, Brier **0.232** vs **0.250** base rate). Tuned on the same cases—a comparative ranking, never a chance of success. |
| **Written customer stories** | `WRITTEN` | 100 Harness-authored fictional profiles + community threads across 5 archetypes | Generates concrete interview questions and failure hypotheses. LLM stories drift toward ~42–49% active regardless of the idea, so read the objections, not the percentages. |

**How we decide, cite sources, and stay honest:**
- **Deterministic math, zero invented numbers:** Every plotted value, count, and denominator is computed locally by the app—Harness handles language, research, and synthesis, never making up chart data.
- **Enforced Harness citations & source receipts:** Every Audit finding, Action Plan step, and Q&A reply must cite stored fact IDs (`study.metric.*`, `sim.*`, `quant.*`); items with missing citations or ungrounded numbers are automatically dropped or rejected by the app. Web/PDF research and real-world reports require exact quotes, retrieval receipts, and explicit user approval before creating a linked scenario.
- **Separate signals, real-world test first:** Simulation, historical ML ranking, and real-world evidence are never averaged into one fake "success score." A run only clears `run_completion` once repeatability, cited risks, and a concrete real-world pilot with expand/revise/stop criteria are saved. See [Models and math](docs/methods.md) for full formulas.

## Progress from V4 to V6

This build (**V6 Crucible Fish**) carries forward the deterministic **V4** foundation—seeded rules simulation, structured market and pricing inputs, sensitivity/lever checks, 158-launch historical idea check, and real-test planning—and extends it with adaptive per-idea customer journey studies, local geography modeling, hybrid adaptive intake (with optional public website prefill), completion gates, and a local Electron workbench driven over Harness MCP. See the [V1–V6 research archive](docs/research-archive.md) for the full version lineage and what each iteration taught us.

## Explore further

- [Workspace, commands and PDF export](docs/commands.md) · [Adaptive studies and experiments](docs/adaptive-studies.md) · [Audit and action plan](docs/plan.md)
- [Models and math](docs/methods.md) · [Historical matching](docs/evidence-matching.md) · [Validation and limitations](docs/validation-and-lineage.md)
- [Market research and replay](docs/market-and-replay.md) · [Real-world evidence](docs/realworld.md) · [Report-based scenarios](docs/report-scenarios.md)
- [V1–V6 research archive](docs/research-archive.md) · [Original development plan](PLAN.md)

**Privacy:** runs and copied conversations are local files. Keep runtime data private. Harness and optional research providers may process information outside the app. Review reports before sharing.

**Development:** `npm test` runs the regression suite. `npm run build` typechecks and builds the UI and Electron app. `npm run electron` opens the existing build.
