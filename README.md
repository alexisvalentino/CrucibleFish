# <img src="public/favicon.svg" width="24" height="24" alt="" /> Crucible Fish

**A desktop workbench for testing ideas with synthetic customers.** Describe a product, service or change in Harness. Review the assumptions, explore modeled customer journeys and decide what to test with real people.

## Try the demo

Use **Node.js 24 LTS** and npm. From the repository root:

```powershell
npm ci
npm start
```

A bundled demo run (**RIKONA (Demo)**) is intentionally included so anyone reviewing or testing this repository can explore a full end-to-end deep review immediately on first launch—without setting up Harness or any API keys first. It models a Metro Manila robotics-data cleaning startup launched from an existing cleaning agency (400 synthetic households across 6 Metro Manila districts, 12-seed repeatability, 100 written customer & worker stories with 6 community threads, deep audit, and a 12-section action plan). Deleting the demo removes your local copy; restarting won't restore it.

## Desktop workbench

**Overview — decision-led finding, sample guide, and side-by-side simulation views**

![Crucible Fish Overview](docs/screenshots/overview.png)

**Behavior — rules simulation alongside RIKONA's consent, completion, and repeat journey denominators**

![Crucible Fish Behavior](docs/screenshots/behavior.png)

**Customers — inspect all 400 synthetic journey profiles alongside 100 written customer and worker stories**

![Crucible Fish Customers](docs/screenshots/customers.png)

## Start your own study

Run `npm run sync:harness` in a second terminal at the repository root. This installs or replaces your user's RunCrucible skill. Open a **new Harness chat** and enter `/runcrucible start`. The desktop **New simulation** button provides the command; you type in Harness.

```mermaid
flowchart TD
  A[Adaptive intake, optional website & special requests] --> B[Save the brief and propose a study]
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

**Simulation** shows what happens under assumptions. **Idea check** ranks coded inputs against past launches. Neither measures real demand or predicts your chance of success.

For example, a free camera-equipped home-cleaning offer could attract strong curiosity while still losing half of reviewers at the indoor-privacy consent screen and scoring weak on a subsidy-heavy historical baseline. Check consent and completion denominators separately, then test those assumptions against a real 30-day pilot and signed B2B buyer specs. This is the [quant research loop](docs/quant-workbench.md): keep a baseline, change one assumption and check the result against independent evidence.

## Progress from V4 to V6

This build (**V6 Crucible Fish**) carries forward the deterministic **V4** foundation—seeded rules simulation, structured market and pricing inputs, sensitivity/lever checks, 158-launch historical idea check, and real-test planning—and extends it with adaptive per-idea customer journey studies, local geography modeling, hybrid adaptive intake (with optional public website prefill), completion gates, and a local Electron workbench driven over Harness MCP. See the [V1–V6 research archive](docs/research-archive.md) for the full version lineage and what each iteration taught us.

## Explore further

- [Workspace, commands and PDF export](docs/commands.md) · [Adaptive studies and experiments](docs/adaptive-studies.md) · [Audit and action plan](docs/plan.md)
- [Models and math](docs/methods.md) · [Historical matching](docs/evidence-matching.md) · [Validation and limitations](docs/validation-and-lineage.md)
- [Market research and replay](docs/market-and-replay.md) · [Real-world evidence](docs/realworld.md) · [Report-based scenarios](docs/report-scenarios.md)
- [V1–V6 research archive](docs/research-archive.md) · [Original development plan](PLAN.md)

**Privacy:** runs and copied conversations are local files. Keep runtime data private. Harness and optional research providers may process information outside the app. Review reports before sharing.

**Development:** `npm test` runs the regression suite. `npm run build` typechecks and builds the UI and Electron app. `npm run electron` opens the existing build.
