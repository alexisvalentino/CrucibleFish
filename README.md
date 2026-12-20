# <img src="public/favicon.svg" width="24" height="24" alt="" /> Crucible Fish

**A desktop workbench for testing ideas with synthetic customers.** Describe a product, service or change in Harness. Review the assumptions, explore modeled customer journeys and decide what to test with real people.

## Try the demos

Use **Node.js 24 LTS** and npm. From the repository root:

```powershell
npm ci
npm start
```

The first launch in an empty workspace adds **Ask Jojo (Demo)** and **Ask Jojo - Deep review (Demo)**. Both use the same 400 synthetic journeys. Compare their audits and plans without connecting Harness. Deleting a demo removes your local copy; restarting won't restore it.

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

For example, a support tool could have low daily use but still help when an appliance breaks down. Check useful answers per support request, then test that definition against actual tickets. This is the [quant research loop](docs/quant-workbench.md): keep a baseline, change one assumption and check the result against independent evidence.

## Explore further

- [Workspace, commands and PDF export](docs/commands.md) · [Adaptive studies and experiments](docs/adaptive-studies.md) · [Audit and action plan](docs/plan.md)
- [Models and math](docs/methods.md) · [Historical matching](docs/evidence-matching.md) · [Validation and limitations](docs/validation-and-lineage.md)
- [Market research and replay](docs/market-and-replay.md) · [Real-world evidence](docs/realworld.md) · [Report-based scenarios](docs/report-scenarios.md)
- [V1–V6 research archive](docs/research-archive.md) · [Original development plan](PLAN.md)

**Privacy:** runs and copied conversations are local files. Keep runtime data private. Harness and optional research providers may process information outside the app. Review reports before sharing.

**Development:** `npm test` runs the regression suite. `npm run build` typechecks and builds the UI and Electron app. `npm run electron` opens the existing build.
