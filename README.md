# <img src="public/favicon.svg" width="24" height="24" alt="" style="vertical-align: middle" /> CrucibleFish

CrucibleFish is a research workbench for founders. You describe a startup idea, and it simulates how a group of fictional customers might move from never hearing about it to paying for it, or leaving, over 30 days. It then recommends one next action and one real-world test, with a pass mark you set before the test runs.

No amount of simulated data beats real market data. CrucibleFish is a tool for forming hypotheses and running experiments, not a forecast. Simulated customers follow hand-set rules. A result does not show real purchase intent, willingness to pay or market size. The app makes you save a prediction *before* you test it, then log what really happened, so you can see over time how well the model calls things.

Think of it the way a quant treats a trading idea: model the behaviour, try scenarios, find which assumption the result leans on, and only then put money in. The difference is that a quant's model has been backtested against real markets. CrucibleFish's hasn't yet (its [34-case backtest](<docs/experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>) is at chance), so it tells you which bet to test first and how small a test will do. The real market has the final say.

Earlier versions let an AI play the customers, and results landed at 42% to 49% Day-14 activity whatever the idea ([Theory 1](<docs/research-study.md#theory-1-ai-written-customers-v1>)). So the customers now follow fixed rules, and the AI only nudges them within set limits, with the rules-only result always shown beside it.

**What it's for:**

- Stress-test customer groups, offers, prices and channels before spending on them.
- See what helps and hurts the result, such as trust, switching cost and onboarding friction, and which hand-set assumption the call leans on most.
- Get the cheapest real test for that assumption, with pass marks set in advance.
- Compare two versions of an idea, or a planned change, side by side.
- Log real results so the next run starts from what really happened.

Existing businesses can use the same loop for a new product, price or customer group, starting from their own customer data. That mode pulls results toward the model's built-in rates, so use it to compare options, not to forecast ([details](#known-limitations)).

**Ongoing tests with real builds.** We are running CrucibleFish on real products from a network of builders, publishing each prediction before the real test and logging what happened. Results will be added here and in [docs/test-results.md](<docs/test-results.md>) from time to time, as each test finishes.

Part 1 shows how to use it, with two worked examples and the [latest test results](#test-results) for each run mode. Part 2 is the roadmap, and Part 3 is the technical reference. The research study (the four versions, the theories we tried, what the experiments showed and the decisions that followed) is in [docs/research-study.md](<docs/research-study.md>).

<table align="center"><tr><td align="center">
<img src="docs/workbench.png" alt="HomeSwarm example run" width="720" />
<br /><sub>The workbench after a run: the action and numbers on top, the 30-day chart, and the plan in the side panel</sub>
</td></tr></table>

*Example run: **HomeSwarm**, home-service robots delivered by self-driving vans in San Francisco, at $300/month. See [Example run](#example-run-homeswarm).*

---

## Contents

**Part 1: Using CrucibleFish**

- [Quick start](#quick-start)
- [How to use it](#how-to-use-it)
- [Example run: HomeSwarm](#example-run-homeswarm), and a [second example](#second-example-smokecircle)
- [Test results](#test-results): how well it forecasts a hidden answer, what the AI changes and whether the audits are safe, with every suite in [docs/test-results.md](<docs/test-results.md>)

**Part 2: [Roadmap](#roadmap)**, with the research study in [docs/research-study.md](<docs/research-study.md>): [four versions](<docs/research-study.md#3-four-versions>), [theories we tried](<docs/research-study.md#4-theories-we-tried>), [experiments](<docs/research-study.md#5-experiments-and-results>) and [why not just ask an AI](<docs/research-study.md#why-not-just-ask-chatgpt-or-another-ai>)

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

Open http://localhost:4740. The page opens on a sample run of **FixFinder**, a background-checked home-services marketplace in Singapore at S$15/month, booked weekly. It gives **WAIT BEFORE PIVOT** at 18.0% day-30 active, and the same action at depth 5, 10 and 15, 5 or 8 seeds, and 100, 200 or 400 profiles. Its "If rates are off" range (11.0% to 24.4%, WAIT BEFORE PIVOT in 16 of 24) and its risk register (2 high-risk rates) show how much that call rests on hand-set rates. The [example run](#example-run-homeswarm) below uses a different idea, HomeSwarm, typed in by hand.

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

`npm test` runs the engine and server tests, and `npm run build` makes a production build in `dist/`. Every other test command is listed in [Testing](#testing).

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
    H --> I[From the first test: correct the rates]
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

- **They pay today / month** (optional, right under the price): what customers spend on their current option. Every price is judged against it when it's set.
- **How often the problem comes up:** daily, weekly, monthly or rarely.
- **More detail** (optional; empty means the middle answer): how painful the problem is, the effort to switch, how you'll reach the first users (own network, communities, paid ads or direct sales), what customers trust you with (money, home access, children, health, personal data), and for marketplaces the provider side (providers needed, signed up at the start, how easy they are to sign up).

Step 1 also asks about any **regulated products** you sell, advertise or help people use (tobacco or vapes, alcohol, gambling, medicine, finance, weapons, adult content). Like the idea description, this doesn't change the numbers. It tells the AI audit to check legal, app store and ad rules, and the report shows a warning.

A line under the price shows what the model compares, for example "15% of each S$80 order, paid by the provider works out to S$80/month per buyer, compared with S$80/month (the order spend without your fee)". Each price is judged against what they pay today if you give it, otherwise the order value for a commission, otherwise a typical price for the buyer type. Every rule behind these answers is hand-set and listed in the Assumptions tab.

<table align="center"><tr><td align="center">
<img src="docs/pricing-models.png" alt="Market inputs for a commission in SGD, with the fee check" width="260" />
<br /><sub>Market inputs for a commission priced in SGD</sub>
</td></tr></table>

**Not sure on price?** **Check 7 prices** re-runs the setup at 7 values of your main price (or 7 fee rates for a commission) plus yours, and shows the share paying on day 30 and the simulated revenue per 1,000 people in your currency. **Set price** on a row applies it. Prices within one simulated customer of the best are named as ties, because smaller gaps are noise. When the provider pays a commission and no provider side is set, it says it can't pick a fee, since buyers never see that fee. It runs locally, with no AI calls.

### 2. Set your pass rule

Under **Your pass rule**, decide before testing what counts as a pass in a 14-day test: **go at** N or more, **stop below** M. The test has 40 people unless 40 would put the go mark at 1 or 2, which a person or two either way could flip. Then it grows to the smallest size, in steps of 10 up to 400, where the go mark is 5 or more, and the plan says why and what reaching that many people costs. Marks you type yourself keep the test size they were set at. Enter what reaching one person costs you (ads, outreach time, samples) and how many months a customer stays (default 6), and the marks come from break-even: go when enough pay to cover the cost of reaching everyone in the test, stop below half of that. This is the recommended default, because it says what the business needs rather than what the model guesses. Without a cost, the model suggests marks from its own range. You can always set your own. Publishing freezes the rule, so the result can't move the bar.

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
<img src="docs/action-help.png" alt="The five actions explained in the app" width="300" />
<br /><sub>Click ⓘ next to the action to see what each one means</sub>
</td></tr></table>

#### Reading the numbers

These are the numbers shown beside the action:

| Label | What it means |
| --- | --- |
| **P50 active** | The middle result: the share of simulated customers still using or paying on day 30 |
| **P10–P90** | 8 in 10 simulated runs end inside this range. It only varies the random seed, so it shows run-to-run noise, not whether the hand-set rates are right |
| **If rates are off** | The same idea re-run 24 times with every hand-set daily rate moved by up to about ×1.5 either way. It shows the day-30 range and how many of the 24 keep the same action, for example "PROTOTYPE in 9/24". A low count means the action rests on the hand-set rates |
| **Hand-set rules** label | What the action and P50 rest on: **Hand-set rules**, **Hand-set + AI review** or, after you log tests, **Corrected by N tests**. Hover for what is still hand-set. Driver strengths are always marked **Hand-set** |
| **Baseline** | On AI-Assisted runs, the result without the AI review, so you can see what the AI added |
| **Brier** | After you log a real test, how far the prediction was from what happened. 0 is perfect; lower is better |

For example, "P50 active 8.0%, P10–P90 5.4% – 12.6%" means that in the middle run, 8 of every 100 simulated customers were still active on day 30, and most runs ended between about 5 and 13.

#### Simulated, not real

> These are simulated customers following set rules, not real demand. The 14-day test with real people is what decides.

Every number above comes from simulated customers following rules we set by hand. Nobody real has seen your idea yet. The rules were not fitted to real launches, and on the 34-case [backtest](<docs/experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>) they did no better than chance. So whatever the action, the next step is the same: offer the idea to real people for 14 days (40, or more when the plan says so), then use **Log outcome** to compare what happened with the prediction.

#### The screen in more detail

- **Summary strip:** the action with its evidence label, the numbers above, the change since day 7, and the **If rates are off** range.
- **Main chart:** active share (using + paying) per day. The line is P50 and the band P10 to P90. The Y axis fits the visible data. **W** marks the word-of-mouth peak. Drag to zoom; the lower charts follow the same days.
- **Lower left:** **Net flow** (daily gains against losses, with a 5-day average) or **States** (how profiles split across the seven states).
- **Lower right:** **Impact** shows how many points of day-30 active share each driver accounts for, measured by turning it off on its own. The effects overlap, so they don't add up to P50. The **Hand-set** label on the header is a reminder that driver strengths are never measured. Each row has a sensitivity slider (0× to 2×) that re-runs locally. **Graph** shows Offer (and Change, when there is one) → driver → awareness, trial, activation, paid and retention. Edge width shows effect strength, blue helps and red hurts. Click a driver to adjust its sensitivity, and **Reset** puts every slider back to 1×. The graph button on the tool rail and **Show causal driver graph** in Ctrl K open it too. The **ⓘ** next to the pane title explains how to read either view; hover over it, or click or tap to keep it open.

<table align="center"><tr><td align="center">
<img src="docs/views.png" alt="Cohort states and the causal driver graph" width="560" />
<br /><sub>How customers split across states, and the driver graph</sub>
</td></tr></table>

### 5. Read the plan

Every run gets a plain-language plan at the top of the Run Guide tab and the report. It covers what the result means, the two drivers that help most and the two that hurt most (each with a concrete fix), and one 14-day test built from your target users, workaround and price. The fixes and the way to offer the test depend on **Who pays**: a developer tool is told to make the first result take one command and to say what it can read, a small business to set it up for them on a call, an enterprise to run a pilot with one team. Consumer ideas are split in two. An in-person service (one with providers, a home or children trust risk, or offer text such as cleaning, tutoring or bookings) is told to deliver it by hand and offer a supervised first visit. Any other consumer idea is treated as an app: offer a clickable prototype, cut sign-up from the first use, and show reviews and a privacy note. The test size comes from your pass rule (see above), and the plan ends with its go and stop counts. If the go mark is still 1 or 2 at 400 people, or you typed small marks yourself, a yellow note says one person more or less would change the grade and how many people would make the go mark about 5 (up to 2,000).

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
<img src="docs/plan.png" alt="Plain-language plan" width="560" />
<br /><sub>The plan: what helps, what hurts, and one 14-day test</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="docs/what-would-change.png" alt="What would change WAIT BEFORE PIVOT for HomeSwarm" width="400" />
<br /><sub>What would change the action, for HomeSwarm</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="docs/audit.png" alt="AI audit of the HomeSwarm run" width="260" />
<br /><sub>The AI audit of the HomeSwarm run</sub>
</td></tr></table>

### 6. Dig in

- **Watchlist:** each customer group's day-30 range across seeds, with a "weakest" label only when ranges don't overlap. It also shows individual profiles with their 30-day history.
- **Assumptions:** at the top, **Which assumptions matter most** ranks the 9 hand-set daily rates for this run. Each rate is moved on its own about ×1.5 lower and higher, and the row shows day-30 active at each end. **High** means it moves day-30 active by 5 points or more, or by 2 or more and changes the action. **Medium** means 2 points or more, or a change of action from a smaller move, which only says the result sits on a threshold. Each row says what the rate rests on and gives the cheapest real test for it, for example "give 10 people the first version and count how many use it again in their second week". Below that is every number the simulation uses, tagged **assumption**, **your input**, **AI** or **measured**.
- **Run Guide:** a chat limited to this run. AI answers list the days, groups, drivers and profiles they rely on, and the server keeps only references that exist in the run. Any number in an answer that isn't in the run's data is flagged in red. Profile questions such as "P-014" are answered by exact lookup, with no AI call.
- **Market evidence:** **Find market evidence** runs three searches (what people pay, what they complain about, recent demand). Each fact quotes its source, is marked as supporting or contradicting the idea, and may suggest an input change you can **Use**, **Ignore** or **Undo**. Nothing changes until you click Use.
- **Ctrl K** (or Cmd K) opens a command list for every main action.

<table align="center"><tr><td align="center">
<img src="docs/risk-register.png" alt="Risk register for HomeSwarm" width="380" />
<br /><sub>Which assumptions matter most, for HomeSwarm: "Tries it" and "Hears about it" each move day-30 active by 5 points or more</sub>
</td></tr></table>

<table align="center"><tr><td align="center">
<img src="docs/market-evidence.png" alt="Market evidence panel" width="280" />
<br /><sub>Market evidence, each fact with its quoted source</sub>
</td></tr></table>

### 7. Publish, test, log, report

1. **Publish** saves the run, its prediction and the pass rule.
2. Run the test from the plan. [First real test](<docs/first-real-test.md>) is a printable checklist and tracking sheet for it.
3. **Log outcome** records the people exposed, how many became active or paying, and the window. Mark it **Measured** (scored) or **Estimated** (kept, not scored). You can add an optional **price survey**: four prices per person (too cheap to trust, a bargain, expensive but worth considering, too expensive). With 5 or more answers it shows the acceptable range people stated. Each outcome is graded **GO**, **FIX** or **STOP** against the frozen rule, scaled to the group size, and scored with Brier and log loss. When the result is within luck of a mark (its 80% interval crosses it), the grade is labelled **too close to call**, with roughly how many people a test would need to settle it. Log as many tests per run as you like.
   If you log a measured result before its window has passed since publishing (for example a 14-day result 3 days after you published), the dialog warns "Only 3 days since you published this prediction" and the button changes to **Save anyway**. A result saved anyway is still graded and scored, and is marked **logged on day N** in the results list, the report and the `loggedOnDay` column of the Outcomes CSV. Estimated results skip the check.
   Under each result, **Your decision** records what you did next: **Continue**, **Change something** or **Stop**, with an optional one-line reason. The option the grade points to is marked. The decision never changes the score. It is kept so that, over time, you can see whether following the grade led to better results.
4. From the **first measured test**, **Re-run with this correction** shifts the trial-to-use rate toward your results. The factor is (people converted + 4) ÷ (people the model expected + 4), summed over your tests, so one small test moves the model part of the way and more tests move it further (limited to 0.25× to 4×). Each test is compared with the prediction at its own price and inputs, so tests at an earlier price still count after you change it. It creates a new run, and the original prediction stays as it was. Publishing gives an idea an experiment ID that it keeps if you rename it.
   <table align="center"><tr><td align="center">
   <img src="docs/log-outcome.png" alt="Log real outcome with a recorded decision" width="300" />
   <br /><sub>Logging 9 of 120 for HomeSwarm, graded FIX, with the decision recorded</sub>
   </td></tr></table>
5. **Back up runs** (JSON) and **Outcomes CSV** protect your results. Runs live only in this browser. **Restore** merges a backup without deleting anything. After you publish or restore, the app asks the browser to keep its storage when disk space runs low. Browsers may say no, and clearing browser data still deletes everything, so keep the backup file.
6. **Compare runs**, in the saved-runs menu or the command palette (Ctrl K), shows two saved runs side by side. It lists only the inputs that differ (price, channel, correction, mode and so on), then the action, the day-30 P50, P10 and P90, each customer group's day-30 share and the five driver contributions that moved most. It opens on the run in view and the run it came from, such as a corrected re-run and its original. The earlier run is always Run A, and changes under half a point show as no change.
7. **Export PDF** opens the report. A line under the title gives the date and run ID and says whether the prediction was published before the test. The **Summary** comes first: what happened (the simulation's call, where the simulated customers ended up on day 30, the strongest pull each way, which customer group responded best and least, what would change the call, how often the action holds when the hand-set rates are off, and what moved since the last run of this idea), real results with their grades and your decisions, whether the model has been too optimistic or pessimistic for this idea, up to four next steps (the first one says how many of the test group the model expects to convert; before any real test, one of them is the cheapest check of the riskiest hand-set rate), and how far to trust it. Fixed rules write it from the run and your saved runs, so it is the same every time and works without AI. **Write it up with AI** (when the server has a key) makes one call that rewrites those same lines into a headline, two or three sentences and the top steps. It works with no real tests logged: it then leads with what the simulation found and ends by saying the customers are simulated and the numbers are a bar to beat, not a forecast. The AI gets only those lines plus your first-users and offer text, which it may use only to word the steps for your product. It never sees the run, and any number it writes that isn't in the lines is flagged. Then the plan, a warning when you ticked a regulated product, the AI audit if you asked for one, then more tests, the chart with a key for its markers, what each driver adds (the full list; it scrolls on screen), example customer paths, patterns in the run, evidence, real outcomes, the high and medium rows of the risk register, and the assumptions table. Each pattern that points at a day has a **See day N** link, which returns to the workbench with the chart zoomed around that day.

### On phones and tablets

| Screen width | Layout |
| --- | --- |
| 1280px and up | Tool rail, charts and side panel side by side. Drag the panel's left edge to resize it, and the line under the adoption chart to share height with the charts below (arrow keys work on both; double-click resets). The layout switch in the top bar, or Ctrl+Alt+1/2/3, shows charts and panel, charts only or panel only. Sizes are kept in this browser. |
| 1024 to 1279px | Same, with the chart view controls above the chart. |
| Under 1024px | Two tabs: **Results** and **Idea, data & guide**. Charts stack. |

<table align="center"><tr><td align="center">
<img src="docs/layout-charts.png" alt="Charts-only layout" width="560" />
<br /><sub>Charts-only layout</sub>
</td></tr></table>

<table align="center"><tr>
<td align="center"><img src="docs/mobile-results.png" alt="Results on a phone" width="200" /><br /><sub>Results</sub></td>
<td align="center"><img src="docs/mobile-panel.png" alt="Idea and data on a phone" width="200" /><br /><sub>Idea, data &amp; guide</sub></td>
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
<img src="docs/price-check.png" alt="Price check" width="560" />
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
<img src="docs/report.png" alt="HomeSwarm decision report" width="560" />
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

*All the accuracy numbers come from customer behaviour we wrote ourselves. They test whether the tool reads and updates on evidence correctly, not whether it predicts real markets.*

---

# Part 2: Roadmap

The research behind this version, including the four earlier versions, the theories we tried and why not just ask an AI, is in [docs/research-study.md](<docs/research-study.md>).

## Roadmap

This roadmap is the plan for the project. It lists what is built now and what we want to build, and items get checked off as they ship. Each item says why it matters, so contributors can judge whether a change actually serves it. The current gaps are listed in [Known limitations](#known-limitations). When an item ships, update or remove the matching limitation too.

One rule shapes the order: **real observations come before model complexity.** With the backtest at chance, adding more hand-set parameters would make the output look more precise without making it more accurate.

### Built (V4)

- [x] Rule-based simulation of 7 customer states over 30 days, with word of mouth and churn
- [x] Bounded AI review: at most 3 transition changes per segment, each between -1 and +1, always shown beside the rules-only baseline
- [x] Market evidence from public web pages, with quote checks, prompt-injection filtering and founder approval before any input changes
- [x] Founder-set pass rule, frozen when the prediction is published
- [x] Outcome logging with GO / FIX / STOP grades, Brier score, log loss, range coverage and drift
- [x] Correction of the trial-to-use rate from the first measured test, carried across price and input changes
- [x] 34-case backtest with frozen predictions and a published score
- [x] Server-side keys, Zod validation, request limits, optional API token and security headers
- [x] Simulation in a Web Worker, JSON backup and CSV export
- [x] Seven pricing models in 20 currencies, optional detail answers (pain, switching, channel, trust kinds, provider side, regulated products) and a price check that sweeps the main price or fee
- [x] AI audit: a plain-language write-up of each run, with the risks the simulation can't see and cited next actions
- [x] **Stable experiment identity.** Publishing gives an idea an experiment ID that survives renames. Corrections only use tests of the same experiment at the same modelled inputs ([calibration.ts](<src/engine/calibration.ts>)).
- [x] **What would change the action.** The distance to each threshold, and single price or channel changes that give a different action on the same seeds ([levers.ts](<src/engine/levers.ts>)).
- [x] **Decision log.** After each graded result the founder records Continue, Change something or Stop, with a reason. It is saved in backups and the CSV.
- [x] **Correction limit matched in both directions.** The correction could cut the model's rate 4× but raise it only 1.5×, which stopped it short in 6 of 9 hidden-answer cases. It now allows 4× either way. Mean error after 5 tests fell from 5.9 to 4.7 points, and the cap now applies in 2 of 9 cases ([calibration.ts](<src/engine/calibration.ts>)).
- [x] **Test size from your numbers.** The real test grows from 40 people, up to 400, until the go mark is at least 5, from break-even or the model's expected rate, and the plan says why and what it costs ([advice.ts](<src/engine/advice.ts>)).
- [x] **Advice worded for who pays.** Fixes and the way to offer the test differ for developer, small business and enterprise buyers. Consumer wording is unchanged, and so are the numbers.
- [x] **Report summary.** Fixed rules write what happened and what to do next. An optional AI rewrite may use only those lines.
- [x] **Compare two runs.** Inputs that differ, the action, headline numbers, customer groups and the drivers that moved most, side by side ([compare.ts](<src/engine/compare.ts>)).

### Next: fix what the current loop gets wrong

These are known flaws in features that already exist. They are small and add no new hand-set numbers.

- [x] **Evidence labels beside the headline numbers.** The action, the P50 and the driver list each carry a label: **Hand-set rules**, **Hand-set + AI review** or **Corrected by N tests**, with a tooltip on what is still hand-set. Driver strengths are always labelled hand-set ([assumptions.ts](<src/engine/assumptions.ts>)).
- [x] **Uncertainty in the assumptions, not just the seeds.** Each run also redraws every hand-set daily rate 24 times within ±0.4 log-odds (about ×0.67 to ×1.5 on the odds) and reports the day-30 range and how many redraws keep the same action ([simulate.ts](<src/engine/simulate.ts>)). The main P50 and action are unchanged. The ±0.4 margin is itself a guess, listed in the Assumptions tab.
- [x] **Consumer advice for apps as well as services.** Consumer ideas with providers, a home or children trust risk, or offer text naming an in-person service keep the service wording. Other consumer ideas get app wording, for example "a clickable prototype" instead of "deliver it by hand" ([advice.ts](<src/engine/advice.ts>)).
- [x] **Assumption risk register.** Each of the 9 hand-set daily rates is moved on its own by ±0.4 log-odds on the run's seeds. The register ranks them by how far that moves day-30 active and whether it changes the action, and gives each one its evidence and the cheapest real test that would prove it wrong ([assumptions.ts](<src/engine/assumptions.ts>)). It covers the daily rates only; driver strengths, market offsets and the action thresholds are not ranked yet.

### Then: collect real evidence

- [ ] **Log 5 to 10 real founder outcomes** and publish the calibration, Aaru-style. This will tell us more than any new feature. In progress: tests with real builds from a network of builders are under way, and results will be published as they finish.
- [x] **Grow the backtest to 30 or more cases.** It now has 34, coded by the same frozen rules. Company outcomes mix the idea with execution, funding and timing, so treat the backtest as a sanity check. Real experiments are the evidence that can calibrate the model.
- [ ] **Widen the backtest beyond free consumer apps.** 30 of the 34 cases are free consumer apps, which the five inputs can't tell apart (9 distinct predictions across 34 apps). Add SaaS, marketplaces, B2B, fintech and local services so the inputs vary.
- [ ] **A staged test.** Split the single 40-person test into problem, solution, willingness to pay, activation, retention and economics, each with its own pass mark, so a failed test shows which step failed. Designed but not built: see [Staged test](<docs/staged-test.md>). Build it only once real founder logs show where tests fail.
- [ ] **Tag real testers by customer group.** Record which group (Core Urban, Power User, Budget, Late Majority) the people in a real test belong to, so the correction can adjust each group instead of one overall rate. Useful once several real tests are logged.
- [ ] **Score decisions, not just predictions.** Once 10 or more decisions are logged, compare the next test's result after decisions that followed the grade with those that didn't. This is the test of whether the tool helps founders decide better, which a good Brier score alone can't show.

### Later: only once real data supports it

Each of these adds parameters or infrastructure that only pays off once there is data or users to justify it.

- [ ] **CrucibleFish as an MCP server: test before you have customers.** An MCP server that lets your AI assistant run simulated customer tests on your idea or a planned product change from inside the chat. It shows who drops off, why, and what to fix before you build, and logs your real test results so the next prediction starts from what really happened. The simulation in [src/engine](<src/engine/>) is plain TypeScript with no browser dependencies, so it can run inside the server as it is. Logging results from the chat needs runs stored outside the browser first (see shared storage below). Validate demand before building: the same idea, run through CrucibleFish in Baseline mode (developer buyer, freemium at $20/month, communities), gives PROTOTYPE at 40.0% day-30 active, with onboarding friction as the main blocker, so the first version should install with one command.
  - **Gate:** run the 80-person, 14-day test from the plan first. Build only if 5 or more of 80 are still using it or paying.
  - **No hosting for version 1.** A local MCP server talks to the assistant over stdio (standard input and output) and runs on the founder's own machine, started with one `npx` command. Nothing needs a public server. Hosting matters only for the paid plan or shared history.
  - **Version 1 tools:** `simulate_idea` (brief in, action, P50, both ranges, top blockers and the plan out), `compare_change` (two briefs, what moved and why), and `log_result` (people exposed, how many are using or paying, window). All three call [src/engine](<src/engine/>) directly, with no AI call and no network.
  - **Storage:** runs and logged results in one local JSON file, using the same backup format the app already exports, so a founder can move between the chat and the app.
  - **Not in version 1:** the AI review, market evidence and the AI summary, which need API keys; accounts; any hosted service.
  - **Done when:** an assistant can simulate an idea, log a result and see the corrected prediction on the next run, with the same numbers the app gives for the same inputs.
- [ ] **Business-model-specific behaviour**, such as marketplace supply and liquidity, B2B decision cycles and SaaS activation, fitted from logged outcomes rather than hand-set.
- [ ] **More market dimensions:** acquisition cost, competition, funding, conversion friction, retention, operational capacity and unit economics. The backtest showed the five current inputs can't tell most apps apart, so new inputs should be ones that differ between real launches.
- [ ] **Shared storage and accounts.** A database-backed `RunStore` ([run-store.ts](<src/lib/run-store.ts>)) with per-user access, replacing browser-only storage.
- [ ] **Shared experiment history.** With consent, pool predictions, decisions and outcomes across founders, so the model is checked against many experiments instead of one founder's. This is where the long-term value is, and it needs shared storage first.
- [ ] **Other AI providers.** A setting for the OpenAI-compatible address, so Ollama, LM Studio or OpenRouter can stand in for OpenAI. Build it when someone needs it.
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
        Summary[POST /api/summary]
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
    Guard --> Summary --> OpenAI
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
+ correction from measured tests (shrunk toward the model when there are few)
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
Correction = (Σk + 4) / (Σ n·p + 4) over measured tests of one idea at any inputs, limited to [0.25, 4]
Too close = the Wilson 80% interval for k/n crosses goAt/40 or stopBelow/40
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
    simulate.ts          Ensemble runner, transitions, word of mouth, verdict, seed ranges, noise labels, rate swings
    drivers.ts market.ts The 15 drivers; market inputs and their offsets
    assumptions.ts       Every number with its source
    advice.ts            Plain-language plan and the pass rule
    compare.ts           Two saved runs side by side: changed inputs, numbers, groups and drivers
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
  lib/run-store.ts       Saved runs, backup and restore, persistent storage request (localStorage, Supabase-ready)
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
| `/api/summary` | POST | `{ idea, region?, happened, evidence, next, trust }` (the rule-based summary's lines) | `{ headline, happened, next, caveat, unmatched }` |

Errors return `{ error }` with status 400, 401, 405, 413, 429, 502 or 504.

**Run Guide limits** (in `GUIDE_LIMITS` in [server/handlers.ts](<server/handlers.ts>)): 20 AI questions per idea, 30 per address per 10 minutes, 300-character questions, the last 4 turns sent, a 12,000-character run summary and 300 output tokens. At gpt-4.1-mini prices, 20 questions cost about $0.03.

## Testing

```bash
npm test             # engine and server tests, providers mocked
npm run check        # type check
npm run backtest     # backtest harness
npm run accuracy     # hidden-answer and sanity tests on synthetic logs, no network
npm run dev          # then, in another terminal:
npm run e2e          # every main flow in the browser (E2E_LIVE=0 skips the live steps)
npm run e2e:live     # two live ideas in all three modes, about 14 OpenAI calls
npm run accuracy:live  # three ideas in all modes, AI 3 times each, about 45 OpenAI calls
npm run accuracy:ui    # HomeSwarm in all three modes in the browser, 4 OpenAI calls
node e2e/journey.mjs      # 16-step founder journey: SGD commission, every detail answer, AI audit
node e2e/evidence.mjs     # 8 market evidence flows with a fixed response
node e2e/controls.mjs     # 12 checks on chart, panel and dialog controls
node e2e/day14.mjs        # 16-step day-14 loop: logging, correction, compare, backup and restore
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

Where a limitation has a planned fix, the link points to its place in the [Roadmap](#roadmap).

- **The model's values are assumptions.** Base rates, driver effects, market offsets and verdict thresholds are hand-set. The Assumptions tab shows this row by row. Roadmap: [collect real evidence](#then-collect-real-evidence).
- **The baseline rules are at chance on the 34-case backtest** (8 of 18 calls, AUC 0.42). The five inputs can't tell most free consumer apps apart. Use the verdict to choose a test, not to predict success. Roadmap: [grow the backtest and log real outcomes](#then-collect-real-evidence).
- **The AI review is checked on 6 hand-written ideas only**, and the action can still flip on borderline ideas. It credits concrete answers to a counted risk, such as background checks, but whether a step is concrete enough is the model's judgement.
- **Customer Data pulls results toward the model's own rates.** On synthetic logs it forecast 17% to 21% for customers really heading to 4% to 7%, and too low for strong ones. Assuming nothing changes was more accurate (4.7 against 8.6 pts error). Use it to compare ideas or changes, not as a forecast ([details](<docs/test-results.md#accuracy-and-usefulness-tests>)).
- **The P10 to P90 band only shows random variation.** It leaves out uncertainty about the hand-set rates, so it looks more certain than it is. On synthetic logs it held the hidden answer in 4 of 9 cases. The separate **If rates are off** range covers the rates, but its ±0.4 log-odds margin is itself a guess, the same for every rate, and it leaves driver strengths, word of mouth and the action thresholds fixed.
- **The risk register moves one rate at a time.** Two rates wrong together can matter more than either alone, and it uses the same guessed ±0.4 margin for every rate. Its 5 and 2 point marks and the cheapest tests are hand-set too.
- **The app or service wording is a guess from your answers and offer text.** A consumer idea with no providers, no home or children trust risk and no service words gets app advice. Only the wording changes, never the numbers.
- **The noise label is a rule of thumb** (seed agreement and a 1-point floor), not a significance test.
- **The correction moves one rate** (trial to regular use). It assumes the model is off by the same factor at every price, which is untested on real data. The shrink of 4 expected conversions is hand-set: on the hidden-answer test, 2, 4 and 8 all cut error from 12 to under 6 points after one test. Runs published before experiment IDs existed are grouped by name, so two different ideas saved under one name before then can still mix.
- **"What would change the action" tries only price and channel**, one at a time. Two changes together, or other inputs, can also change the action, and the lines describe the rules, not real customers.
- **Decisions are recorded but not yet scored.** Whether following the grade works better needs 10 or more logged decisions. Roadmap: [score decisions](#then-collect-real-evidence).
- **Break-even ignores everything but the cost to reach people.** Delivery cost, refunds and churn inside the months you enter are left out, so the mark is a floor, not a profit target.
- **The price survey shows stated prices**, not observed buying.
- **Prices are judged by one hand-set rule.** Each price becomes a monthly figure per buyer, and each doubling above the reference makes paying less likely. One-time prices are spread over 12 months, and exchange rates are fixed in the app, not looked up. The price check can say which of 7 prices the rule favours, not what a market will pay.
- **The detail answers are hand-set offsets.** Pain, switching effort, channel, trust kinds and the provider side each move fixed rates by fixed amounts. None is fitted to data, and the backtest predates them.
- **Region and age band in customer data don't change the rule-based numbers.** They pass the privacy filter ([privacy.ts](<src/engine/privacy.ts>)) only so the file loads; the simulated population ignores them.
- **Saved runs live in one browser.** Use Back up runs. The `RunStore` interface is ready for a shared store. Roadmap: [shared storage and accounts](#later-only-once-real-data-supports-it).
- **Rate limits are per server instance.** Each instance counts separately. Roadmap: [distributed rate limiting](#later-only-once-real-data-supports-it).
- **The AI audit's risks are not checked.** It names laws and platform rules from the model's own knowledge, with no search behind them, so it can miss a rule or describe one wrongly. Treat each risk as a question for a lawyer or the platform's policy page.
- **Talking to a simulated customer is not built.** It was deferred: it would be fiction by design and would have to stay out of the numbers. Roadmap: [later](#later-only-once-real-data-supports-it).