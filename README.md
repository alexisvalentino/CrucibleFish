# <img src="public/favicon.svg" width="24" height="24" alt="" /> SimulateCrucible

A local research workbench for probing **how simulated buyers behave under constraints**, before or alongside real customer research. Describe an idea in the Harness chat, test assumptions, compare relevant launches, and explore linked scenarios in the desktop window.

This is the **V5 workbench direction**, building on the earlier CrucibleFish work documented in `C:\Users\alexi\vscode\experimentalcrucible`. It is not a newly validated fifth-generation predictor. Its purpose is to make assumptions, evidence, experiments and limitations inspectable—not to promise startup success.

The desktop app has no model keys. The Harness agent handles intake, interpretation, written customers and explanations. The app computes simulation/model outputs and checks submitted evidence. Uploaded or researched observations originate from their cited sources, not from the simulator.

## Read this first

**Two primary results, always separate:** **Simulation** describes modeled buyer
behavior; **Idea check** ranks historical input profiles. Optional founder guidance
lives in the **Plan** tab, not as a third score in Overview. Confirmed real-world
observations appear separately.
Fictional customers remain exploratory stories, not another validation verdict.

To precommit a real test, ask "Plan a support-resolution test". The Harness reviews
definitions and thresholds before saving an `experiment_plan`; approved observed
counts use `experiment_observe`, with `experiment_summary` for later retrieval.
Unsupported behavioral metrics have no fabricated model prediction. These tools
do not automatically run a field experiment or recalibrate the engine.

| You want to understand… | Start here |
|---|---|
| How to run it and talk naturally | [Quick start](#1-install-and-open-the-window), [command guide](docs/commands.md) |
| Which techniques produce the results | [Methods: simulation, machine learning and uncertainty](docs/methods.md) |
| Why synthetic buyers can be useful | [The quant mindset and synthetic-customer testing loop](docs/quant-workbench.md) |
| What has actually been validated | [Validation and V1–V5 lineage](docs/validation-and-lineage.md) |
| How previous launches are matched | [Evidence-aware matching](docs/evidence-matching.md) |
| How PDFs/surveys enter the workbench | [Real-world evidence](docs/realworld.md) |
| How a report becomes a second simulation without repeated intake | [Evidence-informed report scenarios](docs/report-scenarios.md) |
| How market research and historical testing work | [Market evidence and frozen replay](docs/market-and-replay.md) |
| What should improve next | [Refinement roadmap](PLAN.md) |
| How adaptive customer studies work | [Adaptive studies and the Ask Jojo run](docs/adaptive-studies.md) |

### The workflow, in one picture

```mermaid
flowchart TD
    A[Idea + explicit assumptions in Harness] --> B[Confirmed structured inputs]
    B --> C[Seeded buyer simulation]
    B --> D[Historical input-profile model]
    B --> E[Relevant launch comparisons]
    A --> F[Fictional written customer scenarios]
    C --> G[Charts + audit + questions]
    D --> G
    E --> G
    F --> G
    H[Dated market sources / uploaded reports] --> I[Extract + cite + review]
    I --> J[User approves evidence and input mapping]
    J --> K[Linked scenario; original unchanged]
    K --> C
```

The simulation can run without real-world observations. That makes it a useful
**assumption probe**, not independent evidence that its assumptions are correct.

### A quant mindset for customer decisions

Think of a quantitative research desk: signals, competing explanations, scenario
tests and risk limits help decide what deserves a real commitment. The useful
analogy is **the discipline of testing assumptions**, not a claim that customer
behavior is as measurable as traded prices or that we have discovered predictive
alpha. This workbench does not implement financial sentiment or fear-and-greed
indicators.

**Simulated buyers:** we model how fictional customers move through trial, usage,
payment and leaving under explicit constraints, rather than relying only on a
static spreadsheet. **Testing loops:** we change assumptions, compare scenarios,
identify blind spots and narrow the hypotheses worth testing with real people.

Synthetic customers are useful as **hypothesis generators, scenario fixtures and
model stress tests**. They can surface a possible objection or reveal that a
recommendation depends heavily on a guessed rate. They cannot establish how many
real people share that objection. Generating 1,000 profiles is not interviewing
1,000 customers, and reducing simulation noise does not reduce model bias.

> Simulate to decide what to investigate. Use the market to decide what to believe.

Read the [quant-style explainer](docs/quant-workbench.md) for a worked example,
BUILD/testing loop, synthetic-data distinctions and honest limits.

### Techniques at a glance

| Technique | Role | What it does **not** establish |
|---|---|---|
| Agent-based stochastic state simulation | Fictional profiles move daily through awareness, trial, usage, payment, stopping, leaving and win-back, with peer effects | Real adoption/retention or causal business effects |
| Seeded ensembles and Monte Carlo | Explore random variation; a separate redraw probes uncertainty in hand-set transition rates | A validated confidence interval for future customers |
| Ridge logistic regression | A small supervised classifier ranks coded ideas against 158 historical launches | The probability that a specific startup succeeds |
| Bootstrap refitting | Shows sensitivity to resampling the historical dataset | Uncertainty from selection bias, hindsight or missing features |
| Weighted distance + conservative lexical/category matching | Explains direct, adjacent and structural analogs | Embedding-based semantic understanding or causal transfer |
| PCA | Projects coded launches onto a two-dimensional map | An additional predictor or a causal explanation |
| Language-model writing in the Harness | Intake, scenario narratives, document interpretation and explanations | A panel of real buyers or independently measured demand |
| Source-linked evidence and frozen replay | Preserve reviewed observations and prevent benchmark predictions being rewritten after outcomes | Automatic truth verification or demonstrated prospective accuracy |

There is **no neural-network buyer predictor, reinforcement learning, embeddings
retriever or automatic self-training loop** in the current workbench. See the
[methods guide](docs/methods.md) for actual parameters, formulas, code references
and functionality that exists as a helper but is not integrated end to end.

### How to read a result

“Day-30 active” means **using or paying at that calendar checkpoint** under the
stored model. It is not automatically cohort retention, DAU/MAU stickiness,
customer lifetime, or startup survival. A support bot may solve an occasional
problem successfully without daily use. Choose the real decision metric first.

The three main computed/written signals remain separate below. Market evidence
and observed outcomes are additional source-linked records, not extra votes for
the same verdict. Source availability and user approval do not prove source truth.

### Which range am I looking at?

| Range | Question it probes | Current default |
|---|---|---|
| Main seeded ensemble | How much do random simulated paths differ? | 12 repeats of 400 profiles over 30 days |
| Additional Monte Carlo | How does a smaller model behave across many seed draws? | 40 draws; each uses 3 repeats and at most 100 profiles |
| Assumption redraw | What if the hand-set transition rates are wrong within a chosen margin? | 24 redraws within ±0.4 log-odds |
| Historical bootstrap | How sensitive is the fitted score to resampling the reference cases? | 200 attempted refits; 5th–95th percentile interval |

These are different experiments. None alone captures every uncertainty in the
market, and none turns the result into a probability of startup success.

The primary signal badges are:

| Badge | Source | How far to trust it |
|---|---|---|
| SIMULATED | Rules simulation with hand-set rates | Scored at chance (AUC 0.48) on 158 past launches. Shows what the model does, not what customers will do. |
| FITTED | Idea check fitted on 158 past launches | Held-out AUC 0.67 (90% interval 0.60 to 0.74). Tuned on the same cases, so optimistic. Ranks ideas; it is not a chance of success. |
| WRITTEN | 100 customers written by the language model | Tends to land near the same share whatever the idea. Read the stories, not the percentages. |

Ask Jojo’s earlier written customer stories use templated fictional profiles.
The updated support study is shown separately in Customer behavior. Some reference-outcome charts use a MEASURED badge for
recorded historical outcomes; that does not mean your idea has been measured.
Historical AUC figures summarize ranking, **not percent accuracy**. The fitted
model was selected using the same cases, and category performance varies sharply.

### Design principles inherited from earlier versions

1. **Renaming an idea must not change its random result.** Use fixed seeds, not marketing language, for simulation comparisons.
2. **Compare like with like.** Align dates, populations, denominators, definitions and product mechanisms.
3. **Freeze before observing.** Keep baseline predictions and outcomes separate.
4. **Do not count intention as behavior.** Survey enthusiasm is not payment or retention.
5. **Abstain when evidence is missing.** An unrelated analog or invented date is worse than an explicit gap.
6. **Validate changes on held-apart outcomes.** More parameters and prettier charts are not accuracy improvements.

These principles are informed by the earlier project's
`docs/experiments.md`, `docs/how-it-works.md`, `docs/first-real-test.md`, and
`backtest/CODING.md`. The [lineage guide](docs/validation-and-lineage.md) provides
precise local references and separates inherited findings from V5 additions.

## 1. Install and open the window

You need Node.js 22 or newer. Open a terminal in this folder (`C:\Users\alexi\vscode\simulatecrucible`).

```
npm install
npm run build
npm run seed
npm run electron
```

| Command | What it does | When |
|---|---|---|
| `npm install` | Installs packages | Once, and after `package.json` changes |
| `npm run build` | Typechecks, then builds the window and the main process | Once, and after any code change |
| `npm run seed` | Updates the existing **Ask Jojo** run with its customer-support study and preserves prior revisions. |
| `npm run sync:harness` | Installs the project’s updated RunCrucible skill for the current user. |
| `npm run electron` | Opens the window and starts the local server | Every time you want to use the app |

Leave the window open. The agent can only reach the app while it is running. Close the window to stop it.

Data lives in `data\` inside this folder: runs in `data\runs`, the access token in `data\secrets\token.txt`, and the current port and token in `data\connection.json`.

If the window does not open, run `npm run build` first. `npm run electron` tells you if the build is missing.

## 2. Talk to it from the Harness chat

Start a **new chat** after installing the skill. Skills are read when a chat starts, so an already-open chat will not see `/runcrucible`.

The skill is at `C:\Users\alexi\.agents\skills\runcrucible\SKILL.md`. In the new chat, type:

```
/runcrucible start
```

You do not need to run `npm` first. The skill runs `node scripts\ensure-running.mjs`, which opens the window if it is closed (and installs and builds on the very first run). If the Harness does not treat the slash as a command, type "use the runcrucible skill and start a new run".

| Command | What it does |
|---|---|
| `/runcrucible start` | Extracts known facts, asks targeted questions, and prepares a customer study for review |
| `/runcrucible status` | Lists runs and says which is on screen |
| `/runcrucible ask <question>` | Answers from the stored facts and logs it in the window's Questions and audit tab |
| `/runcrucible change <what>` | Copies the run with the inputs you changed, so you can compare |
| `/runcrucible audit` | Writes and saves the audit |
| `/runcrucible charts [type]` | Puts a chart on the Charts tab |
| `/runcrucible realworld` | Requests PDF/Markdown here, reviews extraction, saves approved evidence, and proposes a cited linked rerun for approval |
| `/runcrucible market [topic]` | Researches source-linked market evidence, reviews it, and proposes approved scenario changes |
| `/runcrucible replay [case]` | Freezes a dated historical benchmark before recording outcomes; `replay report` shows evaluation |
| `/runcrucible help` or `/runcrucible /help` | Lists all commands without starting the app or a run; bare `/runcrucible`, `--help`, and `-h` also show help |

See the [complete command guide](docs/commands.md) for examples, setup, help aliases, and the report-to-rerun workflow. Commands are interpreted by the installed Harness skill, not a terminal executable. If slash routing is unavailable, type `use the runcrucible skill and show help`. A new chat may be needed to reload updated skill instructions.

See [market research and historical replay](docs/market-and-replay.md) for evidence approval, frozen benchmarks, temporal exclusions and accuracy limits. These workflows do not require observed customer data to explore modeled scenarios, but do not establish predictive accuracy by themselves.

**The questions** adapt to the idea. Describe the offer, audience and location in your own words. Harness extracts known facts and asks about missing inputs that affect the model, such as pricing, buying process or supply. Review the proposed population, journey and assumptions before approving the study.

**Unknown answers:** you can say `NA`, `skip` or `not sure`. The agent records the gap and discloses defaults. The older rules model uses consumer and weekly when buyer and frequency are unknown.

**Where the conversation shows:** while the questions are being asked, the window shows an "Intake in progress" entry in the sidebar. When the run is created, that conversation moves into the run, under **Questions and audit**, below the audit and the answered questions. It is a copy: you still type in the Harness chat, because the app has no model keys. If the agent skips a post, the copy has a gap and the Harness chat is still correct. Runs made before this change have no conversation.

Copying continues after completion for plain-language questions, answers, change approvals, report reviews, and rerun outcomes. Messages without an explicit run target continue the current session's stored run. A new Harness chat starts a separate mirror session through the agent's `--new` flag; the app cannot detect that button itself or intercept the Harness transcript. Switching runs within a chat does not delete earlier history. Conversation storage no longer silently drops older messages after 1,500 entries. Existing gaps cannot be recovered automatically.

**After you approve the study:** the app computes a journey for every synthetic profile, saves the results and reports the counts. Harness completes the audit and explains the results. Separate written customer stories remain available on request.

**Geography and currency:** specify a community, district, city, country, region or global scope. Harness asks for a currency when prices need one. Source-informed research requires available browsing tools and citations.

1. `/runcrucible start`. Answer the question cards. Say "not sure" for anything you do not know; it is left at a default and listed.
2. The agent runs the simulation (about 4 seconds). The Overview tab shows the result.
3. Review the adaptive population and journey assumptions. After approval, the Customers and Customer behavior tabs show the synthetic profiles and calculated paths.
4. Ask questions with `/runcrucible ask ...`, try changes with `/runcrucible change ...`, and finish with `/runcrucible audit`.
5. When you have a report, use `/runcrucible realworld` or say “Use this questionnaire for a second simulation.” Upload in the Harness, review extraction coverage/context, then approve source-linked input/population mappings. The saved intake is reused; the linked scenario becomes selected across all five tabs, and the original remains unchanged. See [report scenarios](docs/report-scenarios.md) and [real-world evidence](docs/realworld.md) for PDF-reading limits and compatible comparisons.

### Calling the tools yourself

The agent reaches the app through `scripts\sc.mjs`. You can use it too:

```
node scripts\sc.mjs tools                    list currently available tools
node scripts\sc.mjs list_runs                list runs
node scripts\sc.mjs create_run args.json     call a tool with arguments from a JSON file
```

## 3. Connection details

The server listens on `127.0.0.1` only (port 47321; set `SIMULATECRUCIBLE_PORT` to change it).

- MCP endpoint: `http://127.0.0.1:47321/mcp` (streamable HTTP, stateless)
- Auth: `Authorization: Bearer <token>` on every request. The token is created on first start.
- Requests carrying a browser `Origin` other than `file://`, `localhost` or `127.0.0.1` get 403.

The Harness bundle that would let the agent call the tools directly, without the command line, is **not built**. I could not find its manifest format on this machine. The chat works without it through `sc.mjs`.

## Tools

`how_to_use` (read first), `say` (posts to the Conversation view), `list_runs`, `create_run`, `rerun_with`, `persona_plan`, `add_personas`, `set_audit`, `list_charts`, `show_chart`, `ask_run`, `answer_run`, `open_run`, `validation_summary`.

Evidence: `realworld_prepare`, `realworld_confirm`, `realworld_summary`;
market research: `market_prepare`, `market_confirm`, `market_summary`,
`market_rerun`; benchmark: `replay_freeze`, `replay_reveal`, `replay_report`.
Report scenarios: `evidence_scenario_prepare`, `evidence_scenario_run`;
precommitted tests: `experiment_plan`, `experiment_observe`, `experiment_summary`.
Use `node scripts\sc.mjs tools` for the live catalog. Chat commands and backend
tools are distinct interfaces; the Harness skill orchestrates the latter.

## What the app enforces

- **Charts take no data.** `show_chart` takes a chart type and a few options. Every plotted value is read from the stored run.
- **Answers are checked, not proved.** `answer_run` checks citation IDs and non-exempt numeric strings against cited facts; it does not validate meaning, units or source truth. Small whole integers and customer identifiers have exemptions. Advice must be labeled. Outside-world claims need separate sourced research rather than being invented from a run.
- **Audit items need a source.** `set_audit` drops findings and next steps whose source is not a real fact id.
- **Every run has a Run summary.** The summary is derived from the saved run, explains the simulation, action, idea check, written-customer behavior and limits, and supports browser print/save-to-PDF. It is a separate report surface and is never appended to Questions and audit.
- **Written customers are validated.** The archetype split is fixed (15, 35, 20, 20, 10). A free product cannot have a customer convert to paid. A customer active on day 30 cannot be marked churned.
- **Local only.** The window gets the port and token through the preload script, not the URL. The page is sandboxed, has no Node access, and can only connect to `127.0.0.1`.

## Troubleshooting

| Problem | Cause and fix |
|---|---|
| `Cannot reach http://127.0.0.1:47321/mcp` from `sc.mjs` | The app is not running. Run `npm run electron`. |
| `No ...\connection.json` | The app has never started from this folder. Run `npm run electron`. |
| Window opens but is blank or shows "Not connected" | Close it and run `npm run electron` again. If it persists, run `npm run build`. |
| Port 47321 already in use | Another copy is running. Close it, or set `SIMULATECRUCIBLE_PORT` to a free port. |
| `/runcrucible` not found | Start a new chat. Check the file exists at `C:\Users\alexi\.agents\skills\runcrucible\SKILL.md`. |
| Crash with `reading 'isPackaged'` | `ELECTRON_RUN_AS_NODE` is set in your shell. `npm run electron` clears it for you; only starting `electron .` by hand hits this. |

## Layout

```
 electron/   main, preload, standalone server, run update
scripts/    build-main.mjs, launch.mjs (opens the window), sc.mjs (command-line bridge)
src/engine  V4 rules simulation (ported with its tests)
src/quant   idea check, nearest launches, Monte Carlo, validation
src/core    run store and service, personas, facts and answer checker
src/charts  27 chart builders and their schema
src/server  HTTP server, MCP tools, screen state
src/ui      React window
data/reference/cases.json   the 158 past launches
```

## Tests

```
npm test        run the regression suite (counts change as tests are added)
npm run check   typecheck only
```

`npm run mcp` starts the server without a window, for a machine with no display.

## Screenshots

[Overview](docs/screenshots/overview.png), [Customers](docs/screenshots/customers.png), [Validation](docs/screenshots/validation.png), [Charts](docs/screenshots/charts.png). The Customers and Charts shots predate the last chart-margin fix.
