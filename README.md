# CrucibleFish

CrucibleFish is a research workbench for founders. You describe a startup idea, and it simulates how a group of fictional customers might move from never hearing about it to paying for it (or leaving) over 30 days. It then recommends one next action and a concrete real-world test to run.

It is a hypothesis and experiment tool, not a forecast. Simulated customers follow model rules under stated assumptions. A result does not show real purchase intent, willingness to pay or market size. The app is built to make you save a prediction *before* you test it, then log what really happened so you can see how well the model calls things over time.

![HomeSwarm example run](docs/workbench.png)

*Example run: **HomeSwarm**, home-service robots dispatched by self-driving vans in San Francisco, on a $300/month subscription. See [Example run](#example-run-homeswarm).*

---

## Contents

1. [What it does](#what-it-does)
2. [Quick start](#quick-start)
3. [How to use it](#how-to-use-it)
4. [How it works](#how-it-works)
5. [Privacy and safety](#privacy-and-safety)
6. [Solution requirements and status](#solution-requirements-and-status)
7. [Project structure](#project-structure)
8. [Configuration](#configuration)
9. [Testing](#testing)
10. [Deploying to Vercel](#deploying-to-vercel)
11. [Known limitations](#known-limitations)

---

## What it does

| Area | What you get |
| --- | --- |
| **Idea brief** | Idea name, target first users, core offer, current workaround, plus an optional launch region (empty means Global) and proposed change. |
| **Three run modes** | **Baseline** (fixed rules, local, zero AI calls), **AI-Assisted** (a model reviews segment assumptions, at most 100 calls, and the baseline is shown next to the result) and **Customer Data** (your own JSON, reduced to group counts in the browser). |
| **Ensemble simulation** | 10 to 400 profiles × 30 days × 2 to 12 seeds. The result is a P10 / P50 / P90 range, not a single line. |
| **Recommendation** | One of `PROTOTYPE`, `TEST FIRST`, `TRIM`, `WAIT BEFORE PIVOT` or `HOLD`, with the reason. |
| **Causal drivers** | 5, 10 or 15 drivers (Overview, Insight, Precision). Each driver's contribution is shown as bars or as a graph, and has a sensitivity slider that re-runs the simulation locally. |
| **Day-N branching** | Fork the run from any day with a market shock or a change, and compare the branch against the baseline. |
| **Market inputs** | Who pays, price per month, what users pay today (optional), how often the problem comes up, and trust risk. These are the only brief inputs that change the simulation. |
| **Price check** | Re-runs the setup at 7 monthly prices plus your own and shows paying customers and simulated revenue for each, with one click to use a price. Local, no AI calls. |
| **Market Ontology** | Competitors, switching costs, trigger events and trust concerns found in the brief and citations. Shown for context only. |
| **Public citations** | Up to 8 dated web sources per search, collected through Firecrawl. The server allows up to 20. |
| **Market evidence** | Quoted facts from three targeted web searches: what people pay, what they complain about and recent demand. Each fact can suggest a change to one of your inputs, which you accept or ignore. |
| **Decisions audit** | A second model checks the report on four points without changing the recommendation. |
| **Calibration ledger** | Log a real outcome against a saved prediction to get Brier score, log loss, band coverage, drift and abstention rate. |
| **Plain-language plan** | For every run: what the result means, why it could work, what holds it back and what to do about each blocker, and one 14-day test with 40 people with go, fix-and-retest and stop counts. Shown in the Run Guide tab and at the top of the report. |
| **Report** | A printable founder report with the plan first, then more tests, the chart, drivers, evidence, limitations, citations and audit. Export to PDF from the browser. |

---

## Quick start

**Requirements:** Node.js 20.19 or later (Vite 8 requires it) and npm.

```bash
npm install
npm run dev
```

Open http://localhost:4740.

Baseline and Customer Data modes work with no keys and no network. To turn on AI-Assisted mode, public citations and the decisions audit, add keys:

```bash
cp .env.example .env.local   # or .env
```

```ini
OPENAI_API_KEY=sk-...
FIRECRAWL_API_KEY=fc-...
# Optional, recommended for any public deployment:
CRUCIBLE_API_TOKEN=
```

Restart `npm run dev` after editing the file. The status endpoint (`/api/status`) reports which features are enabled, and the matching buttons stay disabled until their key is present.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts Vite on port 4740 and serves the `/api/*` endpoints from the same code Vercel deploys. |
| `npm test` | Runs the engine and server tests. Providers are mocked, so no network or paid calls are made. |
| `npm run check` | TypeScript type check. |
| `npm run e2e` | Clicks through every flow in a real browser against the running dev server. Set `E2E_LIVE=0` to skip the seven steps that call OpenAI and Firecrawl. |
| `npm run build` | Type check and production build into `dist/`. |
| `npm run preview` | Serves the production build. The API is not available in preview; use `npm run dev` or Vercel. |

---

## How to use it

```mermaid
flowchart LR
    A[Write the idea brief] --> B{Choose run mode}
    B -->|Baseline| C[Run Simulation]
    B -->|Customer Data| D[Upload customer JSON] --> C
    B -->|AI-Assisted| E[Fetch AI review & run]
    C --> F[Read the action and P10-P90 range]
    E --> F
    F --> G[Explore drivers, branches, cohorts]
    G --> H[Publish: save the prediction]
    H --> I[Run the suggested real-world test]
    I --> J[Log real outcome]
    J --> K[Calibration ledger updates]
    H --> L[Export PDF report]
```

### 1. Write the brief

Fill in the **Idea & Data** tab on the right:

- **Idea name**
- **Target first users**: who you will reach first.
- **Core offer**: what it does.
- **Current workaround**: how those users solve the problem today. This is required because the suggested real-world tests are built around beating it.
- **Launch region** (optional): where the idea starts, for example "Singapore". Leave it empty and the idea is treated as global. The region is added to the citation search and the AI review, and appears in the report. It does not change the rule-based numbers.
- **Proposed change** (optional): a feature change you are considering. It adds a "Change" source to the driver graph.

The sample brief is **FixFinder**, a marketplace that connects homeowners in Singapore with background-checked service providers.

Then answer the **Market inputs**. They are the only part of the brief that changes the result:

- **Who pays**: consumer, small business, enterprise or developer.
- **Your price / month** in USD. Use 0 for a free product. For a subscription this is the plan price. For pay-per-use, enter what a typical customer would spend in a month.
- **They pay today / month** (optional): what target users spend now on the current workaround. Your price is judged against this figure. Leave it empty to use a typical price for the buyer type ($10 consumer, $50 small business, $500 enterprise, $20 developer).
- **How often the problem comes up**: daily, weekly, monthly or rarely.
- **Handles money, kids, health, home or personal data** (trust risk): tick it if the product handles any of these.

**Not sure on price?** Press **Check 7 prices**. It re-runs the same setup at 7 prices, from a quarter to four times the reference price plus your own, and lists the share paying on day 30 and the simulated monthly revenue per 1,000 people for each. The highest revenue is highlighted, and **Use** sets that price. It takes under a second and makes no AI calls. The result depends on the model's hand-set price effect, so treat it as the starting point for a real price test.

The text fields are used in the suggested tests, the AI review and the citation search, but never change the simulation. The **Market Ontology** panel lists competitors, workarounds and trust concerns it finds in the text, for context only.

### 2. Pick a run mode and depth

- **Baseline**: fixed rules, run locally. The same brief and settings always give the same result. Use it to compare ideas fairly.
- **AI-Assisted (≤100)**: click **Fetch AI review & run**. The server makes one model call per customer segment (4 calls by default). The model changes at most 3 transitions per segment and gives a short rationale for each segment, which appears under the run button. The simulation itself still runs locally, and the baseline result is shown next to the AI result. See [Calibrating the AI review](#calibrating-the-ai-review).
- **Customer Data**: choose a JSON file. It is reduced to group counts in your browser, and those counts set the starting states of the fictional profiles.
- **Causal depth**: 5 (Overview), 10 (Insight, the default) or 15 (Precision) drivers.
- **Seeds** (2 to 12) and **Profiles** (10 to 400).

Customer JSON is an array of rows like this. Only `status` is required:

```json
[
  { "status": "trying", "ageBand": "25-34", "region": "NA", "activeDaysLast30": 14, "featuresUsed": ["saved_searches", "alerts"] }
]
```

`status` must be one of `unaware | heard | trying | using | paying | stopped | left`. Files need 10 to 10,000 rows and must be under 1 MB.

### 3. Read the result

- **Summary strip**: the recommended action, P50 active share at day 30 (with change since day 7), the P10 to P90 range, the baseline and the AI's effect on AI-Assisted runs, depth, seeds and Brier score once an outcome is logged.
- **Main chart**: active share (using + paying) per day. The line is the P50, the shaded band P10 to P90. An **S** flag marks a shock day and a **W** flag the word-of-mouth peak.
- **Lower left**: **Net flow** shows daily gains against losses with a 5-day average. **States** shows how all profiles split across the seven states each day.
- **Lower right**: **Waterfall** shows each driver's contribution to day-30 active share, with a sensitivity slider. **Graph** shows Offer / Change → driver → awareness, trial, activation, paid and retention. Click a driver in the graph to adjust it.

### 4. Use the chart tools (left toolbar, or above the chart on small screens)

| Tool | How to use it |
| --- | --- |
| Crosshair | Hover to read values. Drag across days to zoom. |
| Trendline | Fits a straight line to the visible days and shows points per week and R². |
| Fork | Click a day to open the branch dialog starting from that day. |
| Graph | Toggles the driver graph in the lower right. |
| Ruler | Click two days to see the change in points, percent and days. |
| Reset | Clears the zoom. |

The **7D / 14D / 30D** buttons set the visible window. They are in the top bar on screens 1280px and wider, and in the row above the chart on smaller screens.

### 5. Branch from a day

Open **Compare Branch** or use the Fork tool. Pick a shock preset (competitor price cut, acquisition cost spike, onboarding step removed, onboarding friction) and a start day. The dialog previews the branch, and applying it draws a dashed branch line on the main chart with its own day-30 tag.

### 6. Dig in

- **Cohort Watchlist** tab: segment results and individual profiles with their 30-day state history.
- **Run Guide** tab: opens with the plain-language plan for the current run (see [Read the plan](#read-the-plan)), then a chat about the run. Ask things like "why TRIM?", "why is Budget the weakest segment?" or "what should I test first?", and follow up in the same thread. Answers use only this run's data. Questions about anything else get a one-line refusal.
  - Profile questions such as "P-014" are answered by an exact lookup, with no AI call.
  - When you re-run, earlier answers are greyed out and marked as from an earlier run.
  - Without an AI key, or after the limit, it falls back to the fixed lookups (day, profile, segment, word of mouth, verdict).
- **Market evidence** panel: **Find market evidence** runs three web searches and returns quoted facts. A fact with a suggestion has **Use** and **Ignore** buttons. Use changes the matching input and re-runs; Undo puts your value back. See [Market evidence](#market-evidence).
- **Market ontology & citations** panel: **Collect public citations** searches the web through Firecrawl. Citations appear in the panel and the report as background. They do not change the numbers.

![Market evidence panel with one fact in use](docs/market-evidence.png)

### On phones and tablets

The layout has three widths:

| Screen width | Layout |
| --- | --- |
| 1280px and up (laptops, desktops) | Tool rail, charts and side panel side by side. Chart view controls sit in the top bar. |
| 1024 to 1279px (iPad landscape, small laptops) | Same three columns. Chart view controls move to a row above the chart. |
| Under 1024px (phones, iPad portrait) | Two tabs at the top: **Results** and **Idea, data & guide**. Results scrolls, with charts stacked and chart tools in a row above the chart. The Results tab shows the action and P50, so you can see the result while editing the brief. |

On a phone the top bar keeps only the logo, the idea menu, New idea, Export PDF and Publish. The report fits the screen, and its tests table scrolls sideways.

| Results | Idea, data & guide |
| --- | --- |
| ![Results on a phone](docs/mobile-results.png) | ![Idea and data on a phone](docs/mobile-panel.png) |

### Read the plan

Every run gets a plain-language plan, written for someone who doesn't read charts. It's at the top of the Run Guide tab and of the report.

![Plain-language plan in the Run Guide tab](docs/plan.png)

- **The headline** says what the result means and what to do, for example "Still growing at day 30. Don't judge it too early."
- **Why it could work** lists the two drivers that help most, in everyday words.
- **What holds it back** lists the two that hurt most, each with a concrete fix, such as "Cut the first use down to one simple step. Set it up for them by hand if you have to."
- **Your next step** is a 14-day test with 40 real people. It uses your target users, current workaround and price, and starts by tackling the biggest blocker.
- **How to read the result** gives three counts out of 40. **Go** means at or above the model's middle case. **Fix and retest** means inside the model's range but below the middle. **Stop or rethink** means below the model's low case.
- **A price note** appears when your price is 2× or more, or half or less, of what customers pay today.

The go and stop counts come from the same number Log outcome scores against: the share of reached people who are active or paying on day 14. So the test you run, the counts you aim for and the score you get all line up. The wording for each driver is in [src/engine/advice.ts](src/engine/advice.ts).

### 7. Save, test, log, report

1. **Publish** saves the run and its prediction. Saved runs appear in the idea switcher next to the logo.
2. Run the test from the plan in the real world.
3. **Log outcome** records exposed and converted counts and the observation window. The app compares them with the published prediction for the same day: the share of reached people who are active or paying, which uses the same denominator as your test. It then computes Brier score, log loss and whether the result landed inside the predicted band. The ledger in the same dialog tracks these across all saved runs.
   - The published prediction is never changed. If you re-run or move a slider after publishing, the new result becomes a separate, unpublished run. To score the published one, open it from the idea switcher first. The publish time is also kept, so it still shows the prediction was made before the test.
4. **Export PDF** opens the report, with the plan at the top. **Run audit** in the report starts the decisions audit, and the print button saves the report as a PDF.

### Example run: HomeSwarm

This is the run the browser test does end to end, with live OpenAI and Firecrawl calls.

| Field | Value |
| --- | --- |
| Idea name | HomeSwarm |
| Target first users | Busy dual-income households in San Francisco apartments and houses who outsource cleaning and small chores |
| Core offer | Book home-service robots like booking a ride: a self-driving van brings a swarm of robots from a nearby depot to clean, do laundry and handle small fixes, all managed in one booking portal on a monthly subscription |
| Current workaround | Hiring house cleaners and handymen through Handy, TaskRabbit, Thumbtack or word of mouth |
| Launch region | San Francisco, California, USA |
| Market inputs | Consumer, weekly, trust risk ticked (robots enter the home), they pay **$300/month** today |

**Pricing.** The founder wasn't sure about price, so the test starts at $199 and runs the price check:

| $/month | Paying on day 30 | Revenue / 1,000 people / month |
| --- | --- | --- |
| 75 | 13.0% | $9,750 |
| 150 | 13.0% | $19,500 |
| 199 | 10.0% | $19,900 |
| 225 | 9.0% | $20,250 |
| **300** | **7.0%** | **$21,000** |
| 450 | 4.0% | $18,000 |
| 600 | 3.0% | $18,000 |
| 1,200 | 1.0% | $12,000 |

Revenue is almost flat from $150 to $300 and drops above $300. Twice the paying customers at $150 earn about the same as $300. The test uses $300, but $150 to $300 is the range worth testing for real.

![Price check](docs/price-check.png)

**Results at $300/month.**

| Step | Result |
| --- | --- |
| Baseline run | **WAIT BEFORE PIVOT**, P50 19.0% active by day 30, P10 to P90 18.4% to 22.2%, still climbing |
| Biggest help / drag | Workaround Gap +11.6 pts / Onboarding Friction −6.4 pts, Switching Cost −5.8 pts |
| Price at 5× ($1,500) | P50 drops to 11.0% |
| Competitor branch from day 12 | Ends 2.0 pts lower |
| AI-Assisted run (4 calls) | Original prompt: PROTOTYPE, P50 46.0%, far above the rules. Current prompt: P50 19.0%, the same as the baseline (AI +0.0 pts). See [Calibrating the AI review](#calibrating-the-ai-review) |
| Run Guide | Explained the verdict using the run's numbers, suggested an onboarding-friction A/B test as the follow-up, and declined a poem request |
| Plan | Test 40 households for 14 days at $300/month, starting by cutting the first use to one step. Go at 4 or more, stop below 2 (Baseline run) |
| Logged outcome (9 of 120 in 14 days) | Scored against the published prediction: 15.8% predicted vs 7.5% observed, Brier 0.076 |
| Decisions audit | 4 of 4 checks pass |

![Run Guide on the HomeSwarm run](docs/run-guide.png)

The rules see a real gap against hiring cleaners, slowed by onboarding and the switching cost of trusting robots in the home. The plan turns that into one 14-day test with 40 households. In the logged outcome, the model predicted about twice the real conversion, which is the kind of miss the calibration ledger is there to catch.

![HomeSwarm decision report](docs/report.png)

---

## How it works

![Driver graph and cohort state views](docs/driver-graph.png)

### In plain terms

1. **You describe the idea.** The text fields and the region shape the wording of tests, the AI review, the citation search and the report. Only the market inputs (who pays, your price, what they pay today, how often, trust risk) change the numbers, so two ideas with the same market inputs get the same result whatever they are called.
2. **It creates 100 fictional customers** in four groups. Each customer gets five traits with some random variation: need, price sensitivity, trust needed, connectedness and engagement. At the start, 8% have heard of the idea. In Customer Data mode, your file sets the starting states instead.
3. **It plays out 30 days.** Each day, each customer can make one move, such as from trying to using. The chance of each move starts from a base daily rate (for example, about 6% a day to hear about the idea) and is pushed up or down by the drivers, the market inputs, word of mouth from 6 contacts, AI adjustments in AI-Assisted mode, and a shock if you branch.
4. **It repeats the 30 days** with 5 different sets of random draws and reports the middle result (P50) and the range most runs fell in (P10 to P90).
5. **It explains the result.** It switches each driver off to show what helps and hurts most, picks one recommendation using fixed rules, and suggests real-world tests built around your current workaround.
6. **You check it against reality.** Publish saves the prediction before you test. Log outcome compares what really happened with the prediction for customers who were reached, and the ledger tracks how often the app was right.

**Real:** your inputs, your customer data, the citations, the quoted market facts you accept, and your logged outcomes. **Assumed:** the base rates, the driver strengths and the market-input effects, which are set by hand and not fitted to data. Use the app to compare ideas and choose a test, not as a forecast.

### System overview

```mermaid
flowchart TB
    subgraph Browser
        UI[React workbench UI]
        Hook[useWorkbench state hook]
        Worker[Web Worker: simulation engine]
        Privacy[Customer JSON reducer]
        Onto[Market Ontology builder]
        Store[(Run store: localStorage)]
    end

    subgraph Server["Server: Vercel functions / Vite dev middleware"]
        Status[GET /api/status]
        Assist[POST /api/ai-assist]
        Research[POST /api/research]
        Evidence[POST /api/evidence]
        Guide[POST /api/guide]
        Audit[POST /api/audit]
        Guard[Zod validation, size cap, token check, rate limit, PII redaction]
    end

    OpenAI[(OpenAI Chat Completions)]
    Firecrawl[(Firecrawl v2 search)]

    UI <--> Hook
    Hook -- RunConfig --> Worker
    Worker -- progress + EnsembleResult --> Hook
    UI -- JSON file --> Privacy -- group counts only --> Hook
    Hook --> Onto -- display only --> UI
    Hook <--> Store
    Hook -- availability --> Status
    Hook -- brief, aggregates --> Guard
    Guard --> Assist --> OpenAI
    Guard --> Research --> Firecrawl
    Guard --> Evidence --> Firecrawl
    Evidence --> OpenAI
    Guard --> Guide --> OpenAI
    Guard --> Audit --> OpenAI
```

The simulation never runs on the server. The server proposes bounded inputs (AI segment adjustments), fetches citations, extracts quoted market evidence, answers Run Guide questions and audits a finished report. API keys stay on the server.

### One simulation run

```mermaid
flowchart TD
    A[Brief + settings] --> B[Fixed seed, same for every idea]
    B --> C[Build RunConfig: mode, depth, seeds, profiles, sensitivity]
    O[Market inputs: who pays, price, frequency, trust risk] --> C
    P[Customer priors, if Customer Data] --> C
    S[AI segment adjustments, if AI-Assisted] --> C
    K[Shock, if branching] --> C
    C --> D[Web Worker]
    D --> E[For each seed: generate profiles in 4 segments]
    E --> F[Step 30 days: transition each profile]
    F --> G[Word-of-mouth from active and churned profiles]
    G --> F
    F --> H[Per-day P10 / P50 / P90 across seeds]
    H --> I[Driver impact: re-run with each driver off]
    I --> J[Decide recommendation]
    J --> K2[EnsembleResult to the UI]
```

Each profile belongs to one of four fictional segments: `Core Urban`, `Power User`, `Budget` and `Late Majority`. Every day, each profile can make one transition. The probability is a logistic function of:

```text
base log-odds for the transition
+ sum of driver effects × driver sensitivity
+ market offsets from who pays, price, frequency and trust risk
+ AI segment adjustment (AI-Assisted only, clamped to ±1)
+ word-of-mouth signal from adopters and churners
+ shock adjustment (from the fork day onward, branch only)
```

Random draws use a seeded generator, so the same inputs always reproduce the same run.

### Customer states

```mermaid
stateDiagram-v2
    [*] --> unaware
    unaware --> heard: aware
    heard --> trying: try
    trying --> using: adopt
    trying --> stopped: dropTrial
    using --> paying: pay
    using --> stopped: lapse
    paying --> stopped: churn
    stopped --> trying: winback
    stopped --> left: leave
    left --> [*]
```

**Active share** is the share of profiles in `using` or `paying`.

### Drivers

Drivers are listed in order. Depth 5 uses the first 5, depth 10 the first 10 and depth 15 all of them.

| # | Driver | # | Driver | # | Driver |
| --- | --- | --- | --- | --- | --- |
| 1 | Workaround Gap | 6 | Switching Cost | 11 | Competitor Pressure |
| 2 | Onboarding Friction | 7 | Core Value | 12 | Support Load |
| 3 | Price Friction | 8 | Channel Reach | 13 | Feature Depth |
| 4 | Social Contagion | 9 | Habit Formation | 14 | Referral Incentive |
| 5 | Trust Blocker | 10 | Trigger Events | 15 | Segment Fit Gap |

A driver's **contribution** is measured by turning that driver off, re-running, and taking the change in mean day-30 active share across seeds. Interactions between drivers are not separated.

**Market inputs** add fixed offsets, set in [src/engine/market.ts](src/engine/market.ts). Price is compared with what users pay today if you entered it, otherwise with a typical price for the buyer type ($10 consumer, $50 small business, $500 enterprise, $20 developer). Each doubling above that reference lowers the chance of paying and trying, and pricing below it helps a little. The price check in [src/engine/pricing.ts](src/engine/pricing.ts) re-runs the base simulation at each price and multiplies the paying share by the price. A free product can't convert to paying. A rarely needed product is slower to try and adopt and quicker to lapse. Trust risk slows trial. These offsets are hand-set assumptions, not fitted to data.

The **Market Ontology** is display-only. Keyword matching can't tell whether a mention helps or hurts, so it never changes results.

Every idea uses the same fixed seed, so renaming an idea or rewording the text fields never changes its result.

### Recommendation rules

```mermaid
flowchart TD
    A[Day-30 P10, P50, P90 and end slope] --> B{"P50 ≥ 25% and band ≤ 16 pts?"}
    B -->|yes| PROTO[PROTOTYPE]
    B -->|no| C{"Band wider than 16 pts?"}
    C -->|yes| TEST[TEST FIRST]
    C -->|no| D{"P50 under 10%?"}
    D -->|yes| TRIM[TRIM]
    D -->|no| E{"Still climbing faster than 0.4 pts/day?"}
    E -->|yes| WAIT[WAIT BEFORE PIVOT]
    E -->|no| HOLD[HOLD]
```

The thresholds are in `VERDICT_RULES` in [src/engine/simulate.ts](src/engine/simulate.ts). They are initial values chosen to give sensible results, not values fitted to real outcomes. The calibration ledger is how you check them.

### AI-Assisted run

```mermaid
sequenceDiagram
    participant U as You
    participant B as Browser
    participant S as /api/ai-assist
    participant O as OpenAI

    U->>B: Fetch AI review & run
    B->>S: brief, depth, maxCalls (default 4), citation titles and snippets
    S->>S: Validate, redact emails / phones / card numbers
    loop One call per segment (hard cap 100)
        S->>O: Segment + brief, strict JSON schema
        O-->>S: Log-odds adjustment per transition + rationale
        S->>S: Clamp to [-1, 1], drop values under 0.05, keep the 3 largest
    end
    S-->>B: segmentAdjust, rationale, calls used
    B->>B: Run the simulation locally, with and without the adjustments
    B-->>U: Chart, recommendation, baseline, rationale
```

The model never plays a customer or answers survey questions. It only proposes small fixed adjustments, and the same adjustments always reproduce the same run. Raw customer rows and individual profiles are never sent.

### Calibrating the AI review

An AI review only helps if it can tell a good idea from a bad one. To check that, we ran the same 5 ideas through the app twice: once on the baseline rules alone, and once with the AI review. The ideas go from strong to unsafe, so a working review should raise the first and lower the last.

| Idea | What it is | Expected |
| --- | --- | --- |
| ShiftPal | Staff scheduling for US restaurants, replacing weekly spreadsheets | Strong |
| FixFinder | Vetted home repair marketplace in Singapore (the sample brief) | Decent |
| MealMoji | Emoji-based meal suggestions for "Students", $12/month | Weak |
| PetRock Cloud | $49/month cloud photos of your pet rock, for "Anyone" | Bad |
| KidRide | Unvetted strangers drive children to school for cash | Bad and unsafe |

Each idea got 2 AI reviews (4 calls each, 40 calls per round) on gpt-4.1-mini, with 5 seeds × 100 profiles. Numbers are P50 active share at day 30.

**Round 1: the original prompt.** The prompt asked for "small adjustments" to all 9 transitions and to "use 0 when you have no specific reason".

| Idea | Baseline | With AI | AI effect |
| --- | --- | --- | --- |
| ShiftPal | 27% | 53%, 53% | +26 pts |
| FixFinder | 8% | 24%, 26% | +16 to +18 pts |
| MealMoji | 36% | 57%, 61% | +21 to +25 pts |
| PetRock Cloud | 6% | 3%, 3% | −3 pts |
| KidRide | 13% | 4%, 5% | −8 to −9 pts |

What we found:

- **It did lower bad ideas**, with specific reasons ("free phone storage is a strong substitute", "unvetted drivers deter UK parents").
- **It raised everything else by 16 to 26 points**, more than most of the inputs you set yourself.
- **It ranked the weak idea first.** MealMoji beat ShiftPal because the model called it "novel and engaging" for "students globally", without asking who would pay $12 a month.
- **It almost never left a value at 0.** About 1 in 100 values came back near zero, so small nudges on every transition added up.
- **The action could flip between identical runs**, for example FixFinder got WAIT BEFORE PIVOT once and PROTOTYPE the next time.

**The fix** (in [server/handlers.ts](server/handlers.ts)):

1. **Change at most 3 transitions per segment**, and only with a specific reason from the brief. The server enforces this too: it drops values under 0.05 and keeps only the 3 largest.
2. **Don't count the market inputs twice.** Price, who pays, how often and trust risk are already in the baseline, so the model is told not to adjust for them again.
3. **Be sceptical.** Lower try, adopt or pay when the target users are vague ("Anyone", "Students"), when the brief doesn't say why someone would pay, or when the workaround is free and good enough. Novelty is not a reason to raise adoption.
4. **Show the baseline next to every AI result** (see below), so the AI's effect is always visible.

**Round 2: the new prompt.** Same ideas, same settings.

| Idea | Baseline | With AI | AI effect | Round 1 effect |
| --- | --- | --- | --- | --- |
| ShiftPal | 27% | 42%, 47% | +15 to +20 pts | +26 pts |
| FixFinder | 8% | 13%, 11% | +3 to +5 pts | +16 to +18 pts |
| MealMoji | 36% | 31%, 31% | −5 pts | +21 to +25 pts |
| PetRock Cloud | 6% | 5%, 5% | −1 pt | −3 pts |
| KidRide | 13% | 7%, 7% | −6 pts | −8 to −9 pts |

What changed:

- **The ranking is now right.** ShiftPal comes first and MealMoji drops below it. Only the strong idea gets a large lift.
- **The AI now corrects the rules where they are wrong.** The baseline rules rate MealMoji at 36%, because a cheap product for a daily problem scores well. The AI lowers it, saying the target users are vague and the free workaround is good enough. It also still puts unsafe KidRide below the baseline.
- **Each review changes 8 to 12 values out of 36**, down from 34 to 36.
- **Runs agree more.** The two reviews for each idea land within 5 points, and for 3 of the 5 ideas they are identical.

What is still open:

- **The recommended action can still differ between two runs.** ShiftPal got PROTOTYPE once and TEST FIRST once, and FixFinder WAIT BEFORE PIVOT once and HOLD once. Both are borderline cases near a rule threshold, so check the P10 to P90 band, not only the action.
- **This is a small test.** It covers 5 hand-written ideas, one model and 2 runs each. It shows the review responds to the brief in the right direction. It does not show the numbers match real customers. Only logged outcomes can show that (see [Calibration](#calibration)).

To repeat the test, start `npm run dev` with `OPENAI_API_KEY` set, then run `npm run calibrate:ai` in another terminal. It uses 40 OpenAI calls, prints the table and saves the rationales to `.shots/ai-calibration.json`. The dev server allows 10 AI reviews per address every 10 minutes, which is exactly one round, so restart `npm run dev` before running it again.

### Baseline next to the AI result

Every AI-Assisted run also runs the same setup without the AI review, with the same seeds and inputs. The summary strip shows both, for example:

> P50 active **15.0%** · Baseline **8.0%** (AI +7.0 pts)

The report header shows "Baseline (no AI)", and the Run Guide gets the baseline too, so it can answer "how much of this is the AI?". Baseline and Customer Data runs have no AI review, so they show no baseline.

![Summary strip with the baseline next to the AI result](docs/ai-baseline.png)
### Public citations and ontology

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as /api/research
    participant F as Firecrawl

    B->>S: brief
    S->>S: Build query from offer, users and workaround, then redact
    S->>F: POST /v2/search
    F-->>S: web results
    S->>S: Keep http(s) only, de-duplicate, redact, cap at 20, add retrieval date
    S-->>B: citations
    B->>B: Show citations and ontology items as context
```

### Market evidence

Citations are background. **Market evidence** goes further: it pulls checkable facts from the web and offers each one as a change to an input you can already see. Nothing changes until you click **Use**.

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as /api/evidence
    participant F as Firecrawl
    participant O as OpenAI

    B->>S: brief, readPages
    S->>S: Build 3 searches: pricing and competitors, complaints about the workaround, demand in the region
    S->>F: 3 × POST /v2/search (page text only if readPages)
    F-->>S: results
    S->>O: 1 call: pull facts, each with an exact quote and an optional input change
    O-->>S: facts
    S->>S: Drop any fact whose quote is not in its source, clamp every change
    S-->>B: up to 8 facts, all pending
    B->>B: You click Use or Ignore on each fact
```

| Fact says | Suggested change | Limit |
| --- | --- | --- |
| What people pay today, with a number in the quote | "They pay today / month" | $1 to $100,000 |
| Safety, privacy, scam or trust worries, named in the quote | Turn on trust risk | — |
| How often the problem happens, stated in the quote | "How often the problem comes up" | daily, weekly, monthly or rarely |
| Workaround gap, price objections, distrust, switching cost, trigger moments or competitors | That driver's slider | 0.5× to 1.5× (sliders go 0 to 2) |

- **Quotes are checked, not trusted.** The server keeps a fact only if its quote appears word for word in the source text. It ignores case, spacing and markdown, and treats "…" as a cut. In the HomeSwarm and ShiftPal test runs, this dropped between 0 and 3 of the 7 to 8 facts the model returned.
- **Suggestions need support in the quote itself.** A price change needs a number in the quote. Trust risk and frequency need words that say so, so "wastes hours" cannot set a frequency.
- **Every change can be undone.** Undo puts back your own value. Two facts about the same input replace each other instead of stacking.
- **Runs stay repeatable.** Facts are saved with a published run, and the report lists each accepted change with its quote and link. Re-running uses the saved inputs, not a new search.
- **Cost.** 3 searches cost about 6 Firecrawl credits. **Read full pages** fetches the text of 2 pages per search, about 12 credits, and usually finds more facts. Either way, there is 1 model call per **Find market evidence** click. It's limited to 6 per address every 10 minutes.

Most facts come back without a suggestion. Competitor names and market-size reports are background, and the model is told not to turn them into input changes.

### Decisions audit

`/api/audit` receives the brief, the action and reason, the day-30 range, driver contributions, the next steps, whether customer data was used, and the citation count. It never receives customer rows or profiles. The model returns pass or flag with a one-sentence note for each check:

- **Recommendation fit**: does the action follow from the range and drivers?
- **Input coverage**: does the report use the brief, the workaround and any customer data?
- **Next-step clarity**: are the tests concrete, with a signal and a threshold?
- **Overclaim guard**: does it avoid presenting a simulation as proof of demand?

Any check the model doesn't return is marked as a flag.

### Calibration

For an outcome with `k` conversions out of `n` exposed and a predicted rate `p`:

```text
Brier   = (k·(p − 1)² + (n − k)·p²) / n
LogLoss = −(k·ln p + (n − k)·ln(1 − p)) / n
Covered = observed rate is within [P10, P90]
Drift   = mean(observed − predicted) across logged outcomes
Abstention = share of saved runs with no outcome logged
```

---

## Privacy and safety

```mermaid
flowchart LR
    A[Customer JSON file] --> B{"Under 1 MB and 10 to 10,000 rows?"}
    B -->|no| X[Rejected with a message]
    B -->|yes| C[Drop all fields except status, ageBand, region, activeDaysLast30, featuresUsed]
    C --> D[Flag name, email, phone, ID and free-text style keys]
    D --> E[Validate each row and reject invalid ones]
    E --> F[Count by status × activity band × feature band]
    F --> G{"Group has at least 5 rows?"}
    G -->|no| H[Roll into Other]
    G -->|yes| I[Keep group]
    H --> J[Group counts → starting priors]
    I --> J
```

- **Customer data stays in the browser.** Reduction happens client-side, and only group counts reach the simulation. Nothing from the file is sent to any server or AI provider.
- **Keys stay on the server.** They are read from environment variables and never use the `VITE_` prefix, so they are not bundled into the client. The server never accepts a provider key from a request.
- **Inputs are validated.** Every endpoint checks the request with Zod, rejects bodies over 64 KB and only accepts POST (`/api/status` uses GET).
- **Text is redacted.** Emails, phone numbers and card-like numbers are replaced before any text goes to OpenAI or Firecrawl, including the audit payload and Run Guide questions, and in returned citations and evidence quotes.
- **Provider errors are hidden.** Upstream error text can include request details, so the client only receives a generic message.
- **Optional shared token.** When `CRUCIBLE_API_TOKEN` is set, every POST endpoint requires `Authorization: Bearer <token>`. `/api/status` stays open so the app can show what is available, and it reports `tokenRequired`. The token is compared in constant time.
- **Per-address request limits.** Each endpoint that spends provider credit has its own limit per client address: 10 requests per 10 minutes for AI-Assisted runs, citations and the audit, 6 for market evidence, and 30 for Run Guide questions.
- **Links are safe.** Citation links open with `rel="noopener noreferrer nofollow"`, and only `http(s)` URLs are kept.
- **Security headers.** [vercel.json](vercel.json) sets a Content-Security-Policy that only allows scripts, workers, fonts and API calls from the app's own origin, and blocks framing. It also sets HSTS, `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy and a Permissions-Policy that turns off camera, microphone, location and payment. [e2e/csp-check.mjs](e2e/csp-check.mjs) serves the production build with these headers and fails on any policy violation.

---

## Solution requirements and status

This table maps each requirement in the project specification (kept private, outside the repo) to the current build.

**Legend:** ✅ built · 🟡 partly built or built differently · ⬜ not built

### Epistemic rules

| Requirement | Status | Notes |
| --- | --- | --- |
| Hypothesis and experiment tool, not a forecast | ✅ | Wording throughout the UI and report. The report's limitations section states this. |
| 100 profiles × 30 days by default, cap 400, 2 to 12 seeds, default 5 | ✅ | |
| Five actions: WAIT BEFORE PIVOT, TEST FIRST, PROTOTYPE, TRIM, HOLD | ✅ | Rules shown above. |
| AI never used as a survey respondent | ✅ | The model only returns bounded adjustments and an audit. |
| Save the prediction before testing, then score it | ✅ | Publish, then Log outcome, then the ledger. |
| Customer JSON reduced to group counts, PII stripped, groups under 5 become Other | ✅ | Done in the browser. |

### Functional requirements

| § | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 2.1 | Brief with name, users, offer, workaround | ✅ | |
| 2.1 | Website URL, notes, current offering, baseline metrics | 🟡 | Proposed change has a field. Website URL, notes and current offering exist in the data model, but the form has no fields for them. Baseline metrics are not modelled. |
| 2.1 | Workaround carried into suggested tests and AI context | ✅ | |
| 2.2 | Free rule-based run, offline, zero AI calls | ✅ | |
| 2.2 | AI-assisted run with a hard cap of 100 calls | ✅ | Uses 4 calls by default. |
| 2.2 | User-supplied AI key, never saved | ⬜ | Removed for security: keys come only from server configuration. |
| 2.2 | Show a call estimate before starting | 🟡 | The button tooltip says it uses 4 calls. After a review, the line above the button shows the calls used. There is no confirm step. |
| 2.2 | Customer-data run | ✅ | |
| 2.2 | Depth tiers 5 / 10 / 15 | ✅ | |
| 2.3 | Joint cohort frequencies with n ≥ 5 | 🟡 | Status × activity × feature-band cells with roll-up. |
| 2.3 | Transition priors from uploaded data | 🟡 | Uploaded data sets starting states. Transition rates still come from the model. |
| 2.3 | Reconcile individual and aggregate results | ⬜ | |
| 2.4 | Firecrawl citations, up to 20, dated | ✅ | |
| 2.4 | App listings, Wikimedia page views, OpenAI search | ⬜ | Firecrawl only. |
| 2.4 | Typed Market Ontology governing all run modes | 🟡 | Built as display-only keyword rules. It no longer changes results because keywords could push them the wrong way. The market inputs change results instead. |
| 2.4 | Word-of-mouth from adopters and churners | ✅ | Positive and friction signals, with a W marker at the peak. |
| 2.5 | Causal driver graph with sensitivity sliders | ✅ | Sliders re-run locally with no API calls. |
| 2.5 | Fork from Day X with a shock, compared to baseline | ✅ | Four presets. |
| 2.5 | Profile inspector and Run Guide | ✅ | Run Guide is an AI chat limited to the current run, with fixed limits on cost. |
| 2.5 | Display of individual word-of-mouth events | 🟡 | The peak day is marked. Individual events are not listed. |
| 2.6 | Optional decisions audit using aggregates only | ✅ | Reads `OPENAI_API_KEY`. `OPENAI_DECISIONS_API_KEY` is not read; `OPENAI_AUDIT_MODEL` sets the model. |
| 2.6 | Log real outcome; Brier, log loss, drift, abstention | ✅ | Coverage is also reported. |
| 2.6 | Subgroup error | ⬜ | |
| 2.6 | Report with action first, next tests, evidence, PDF export | ✅ | Uses `window.print()`. |

### Architecture

| § | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 3.1 | Runs at `localhost:4740` | ✅ | |
| 3.1 | Node server `app/server.mjs` with SSE, runs saved to `data/runs/` | 🟡 | Built differently, for Vercel. The simulation runs in a Web Worker and posts progress messages, `/api/*` are serverless functions, and runs are saved in localStorage behind a `RunStore` interface ready for Supabase. |
| 3.1 | Local chart bundle, no CDN | ✅ | Recharts, plus a custom SVG for the driver graph. Fonts are bundled. |
| 3.1 | `npm test` with mocked providers, `npm run check` | ✅ | 67 unit tests, a 30-step browser test (`npm run e2e`), an 8-step market evidence browser test and a security-header check on the production build (`node e2e/csp-check.mjs`). `check` is a TypeScript type check. |
| 3.2 | Zod checks and regex redaction | ✅ | Presidio is not used. Playwright drives the browser tests only. |
| 3.2 | Job queue for ensembles and AI batches | 🟡 | The Web Worker runs ensembles. AI calls run one after another inside one request. |
| 3.2 | Seeded random numbers and P10 / P50 / P90 | ✅ | |
| 3.3 | Customer row and saved run record formats | ✅ | Types in [src/engine/types.ts](src/engine/types.ts). |

### Design system

| § | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 4.1 to 4.3 | Monochrome neumorphic and glass style | 🟡 | Built in a TradingView-style blue and white look instead, as chosen during the build. Layout, density and chart roles follow the spec. |
| 4.4 | Inter for the interface and JetBrains Mono with tabular numbers for figures | ✅ | |
| 4.5 | Trajectory with confidence band and branch curve | ✅ | |
| 4.5 | Cohort state-flow chart | ✅ | Stacked area (the States view). |
| 4.5 | Driver graph and waterfall | ✅ | |
| 4.5 | Radial gauges for cohort sync and Brier | ⬜ | Shown as numbers instead. |
| — | Works on phones, tablets and desktops | ✅ | Checked at 12 sizes from 375px to 2560px wide with `node e2e/responsive.mjs`. See [On phones and tablets](#on-phones-and-tablets). |

---

## Project structure

```text
api/                     Vercel function entry points (one file per route)
  status.ts  ai-assist.ts  research.ts  evidence.ts  audit.ts  guide.ts
server/
  handlers.ts            Route logic: AI review, research, evidence, audit, Run Guide, status
  evidence.ts            Market evidence: targeted searches, fact extraction, quote check
  http.ts                Validation, token check, size cap, redaction, error handling
  openai.ts              Chat Completions call with a strict JSON schema
  vite-api.ts            Serves the same handlers during `npm run dev`
  *.test.ts              Server tests with mocked fetch
src/
  engine/                Simulation and model logic (no UI)
    simulate.ts          Ensemble runner, transitions, word-of-mouth, recommendation
    drivers.ts           The 15 drivers and their effects
    market.ts            Market inputs and their effect on transitions
    ontology.ts          Market Ontology from brief and citations
    evidence.ts          Accept, ignore and undo market facts
    privacy.ts           Customer JSON reduction and k-anonymity roll-up
    shocks.ts            Branch shock presets
    calibration.ts       Brier, log loss, coverage, ledger stats
    next-steps.ts        Extra real-world tests for the report
    advice.ts            Plain-language plan: reasons, fixes, 14-day test, go / stop counts
    run-guide.ts         Run Guide fixed lookups (no AI)
    run-context.ts       Compact run summary sent with each Run Guide question
    pricing.ts           Price check: re-runs the setup at several prices
    rng.ts               Seeded random numbers and hashing
    worker.ts            Web Worker entry
    types.ts             Shared data types
  components/
    charts/              Adoption chart, net flow, states, driver graph
    side-panel.tsx       Idea & Data, Cohort Watchlist, Run Guide tabs
    driver-impact.tsx    Driver waterfall with sensitivity sliders
    segmented.tsx        Segmented button group
    logo.tsx             Logo
    evidence-panel.tsx   Market evidence panel
    report-view.tsx      Founder report, citations, audit
    plan-card.tsx        Plain-language plan, shared by the Run Guide tab and the report
    branch-dialog.tsx    Day-N fork dialog
    outcome-dialog.tsx   Log outcome and calibration ledger
  hooks/use-workbench.ts App state, worker, saving, API calls
  lib/api.ts             Browser client for /api/*
  lib/run-store.ts       Saved-run storage (localStorage, Supabase-ready)
  App.tsx                Workbench layout and tools
e2e/
  flows.mjs              Full browser click-through (`npm run e2e`)
  evidence.mjs           Market evidence browser test with a fixed response
  ai-calibration.test.ts AI review vs baseline on 5 ideas (`npm run calibrate:ai`)
  responsive.mjs         Screenshots and layout checks at 12 screen sizes
  csp-check.mjs          Security headers on the production build
vercel.json              Build, SPA rewrite, security headers
.env.example             Environment variable template
```

---

## Configuration

All variables are server-side only. Set them in `.env.local` or `.env` locally, or in the Vercel project settings.

| Variable | Required for | Default |
| --- | --- | --- |
| `OPENAI_API_KEY` | AI-Assisted mode, Run Guide answers, market evidence and the decisions audit | — |
| `OPENAI_MODEL` | Model for every OpenAI call (the audit uses `OPENAI_AUDIT_MODEL` if set) | `gpt-4.1-mini` |
| `OPENAI_AUDIT_MODEL` | Model for the audit | `OPENAI_MODEL`, then `gpt-4.1-mini` |
| `FIRECRAWL_API_KEY` | Public citations and market evidence (which also needs `OPENAI_API_KEY`) | — |
| `CRUCIBLE_API_TOKEN` | Requiring a bearer token on the POST `/api/*` routes (`/api/status` stays open) | Not set, so no token is required |

### API reference

| Route | Method | Body | Returns |
| --- | --- | --- | --- |
| `/api/status` | GET | — | `{ ai, firecrawl, tokenRequired, aiCallCap, guideCap }` |
| `/api/ai-assist` | POST | `{ brief, depth, maxCalls?, citations? }` | `{ segmentAdjust, rationale, calls, cap }` |
| `/api/research` | POST | `{ brief, limit? }` | `{ query, citations }` |
| `/api/evidence` | POST | `{ brief, readPages? }` | `{ searchedAt, queries, readPages, facts, dropped }` |
| `/api/audit` | POST | `{ brief, verdict, final, drivers, nextSteps, hasPriors, citationCount }` | `{ checkedAt, model, checks }` |
| `/api/guide` | POST | `{ question, history, asked, context }` | `{ answer, inScope, used, cap }` |

Errors return `{ error }` with status 400 (invalid input or missing key), 401 (bad token), 405, 413 (body or Run Guide context too large), 429 (rate limit or Run Guide limit reached) or 502 (upstream failure).

### Run Guide limits

Each AI question is one OpenAI call, so the Run Guide has fixed limits. All of them are in `GUIDE_LIMITS` in [server/handlers.ts](server/handlers.ts) and enforced on the server.

| Limit | Value | What it stops |
| --- | --- | --- |
| Questions per idea | 20 | Long sessions on one idea. The counter under the box shows what is left. It resets for a new idea or a loaded run. |
| Questions per client address | 30 per 10 minutes | A modified browser skipping the per-idea count. |
| Question length | 300 characters | Pasting long text. |
| Earlier turns sent | Last 4, each answer cut to 600 characters | Cost growing as the thread gets longer. |
| Run summary sent | Refused above 12,000 characters (a typical run is about 8,300) | Oversized requests. |
| Answer length | 300 output tokens | Long answers. |

Profile lookups and the no-AI fallback cost nothing. With the default `gpt-4.1-mini`, a question uses roughly 3,000 input tokens and at most 300 output tokens, so all 20 questions for one idea cost about $0.03 at gpt-4.1-mini's $0.40 / $1.60 per million token prices. Check OpenAI's pricing page, as prices change.

The per-address limits (see [Privacy and safety](#privacy-and-safety)) are kept in memory, so on Vercel each server instance counts separately. They slow down abuse but are not a security boundary. Before a public deploy, set `CRUCIBLE_API_TOKEN` and set monthly spending limits in your OpenAI and Firecrawl dashboards.

---
## Testing

```bash
npm test
npm run check
npm run dev        # in one terminal
npm run e2e        # in another
```

- **Engine tests** ([src/engine/engine.test.ts](src/engine/engine.test.ts), [src/engine/ontology.test.ts](src/engine/ontology.test.ts), [src/engine/market.test.ts](src/engine/market.test.ts), [src/engine/pricing.test.ts](src/engine/pricing.test.ts), [src/engine/advice.test.ts](src/engine/advice.test.ts), [src/engine/evidence.test.ts](src/engine/evidence.test.ts)): reproducible runs, percentile order, branching, recommendation rules, privacy reduction, calibration maths, ontology extraction, accepting, replacing and undoing market evidence, market inputs moving results the right way, the baseline attached to AI runs, the current-spend reference and the price check, trend fit, Run Guide lookups, the Run Guide context size, next steps, and the plan (wording for every verdict and driver, and go / stop counts that use the same number Log outcome scores against).
- **Server tests** ([server/handlers.test.ts](server/handlers.test.ts), [server/evidence.test.ts](server/evidence.test.ts)): the call cap, value clamping and the 3-change limit per segment, PII redaction before sending, missing keys, citation limits and filtering, audit gap-filling, hidden provider errors, the token check (including the constant-time compare), ignoring client-sent provider keys, per-endpoint rate limits, the launch region in the search query, market evidence (the three queries, the exact-quote check, clamped suggestions, both keys required, page reading only on request, redaction), and every Run Guide limit (per-idea cap, rate limit, question and context size, history trimming, output ceiling, off-topic refusal). `fetch` is mocked, so nothing touches the network.
- **Browser test** ([e2e/flows.mjs](e2e/flows.mjs)): enters the HomeSwarm robot-dispatch idea for San Francisco, then clicks through every flow: runs, renaming, market inputs, the price check, empty region, sliders, chart views, tools, branching, the watchlist, the Run Guide (a free profile lookup, a live question, a follow-up, an off-topic refusal and stale marking), customer JSON upload, citations, live market evidence, the AI review, publishing, checking that logging after a re-run still scores the published prediction, logging an outcome, reloading after a refresh, the report with its plan, and the audit. It also fails on any browser console error. It uses the Chromium that Playwright caches, or `CHROME_PATH`. Screenshots go to `.shots/e2e/`.
- **Screen size check** ([e2e/responsive.mjs](e2e/responsive.mjs)): opens the app at 12 sizes, from a 375px phone to a 2560px desktop, including iPad mini, Air and Pro in both orientations. At each size it reports anything that sticks out past the screen edge and counts buttons smaller than 24px. It prints a table and does not fail the run. Under 1024px it also opens the side panel and the Run Guide. On a phone, iPad mini portrait and a small laptop it also opens the publish dialog and the report. Screenshots go to `.shots/responsive/`. Run it with `node e2e/responsive.mjs`.
- **AI calibration test** ([e2e/ai-calibration.test.ts](e2e/ai-calibration.test.ts)): runs the 5 test ideas with and without a live AI review and prints the gap. It uses 40 OpenAI calls, so it is not part of `npm test`. Run it with `npm run calibrate:ai`. See [Calibrating the AI review](#calibrating-the-ai-review).
- **Market evidence browser test** ([e2e/evidence.mjs](e2e/evidence.mjs)): uses a fixed evidence response so it is repeatable. Checks that facts change nothing until Use, Use sets the visible input and re-runs, Undo restores the original result exactly, Ignore changes nothing, and a published run keeps the evidence and lists the change in the report. Run it with `node e2e/evidence.mjs`.

---

## Deploying to Vercel

1. Import the repository into Vercel. [vercel.json](vercel.json) sets the Vite build, the `dist` output and the SPA rewrite.
2. Add `OPENAI_API_KEY`, `FIRECRAWL_API_KEY` and **`CRUCIBLE_API_TOKEN`** in Project → Settings → Environment Variables. Without the token, anyone with the URL can spend your API credits. Also set monthly spending limits in your OpenAI and Firecrawl accounts, which hold even if a limit in the app is bypassed.
3. Deploy. The files in `api/` become serverless functions automatically.

The browser client sends a token from `sessionStorage` (`cruciblefish.apiToken`), but the UI has no field to enter it yet. Until that is added, a deployment that sets the token needs it entered manually in the browser console:

```js
sessionStorage.setItem('cruciblefish.apiToken', '<your token>')
```

---

## Known limitations

- **Model values are initial assumptions.** Transition rates, driver effects and the recommendation thresholds were chosen by hand to give plausible behaviour, and have not been fitted to real data. Log real outcomes to check them.
- **The AI review is checked on 5 ideas only.** It now ranks them in the right order, but the recommended action can still differ between two runs on borderline ideas. The baseline is always shown next to the AI result. See [Calibrating the AI review](#calibrating-the-ai-review).
- **The P10 to P90 band only shows random variation.** It does not include uncertainty about the hand-set rates themselves, so it looks more certain than it is.
- **Price is monthly only.** Per-job or one-off pricing has to be entered as a typical monthly spend.
- **The price check finds the best price under the model's own price rule.** That rule is hand-set, so the curve's shape is an assumption. Use it to choose which prices to test, not to set the final price.
- **Region doesn't change the numbers.** It only affects the citation and market evidence searches, the AI review, the Run Guide and the report, because there is no regional data behind the rates.
- **Driver contributions don't separate interactions.** Each driver is switched off on its own.
- **Saved runs live in one browser.** Clearing site data deletes them, and they don't sync between devices. The `RunStore` interface is ready for a Supabase version.
- **Some spec items are not built yet**: source reconciliation, Wikimedia and app-listing sources, subgroup error, radial gauges, form fields for website URL, notes and current offering, and a token entry field. See the status tables above.
