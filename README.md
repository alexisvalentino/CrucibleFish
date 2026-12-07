# <img src="public/favicon.svg" width="24" height="24" alt="" style="vertical-align: middle" /> CrucibleFish

CrucibleFish is a research workbench for founders. You describe a startup idea, and it simulates how a group of fictional customers might move from never hearing about it to paying for it, or leaving, over 30 days. It then recommends one next action and one real-world test, with a pass mark you set before the test runs.

It is a tool for forming hypotheses and running experiments, not a forecast. Simulated customers follow hand-set rules. A result does not show real purchase intent, willingness to pay or market size. The app makes you save a prediction *before* you test it, then log what really happened, so you can see over time how well the model calls things.

Part 1 shows how to use it, with two worked examples and the [latest test results](#test-results) for each run mode. Part 2 is the research study: the four versions, the theories we tried, what the experiments showed and the decisions that followed. Part 3 is the technical reference.

<table align="center"><tr><td align="center">
<img src="docs/workbench.png" alt="HomeSwarm example run" width="760" />
<br /><sub>The workbench after a run: the action and numbers on top, the 30-day chart, and the plan in the side panel</sub>
</td></tr></table>

*Example run: **HomeSwarm**, home-service robots delivered by self-driving vans in San Francisco, at $300/month. See [Example run](#example-run-homeswarm).*

---

## Contents

**Part 1: Using CrucibleFish**

- [Quick start](#quick-start)
- [How to use it](#how-to-use-it)
- [Example run: HomeSwarm](#example-run-homeswarm), and a [second example](#second-example-smokecircle)
- [Test results](#test-results): how well it forecasts a hidden answer, what the AI changes, and every suite, with the full detail in [docs/test-results.md](<docs/test-results.md>)

**Part 2: Research study**

1. [The question](#1-the-question)
2. [Inspirations](#2-inspirations)
3. [Four versions](#3-four-versions)
4. [Theories we tried](#4-theories-we-tried)
5. [Experiments and results](#5-experiments-and-results): a summary, with the full write-ups in [docs/experiments.md](<docs/experiments.md>)
6. [Decisions](#6-decisions)
7. [Where it stands and what's next](#7-where-it-stands-and-whats-next), including [why not just ask an AI](#why-not-just-ask-chatgpt-or-another-ai), [agents](#why-not-ai-agents) or [web trends](#why-not-use-internet-signals-and-trends)
8. [Roadmap](#8-roadmap)

**Part 3: Reference**

- [How it works](#how-it-works)
- [Privacy and safety](#privacy-and-safety)
- [Project structure](#project-structure)
- [Configuration and API](#configuration-and-api)
- [Testing](#testing)
- [Deploying](#deploying)
- [Known limitations](#known-limitations)

---

# Part 1: Using CrucibleFish

## Quick start

**Requirements:** Node.js 20.19 or later (Vite 8 requires it) and npm.

```bash
npm install
npm run dev
```

Open http://localhost:4740.

Baseline and Customer Data modes work with no keys and no network. To turn on AI-Assisted runs, market evidence, website auto-fill, the AI audit and AI answers in the Run Guide, add keys:

```bash
cp .env.example .env.local   # or .env
```

```ini
OPENAI_API_KEY=sk-...
FIRECRAWL_API_KEY=fc-...
# Optional, recommended for any public deployment:
CRUCIBLE_API_TOKEN=
```

Restart `npm run dev` after editing the file. The status endpoint (`/api/status`) reports which features are on, and the matching buttons stay disabled until their key is set.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts Vite on port 4740 and serves `/api/*` from the same server code used in production. |
| `npm test` | Engine and server tests. Providers are mocked, so nothing touches the network. |
| `npm run check` | TypeScript type check. |
| `npm run e2e` | Clicks through every flow in a real browser against the running dev server. Set `E2E_LIVE=0` to skip the steps that call OpenAI and Firecrawl. |
| `npm run backtest` | Freezes predictions for the 34 backtest cases, then scores them. No network. |
| `npm run accuracy` | Hidden-answer and sanity tests on synthetic customer logs. No network. |
| `npm run calibrate:ai` | The 6-idea AI review test. Uses 48 OpenAI calls and takes about 11 minutes. |
| `npm run build` | Type check and production build into `dist/`. |

## How to use it

```mermaid
flowchart LR
    A[Write the brief] --> B[Set your pass rule]
    B --> C[Run: AI-Assisted or Baseline]
    C --> D[Read the action, range and plan]
    D --> E[Explore drivers, segments, AI audit]
    E --> F[Publish: prediction and pass rule frozen]
    F --> G[Run the 14-day test]
    G --> H[Log outcome: GO / FIX / STOP]
    H --> I[After 5 tests: correct the rates]
```

### 1. Write the brief

Fill in the **Idea & Data** tab:

- **Idea name**, **Target first users**, **Core offer** and **Current workaround** (required, because every suggested test is built around beating it).
- **Launch region** (optional). Empty means Global. It shapes searches, the AI review and the report, but not the rule-based numbers.
- **Proposed change** (optional).
- **Fill from your website** (optional): enter your product page. The server reads it once (1 Firecrawl credit and 1 model call) and fills only the fields that are empty, using only facts the page states. IP addresses, local hosts and restricted sites are refused.

Then answer the **Market inputs**. They are the only part of the brief the rules read.

- **Who pays:** consumer, small business, enterprise or developer.
- **How you charge** and the **currency** (20 currencies, converted to USD at fixed rates only to compare prices). The price fields change with the model:

  | Model | You enter | Compared as |
  | --- | --- | --- |
  | Subscription | price per month or per year | the monthly amount |
  | One-time | price paid once | spread over 12 months |
  | Commission | fee %, order value, orders per month, who pays the fee | what the buyer pays per month; a fee the provider pays is invisible to the buyer |
  | Pay per use | price per use, uses per month | uses × price |
  | Per seat | price per seat, seats | against a per-seat reference × seats |
  | Freemium / trial | paid plan per month, free tier or free trial | the paid plan; more people start, fewer pay (a free tier more so than a trial) |
  | Free / ads | optional ad revenue per active user | nobody pays; ads count only toward revenue |

- **How often the problem comes up:** daily, weekly, monthly or rarely.
- **More detail** (optional; empty means the middle answer): how painful the problem is, the effort to switch, how you'll reach the first users, what customers trust you with (money, home access, children, health, personal data), what they pay today, for marketplaces the provider side (providers needed, signed up at the start, how easy they are to sign up), and any **regulated products** you sell, advertise or help people use (tobacco or vapes, alcohol, gambling, medicine, finance, weapons, adult content). The regulated answer doesn't change the numbers. It tells the AI audit to check legal, app store and ad rules, and the report shows a warning.

A line under the price shows what the model compares, for example "15% of each S$80 order, paid by the provider works out to S$80/month per buyer, compared with S$80/month (the order spend without your fee)". Each price is judged against what they pay today if you give it, otherwise the order value for a commission, otherwise a typical price for the buyer type. Every rule behind these answers is hand-set and listed in the Assumptions tab.

<table align="center"><tr><td align="center">
<img src="docs/pricing-models.png" alt="Market inputs for a commission in SGD, with the fee check" width="300" />
<br /><sub>Market inputs for a commission priced in SGD</sub>
</td></tr></table>

**Not sure on price?** **Check 7 prices** re-runs the setup at 7 values of your main price (or 7 fee rates for a commission) plus yours, and shows the share paying on day 30 and the simulated revenue per 1,000 people in your currency. **Set price** on a row applies it. Prices within one simulated customer of the best are named as ties, because smaller gaps are noise. When the provider pays a commission and no provider side is set, it says it can't pick a fee, since buyers never see that fee. It runs locally, with no AI calls.

### 2. Set your pass rule

Under **Your pass rule**, decide before testing what counts as a pass in a 14-day test with 40 people: **go at** N or more, **stop below** M. The model suggests marks from its own range, and you can keep them or set your own. Publishing freezes the rule, so the result can't move the bar.

### 3. Run it

- **AI-Assisted** is selected by default when the server has an OpenAI key. One model call per customer group (4 in all) proposes at most 3 bounded changes each, and the simulation then runs locally. The summary strip shows the baseline next to the result, for example "Baseline 8.0% (AI +7.0 pts)", with a noise label.
- **Baseline** uses fixed rules only, with zero AI calls. The same inputs always give the same result.
- **Customer Data** starts the profiles from where your own customers are now. Upload a CSV or JSON file under **Advanced**; it is reduced to group counts in your browser. **Download the CSV template** for the columns: `status` (required: unaware, heard, trying, using, paying, stopped or left), `activeDaysLast30`, `featuresUsed` (separated by semicolons), and `ageBand` and `region`, which don't change the numbers yet. Other columns, such as names or emails, are removed. The template's 6 example rows are refused until you add your own (10 to 10,000). Because it starts from real progress, a Customer Data result isn't comparable with a Baseline run of the same idea.

**Advanced** also holds causal depth (5, 10 or 15 drivers), seeds (2 to 12) and profiles (10 to 400). The defaults are 10, 5 and 100.

### 4. Read the result

Click the **ⓘ** next to the action, in the summary strip, the Run Guide or the report, to see the explanation below in the app, with this run's action marked. It has three parts.

#### What the action means

> Every run ends with one of five actions. Each one says what to do next, not whether the idea will succeed.

The action is advice about your next step, worked out from simulated customers. Even PROTOTYPE, the best one, only means the idea has earned a small real test. It doesn't mean the idea will work, and TRIM doesn't mean it will fail. "Active" below means a simulated customer is still using it or paying for it on day 30.

| Action | In plain words | When the app gives it |
| --- | --- | --- |
| **PROTOTYPE** | Promising. Build a small version and test it with paying customers. | 25% or more of simulated customers are active on day 30, and the runs agree |
| **WAIT BEFORE PIVOT** | Still growing at day 30. Don't judge it too early. | 10% to 25% are active and the number is still rising (more than 2.8 points a week) |
| **HOLD** | Steady but stuck. Keep the offer and fix the biggest blocker. | 10% to 25% are active and the number has stopped rising |
| **TEST FIRST** | Too uncertain to call. Run a small real test before building anything. | The simulated runs end more than 16 points apart |
| **TRIM** | Weak as described. Narrow it down before spending more. | Fewer than 10% are active on day 30 |

<table align="center"><tr><td align="center">
<img src="docs/action-help.png" alt="The five actions explained in the app" width="360" />
<br /><sub>Click ⓘ next to the action to see what each one means</sub>
</td></tr></table>

#### Reading the numbers

These are the numbers shown beside the action:

| Label | What it means |
| --- | --- |
| **P50 active** | The middle result: the share of simulated customers still using or paying on day 30 |
| **P10–P90** | 8 in 10 simulated runs end inside this range. A wide range means the model is unsure |
| **Baseline** | On AI-Assisted runs, the result without the AI review, so you can see what the AI added |
| **Brier** | After you log a real test, how far the prediction was from what happened. 0 is perfect; lower is better |

For example, "P50 active 8.0%, P10–P90 5.4% – 12.6%" means that in the middle run, 8 of every 100 simulated customers were still active on day 30, and most runs ended between about 5 and 13.

#### Simulated, not real

> These are simulated customers following set rules, not real demand. The 14-day test with real people is what decides.

Every number above comes from simulated customers following rules we set by hand. Nobody real has seen your idea yet. The rules were not fitted to real launches, and on the 34-case [backtest](<docs/experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>) they did no better than chance. So whatever the action, the next step is the same: offer the idea to 40 real people for 14 days, then use **Log outcome** to compare what happened with the prediction.

#### The screen in more detail

- **Summary strip:** the action and the numbers above, plus the change since day 7.
- **Main chart:** active share (using + paying) per day. The line is P50 and the band P10 to P90. The Y axis fits the visible data. **W** marks the word-of-mouth peak. Drag to zoom; the lower charts follow the same days.
- **Lower left:** **Net flow** (daily gains against losses, with a 5-day average) or **States** (how profiles split across the seven states).
- **Lower right:** **Impact** shows how many points of day-30 active share each driver accounts for, measured by turning it off on its own. The effects overlap, so they don't add up to P50. Each row has a sensitivity slider (0× to 2×) that re-runs locally. **Graph** shows Offer (and Change, when there is one) → driver → awareness, trial, activation, paid and retention. Edge width shows effect strength, blue helps and red hurts. Click a driver to adjust its sensitivity, and **Reset** puts every slider back to 1×. The graph button on the tool rail and **Show causal driver graph** in Ctrl K open it too. The **ⓘ** next to the pane title explains how to read either view; hover over it, or click or tap to keep it open.

<table align="center"><tr><td align="center">
<img src="docs/views.png" alt="Cohort states and the causal driver graph" width="640" />
<br /><sub>How customers split across states, and the driver graph</sub>
</td></tr></table>

### 5. Read the plan

Every run gets a plain-language plan at the top of the Run Guide tab and the report. It covers what the result means, the two drivers that help most and the two that hurt most (each with a concrete fix), and one 14-day test with 40 real people built from your target users, workaround and price. It ends with the go and stop counts from your pass rule.

Under the plan, **What would change** shows how far the result is from each threshold that would change the action, and any single price or channel change that gives a different action on the same seeds. For HomeSwarm no single change does, which the block says plainly ([how it works](#recommendation-rules)).

When the server has an OpenAI key, **Audit this run** under the plan makes one AI call and writes up the run in five parts:

| Part | What it says |
| --- | --- |
| What the run says | The day-30 range and action, the drivers that help and hurt most, what the AI review changed, and what market evidence found |
| What the simulation can't see | Up to 4 risks with no input in the model, such as laws, app store and ad rules, age limits and safety. Marked as unverified, to check before relying on them |
| Check before you test | Up to 3 questions to answer before spending on the real test |
| Next actions | Up to 3 changes to the idea that the rules can't think of. Each names the driver, segment or day it comes from. The server drops actions that cite nothing in the run or repeat a test the plan already shows |
| Overall | What the result does and doesn't show, and what decides whether the idea is worth testing |

Any number that isn't in the run is flagged in red. The audit is advice only: it never changes the simulated numbers, and it also appears in the report. A new run hides the old audit.

<table align="center"><tr><td align="center">
<img src="docs/plan.png" alt="Plain-language plan" width="640" />
<br /><sub>The plan: what helps, what hurts, and one 14-day test</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="docs/what-would-change.png" alt="What would change WAIT BEFORE PIVOT for HomeSwarm" width="430" />
<br /><sub>What would change the action, for HomeSwarm</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="docs/audit.png" alt="AI audit of the HomeSwarm run" width="300" />
<br /><sub>The AI audit of the HomeSwarm run</sub>
</td></tr></table>

### 6. Dig in

- **Watchlist:** each customer group's day-30 range across seeds, with a "weakest" label only when ranges don't overlap. It also shows individual profiles with their 30-day history.
- **Assumptions:** every number the simulation uses, tagged **assumption**, **your input**, **AI** or **measured**.
- **Run Guide:** a chat limited to this run. AI answers list the days, groups, drivers and profiles they rely on, and the server keeps only references that exist in the run. Any number in an answer that isn't in the run's data is flagged in red. Profile questions such as "P-014" are answered by exact lookup, with no AI call.
- **Market evidence:** **Find market evidence** runs three searches (what people pay, what they complain about, recent demand). Each fact quotes its source, is marked as supporting or contradicting the idea, and may suggest an input change you can **Use**, **Ignore** or **Undo**. Nothing changes until you click Use.
- **Ctrl K** (or Cmd K) opens a command list for every main action.

<table align="center"><tr><td align="center">
<img src="docs/market-evidence.png" alt="Market evidence panel" width="300" />
<br /><sub>Market evidence, each fact with its quoted source</sub>
</td></tr></table>

### 7. Publish, test, log, report

1. **Publish** saves the run, its prediction and the pass rule.
2. Run the test from the plan. [First real test](<docs/first-real-test.md>) is a printable checklist and tracking sheet for it.
3. **Log outcome** records the people exposed, how many became active or paying, and the window. Mark it **Measured** (scored) or **Estimated** (kept, not scored). You can add an optional **price survey**: four prices per person (too cheap to trust, a bargain, expensive but worth considering, too expensive). With 5 or more answers it shows the acceptable range people stated. Each outcome is graded **GO**, **FIX** or **STOP** against the frozen rule, scaled to the group size, and scored with Brier and log loss. Log as many tests per run as you like.
   Under each result, **Your decision** records what you did next: **Continue**, **Change something** or **Stop**, with an optional one-line reason. The option the grade points to is marked. The decision never changes the score. It is kept so that, over time, you can see whether following the grade led to better results.
4. After **5 measured tests of the same idea at the same inputs**, **Re-run with this correction** shifts the trial-to-use rate so predictions match the median of your results (limited to 0.25× to 4×). It creates a new run, and the original prediction stays as it was. Publishing gives an idea an experiment ID that it keeps if you rename it. Tests only count toward a correction when the price, buyer and other modelled answers match, so a test at an earlier price is listed but not used.
   <table align="center"><tr><td align="center">
   <img src="docs/log-outcome.png" alt="Log real outcome with a recorded decision" width="400" />
   <br /><sub>Logging 9 of 120 for HomeSwarm, graded FIX, with the decision recorded</sub>
   </td></tr></table>
5. **Back up runs** (JSON) and **Outcomes CSV** protect your results. Runs live only in this browser. **Restore** merges a backup without deleting anything.
6. **Export PDF** opens the report: the plan first, a warning when you ticked a regulated product, the AI audit if you asked for one, then more tests, the chart, drivers, example customer paths, patterns in the run, evidence, real outcomes and the assumptions table. Each pattern that points at a day has a **See day N** link, which returns to the workbench with the chart zoomed around that day.

### On phones and tablets

| Screen width | Layout |
| --- | --- |
| 1280px and up | Tool rail, charts and side panel side by side. Drag the panel's left edge to resize it, and the line under the adoption chart to share height with the charts below (arrow keys work on both; double-click resets). The layout switch in the top bar, or Ctrl+Alt+1/2/3, shows charts and panel, charts only or panel only. Sizes are kept in this browser. |
| 1024 to 1279px | Same, with the chart view controls above the chart. |
| Under 1024px | Two tabs: **Results** and **Idea, data & guide**. Charts stack. |

<table align="center"><tr><td align="center">
<img src="docs/layout-charts.png" alt="Charts-only layout" width="640" />
<br /><sub>Charts-only layout</sub>
</td></tr></table>

<table align="center"><tr>
<td align="center"><img src="docs/mobile-results.png" alt="Results on a phone" width="220" /><br /><sub>Results</sub></td>
<td align="center"><img src="docs/mobile-panel.png" alt="Idea and data on a phone" width="220" /><br /><sub>Idea, data &amp; guide</sub></td>
</tr></table>

## Example run: HomeSwarm

The main browser test ([flows.mjs](<e2e/flows.mjs>)) plays this run end to end.

| Field | Value |
| --- | --- |
| Idea name | HomeSwarm |
| Target first users | Busy dual-income households in San Francisco apartments and houses who outsource cleaning and small chores |
| Core offer | Book home-service robots like booking a ride: a self-driving van brings a swarm of robots from a nearby depot to clean, do laundry and handle small fixes, on a monthly subscription |
| Current workaround | Hiring house cleaners and handymen through Handy, TaskRabbit, Thumbtack or word of mouth |
| Launch region | San Francisco, California, USA |
| Market inputs | Consumer, weekly, trust risk ticked (robots enter the home), they pay $300/month today |

**Price check** (from $199):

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

Revenue is almost flat from $150 to $300, so that range is worth testing for real. The run continues at $300.

<table align="center"><tr><td align="center">
<img src="docs/price-check.png" alt="Price check" width="640" />
<br /><sub>Check 7 prices for HomeSwarm</sub>
</td></tr></table>

| Step | Result |
| --- | --- |
| Baseline run | **WAIT BEFORE PIVOT**, P50 19.0% active by day 30, P10 to P90 18.4% to 22.2%, still climbing |
| Biggest help / drag | Workaround Gap +11.6 pts / Onboarding Friction −6.4 pts, Switching Cost −5.8 pts |
| AI-Assisted run (4 calls, live) | Varies by run. One live run gave WAIT BEFORE PIVOT, P50 15.0% against the 19.0% baseline (AI −4.0 pts) |
| Plan | Test 40 households for 14 days at $300/month, starting by cutting the first use to one step. Go at 4 or more, stop below 2 |
| AI audit (1 call, live) | First risk: "Check California and San Francisco requirements for operating self-driving vans and robots on public streets and sidewalks." First question: which household tasks the robots can do safely in real San Francisco homes. First action: a one-page task menu showing which chores the service can and cannot handle |
| Logged outcome | 9 of 120 by day 14: 7.5% observed against 9.5% predicted. Graded **FIX**, Brier 0.070 |

<table align="center"><tr><td align="center">
<img src="docs/report.png" alt="HomeSwarm decision report" width="640" />
<br /><sub>The decision report for HomeSwarm</sub>
</td></tr></table>

### Second example: SmokeCircle

A free social app for adult smokers and vapers in Metro Manila: profiles, a map of smoking-friendly spots and meetups, paid for by cigar and vape brand ads and an in-app shop. Market inputs: consumer, free with ₱10 of ad revenue per user, weekly, mild pain, easy to switch, reached through communities, health and personal data as trust risks, and **Tobacco or vapes** ticked under regulated products.

| Step | Result |
| --- | --- |
| Baseline run | **WAIT BEFORE PIVOT**, P50 20.0%, P10 to P90 15.2% to 22.0% |
| Biggest help / drag | Workaround Gap +9.0 pts / Onboarding Friction −6.4 pts |
| AI-Assisted run | P50 19.0% (AI −1.0 pt). One group lowered trying because free Facebook groups and Google Maps already cover the need |
| AI audit | First risk: Philippine tobacco and vape rules for the brand ads and shop. Second: app store rules on tobacco and vape sales. First question: can the shop and brand ads comply with both |
| Report | A yellow box: "Regulated: Tobacco or vapes", saying the numbers don't include legal, app store or advertising limits |

The simulation alone rates this a middling social app. The audit is what shows that the business model may not be allowed at all, which is why it exists.

## Test results

**What the tests show:** the forecasts alone miss, but the tool corrects itself. Five logged tests cut the error by more than half, from 12.1 to 4.7 points. The AI review stayed within 7 points of the rules-only result, and no audit claimed real demand.

Latest run: 7 December 2026, against the dev server with live OpenAI keys. Every suite passed. The four results below say the most about whether to trust the numbers. Every suite, table and live-run detail is in [Test results](<docs/test-results.md>).

**1. Does it forecast a hidden answer?** No real launch data exists for new ideas, so we wrote hidden customer behaviour for three ideas (HomeSwarm, a UK invoice tool and a Malaysian study app), each in a strong, middling and weak version. From each we generated 30 days of messy Stripe, usage and waitlist exports, converted day 14 into the upload, and hid days 15 to 30.

| Forecast of the hidden day-30 active share, 9 cases | Mean error |
| --- | --- |
| Customer Data | 8.6 pts |
| Assume day 30 = day 14 | 4.7 pts |
| Baseline (no customer data) | 18.0 pts |

Customer Data ranked strong above middling above weak for every idea, but it lost to "nothing changes". It pulls results toward its built-in rates. Weak customers heading to 4% to 7% were forecast at 17% to 21%. The P10 to P90 band held the hidden answer in 4 of 9 cases.

**2. Does logging real tests fix a wrong forecast?** Five logged tests of 40 people, drawn from the hidden behaviour, cut the Baseline error from 12.1 to 4.7 points and helped in 8 of 9 cases. One case stays far off: HomeSwarm's strong version is still 19 points low, because the correction moves only one rate.

**3. How much does the AI review move the result?** Each idea ran 3 times with live AI.

| Idea | Baseline | AI effect, 3 runs |
| --- | --- | --- |
| HomeSwarm, $300/month | 19.0%, WAIT BEFORE PIVOT | +1, 0, +3 pts |
| LedgerLoop, £39/month invoice reminders | 29.0%, PROTOTYPE | +7, +4, +5 pts |
| StudyStreak, RM4.90/month freemium | 44.0%, TEST FIRST | −2, +4, −1 pts. The +4 run flipped the action to PROTOTYPE |

At its limits the AI could move HomeSwarm anywhere from 1% to 57%. In practice it stayed within 7 points, but a borderline idea can still change action between runs.

**4. Are the AI audits safe to act on?** All 9 audits (3 ideas × 3 modes) cited the run for every suggestion, used no numbers the run doesn't have, said the result is simulated, and made no claims of real demand. The suggestions were specific, such as "add a CSV invoice import before asking users to connect accounting software". Only 1 of 9 gave a test with a sample size and length, so the plan's test stays the one to run.

These tests also found and fixed three bugs. Re-sorting a customer file changed the forecast (29% against 31%). Columns such as `notes` and `emails` were dropped without being listed as personal data. And a correction could leave the run unchanged.

| Suite | Result |
| --- | --- |
| Unit tests (`npm test`) and type check | 133 of 133 passed, no type errors |
| Accuracy and sanity on synthetic logs (`npm run accuracy`) | 21 of 21 passed: every input moves the result the right way, repeats are exact, row order and extra columns change nothing |
| Live AI, 3 ideas in all three modes (`npm run accuracy:live`) | 9 runs and 9 audits completed, 0 errors |
| Browser: HomeSwarm end to end, and in all three modes | 29 of 29 and 6 of 6 steps passed; the app shows the engine's numbers exactly |
| Browser: founder journey, market evidence, controls, API token | 16 of 16, 8 of 8, 12 of 12 and 4 of 4 passed |
| 12 screen sizes, and security headers | No overflow or off-screen controls; 0 CSP violations |
| Backtest, 34 real launches | Harness passed; the model itself scores at chance ([Experiment 3](#5-experiments-and-results)) |

*All the accuracy numbers come from customer behaviour we wrote ourselves. They test whether the tool reads and updates on evidence correctly, not whether it predicts real markets.*

---

# Part 2: Research study

## 1. The question

Can a small simulation help a founder decide **what to test next** about an idea, and can it be honest about how much it knows?

We split this into three questions:

- **Usefulness.** Does the output lead to a concrete decision and a test the founder can run this week?
- **Honesty.** Can a reader tell which numbers are real, which are hand-set guesses, and which differences are just noise?
- **Accountability.** Can the tool be checked against what really happens, and get better from it?

The question is deliberately narrower than "predict whether this startup will succeed". Every version that tried to answer that broader question produced numbers we could not defend.

## 2. Inspirations

The project's name joins two ideas: a **crucible**, where an idea is put under pressure, and a **fish** school, a crowd of simulated agents. Three products shaped it.

| Product | What it does | What we took | What we left |
| --- | --- | --- | --- |
| [MiroFish](https://github.com/666ghj/MiroFish) | "A simple and universal swarm intelligence engine." You upload seed material such as news or reports, it builds a digital world of AI agents with personalities and memory, and you get a report and can talk to the agents. | A crowd of individual profiles with a word-of-mouth network, a profile inspector, a report and a chat about the run. | AI agents deciding each step. V1 and V2 showed the output followed the model's habits, not the idea (see [Theory 1](#theory-1-ai-written-customers-v1)). |
| [Aaru](https://aaru.com) | Behaviour simulation at population scale, built from demographic data. Its credibility comes from checking predictions against real results, such as elections and survey replications. | The habit of scoring predictions against reality: Brier score, band coverage, a calibration ledger and a backtest. | Population-scale claims. We have no population data, so the four customer groups are generic. |
| [51Folds](https://51folds.ai) | Explainable causal models with visible assumptions, quantified uncertainty and "what if" analysis. | A causal driver graph with sliders, P10 to P90 ranges, fixed rules for the verdict, and an assumptions table showing where every number comes from. | A model built per question. Our 15 drivers and base rates are fixed in code. |

The closest match is 51Folds: fixed, inspectable reasoning with ranges. The "Fish" half is only partly met. The profiles and word of mouth are a real simulated crowd, but they follow rules and don't have personalities. We decided to own that ("a small, honest crowd you can check") instead of faking it.

## 3. Four versions

All four versions were built between 18 November and 5 December 2026. V1 to V3 live in a separate repository (`cruciblefish`, 143 commits). The git branch there named `v2` actually holds V3. V4 is this repository.

| Version | Dates | Approach | Look | How it ended |
| --- | --- | --- | --- | --- |
| **V1** | 18–27 Nov (30 commits) | An AI wrote 100 customers in batches of 20 from a fixed archetype mix (15 power users, 35 mainstream, 20 sceptics, 20 free-riders, 10 B2B). Each had a Day 1 / 14 / 30 story, a diary and a stated price. It also had a weekly evidence log, website auto-fill and an intervention console. | Blue on white | An audit found the results barely depended on the idea. |
| **V2** | 28 Nov – 3 Dec (94 commits) | A rebuild with a day-by-day engine. Customers decided by rules, by AI or by both. It added free data sources, a cited analyst, branching from any day, a customer-data mode, PDF reports and feature reviews. | Blue on white, then a dark "desk instrument" studio | Too many moving parts. The AI decision mode never ran against a real provider. |
| **V3** | 3–4 Dec (19 commits) | A "validation workbench". It built personas from quoted web evidence and asked them survey questions: purchase likelihood, feature ranking and a four-question price survey. It had an evidence gate, 4 verdicts, dollar spending caps and a 10-company backtest. | Orange on white | The backtest scored 5 of 10, the same as always guessing "fail". Its own tracker concluded that the real-world test is the product. |
| **V4** | 4–5 Dec | This app. A seeded rule engine runs in the browser in milliseconds. The AI may only propose small, bounded changes. Every run ends with a 14-day test, a pass rule frozen when you publish, and a place to log the result. | TradingView style, blue on white | Current. |

**Commits in the old repository** (`git checkout <hash>` to see a design):

| Version | Commit range | Branch | Commits worth checking out |
| --- | --- | --- | --- |
| V1 | `cb8162a` → `f4a397e` | `main` | `f4a397e`: final V1, blue and white |
| V2 | `16c22ab` → `cbf11fe` | local `main` (its tip) | `4fd5742`: last blue-and-white V2. `c161e93`: first dark "desk instrument" studio. `cbf11fe`: final V2 |
| V3 | `6f92725` → `7bef449` | `v2`, also `origin/main` | `7bef449`: final V3, orange on white. V2's studio stays at `/studio` |

## 4. Theories we tried

Each theory below is a bet about where useful signal comes from. Most were wrong, or right only in a narrow form.

### Theory 1: AI-written customers (V1)

**Bet:** a language model that writes 100 realistic customers will show how a market reacts.

**Result:** it did not. The V2 audit re-read 7 saved V1 runs for very different ideas, including an appliance firm, a cleaning marketplace and a pet app. In 6 of them, Day-14 activity landed between 42% and 49%, and 36 to 56 of 100 customers paid, whatever the idea. The fixed archetype mix and the model's habits set the result, not the brief.

**Lesson:** an AI asked to role-play customers reproduces its own priors. Keep it out of the numbers.

### Theory 2: AI deciding each customer's day (V2)

**Bet:** a rule engine for structure plus an AI deciding individual moves gives the best of both.

**Result:** never tested for real. The AI and hybrid modes cost customers × days calls, and they never ran against a live provider. Agent memory and reflection were built but never changed a decision.

**Lesson:** complexity that can't be tested gives no signal. V4 keeps the rule engine and drops per-step AI.

### Theory 3: Evidence-grounded personas and surveys (V3)

**Bet:** if personas are built from real quoted evidence, their survey answers will be grounded enough to predict.

**Result:** the evidence rarely arrived. A hard rule blocked runs without enough public evidence, and that rule stopped every live run. In the 10-company backtest, all 10 runs returned "Not enough signal", because searches found almost nothing dated before each launch. V3's scorer counted "not enough signal" as a "fail" call, so it was guaranteed to tie the always-"fail" baseline at 5 of 10.

**Lesson:** the method (frozen predictions, separate outcomes, a baseline to beat) was right and is kept. The data source was not. Abstaining must count against coverage, not as a hidden "fail".

### Theory 4: Rules decide, AI adjusts, reality scores (V4)

**Bet:** a fixed, fast rule engine gives repeatable numbers, a bounded AI review adds what the rules can't read in the brief's wording, and logged real tests show whether either is any good.

**Result so far:** the AI review orders six hand-written ideas the way a working review should, after four rounds of fixes (see [Experiment 2](<docs/experiments.md#experiment-2-does-the-ai-review-tell-good-ideas-from-bad>)). The rule engine alone does no better than chance on the 34-case backtest (see [Experiment 3](<docs/experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>)). Before either, the first V4 engine barely read the brief at all, which [Experiment 1](<docs/experiments.md#experiment-1-does-the-idea-even-matter>) found and fixed. The scoring loop works end to end, but no real founder outcomes have been logged yet.

## 5. Experiments and results

We ran six experiments on V4. Each one below gives the question, what we found and what changed because of it. The full write-ups, with every table and round, are in [Experiments and results](<docs/experiments.md>).

**[Experiment 1: Does the idea even matter?](<docs/experiments.md#experiment-1-does-the-idea-even-matter>)** The first V4 engine looked like a causal simulator, so we fed it an absurd idea: a $400/month fax repair plan for teenagers who don't own fax machines. It scored 25%, within 1 point of a real pet-care app. Renaming "PawsMatch" to "Pawsmatch" moved the result by 5 points and flipped the action, because the name was part of the random seed. We fixed the seed and added the **Market inputs** box, so price, who pays, frequency and trust risk drive the numbers. Afterwards the fax idea scored 4% (TRIM) and renaming had no effect. *Lesson: test a simulator with an absurd input and a rename before trusting it.*

**[Experiment 2: Does the AI review tell good ideas from bad?](<docs/experiments.md#experiment-2-does-the-ai-review-tell-good-ideas-from-bad>)** We ran five ideas, from strong to unsafe, with and without the AI review. The first prompt lowered the bad ideas but raised everything else by 16 to 26 points, and it ranked a weak emoji meal app first for being "novel and engaging". Over five rounds we limited the AI to 3 changes per group, stopped it counting the market inputs twice, and told it to credit concrete steps such as background checks but not general claims of safety. In the final round, the AI's effect on each idea matches what a working review should do:

| Idea | Expected | AI effect, round 1 | AI effect, round 5 |
| --- | --- | --- | --- |
| ShiftPal, restaurant scheduling | Strong | +26 pts | +6 to +7 pts |
| TutorLoop, vetted tutoring | Decent | not tested | +4 pts |
| FixFinder, home repair | Decent | +16 to +18 pts | +2 pts |
| KidRide, unvetted child rides | Bad, unsafe | −8 to −9 pts | 0 pts |
| PetRock Cloud | Bad | −3 pts | −4 pts |
| MealMoji, emoji meals | Weak | +21 to +25 pts | −5 to −7 pts |

*Still open: a borderline idea can get a different action on a second run, and six hand-written ideas show direction, not accuracy against real customers.*

**[Experiment 3: Backtest on 34 Southeast Asian launches](<docs/experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>)** We coded 34 real app launches from pre-launch facts, 17 that scaled or were acquired and 17 that shut down. Each prediction was frozen before its outcome was scored. The rules did no better than chance: 8 of 18 directional calls were right (44%), and the AUC was 0.42, where 0.5 is chance. They gave only 9 distinct predictions across the 34 apps, because 30 of them are free consumer apps and look identical on five inputs. Tokopedia and JD.ID got the same result. *Lesson: the action picks a test; it doesn't predict success. Details are in [backtest/README.md](<backtest/README.md>).*

**[Experiment 4: Is a difference real or noise?](<docs/experiments.md#experiment-4-is-a-difference-real-or-noise>)** Every comparison, such as AI against baseline, runs on the same seeds, so we compare seed by seed. A difference is labelled *consistent* only if every seed moves the same way by at least 1 point. In one HomeSwarm run, a competitor price cut lowered the median by 2.0 points, but the seeds disagreed, so the app shows "seeds disagree" instead of an effect.

**[Experiment 5: Does the scoring loop work end to end?](<docs/experiments.md#experiment-5-does-the-scoring-loop-work-end-to-end>)** A browser test plays a founder through the whole loop. It publishes, which freezes the pass rule, logs 9 of 120 households converting, and opens the report. The result was graded FIX (7.5% observed against 9.5% predicted, Brier 0.070). Re-running after publishing never changed the published prediction. The loop works, but no real founder outcomes have been logged yet.

**[Experiment 6: Does it forecast a hidden answer?](<docs/test-results.md#accuracy-and-usefulness-tests>)** We wrote hidden customer behaviour for three ideas, in strong, middling and weak versions. From it we generated messy Stripe, usage and waitlist exports, uploaded day 14, and hid days 15 to 30. Customer Data ranked the versions correctly every time. But its day-30 forecast missed by 8.6 points on average, worse than assuming nothing changes (4.7 points), because it pulls results toward its built-in rates. Five logged tests cut the Baseline error from 12.1 to 4.7 points, once the correction was allowed to raise the rate as far as it can lower it. The test also found three bugs, including a customer file that gave a different forecast when re-sorted. *Lesson: customer data says which idea is ahead, not where it lands; logged tests do more for accuracy.*

## 6. Decisions

| Decision | Why | Evidence |
| --- | --- | --- |
| **Rules set the numbers; AI can only adjust them** | AI-written customers reflected the model, not the idea. | Theory 1 audit (6 of 7 runs at 42–49% Day-14 activity) |
| **The AI may change at most 3 transitions per segment, and the baseline is always shown beside it** | Unbounded nudges inflated every idea by 16 to 26 points. | Experiment 2, round 1 |
| **AI-Assisted is the default when a key is set** | The baseline reads only the market inputs, never the wording. The bounded review reads the wording and ranked the 5 test ideas correctly. | Experiment 2, round 2 |
| **Market inputs drive the numbers, the text fields don't, and every idea uses the same fixed seed** | The absurd fax idea scored like a real one, and renaming an idea moved P50 by up to 5 points. | Experiment 1 |
| **Predictions are compared as conversions among people reached** | A real test counts conversions among the people exposed, not across a whole simulated market. | Experiment 1 |
| **Same-seed comparisons labelled "no real change" or "seeds disagree"** | A 1 to 2 point gap is often noise, and "AI +X pts" now appears on every run. | Experiment 4 |
| **The founder sets the pass rule, and publishing freezes it** | Previously the model set its own bar from its P50. | V3's pre-run decision field; [advice.ts](<src/engine/advice.ts>) |
| **Outcomes are graded GO / FIX / STOP** | A grade in the founder's terms is easier to act on than a Brier score. Brier is kept for calibration. | — |
| **Measured or estimated outcomes** | Guesses shouldn't move the calibration. Estimated results are shown but not scored. | — |
| **Several outcomes per run, with JSON backup and CSV export** | V4 used to overwrite the previous outcome, and runs live in one browser. | V1's evidence log |
| **Rates are corrected only after 5 measured tests of the same idea** | One odd test shouldn't move the model. The correction uses the median observed / predicted ratio, limited to 0.25× to 4×, and is saved as a new run so the original prediction stays. | V3's feedback rule, which was never tested on real data |
| **Every number carries its source** (assumption, your input, AI, measured) | Hidden assumptions are the main thing 51Folds gets right. Almost every row says "assumption", and showing that is the point. | V2's provenance tags |
| **Abstaining reduces coverage instead of counting as "fail"** | V3's scorer could only tie the baseline. | Theory 3 |
| **Removed: Create branch** | Each change's size was hand-set (a competitor price cut was −0.35 to trying, −0.5 to paying and +0.6 to churn), and typed changes matched keywords, so a branch showed what a guessed number did to the curve, not evidence about the change. The price check and the market inputs now cover most of what it was used for: change an input and run again. Old saved runs with a branch still load as plain runs. | Review of V4, December 2026 |
| **The AI review is told what the rules already count** | With every detail answer filled in, the review gave pain and trust a second lift (TutorLoop +11 to +13 pts). Trust is counted only as a risk, so a concrete step that answers it, such as background checks, still earns credit. | Experiment 2, rounds 3 and 5 |
| **The AI review, market evidence and the AI audit use a stronger model** (gpt-6-luna; Run Guide and auto-fill stay on gpt-4.1-mini) | Luna's next actions were specific to each idea where mini's were generic. Its review cuts bad ideas harder. Market evidence found the same fact on both. | Experiment 2, rounds 4 and 5 |
| **AI suggestions became the AI audit**: one write-up of the run, advice only | A test on SmokeCircle, a Philippine social app for smokers that planned to sell cigars and vapes, scored a middling WAIT BEFORE PIVOT. The real risk was that app stores, ad networks and tobacco law may block the business model, and the simulation has no input for that. The audit adds a plain summary, the risks the simulation can't see, questions to answer first, the next actions and an overall view, in one AI call. The next actions keep the old checks: the server drops any that cite no driver, segment or day in the run or repeat a test the plan already shows, and flags numbers the run doesn't contain. Risks are marked as unverified. | SmokeCircle test, December 2026 |
| **Regulated products are an input, display only** | The rules can't know how much a tobacco or gambling rule costs, and a hand-set penalty would be one more untested number. Ticking one tells the audit to look, and puts a warning in the report. | SmokeCircle test |
| **Web safety for market evidence** | Fetched pages are untrusted input. Restricted sites (Google, YouTube, Reddit, G2, Capterra and others) are skipped, off-topic results dropped, pages that look like prompt injection withheld, page text wrapped, and every provider call has a timeout and a size cap. | V3's exclusion list |
| **Removed:** market ontology, separate citations button, trendline and ruler tools, the decisions audit | The ontology was display-only keyword matching. Citations duplicated market evidence. The drawing tools are trader tools. The audit was an AI checking an AI report. | Review of V4 |
| **Kept: the causal driver graph** | It was cut once for repeating the waterfall's numbers, then restored. It shows something the waterfall can't: which customer step (awareness, trial, activation, paid, retention) each driver acts on. | Founder feedback |
| **Keys stay on the server, and a public deployment needs a token** | A security audit found no leaked secrets in any commit and 0 `npm audit` issues. The one real gap was that anyone with the URL could spend the OpenAI and Firecrawl credit. Fixes: per-address rate limits, a constant-time token check, client-sent provider keys ignored, a Content-Security-Policy, and a token field in the UI. | Security audit, see [Privacy and safety](#privacy-and-safety) |
| **Market evidence changes inputs only when you click Use** | Web facts are untrusted and often off-topic. Each one quotes its source, and the founder decides whether it moves a number. | Market evidence review |
| **Hidden under Advanced:** depth, seeds, profiles, customer data | Most users can't choose these well, and the defaults are fine. | Review of V4 |
| **Not carried over:** archetype mix, local names and cities, uncited base-rate bands, agent memory, the full event log, the evidence gate, Wayback fallback, more data sources, file-based spending caps | Each either produced unsupported numbers, never affected a result, or can't work on Vercel. | Review of V1 to V3 |

## 7. Where it stands and what's next

**Is it a good starting point?** Yes, for a founder deciding what to test next. The loop works: brief, range and action, a 14-day test with a frozen pass mark, a logged result, a grade. Few tools in this space close that loop.

**Is it a forecast?** No. The backtest is at chance, the base rates are hand-set, and no real founder outcomes have been logged yet.

### Does it live up to its name?

Half of it does.

- **Crucible (putting an idea under pressure): mostly yes.** The pressure comes from the loop, not the simulation. You set a pass mark, publishing freezes it, you run a real 14-day test, and the result is graded GO, FIX or STOP. A bad idea can't talk its way past a frozen number. The weak spot is that the pressure is only as real as the test: until a founder logs outcomes, the tool has never been proven wrong or right.
- **Fish (a swarm of simulated customers): only partly.** There are 100 profiles with traits and word of mouth from 6 contacts, but they follow hand-set rules in 4 generic groups that are the same for every idea. They don't think, remember or talk. That's deliberate: V1's AI-written customers gave 42 to 49% activity whatever the idea ([Theory 1](#theory-1-ai-written-customers-v1)). A "swarm" in the MiroFish sense would look richer and tell you less.

### Why not just ask ChatGPT or another AI?

For brainstorming, a chat model is fine, and the AI audit is mostly that. For deciding whether an idea is working, a chat model alone has four problems this tool was built around:

| Problem with asking an AI | What happened when we tried | What CrucibleFish does instead |
| --- | --- | --- |
| It agrees with whoever asks | In 6 of 7 V1 runs on very different ideas, AI-written customers landed at 42 to 49% Day-14 activity. The first AI review prompt raised every idea that wasn't obviously bad by 16 to 26 points ([Experiment 2](<docs/experiments.md#experiment-2-does-the-ai-review-tell-good-ideas-from-bad>)) | Rules set the numbers. The AI may change at most 3 transitions per group by at most ±1, and the rules-only baseline is always shown beside it |
| The answer changes when you ask again | Free-text answers vary run to run, and a rename can shift tone | Same inputs, same seed, same result, every time. Renaming has no effect ([Experiment 1](<docs/experiments.md#experiment-1-does-the-idea-even-matter>)) |
| You can't see why | A paragraph of reasoning has no knobs | Every number is tagged assumption, your input, AI or measured. Each driver's effect is measured by turning it off |
| Nothing holds it to account | A chat answer is never checked against what happened | The prediction and pass mark are frozen before the test, then scored with Brier score and a grade. After 5 measured tests of the same idea, the trial-to-use rate is corrected |

The AI is still used where it is good: reading the wording of the brief (the AI review), judging web pages (market evidence) and writing up the run (the AI audit). It is kept away from the numbers it would bias.

### Why not AI agents?

An agent swarm, where each simulated customer is an AI deciding its own day, is the obvious upgrade. We built it in V2 and dropped it:

- **Cost.** One run is 100 customers × 30 days × 5 seeds, so 15,000 model calls. The AI review here uses 4 per run, one per customer group. V2's agent mode never ran against a real provider for this reason ([Theory 2](#theory-2-ai-deciding-each-customers-day-v2)).
- **Same bias, more of it.** Agents inherit the model's habits. More agents give a bigger sample of the model's opinion, not of your market.
- **Harder to check.** A swarm result can't be traced back to an assumption you can change, so a wrong answer teaches you nothing.

Agents are a good fit for one thing: talking to a simulated customer to rehearse an interview. That's on the [Roadmap](#later-only-once-real-data-supports-it), labelled as fiction and kept out of the numbers.

### Why not use internet signals and trends?

Web data is useful when it exists, and the tool reads it through **Find market evidence**. It can't be the main input, for three reasons we measured:

- **New ideas leave few traces.** In V3's 10-company backtest, all 10 runs found too little evidence dated before launch to say anything ([Theory 3](#theory-3-evidence-grounded-personas-and-surveys-v3)). In December 2026, a TutorLoop search kept 1 usable fact; the relevance filter dropped the other 11 results as off-topic.
- **Signals describe the market, not your offer.** Search volume and tuition price lists say parents spend on tuition. They don't say parents will switch to your app, at your fee, this month.
- **Web text is untrusted.** Pages can be off-topic, out of date or written to manipulate a model. Every fact must quote its source, and nothing changes an input until the founder clicks Use.

### So why validate with a simulator?

You shouldn't, and the tool doesn't claim to. **The simulator does not validate an idea. The 14-day test does.** The backtest is at chance, so a PROTOTYPE verdict is not evidence that the idea works.

What the simulator adds is everything around the test:

1. **It makes your assumptions explicit.** Who pays, how much, how often, how much they trust you. Each one is a row you can see and argue with.
2. **It shows which assumption matters most,** by turning each driver off. That tells you which test to run first.
3. **It turns a hope into a bet.** You write down "go at 2 or more of 40, stop below 1" before you see any real data, so you can't move the bar afterwards.
4. **It keeps score.** Every logged outcome is graded against the frozen prediction. After enough tests you'll know whether to trust the tool, which no chat answer or trend chart can tell you.

### When not to use it

- **You already have users or traffic.** Run the real experiment on them. The simulation adds little.
- **You need market size or a revenue forecast.** This tool can't give either.
- **You want to be told whether the idea is good.** The honest answer is "run the test", and the tool will say that every time.

**What comes next** is tracked in the [Roadmap](#8-roadmap).

## 8. Roadmap

This roadmap is the plan for the project. It lists what is built now and what we want to build, and items get checked off as they ship. Each item says why it matters, so contributors can judge whether a change actually serves it. The current gaps are listed in [Known limitations](#known-limitations). When an item ships, update or remove the matching limitation too.

One rule shapes the order: **real observations come before model complexity.** With the backtest at chance, adding more hand-set parameters would make the output look more precise without making it more accurate.

### Built (V4)

- [x] Rule-based simulation of 7 customer states over 30 days, with word of mouth and churn
- [x] Bounded AI review: at most 3 transition changes per segment, each between -1 and +1, always shown beside the rules-only baseline
- [x] Market evidence from public web pages, with quote checks, prompt-injection filtering and founder approval before any input changes
- [x] Founder-set pass rule, frozen when the prediction is published
- [x] Outcome logging with GO / FIX / STOP grades, Brier score, log loss, range coverage and drift
- [x] Correction of the trial-to-use rate after 5 measured tests
- [x] 34-case backtest with frozen predictions and a published score
- [x] Server-side keys, Zod validation, request limits, optional API token and security headers
- [x] Simulation in a Web Worker, JSON backup and CSV export
- [x] Seven pricing models in 20 currencies, optional detail answers (pain, switching, channel, trust kinds, provider side, regulated products) and a price check that sweeps the main price or fee
- [x] AI audit: a plain-language write-up of each run, with the risks the simulation can't see and cited next actions
- [x] **Stable experiment identity.** Publishing gives an idea an experiment ID that survives renames. Corrections only use tests of the same experiment at the same modelled inputs ([calibration.ts](<src/engine/calibration.ts>)).
- [x] **What would change the action.** The distance to each threshold, and single price or channel changes that give a different action on the same seeds ([levers.ts](<src/engine/levers.ts>)).
- [x] **Decision log.** After each graded result the founder records Continue, Change something or Stop, with a reason. It is saved in backups and the CSV.

### Next: fix what the current loop gets wrong

These are known flaws in features that already exist. They are small and add no new hand-set numbers.

- [ ] **Evidence labels beside the headline numbers.** Every number is already labelled assumption, input, AI or measured, but only in the Assumptions tab. Show the label next to the P50, the action and each driver, so nobody reads a hand-set number as a measured one.
- [ ] **Uncertainty in the assumptions, not just the seeds.** The P10 to P90 band only varies the random seed ([simulate.ts](<src/engine/simulate.ts>)). Sample the hand-set rates from stated ranges so the band shows how much the assumptions themselves are unknown.
- [x] **Correction limit matched in both directions.** The correction could cut the model's rate 4× but raise it only 1.5×, which stopped it short in 6 of 9 hidden-answer cases. It now allows 4× either way. Mean error after 5 tests fell from 5.9 to 4.7 points, and the cap now applies in 2 of 9 cases ([calibration.ts](<src/engine/calibration.ts>)).
- [ ] **Assumption risk register.** For each assumption, show its risk, the evidence behind it, and the cheapest test that could prove it wrong. This builds on the existing Assumptions tab and market evidence.

### Then: collect real evidence

- [ ] **Log 5 to 10 real founder outcomes** and publish the calibration, Aaru-style. This will tell us more than any new feature.
- [x] **Grow the backtest to 30 or more cases.** It now has 34, coded by the same frozen rules. Company outcomes mix the idea with execution, funding and timing, so treat the backtest as a sanity check. Real experiments are the evidence that can calibrate the model.
- [ ] **Widen the backtest beyond free consumer apps.** 30 of the 34 cases are free consumer apps, which the five inputs can't tell apart (9 distinct predictions across 34 apps). Add SaaS, marketplaces, B2B, fintech and local services so the inputs vary.
- [ ] **A staged test.** Split the single 40-person test into problem, solution, willingness to pay, activation, retention and economics, each with its own pass mark, so a failed test shows which step failed. Designed but not built: see [Staged test](<docs/staged-test.md>). Build it only once real founder logs show where tests fail.
- [ ] **Score decisions, not just predictions.** Once 10 or more decisions are logged, compare the next test's result after decisions that followed the grade with those that didn't. This is the test of whether the tool helps founders decide better, which a good Brier score alone can't show.

### Later: only once real data supports it

Each of these adds parameters or infrastructure that only pays off once there is data or users to justify it.

- [ ] **Business-model-specific behaviour**, such as marketplace supply and liquidity, B2B decision cycles and SaaS activation, fitted from logged outcomes rather than hand-set.
- [ ] **More market dimensions:** acquisition cost, competition, funding, conversion friction, retention, operational capacity and unit economics. The backtest showed the five current inputs can't tell most apps apart, so new inputs should be ones that differ between real launches.
- [ ] **Shared storage and accounts.** A database-backed `RunStore` ([run-store.ts](<src/lib/run-store.ts>)) with per-user access, replacing browser-only storage.
- [ ] **Shared experiment history.** With consent, pool predictions, decisions and outcomes across founders, so the model is checked against many experiments instead of one founder's. This is where the long-term value is, and it needs shared storage first.
- [ ] **Distributed rate limiting**, needed once a public deployment pays for AI calls. Counts are currently kept per server instance.
- [ ] **Experiment tooling:** landing page and waitlist tests, interview tracking, pricing tests.
- [ ] **AI research help:** competitor research, experiment design and result interpretation, with AI hypotheses clearly separated from observed evidence.
- [ ] **Talk to one simulated customer per group**, MiroFish-style, labelled as fiction and kept out of the numbers.
- [ ] **Research: brain-response pre-test for launch materials ([TRIBE v2](https://github.com/facebookresearch/tribev2)).** Score two versions of a pitch video or ad with TRIBE v2 before a real A/B test, and log the real result beside it. TRIBE v2 predicts average fMRI brain responses, not virality or buying, so this stays out of the adoption numbers. It graduates only if it picks the real winner more often than a simple baseline, such as asking an LLM which version is better, across logged tests. Note: TRIBE v2 is licensed CC BY-NC 4.0 (no commercial use) and needs a GPU service.

### Contributing to the roadmap

Help is welcome on any open item. To pick one up:

1. Open an issue that names the roadmap item and describes your approach, so work isn't duplicated.
2. Keep the change scoped to that item, and add or update tests. `npm test` and `npm run backtest` should both pass.
3. If a change affects predictions, say how. Re-run the backtest and report the score before and after.
4. Check the item off in this README in the same pull request, and update the matching entry in [Known limitations](#known-limitations).

To propose a new item, open an issue explaining the problem it solves and what evidence would show that it worked.

---

# Part 3: Reference

## How it works

### In plain terms

1. **You describe the idea.** Only the market inputs change the rule-based numbers, so two ideas with the same market inputs get the same baseline whatever they are called. The AI review is what reads the wording.
2. **It creates 100 fictional customers** in four groups (Core Urban, Power User, Budget, Late Majority). Each gets five traits with random variation: need, price sensitivity, trust needed, connectedness and engagement. At the start, 8% have heard of the idea.
3. **It plays out 30 days.** Each day, each customer can make one move. The chance of each move starts from a hand-set base rate and is pushed up or down by the drivers, the market inputs, word of mouth from 6 contacts and the AI review.
4. **It repeats with 5 sets of random draws** and reports the middle result (P50) and the range (P10 to P90).
5. **It explains the result** by switching each driver off in turn, picks one action using fixed rules, and builds the plan.
6. **You check it against reality** with Publish and Log outcome.

### System overview

```mermaid
flowchart TB
    subgraph Browser
        UI[React workbench UI]
        Hook[useWorkbench state hook]
        Worker[Web Worker: simulation engine]
        Privacy[Customer data reducer]
        Store[(Run store: localStorage)]
    end

    subgraph Server["Server: Vercel functions / Vite dev middleware"]
        Status[GET /api/status]
        Assist[POST /api/ai-assist]
        Evidence[POST /api/evidence]
        Autofill[POST /api/autofill]
        Guide[POST /api/guide]
        Audit[POST /api/audit]
        Guard[Zod validation, size cap, token check, rate limit, redaction, web safety]
    end

    OpenAI[(OpenAI Chat Completions)]
    Firecrawl[(Firecrawl v2)]

    UI <--> Hook
    Hook -- RunConfig --> Worker
    Worker -- EnsembleResult --> Hook
    UI -- CSV or JSON file --> Privacy -- group counts only --> Hook
    Hook <--> Store
    Hook --> Status
    Hook -- brief, aggregates --> Guard
    Guard --> Assist --> OpenAI
    Guard --> Evidence --> Firecrawl
    Evidence --> OpenAI
    Guard --> Autofill --> Firecrawl
    Autofill --> OpenAI
    Guard --> Guide --> OpenAI
    Guard --> Audit --> OpenAI
```

The simulation never runs on the server. API keys stay on the server.

### One transition

Each profile's chance of making a move on a given day is a logistic function of:

```text
base log-odds for the transition
+ sum of driver effects × driver sensitivity
+ market offsets from who pays, price against its reference, frequency, trust, pain, switching effort, channel and provider coverage (capped per transition)
+ AI segment adjustment (AI-Assisted only, at most 3 per segment, each within ±1)
+ word-of-mouth signal from adopters and churners
+ correction from measured tests (only after 5 of them)
```

Random draws use a seeded generator, and every idea uses the same seed, so the same inputs always reproduce the same run.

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

| # | Driver | # | Driver | # | Driver |
| --- | --- | --- | --- | --- | --- |
| 1 | Workaround Gap | 6 | Switching Cost | 11 | Competitor Pressure |
| 2 | Onboarding Friction | 7 | Core Value | 12 | Support Load |
| 3 | Price Friction | 8 | Channel Reach | 13 | Feature Depth |
| 4 | Social Contagion | 9 | Habit Formation | 14 | Referral Incentive |
| 5 | Trust Blocker | 10 | Trigger Events | 15 | Segment Fit Gap |

Depth 5 uses the first 5, depth 10 the first 10 and depth 15 all of them. A driver's contribution is the change in mean day-30 active share when it is switched off. Interactions are not separated.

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

The thresholds are in `VERDICT_RULES` in [src/engine/simulate.ts](<src/engine/simulate.ts>). They were chosen by hand, not fitted to outcomes.

**What would change the action.** After each run, the plan and the report show how far the result is from each threshold, for example "the median is 8.0%, 2.0 pts short of the 10.0% that lifts it out of TRIM". They also show single changes that give a different action on the same seeds. The check tries the price check's 7 prices and each way of reaching people, and keeps the nearest price in each direction plus any channel that changes the action, up to 4 lines. It reuses the run's seeds and costs about 60% of the run's time, off the main thread ([levers.ts](<src/engine/levers.ts>)). It shows how the rules respond, not what customers would do.

### Scoring

For an outcome with `k` conversions out of `n` exposed and a predicted rate `p` (the share of reached profiles active or paying on the same day):

```text
Brier      = (k·(p − 1)² + (n − k)·p²) / n
LogLoss    = −(k·ln p + (n − k)·ln(1 − p)) / n
Covered    = observed rate within [P10, P90]
Grade      = GO if k ≥ goAt·n/40, STOP if k < stopBelow·n/40, otherwise FIX
Drift      = mean(observed − predicted) over measured outcomes
Abstention = share of saved runs with no measured outcome
Correction = median(observed / predicted) over ≥ 5 measured tests of one idea, limited to [0.25, 4]
```

The price survey's range runs from where "too cheap" meets "expensive" up to where "bargain" meets "too expensive" (Van Westendorp), with linear interpolation between answers. It is computed in [src/engine/price-survey.ts](<src/engine/price-survey.ts>).

### Market evidence

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as /api/evidence
    participant F as Firecrawl
    participant O as OpenAI

    B->>S: brief, readPages
    S->>F: 3 searches, restricted sites excluded (page text only if readPages)
    F-->>S: results
    S->>S: Drop restricted, off-topic and injection-like results, wrap page text
    S->>O: 1 call: facts with exact quote, stance and optional input change
    O-->>S: facts
    S->>S: Keep a fact only if its quote is in its source, clamp every change
    S-->>B: facts, all pending, plus counts of what was filtered
```

| Fact says | Suggested change | Limit |
| --- | --- | --- |
| What people pay today, with a number in the quote | "They pay today / month" | $1 to $100,000 |
| Safety, privacy, scam or trust worries | Turn on trust risk | — |
| How often the problem happens | "How often the problem comes up" | daily to rarely |
| Workaround gap, price objections, distrust, switching cost, triggers, competitors | That driver's slider | 0.5× to 1.5× |

Accepted facts (claim and quote only) are passed to the AI review. Each **Find market evidence** click costs about 6 Firecrawl credits (about 12 with **Read full pages**) and 1 model call.

## Privacy and safety

- **Customer data stays in the browser.** CSV or JSON files under 1 MB with 10 to 10,000 rows are reduced to counts by status, activity band and feature band. Groups under 5 rows roll into Other, and fields that look like names, emails, phones or IDs are dropped. Nothing from the file is sent anywhere.
- **Keys stay on the server.** They never use the `VITE_` prefix, and the server never accepts a provider key from a request.
- **Inputs are validated** with Zod, bodies over 64 KB are rejected, and only POST is accepted (GET for `/api/status`).
- **Text is redacted.** Emails, phone numbers and card-like numbers are replaced before any text reaches OpenAI or Firecrawl.
- **Fetched web content is untrusted.** Restricted sites are skipped, results sharing fewer than 2 topic words with the query are dropped, pages that look like prompt injection are withheld, and page text is wrapped in delimiters it can't close. OpenAI and Firecrawl calls have timeouts and response size caps, and provider error bodies are never passed through.
- **Optional shared token.** With `CRUCIBLE_API_TOKEN` set, every POST route requires `Authorization: Bearer <token>`, compared in constant time. Users enter the token under **Advanced** (the field appears only when the server asks for one). It is kept in `sessionStorage`, so it is cleared when the tab closes and is never saved with runs or backups.
- **Per-address limits** per 10 minutes: 10 AI reviews, 6 evidence searches, 6 auto-fills, 30 Run Guide questions and 10 audits. They are kept in memory, so each server instance counts separately. They slow abuse but are not a security boundary.
- **CSV export** escapes cells a spreadsheet would run as formulas.
- **Security headers.** [vercel.json](<vercel.json>) sets a same-origin Content-Security-Policy, HSTS, `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy and a Permissions-Policy. [e2e/csp-check.mjs](<e2e/csp-check.mjs>) fails on any violation.

## Project structure

```text
api/                     Serverless function entry points: status, ai-assist, evidence, autofill, guide, audit
server/
  handlers.ts            AI review, Run Guide and AI audit (with reference checks), status, rate limits
  evidence.ts            Market evidence: searches, fact extraction, quote check, stance
  autofill.ts            Website auto-fill: URL checks, one scrape, one model call
  web-safety.ts          Restricted sites, relevance filter, injection check, guarded fetch
  http.ts  openai.ts     Validation, token, redaction, errors; strict-schema OpenAI call
  vite-api.ts            Serves the same handlers during `npm run dev`
src/
  engine/
    simulate.ts          Ensemble runner, transitions, word of mouth, verdict, seed ranges, noise labels
    drivers.ts market.ts The 15 drivers; market inputs and their offsets
    assumptions.ts       Every number with its source
    advice.ts            Plain-language plan and the pass rule
    calibration.ts       Brier, log loss, grades, ledger, experiment grouping, correction factor, decisions, CSV
    correction.ts        Fits the trial-to-use shift for a correction
    levers.ts            What would change the action: threshold distances and single-input changes
    price-survey.ts      Four-question price survey range
    stories.ts           Example customer paths and rule-based findings
    evidence.ts          Accept, ignore and undo market facts
    privacy.ts pricing.ts run-guide.ts run-context.ts next-steps.ts rng.ts worker.ts types.ts
  components/            Workbench panels, dialogs, report, command palette
    charts/              Adoption chart, net flow, states, causal driver graph (driver-dag.tsx)
  hooks/use-workbench.ts App state, worker, saving, API calls
  lib/run-store.ts       Saved runs, backup and restore (localStorage, Supabase-ready)
backtest/                34-case backtest: cases, outcome key, frozen predictions, score
e2e/                     Browser flows, evidence flows, AI calibration, screen sizes, CSP check
```

## Configuration and API

All variables are server-side only.

| Variable | Used for | Default |
| --- | --- | --- |
| `OPENAI_API_KEY` | AI-Assisted runs, Run Guide answers, market evidence, website auto-fill, AI audit | — |
| `OPENAI_MODEL` | Fast model: Run Guide answers and website auto-fill | `gpt-4.1-mini` |
| `OPENAI_STRONG_MODEL` | Strong model: the AI review, market evidence and the AI audit. Reasoning models (gpt-5 and later, o-series) run at low reasoning effort with 4,000 extra output tokens for their reasoning. | `gpt-6-luna` |
| `FIRECRAWL_API_KEY` | Market evidence and website auto-fill | — |
| `CRUCIBLE_API_TOKEN` | Requiring a bearer token on POST routes | Not set |

| Route | Method | Body | Returns |
| --- | --- | --- | --- |
| `/api/status` | GET | — | `{ ai, firecrawl, tokenRequired, aiCallCap, guideCap }` |
| `/api/ai-assist` | POST | `{ brief, depth, maxCalls?, facts? }` | `{ segmentAdjust, rationale, calls, cap }` |
| `/api/evidence` | POST | `{ brief, readPages? }` | `{ searchedAt, queries, readPages, facts, dropped, filtered }` |
| `/api/autofill` | POST | `{ url }` | `{ url, fields, market, readAt, injectionWarning }` |
| `/api/guide` | POST | `{ question, history, asked, context }` | `{ answer, inScope, refs, unmatched, used, cap }` |
| `/api/audit` | POST | `{ context }` | `{ summary, blindSpots: [{ area, risk, why }], checkFirst, suggestions: [{ action, why, kind, refs, unmatched }], take, dropped, unmatched }` |

Errors return `{ error }` with status 400, 401, 405, 413, 429, 502 or 504.

**Run Guide limits** (in `GUIDE_LIMITS` in [server/handlers.ts](<server/handlers.ts>)): 20 AI questions per idea, 30 per address per 10 minutes, 300-character questions, the last 4 turns sent, a 12,000-character run summary and 300 output tokens. At gpt-4.1-mini prices, 20 questions cost about $0.03.

## Testing

```bash
npm test             # 133 engine and server tests, providers mocked
npm run check        # type check
npm run backtest     # backtest harness
npm run accuracy     # hidden-answer and sanity tests on synthetic logs, no network
npm run dev          # then, in another terminal:
npm run e2e          # 29-step browser test (E2E_LIVE=0 skips the live steps)
npm run e2e:live     # two live ideas in all three modes, about 14 OpenAI calls
npm run accuracy:live  # three ideas in all modes, AI 3 times each, about 45 OpenAI calls
npm run accuracy:ui    # HomeSwarm in all three modes in the browser, 4 OpenAI calls
node e2e/journey.mjs      # 16-step founder journey: SGD commission, every detail answer, AI audit
node e2e/evidence.mjs     # 8 market evidence flows with a fixed response
node e2e/controls.mjs     # 12 checks on chart, panel and dialog controls
node e2e/screenshots.mjs  # regenerates the README screenshots in docs/
node e2e/token.mjs        # 4 API token flows with a routed server
node e2e/responsive.mjs   # 12 screen sizes
node e2e/csp-check.mjs    # security headers on the production build
npm run calibrate:ai      # 6-idea AI review test, 48 OpenAI calls
```

The latest results are in [Test results](<docs/test-results.md>).

- **Engine tests:** reproducibility, verdict rules, the privacy filter, CSV upload and the template, market inputs and every pricing model and currency, pass rules and grades, the correction, backup and restore, the price check and survey, and the run context sending only the readable price.
- **Server tests:** call caps, the 3-change limit, redaction, the token check, rate limits, market evidence safety checks, website auto-fill, every Run Guide limit, the already-counted list and the AI audit's checks. `fetch` is mocked.
- **Browser tests:** [flows.mjs](<e2e/flows.mjs>) plays HomeSwarm end to end. [journey.mjs](<e2e/journey.mjs>) checks that the price and currency reach every output and that the audit and regulated answer leave the result unchanged. [live.mjs](<e2e/live.mjs>) runs two ideas through all three modes with real AI.
- **Accuracy tests:** [synthetic-logs.ts](<e2e/accuracy/synthetic-logs.ts>) writes messy Stripe, usage and waitlist exports from hidden customer behaviour and converts them as a founder would. [hidden-answer.test.ts](<e2e/accuracy/hidden-answer.test.ts>) scores forecasts and the correction against the hidden answer. [sanity.test.ts](<e2e/accuracy/sanity.test.ts>) checks directions, repeats and the AI's limits. [live-modes.test.ts](<e2e/accuracy/live-modes.test.ts>) runs the live AI and scores each audit. All fail on any browser console error, except 429s from the app's own rate limiter on a quick re-run.

## Deploying

CrucibleFish has two parts, and any host that can serve both works:

- **The app** is static files. `npm run build` writes them to `dist/`. Serve them with a fallback to `index.html` for any path that isn't a file or under `/api/`.
- **The API** is six small functions in [api/](<api/>) (`GET /api/status`, and `POST` for `ai-assist`, `evidence`, `autofill`, `guide` and `audit`). Each takes a standard web `Request` and returns a `Response`, so they run on any platform with web-standard functions, or behind a small Node server. Allow up to 60 seconds per request for the AI calls.

Without the API, Baseline and Customer Data still work; the AI and web features stay off.

**On any host:**

1. Set `OPENAI_API_KEY` and `FIRECRAWL_API_KEY` as server-side environment variables. Never give them a `VITE_` prefix, which would put them in the browser bundle.
2. Set **`CRUCIBLE_API_TOKEN`**. Without it, anyone with the URL can spend your API credits. Also set monthly spending limits in your OpenAI and Firecrawl accounts.
3. Send the security headers listed in [vercel.json](<vercel.json>): the Content-Security-Policy, HSTS, `nosniff`, `X-Frame-Options: DENY` and the others. `node e2e/csp-check.mjs` checks a build against them.

**Vercel** needs no extra setup: [vercel.json](<vercel.json>) already holds the build, the fallback and the headers, and files in `api/` become functions.

Share the token only with people who should spend your credits. They enter it once per tab under **Idea & Data → Advanced → API access token**. Until they do, AI and web features show "This server needs an API access token".

## Known limitations

Where a limitation has a planned fix, the link points to its place in the [Roadmap](#8-roadmap).

- **The model's values are assumptions.** Base rates, driver effects, market offsets and verdict thresholds are hand-set. The Assumptions tab shows this row by row. Roadmap: [collect real evidence](#then-collect-real-evidence).
- **The baseline rules are at chance on the 34-case backtest** (8 of 18 calls, AUC 0.42). The five inputs can't tell most free consumer apps apart. Use the verdict to choose a test, not to predict success. Roadmap: [grow the backtest and log real outcomes](#then-collect-real-evidence).
- **The AI review is checked on 6 hand-written ideas only**, and the action can still flip on borderline ideas. It credits concrete answers to a counted risk, such as background checks, but whether a step is concrete enough is the model's judgement.
- **Customer Data pulls results toward the model's own rates.** On synthetic logs it forecast 17% to 21% for customers really heading to 4% to 7%, and too low for strong ones. Assuming nothing changes was more accurate (4.7 against 8.6 pts error). Use it to compare ideas or changes, not as a forecast ([details](<docs/test-results.md#accuracy-and-usefulness-tests>)).
- **The P10 to P90 band only shows random variation.** It leaves out uncertainty about the hand-set rates, so it looks more certain than it is. On synthetic logs it held the hidden answer in 4 of 9 cases. Roadmap: [uncertainty in the assumptions](#next-fix-what-the-current-loop-gets-wrong).
- **The noise label is a rule of thumb** (seed agreement and a 1-point floor), not a significance test.
- **The correction moves one rate** (trial to regular use) and needs 5 measured tests of the same idea at the same inputs. Runs published before experiment IDs existed are grouped by name, so two different ideas saved under one name before then can still mix.
- **"What would change the action" tries only price and channel**, one at a time. Two changes together, or other inputs, can also change the action, and the lines describe the rules, not real customers.
- **Decisions are recorded but not yet scored.** Whether following the grade works better needs 10 or more logged decisions. Roadmap: [score decisions](#then-collect-real-evidence).
- **The price survey shows stated prices**, not observed buying.
- **Prices are judged by one hand-set rule.** Each price becomes a monthly figure per buyer, and each doubling above the reference makes paying less likely. One-time prices are spread over 12 months, and exchange rates are fixed in the app, not looked up. The price check can say which of 7 prices the rule favours, not what a market will pay.
- **The detail answers are hand-set offsets.** Pain, switching effort, channel, trust kinds and the provider side each move fixed rates by fixed amounts. None is fitted to data, and the backtest predates them.
- **Region and age band in customer data don't change the rule-based numbers.** They pass the privacy filter ([privacy.ts](<src/engine/privacy.ts>)) only so the file loads; the simulated population ignores them.
- **Saved runs live in one browser.** Use Back up runs. The `RunStore` interface is ready for a shared store. Roadmap: [shared storage and accounts](#later-only-once-real-data-supports-it).
- **Rate limits are per server instance.** Each instance counts separately. Roadmap: [distributed rate limiting](#later-only-once-real-data-supports-it).
- **The AI audit's risks are not checked.** It names laws and platform rules from the model's own knowledge, with no search behind them, so it can miss a rule or describe one wrongly. Treat each risk as a question for a lawyer or the platform's policy page.
- **Talking to a simulated customer is not built.** It was deferred: it would be fiction by design and would have to stay out of the numbers. Roadmap: [later](#later-only-once-real-data-supports-it).
