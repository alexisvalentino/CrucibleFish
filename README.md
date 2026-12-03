# CrucibleFish

CrucibleFish is a local research workbench for testing startup decisions with customer simulations. It lets a founder examine a defined offer, target group, current features, and possible change; inspect a day-by-day synthetic customer scenario; and choose a concrete test to run with real people.

The platform is a research project, not a validated market forecaster. A decisive recommendation can tell a founder what to test, keep, change, or hold. It cannot turn synthetic choices into proof that real customers will buy.

## Run it locally

**Requirements:** Node.js 20 or newer. You do not need an API key to try the examples or start a free simple run.

```bash
git clone https://github.com/alexisvalentino/CrucibleFish.git
cd CrucibleFish
npm run dev
```

If this is a fresh checkout, run `npm install` before starting the app. The development command builds the local React chart bundle before it starts the server; no chart files are loaded from a third-party CDN.

Open the URL printed in the terminal. By default it is **http://localhost:4740**. If that port is busy, the app chooses another nearby port and prints its address. Stop it with **Ctrl+C**.

The app opens with two worked examples, PawsMatch and Tallyline. Choose one under **Saved runs**, or select **New idea** to try your own.

## What you can do

1. **Try an idea** — enter its name, who might use it first, and what it does. Add how they solve the problem today so the report can compare your idea with their current option. A website or notes are optional.
2. **Add what you know** — optionally list what you offer now and what you might change. You can also add numbers you collected yourself.
3. **Choose a run** — the simple run is free and uses basic rules. The AI-assisted run needs a key from an AI service and may cost money. The screen shows an estimate and a limit before it starts.
4. **Explore customers** — follow the 30-day journey, see who is using or paying for the idea, and open a customer to see what happened.
5. **Check public information** — look for related app listings, public discussions, and article activity, or load a saved example. Open the original source when a link is available.
6. **See what happened** — review patterns from the run and open the updates behind them. Ask the run guide to explain a day, group, or customer.
7. **Try a change** — continue from a day with one change, repeat the simple run, and compare the results.
8. **Read or save a report** — start with a clear direction such as **WAIT BEFORE PIVOT**, then see what to keep testing, check first, prototype, or avoid cutting yet. Each recommendation includes what to do with real customers and what result to look for. The same summary can be printed as a PDF.

The free and AI-assisted runs use general example customers; research and public information do not change their starting groups. The current-workaround answer guides the suggested real-customer check, but does not change customer choices in the free run. In an AI-assisted run, it is sent to your chosen AI service to help it consider what customers use today. A third option can use an anonymous summary of your own customer data to set the starting status and activity mix. Every customer shown in the simulation is still a fictional profile, and what happens next is simulated. The report's direction is a firm recommendation for the next test, not a verdict that the business will succeed or fail. These results are not customer research, a sales forecast, verified market sizing, or evidence of investor interest. Use them to plan real tests.

### Public information

The source panel can check app listings, public discussions, and Wikimedia article page views. It may find no close match for a product or audience; an empty result is better than treating an unrelated result as evidence. Wider web search is optional and must be turned on. When `FIRECRAWL_API_KEY` is set on the server, Firecrawl searches the web and reads up to five linked pages; otherwise a supported OpenAI connection in Settings can provide the wider search. Either provider may cost money. After a live search, choose **Include sources in report** to save up to 20 dated citations with a finished run. They appear in the report and PDF as background only; they do not change the computer-made customers or the recommendation, and they are not customer feedback. Example sources cannot be saved as real citations.

After a completed saved run, a separate **AI check** can review whether the recommendation matches the saved inputs and aggregate simulation results. It uses the OpenAI Decisions API and is optional; set `OPENAI_DECISIONS_API_KEY` or reuse `OPENAI_API_KEY` on the server. It checks recommendation fit, input coverage, next-step clarity, and possible real-world overclaims. It is not calibrated against real outcomes, does not validate demand, and never replaces or edits the simulator's verdict. It sends the startup brief and aggregate run summary, not raw customer rows or individual agent records.

### Run size and reports

The current form starts a free run with 100 computer-made customer profiles over 30 days, using simple rules and no AI requests. The AI-assisted form uses the same default scenario and shows an estimate and a limit of no more than 100 AI requests before it starts; your provider sets the price. The customer-data option also starts 100 fictional profiles over 30 days, using simple rules and no AI requests. These figures describe the scenario size; using more profiles or days does not make the results more accurate.

The report is built from the saved run. **Save as PDF** opens the browser’s print flow with a short decision summary and next steps; the full customer-group and day-by-day tables remain in the report page.

### Use your own customer data

Choose **Use existing customer data** and download the example JSON file. Use one row per customer with a required `status` (`unaware`, `heard`, `trying`, `using`, `paying`, `stopped`, or `left`). Broad `ageBand`, `region`, and `activeDaysLast30` are optional. The file accepts 10–10,000 rows and must be smaller than 1 MB; groups smaller than five people are combined as **Other**.

If you know which current features each person used, add `featuresUsed` as a list of exact feature names. Leave it out when unknown; `[]` means the person used none of those features. The report shows counts only when at least five records are in both groups. This is observed use, not satisfaction or proof that a feature caused an outcome.

The browser reduces rows to grouped counts before the run starts. Names, IDs, contact details, messages, and extra fields are rejected. Only grouped counts and simulated profiles are saved with the run on this computer; the original rows are not kept or sent to an AI provider. Customer status and recent activity shape the starting profiles; age and region label groups only. Feature-use counts appear separately and do not change simulated behavior. The simulator does not replay actual people or learn local buying habits from demographics.

## Using an AI service (optional)

Open **AI settings** in the new idea form only if you choose the AI-assisted run. Add a key from your AI service; the free simple run does not need one. The key is sent to the local app and used to contact that service. It is not saved in run files. The app shows an estimated number of requests and a maximum of 100; the service may charge for them.

Leave the model name and custom service URL alone unless your AI service asks you to change them. Actual cost and response time depend on the service and model.

## Contribute and license

CrucibleFish source code is available under the [MIT License](LICENSE). You may use, fork, edit, and redistribute it, including for commercial use, as long as you keep the copyright and license notice. You do not have to publish your modifications or send them upstream. Contributions are welcome: report a problem, suggest a research improvement, or contribute code, tests, documentation, or usability fixes. Open an issue for a larger change, or send a focused pull request explaining what you changed and how you checked it.

The bundled Montserrat font files are separately licensed under the SIL Open Font License 1.1; see [app/public/fonts/OFL.txt](app/public/fonts/OFL.txt). The project's MIT license does not replace the font license.

## Why this is a research project

I run a network of builders, and we catch ourselves reaching for AI too often. A polished answer can sound like evidence when it is only a plausible story. CrucibleFish is meant to help founders pressure-test one decision before they spend time and money: what to keep, fix, trim, test, or stop building.

The research question is narrow: **when does a customer simulation help a founder make a better next decision for a defined product, audience, offer, and time window?** The goal is not to claim that software can predict people in general. The product must show its assumptions, sources, sample sizes, and uncertainty, then compare its saved predictions with outcomes that happen later.

### What the current product does

- **Rule-based practice run:** 100 fictional customer profiles over 30 days. The rules produce a traceable scenario, not a measured estimate of market demand.
- **AI-assisted run:** the chosen AI service helps select actions for fictional profiles. It may cost money and does not become more accurate simply because it uses an LLM.
- **Customer-data run:** a bounded JSON import is reduced to grouped counts and used to initialize 100 fictional profiles. Current status and activity shape the starting mix; broad age and region label groups; feature-use counts appear as observed data. The app does not replay named individuals, infer buying behavior from demographics, or send the source rows to an AI provider.
- **Public information:** source-linked app, discussion, and article activity can add dated context. A post or listing is not an interview or proof of demand.
- **Signals and repeat runs:** the signal module uses robust trend, spike, and change-point detection on supported time series. The simulator can repeat a scenario with different random seeds and report a median and a range. These ranges describe variation among those simulation runs, not a confidence interval for actual customers.
- **Founder-facing report:** the report is designed to lead with a clear next action and feature-by-feature advice, then show the evidence and limits behind it. A firm action recommendation is different from a confident prediction.

### How it differs from related methods

Multi-agent simulation, Monte Carlo sampling, and statistical forecasting are different methods that can be combined. They are not interchangeable, and a large agent count does not validate a model.

The public [MiroFish project](https://github.com/666ghj/MiroFish) describes a general multi-agent workflow with graph construction, persona generation, social simulation, reporting, and agent interaction. That is useful inspiration for building an inspectable world. Its public project description is not evidence that its predictions are accurate, and CrucibleFish does not assume that MiroFish is a Monte Carlo engine.

CrucibleFish's proposed distinction is a **narrow founder workflow**: compare the current offer with one change, optionally start from the user's privacy-limited customer summaries, trace simulated events, and turn the result into a real customer test. This describes product scope, not a proven accuracy advantage over MiroFish or any other tool.

### Current methods and research gates

| Method or claim | Current status |
|---|---|
| Agent-based customer scenario | Implemented with rule and optional AI policies; the simulated people and their later choices are fictional. |
| Customer-data grounding | Implemented for a bounded JSON schema that produces grouped starting counts. It is not individual digital twins, raw CRM replay, or validated lookalike expansion. |
| Monte Carlo-style repeat sampling | Implemented as a small ensemble of 2–12 seeded runs (5 by default). Its P10/P50/P90 summaries describe simulation variation; with few runs, tail estimates are rough and are not real-world forecast confidence. |
| Public trend detection | Implemented for supported dated source series using robust slope, spike, and change-point checks. Coverage and sparse data must remain visible. |
| Fear & Greed index | Not implemented or validated. It needs a published formula, source coverage, missing-data rules, bias checks, and tests against actual outcomes before it can influence a recommendation. |
| Linear-regression adoption forecast | Not implemented. A fitted line is not causal evidence and must be compared with simple baselines on later, held-out observations before it is called predictive. |
| 1,000–5,000 simulated agents | Not a current target or a promise. The current server limit is 400; performance, cost, and validity must be measured before considering more. |
| Continuous scraping, raw support-ticket RAG, and automated PII removal | Not current capabilities. Source rights, data minimization, retention, injection handling, and safe failure need design and review first. |

### Evidence that informs the research

The discussion supplied with this project repeats Stanford HAI's earlier **85%** summary. The latest [version 4 of the Stanford-authored paper](https://arxiv.org/abs/2411.10109) reports **72.8%** accuracy for simulations combining interviews and surveys on General Social Survey items, compared with **79.5%** participant test-retest agreement. The authors also report no accuracy improvement for incentivized economic choices. The study uses rich self-reports and evaluates survey, personality, and experiment responses; it does **not** validate startup adoption, purchases, retention, or willingness to pay. The [Stanford HAI brief](https://hai.stanford.edu/policy/simulating-human-behavior-with-ai-agents) explains the study's original result and its privacy and over-reliance concerns.

The practical lesson is limited but important: richer data can help a simulation represent people better than demographic prompts alone, yet representation is not the same as predicting a customer's next purchase. CrucibleFish must prove its own performance on its own defined outcomes.

### How we will test the claim

1. **Define one outcome before a run.** Specify the eligible group, offer and price, exposure, outcome, and observation window. Keep unknown outcomes separate from failures.
2. **Record evidence with permission.** Preserve source, date, cohort, offer version, and denominator. Keep actual observations separate from synthetic behavior, founder estimates, and public chatter.
3. **Save predictions before outcomes.** Compare cold-start, customer-data, and AI-assisted approaches with a simple historical-rate baseline on later cohorts that were not used to construct the model.
4. **Measure probability quality and coverage.** Report sample size, time window, Brier score or log loss, calibration, subgroup errors, drift, and when the model abstains. Do not use a large synthetic population as a substitute for a real sample.
5. **Separate prediction from cause.** A branch comparison can show what the simulator did under a changed scenario. A real claim that a price, feature, or message caused an outcome needs randomization or a defensible comparison group.
6. **Keep the simplest model that works.** Add regression, neural models, or composite sentiment scores only when they improve later-cohort prediction or decision quality over a transparent baseline.

The research stages and current gaps are tracked in [TODO.md](TODO.md), the [requirements-to-build tracker](docs/requirements-build-tracker.md), and the [customer prediction roadmap](docs/customer-prediction-roadmap.md). The reusable build prompt and acceptance criteria are in [SOLUTION_REQUIREMENTS.md](SOLUTION_REQUIREMENTS.md).

## Verify

```bash
npm test       # mocked providers, no paid calls
npm run check  # syntax check across all JavaScript modules
```

The suite uses mocked providers and does not contact the network. Live provider quality, cost, and response time have not been verified.

## Project layout

```text
app/
  lib/          Simulation engine, local storage, public-source search, and AI provider connection
  public/       Workbench, report, React chart bundle, styles, icons, and fonts
  scripts/      Chart build, tests, and syntax-check suites
  server.mjs    Local HTTP, SSE progress, run persistence, static files
data/runs/      Saved simulation runs
types/          TypeScript declarations for the shared data model
qa/             Historical browser evidence and QA reports
ROADMAP.md      Experimentation direction and phased plan
PRODUCT.md      Product truth and constraints
DESIGN.md       Design-system record
TODO.md         Ordered work to continue the research build
SOLUTION_REQUIREMENTS.md  Reusable product and research requirements
docs/requirements-build-tracker.md  Detailed acceptance checks and evidence
docs/customer-prediction-roadmap.md  Research plan for evidence, evaluation, and future prediction models
```

## Provider boundary

Simple runs stay on this computer. The AI-assisted run sends requests from the local app to the AI service you configure. Automated tests use mocked providers; live provider access, billing, and response quality still need to be checked with your own service.
