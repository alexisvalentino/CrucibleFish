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

<a id="ongoing-tests"></a>**Ongoing tests with real builds.** We are running CrucibleFish on real products from a network of builders, publishing each prediction before the real test and logging what happened. Results will be added here and in [docs/test-results.md](<docs/test-results.md>) from time to time, as each test finishes.

Part 1 shows how to use it and the [latest test results](#test-results), with every screen, screenshot and worked example in the [user guide](<docs/user-guide.md>). Part 2 is the roadmap, and Part 3 is the technical reference. The research study (the four versions, the theories we tried, what the experiments showed and the decisions that followed) is in [docs/research-study.md](<docs/research-study.md>).

<table align="center"><tr><td align="center">
<img src="docs/workbench.png" alt="HomeSwarm example run" width="720" />
<br /><sub>The workbench after a run: the action and numbers on top, the 30-day chart, and the plan in the side panel</sub>
</td></tr></table>

*Example run: **HomeSwarm**, home-service robots delivered by self-driving vans in San Francisco, at $300/month. See the [example run](<docs/user-guide.md#example-run-homeswarm>).*

---

## Contents

**Part 1: Using CrucibleFish**

- [Quick start](#quick-start)
- [Beta feedback](#beta-feedback)
- [How to use it](#how-to-use-it)
- [User guide](<docs/user-guide.md>): every screen with screenshots, and two worked examples
- [How it works, in plain terms](<docs/how-it-works.md>): the inputs, the simulation, the maths, how it picks an action and where it's biased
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

CrucibleFish runs on your own machine with your own API keys. There is no hosted version.

**Requirements:** Node.js 20.19 or later (Vite 8 requires it), npm and git.

```bash
git clone https://github.com/alexisvalentino/CrucibleFish.git
cd CrucibleFish
npm install
npm run dev
```

Open http://localhost:4740. The page opens on a sample run of **FixFinder**, a background-checked home-services marketplace in Singapore at S$15/month, booked weekly. It gives **Keep going** at 18.0% day-30 active, and the same action at depth 5, 10 and 15, 5 or 8 seeds, and 100, 200 or 400 profiles. Its "If rates are off" range (11.0% to 24.4%, Keep going in 16 of 24) and its risk register (2 high-risk rates) show how much that call rests on hand-set rates. The [example run](<docs/user-guide.md#example-run-homeswarm>) in the user guide uses a different idea, HomeSwarm, typed in by hand.

Baseline and Customer Data modes work with no keys and no network. To turn on AI-Assisted runs, market evidence, website auto-fill, the AI audit and AI answers in the Run Guide, add your own keys. Both are paid accounts you create yourself, and you pay only for your own use: an [OpenAI API key](https://platform.openai.com/api-keys) for the AI features, and a [Firecrawl key](https://www.firecrawl.dev) for market evidence and website auto-fill. The keys stay in the local server and are never sent to the browser.

```bash
cp .env.example .env.local   # or .env
```

```ini
OPENAI_API_KEY=sk-...
FIRECRAWL_API_KEY=fc-...
# Not needed on your own machine; only if you host it for other people:
CRUCIBLE_API_TOKEN=
```

Restart `npm run dev` after editing the file. The status endpoint (`/api/status`) reports which features are on, and the matching buttons stay disabled until their key is set.

**Your runs are saved in this browser only.** Clearing site data, or using another browser or device, starts empty. Use **Back up runs** (JSON) in the side panel to keep a copy, and **Restore** to load it again.

`npm test` runs the engine and server tests, and `npm run build` makes a production build in `dist/`. Every other test command is listed in [Testing](#testing).

## Beta feedback

CrucibleFish is in beta. The most useful thing you can send is a real test: the prediction you published, what happened in the 14 days, and whether the action helped you decide. That is what the model is missing ([roadmap](#then-collect-real-evidence)). Bugs, confusing screens and ideas are welcome too.

- **Bugs and ideas:** open an [issue](https://github.com/alexisvalentino/CrucibleFish/issues).
- **Real test results:** open an issue titled "Test result". Paste the run's **Results as CSV** row or the numbers by hand, and leave out anything you don't want public.
- **Security problems:** report them privately, as described in [SECURITY.md](<SECURITY.md>).

## How to use it

Every screen and control, with screenshots and two worked examples (HomeSwarm and SmokeCircle), is in the [user guide](<docs/user-guide.md>). The short version:

```mermaid
flowchart LR
    A[Write the brief] --> B[Set your pass rule]
    B --> C[Run: AI-Assisted or Baseline]
    C --> D[Read the action, range and plan]
    D --> E[Explore drivers, segments, AI audit]
    E --> F[Start test: prediction and pass marks saved]
    F --> G[Run the 14-day test]
    G --> H[Log result: Go / Fix / Stop]
    H --> I[From the first test: correct the rates]
```

1. **Write the brief:** idea name, target first users, core offer, current workaround and, optionally, the launch region. Then the **market inputs**, which are the only part of the brief the rules read: who pays, how you charge (7 pricing models in 20 currencies), what customers pay today, how often the problem comes up, and optional detail such as pain, switching effort, channel and trust. **Check 7 prices** re-runs the idea at 7 prices. [More](<docs/user-guide.md#1-write-the-brief>)
2. **Set your pass rule:** one plain rule: offer it to 40 real people (more when 40 is too few to tell from luck), count how many are still using it or paying after 14 days, and what each count means. Enter what reaching one person costs and the marks come from break-even, or set them yourself. Publishing freezes the rule. [More](<docs/user-guide.md#2-set-your-pass-rule>)
3. **Run it:** **AI-Assisted** (4 model calls, each limited to 3 small changes, with the rules-only baseline shown beside it), **Baseline** (rules only, no AI) or **Customer Data** (your own customer file, reduced to group counts in the browser). [More](<docs/user-guide.md#3-run-it>)
4. **Read the result:** one of five actions (**Build small**, **Keep going**, **Fix first**, **Narrow it**, **Unclear**), with the day-30 P50, the P10 to P90 range, the **If rates are off** range and a label saying what the numbers rest on. [More](<docs/user-guide.md#4-read-the-result>)
5. **Read the plan:** **Your next step** says what to do in one sentence, then lists this week's steps with how long each takes, the one problem to fix first, and what the day-14 count means (Go, Fix, Stop). Below that are what helps and what holds it back in plain words, each with a fix. **What would make this a go?** lists the single change of each kind (price, channel, switching, trust, an urgent problem) that helps most, and marks the one already in your plan. An optional **AI second opinion** reads the run like an advisor: the bottom line, what the run tells you, reasons to trust it less, what to do this week, and risks the simulation can't see. The rules work out the checks behind it (who pays, which guessed answer the result hangs on, how stable the call is) so the AI only words them. Numbers and thresholds stay under **Details**. [More](<docs/user-guide.md#5-read-the-plan>)
6. **Dig in:** customer groups and each simulated customer, with what they did in plain words and the contacts behind every move, the **risk register** (which hand-set rate the call leans on most, and the cheapest test for it), every assumption, a Run Guide chat limited to this run, a **what if from day N** check, and market evidence from the web or your own interview notes that changes nothing until you accept it. [More](<docs/user-guide.md#6-dig-in>)
7. **Start the test, then log the result:** **Start test** saves the prediction and marks first; **Log result** asks two numbers and gives a Go, Fix or Stop grade and a Brier score, and re-run with a correction from your tests. Compare runs, back them up and export a PDF report. [More](<docs/user-guide.md#7-start-the-test-log-the-result-report>)

The five actions say what to do next, not whether the idea will succeed. All five end in the same 14-day test with real people; they differ in what you do before it. The app shows the short name; the id in brackets is what saved runs, backups and the CSV store.

| Action | What to do | When the app gives it |
| --- | --- | --- |
| **Build small** (PROTOTYPE) | Build the smallest version that works, charge for it, and test it with real people. | 25% or more of simulated customers are active on day 30, and the runs agree |
| **Keep going** (WAIT BEFORE PIVOT) | Don't build yet and don't change the idea yet. Test the offer as it is. | 10% to 25% are active and the number is still rising (more than 2.8 points a week) |
| **Fix first** (HOLD) | Don't build more yet. Fix the one thing holding people back, then test. | 10% to 25% are active and the number has stopped rising |
| **Narrow it** (TRIM) | Don't build it as it is. Narrow it to one group, one job or a different price, then test. | Fewer than 10% are active on day 30 |
| **Unclear** (TEST FIRST) | The simulation can't call it. Test with real people before building anything. | The simulated runs end more than 16 points apart |

Each run opens with **Your next step**: one sentence on what to do, this week's steps with how long each takes, and what the day-14 count means. The plan, "What would make this a go?" and the report summary all name the same first fix: the biggest gain on day-30 active among the worst blocker and the trust and switching changes, tried on the same seeds. Price is never picked as the first fix, because a lower price trades away revenue.

<table align="center"><tr><td align="center">
<img src="docs/next-step.png" alt="Your next step for HomeSwarm" width="400" />
<br /><sub>Your next step: the decision, this week’s steps and what the day-14 count means</sub>
</td></tr></table>


## Test results

The forecasts alone miss, but the tool corrects itself. All the accuracy numbers below come from customer behaviour we wrote ourselves, so they test whether the tool reads and updates on evidence correctly, not whether it predicts real markets. Every suite, table and live run is in [Test results](<docs/test-results.md>).

- **Forecasting a hidden answer:** on 9 synthetic cases, Customer Data missed the hidden day-30 share by 8.6 points on average, worse than assuming nothing changes after day 14 (4.7 points). It ranked strong above middling above weak for every idea.
- **Correcting from real tests:** five logged tests of 40 people cut the Baseline error from 12.1 to 4.7 points and helped in 8 of 9 cases.
- **The AI review:** across 3 live runs of 3 ideas, it moved the result by −2 to +7 points. One borderline run changed its action.
- **The AI audits:** all 9 cited the run for every suggestion, used no numbers outside it and made no claims of real demand.
- **Real launches:** the 34-case [backtest](<docs/experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>) is at chance (8 of 18 calls, AUC 0.42). [Tests with real builds](#ongoing-tests) are under way.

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
- [x] AI second opinion (audit): a plain-language write-up of each run, bottom line first, with the risks the simulation can't see and cited next actions
- [x] **Stable experiment identity.** Publishing gives an idea an experiment ID that survives renames. Corrections only use tests of the same experiment at the same modelled inputs ([calibration.ts](<src/engine/calibration.ts>)).
- [x] **What would change the action.** The distance to each threshold, and single price or channel changes that give a different action on the same seeds ([levers.ts](<src/engine/levers.ts>)).
- [x] **Plain first, numbers folded.** The pass rule, plan, Make it a go, AI second opinion and report lead with plain words ("about 19 in 100 simulated customers"). P50, seeds, points and thresholds are under Details, and the printed report puts them after a "For the technical reader" page break. On the HomeSwarm example the report's first part went from 955 words with 22 technical terms to 564 words with none.
- [x] **Make it a go.** Tries the best single change of each kind a founder can act on (price, channel, easy switching, no trust worry, an urgent problem) on the same seeds and lists them as "N in 100" with the advice each gives ([levers.ts](<src/engine/levers.ts>)).
- [x] **Better market searches.** One small AI call names the offer and today's alternative in plain words before the three searches, with a fixed-rule fallback; a rate-limited search is retried twice ([evidence.ts](<server/evidence.ts>), [web-safety.ts](<server/web-safety.ts>)).
- [x] **Decision log.** After each graded result the founder records Continue, Change something or Stop, with a reason. It is saved in backups and the CSV.
- [x] **Correction limit matched in both directions.** The correction could cut the model's rate 4× but raise it only 1.5×, which stopped it short in 6 of 9 hidden-answer cases. It now allows 4× either way. Mean error after 5 tests fell from 5.9 to 4.7 points, and the cap now applies in 2 of 9 cases ([calibration.ts](<src/engine/calibration.ts>)).
- [x] **Test size from your numbers.** The real test grows from 40 people, up to 400, until the go mark is at least 5, from break-even or the model's expected rate, and the plan says why and what it costs ([advice.ts](<src/engine/advice.ts>)).
- [x] **Advice worded for who pays.** Fixes and the way to offer the test differ for developer, small business and enterprise buyers. Consumer wording is unchanged, and so are the numbers.
- [x] **Report summary.** Fixed rules write what happened and what to do next. An optional AI rewrite may use only those lines.
- [x] **Compare two runs.** Inputs that differ, the action, headline numbers, customer groups and the drivers that moved most, side by side ([compare.ts](<src/engine/compare.ts>)).
- [x] **Customers tab.** Replaces the Watchlist. Each simulated customer's card opens with what they did in one or two plain sentences, read from their log with no AI (for example "Heard about it on day 3, started a trial on day 6 and stopped on day 9. On day 30: stopped."). Then a plain description, the rule reason for every move, and links to the contacts who were active or had stopped the day before it, the same states the simulation counted ([customers.ts](<src/engine/customers.ts>)). Customers named in a report finding are tagged.
- [x] **What if from day N.** One price or channel change switched on at day 0, 7, 14 or 21, on the same seeds as the run, so the first days are identical. It shows the per-seed difference at day 30, a dashed line on the chart, and which customers ended differently ([whatif.ts](<src/engine/whatif.ts>)).
- [x] **Facts from your own interview notes.** Paste call or support notes into step 3; one model call pulls quoted facts that go through the same quote check and Use button as web evidence.
- [x] **How sure each grade is.** Each logged result says how likely it is that the real rate is at or above the go mark, and below the stop mark when that is 10 in 100 or more, for example "about 35 in 100" for 5 of 40 against a go mark of 6. It is the Beta posterior from the count alone with the Jeffreys prior, Beta(½, ½), so the model plays no part ([calibration.ts](<src/engine/calibration.ts>)). The grade itself is unchanged. The third grade is now called **Stop** everywhere; the plan used to say "Rethink".
- [x] **Findings from psychology, as wording only.** No numbers in the simulation changed. (1) **Said versus did.** Log result asks **What is this count?** A count of people who only said they would use or pay is kept and never scored, because stated intent overstates what people do (the intention-behaviour gap). The plan's day-14 step says to count what people did: used it again, paid, booked or left a deposit. (2) **Habit takes longer than the test.** A Go says to check the same people again at day 30 or later. In a study of 96 people repeating a daily behaviour, it took 18 to 254 days for it to become automatic ([Lally and others, 2010](https://doi.org/10.1002/ejsp.674)), so 14 days of use shows people kept going, not that it became a habit. (3) **Four forces of switching.** The plan's Details, the report and the AI context regroup the driver effects as the four forces from jobs-to-be-done research: the push away from today's option and the pull of yours against anxiety about yours and habit with today's. For example: "What holds people back outweighs the reasons to switch (+10.0 against −13.0 points on day-30 active). The biggest thing holding them back is anxiety about trying yours (trust blocker most)." This only adds up existing driver effects ([forces.ts](<src/engine/forces.ts>)).
- [x] **Stop a test early when it is already clear.** Publishing now freezes one check-in day, day 7, into the pass rule beside the marks, so the day to look can't be picked after seeing the numbers. A result logged with a 7-day window is read as a check-in: if the count alone gives over 95 in 100 that the real rate is at or above the go mark, it says you can stop early and treat it as Go; otherwise it says keep going. The bar is stricter than the 80 in 100 used for "too close to call" because every extra look is another chance for luck to cross a mark. A low count never stops the test early, since people who haven't started yet would make a fair idea look like a Stop. Check-ins are never graded, scored or used for the correction, so the same people aren't counted twice ([calibration.ts](<src/engine/calibration.ts>), `checkInReading`). Runs published before this have no check-in day.
- [x] **What to test first.** Above the risk register, up to three guesses in order: how far each one moves day-30 active per day its cheapest test takes, counted double when it can change the action. Each says why and how long, for example "Moves day-30 active by up to 6.0 points. The test takes about 3 days." It reuses the register's swings, so it runs nothing new. The test lengths (an afternoon to watch 5 people, a month for a renewal) are hand-set ([assumptions.ts](<src/engine/assumptions.ts>), `testFirst`).
- [x] **Combination check.** A **Check combinations** button under the register runs a Morris screening: all 9 rates moved together along 6 random paths inside the same ±0.4 margin, 60 runs on the run's seeds, in the browser in a few seconds. It lists each rate's typical effect and how much that effect varies with the others, marks the rates whose effect depends on the others, and says how often the action holds across every setting tried. It changes nothing about the run ([morris.ts](<src/engine/morris.ts>)). 6 paths give a rough screen; the "depends on others" mark (spread at least half the typical effect, effect 1 point or more) is hand-set.
- [x] **Results over time.** Each logged test of a run shown against its prediction, with the real rate's range from the sample size, under **More** in the Log result dialog.

### Next: fix what the current loop gets wrong

These are known flaws in features that already exist. They are small and add no new hand-set numbers.

- [x] **Evidence labels beside the headline numbers.** The action, the P50 and the driver list each carry a label: **Hand-set rules**, **Hand-set + AI review** or **Corrected by N tests**, with a tooltip on what is still hand-set. Driver strengths are always labelled hand-set ([assumptions.ts](<src/engine/assumptions.ts>)).
- [x] **Uncertainty in the assumptions, not just the seeds.** Each run also redraws every hand-set daily rate 24 times within ±0.4 log-odds (about ×0.67 to ×1.5 on the odds) and reports the day-30 range and how many redraws keep the same action ([simulate.ts](<src/engine/simulate.ts>)). The main P50 and action are unchanged. The ±0.4 margin is itself a guess, listed in the Assumptions tab.
- [x] **Consumer advice for apps as well as services.** Consumer ideas with providers, a home or children trust risk, or offer text naming an in-person service keep the service wording. Other consumer ideas get app wording, for example "a clickable prototype" instead of "deliver it by hand" ([advice.ts](<src/engine/advice.ts>)).
- [x] **Assumption risk register.** Each of the 9 hand-set daily rates is moved on its own by ±0.4 log-odds on the run's seeds. The register ranks them by how far that moves day-30 active and whether it changes the action, and gives each one its evidence and the cheapest real test that would prove it wrong ([assumptions.ts](<src/engine/assumptions.ts>)). It covers the daily rates only; driver strengths, market offsets and the action thresholds are not ranked yet.
- [x] **A next step a founder can act on.** The five actions show as short names (Build small, Keep going, Fix first, Narrow it, Unclear), and saved data keeps the old ids ([actions.ts](<src/engine/actions.ts>)). Each run opens with **Your next step**: the decision in one sentence, this week's steps with how long each takes, and what the day-14 count means. One first fix is picked and named the same way in the plan, the Fix line, "What would make this a go?", the report and the AI context ([advice.ts](<src/engine/advice.ts>)). The AI prompts use the names, and the server swaps any old id the model writes ([plain.ts](<server/plain.ts>)).

### Then: collect real evidence

- [ ] **Log 5 to 10 real founder outcomes** and publish the calibration, Aaru-style. This will tell us more than any new feature. In progress: tests with real builds from a network of builders are under way, and results will be published as they finish.
- [x] **Grow the backtest to 30 or more cases.** It now has 34, coded by the same frozen rules. Company outcomes mix the idea with execution, funding and timing, so treat the backtest as a sanity check. Real experiments are the evidence that can calibrate the model.
- [ ] **Widen the backtest beyond free consumer apps.** 30 of the 34 cases are free consumer apps, which the five inputs can't tell apart (9 distinct predictions across 34 apps). Add SaaS, marketplaces, B2B, fintech and local services so the inputs vary.
- [ ] **A staged test.** Split the single 40-person test into problem, solution, willingness to pay, activation, retention and economics, each with its own pass mark, so a failed test shows which step failed. Designed but not built: see [Staged test](<docs/staged-test.md>). Build it only once real founder logs show where tests fail.
- [ ] **Tag real testers by customer group.** Record which group (Core Urban, Power User, Budget, Late Majority) the people in a real test belong to, so the correction can adjust each group instead of one overall rate. Useful once several real tests are logged.
- [ ] **Score decisions, not just predictions.** Once 10 or more decisions are logged, compare the next test's result after decisions that followed the grade with those that didn't. This is the test of whether the tool helps founders decide better, which a good Brier score alone can't show.

### Later: only once real data supports it

Each of these adds parameters or infrastructure that only pays off once there is data or users to justify it.

- [ ] **CrucibleFish as an MCP server: test before you have customers.** An MCP server that lets your AI assistant run simulated customer tests on your idea or a planned product change from inside the chat. It shows who drops off, why, and what to fix before you build, and logs your real test results so the next prediction starts from what really happened. The simulation in [src/engine](<src/engine/>) is plain TypeScript with no browser dependencies, so it can run inside the server as it is. Logging results from the chat needs runs stored outside the browser first (see shared storage below). Validate demand before building: the same idea, run through CrucibleFish in Baseline mode (developer buyer, freemium at $20/month, communities), gives **Build small** at 40.0% day-30 active, with onboarding friction as the main blocker, so the first version should install with one command.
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
- [ ] **Research: brain-response pre-test for launch materials ([TRIBE v2](https://github.com/facebookresearch/tribev2)).** Score two versions of a pitch video or ad with TRIBE v2 before a real A/B test, and log the real result beside it. TRIBE v2 predicts average fMRI brain responses, not virality or buying, so this stays out of the adoption numbers. It graduates only if it picks the real winner more often than a simple baseline, such as asking an LLM which version is better, across logged tests. Note: TRIBE v2 is licensed CC BY-NC 4.0 (no commercial use) and needs a GPU service.
  - **Why it's worth a test.** Neuroforecasting studies found that brain responses from small groups predicted market results better than the same people's ratings, for example which Kickstarter projects got funded and which anti-smoking ads drove more calls. TRIBE v2 ([paper](https://arxiv.org/abs/2605.04326)) predicts those responses from the media alone, with no scanner. Nobody has yet shown that its predicted responses forecast market results the way measured ones did, which is what the A/B log would check.
  - **Not planned: [Universal Brain Model](https://github.com/facebookresearch/universal-brain).** It reads real brain recordings (EEG, MEG, fMRI, fNIRS), which founders don't have. Using it would mean running headset studies and holding biometric data. It is the model a research partner would use to read such a study, if one is ever run.
- [ ] **Psychology in the simulation itself.** Two places where the model contradicts well-replicated findings, each kept only if the backtest score doesn't get worse: (1) **habit builds with use.** Today the Habit Formation driver lowers the daily chance of quitting by the same amount on day 2 as on day 25; quitting should get less likely the longer someone has used it; (2) **costly things spread through several contacts.** Today word of mouth grows in a straight line with the share of a customer's 6 contacts who use it, so one friend already pushes. For paid or trust-risk ideas, research on complex contagion (Centola) says little happens until two or three contacts use it. Both change every idea's numbers, so they wait for the wider backtest.
- [ ] **Sourced starting numbers instead of hand-set ones.** Replace the base rates and driver weights one at a time with published benchmarks for similar ideas (reference-class forecasting) and behavioural findings, such as status-quo bias for switching cost and habit-formation times for regular use. Fit the rest to known adoption and retention curves, with Bass diffusion as a cross-check. Each swap is kept only if the backtest score doesn't get worse. Needs the wider backtest first, because 18 committed calls can't tell a better model from chance.
- [ ] **Machine learning on pooled outcomes.** A calibrated classifier, and pooling across founders' tests so each one improves the starting point for similar ideas. Needs hundreds of logged outcomes and shared experiment history; on today's 34 cases it would memorise rather than learn.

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

For a longer walk-through with the real numbers, worked examples of the maths and a section on bias, read [How CrucibleFish works, in plain terms](<docs/how-it-works.md>).

### In plain terms

1. **You describe the idea.** Only the market inputs change the rule-based numbers, so two ideas with the same market inputs get the same baseline whatever they are called. The AI review is what reads the wording.
2. **It creates 100 fictional customers** in four groups (Core Urban, Power User, Budget, Late Majority). Each gets five traits with random variation: need, price sensitivity, trust needed, connectedness and engagement. At the start, 8% have heard of the idea.
3. **It plays out 30 days.** Each day, each customer can make one move. The chance of each move starts from a hand-set base rate and is pushed up or down by the drivers, the market inputs, word of mouth from 6 contacts and the AI review.
4. **It repeats with 5 sets of random draws** and reports the middle result (P50) and the range (P10 to P90).
5. **It explains the result** by switching each driver off in turn, picks one action using fixed rules, and builds the plan.
6. **You check it against reality** with Start test and Log result.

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
    B -->|yes| PROTO["Build small (PROTOTYPE)"]
    B -->|no| C{"Band wider than 16 pts?"}
    C -->|yes| TEST["Unclear (TEST FIRST)"]
    C -->|no| D{"P50 under 10%?"}
    D -->|yes| TRIM["Narrow it (TRIM)"]
    D -->|no| E{"Still climbing faster than 0.4 pts/day?"}
    E -->|yes| WAIT["Keep going (WAIT BEFORE PIVOT)"]
    E -->|no| HOLD["Fix first (HOLD)"]
```

The thresholds are in `VERDICT_RULES` in [src/engine/simulate.ts](<src/engine/simulate.ts>). They were chosen by hand, not fitted to outcomes.

**What would change the action.** After each run, the plan and the report show how far the result is from each threshold, for example "the median is 8.0%, 2.0 pts short of the 10.0% that lifts it out of “Narrow it”". They also show single changes that give a different action on the same seeds. The check tries the price check's 7 prices and each way of reaching people, and keeps the nearest price in each direction plus any channel that changes the action, up to 4 lines. **Make it a go** goes further: it tries the best change of each kind a founder can act on (the best of the 7 prices, the best channel, easy switching, no trust worry, an urgent problem), each on its own, and lists those that move day-30 active by half a point or more, best action first, as "N in 100". Both checks reuse the run's seeds and together add about 50 to 60% of the run's time (90 ms on a 190 ms run at 5 × 100), off the main thread ([levers.ts](<src/engine/levers.ts>)). They show how the rules respond, not what customers would do.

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
Chance     = P(rate ≥ goAt/40) and P(rate < stopBelow/40) under Beta(k + ½, n − k + ½)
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
- **Per-address limits** per 10 minutes: 10 AI reviews, 6 evidence searches, 6 auto-fills, 30 Run Guide questions, 10 audits and 10 AI write-ups. They are kept in memory, so each server instance counts separately. They slow abuse but are not a security boundary.
- **CSV export** escapes cells a spreadsheet would run as formulas.
- **Security headers.** [vercel.json](<vercel.json>) sets a same-origin Content-Security-Policy, HSTS, `nosniff`, `X-Frame-Options: DENY`, a strict referrer policy and a Permissions-Policy. [e2e/csp-check.mjs](<e2e/csp-check.mjs>) fails on any violation.

## Project structure

```text
api/                     Serverless function entry points: status, ai-assist, evidence, autofill, guide, audit, summary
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
    actions.ts           Short names and what-to-do lines for the five actions
    advice.ts            Plain-language plan, your next step, the first fix and the pass rule
    compare.ts           Two saved runs side by side: changed inputs, numbers, groups and drivers
    calibration.ts       Brier, log loss, grades, ledger, experiment grouping, correction factor, decisions, CSV
    correction.ts        Fits the trial-to-use shift for a correction
    levers.ts            What would change the action: threshold distances and single-input changes
    whatif.ts            What if from day N: one price or channel change partway through, on the same seeds
    customers.ts         Customer card: plain description, contacts behind each move, rule reasons, AI context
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
| `OPENAI_API_KEY` | AI-Assisted runs, Run Guide answers, market evidence, website auto-fill, AI audit, AI write-up | — |
| `OPENAI_MODEL` | Fast model: Run Guide answers and website auto-fill | `gpt-4.1-mini` |
| `OPENAI_STRONG_MODEL` | Strong model: the AI review, market evidence, the AI audit and the AI write-up. Reasoning models (gpt-5 and later, o-series) run at low reasoning effort with 4,000 extra output tokens for their reasoning. | `gpt-6-luna` |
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
| `/api/summary` | POST | `{ idea, region?, users?, offer?, happened, evidence, next, trust, checks? }` (the rule-based summary's lines, plus the first-users and offer text for wording only) | `{ headline, happened, next, caveat, unmatched }` |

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
npm run accuracy:audit # AI second opinion, Run Guide and write-up on five ideas, 15 OpenAI calls
node e2e/journey.mjs      # 16-step founder journey: SGD commission, every detail answer, AI audit
node e2e/evidence.mjs     # 8 market evidence flows with a fixed response
node e2e/controls.mjs     # 12 checks on chart, panel, dialog and results-over-time controls
node e2e/day14.mjs        # 17-step day-14 loop: logging, correction, compare, backup and restore
node e2e/screenshots.mjs  # regenerates the screenshots in docs/ (README and user guide)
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

You don't need this to use CrucibleFish: `npm run dev` on your own machine is the intended setup. Read on only if you want to host your own copy for other people, with your keys and at your cost.

CrucibleFish has two parts, and any host that can serve both works:

- **The app** is static files. `npm run build` writes them to `dist/`. Serve them with a fallback to `index.html` for any path that isn't a file or under `/api/`.
- **The API** is seven small functions in [api/](<api/>) (`GET /api/status`, and `POST` for `ai-assist`, `evidence`, `autofill`, `guide`, `audit` and `summary`). Each takes a standard web `Request` and returns a `Response`, so they run on any platform with web-standard functions, or behind a small Node server. Allow up to 60 seconds per request for the AI calls.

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
- **The risk register moves one rate at a time.** Two rates wrong together can matter more than either alone; the **Check combinations** button screens for that, with only 6 paths. Both use the same guessed ±0.4 margin for every rate. The 5 and 2 point marks, the cheapest tests and how long each takes are hand-set too, so **What to test first** is a rough order, not a computed value of information.
- **The app or service wording is a guess from your answers and offer text.** A consumer idea with no providers, no home or children trust risk and no service words gets app advice. Only the wording changes, never the numbers.
- **The noise label is a rule of thumb** (seed agreement and a 1-point floor), not a significance test.
- **The correction moves one rate** (trial to regular use). It assumes the model is off by the same factor at every price, which is untested on real data. The shrink of 4 expected conversions is hand-set: on the hidden-answer test, 2, 4 and 8 all cut error from 12 to under 6 points after one test. Runs published before experiment IDs existed are grouped by name, so two different ideas saved under one name before then can still mix.
- **"What would change the action" tries only price and channel**, and **Make it a go** adds switching, trust and pain, one at a time. Two changes together, or other inputs, can also change the action, and the lines describe the rules, not real customers. "Remove the trust worry" assumes the founder can actually remove it. **What if from day N** has the same limit.
- **The AI write-ups are rounded after the fact.** The prompt asks for plain words, and the server then rewrites any shares the AI still quotes ("between 32.4% and 43.8%") as "about 32 to 44 in 100" ([plain.ts](<server/plain.ts>)). Numbers are checked against the run before rounding. The audit's "What the run says" summary, under Details, keeps the exact numbers.
- **Interview notes are a few conversations.** Facts from them pass the same quote check as web evidence, but one person saying something is one data point. The notes are not saved; only the facts you see are.
- **Decisions are recorded but not yet scored.** Whether following the grade works better needs 10 or more logged decisions. Roadmap: [score decisions](#then-collect-real-evidence).
- **Break-even ignores everything but the cost to reach people.** Delivery cost, refunds and churn inside the months you enter are left out, so the mark is a floor, not a profit target.
- **The price survey shows stated prices**, not observed buying.
- **Prices are judged by one hand-set rule.** Each price becomes a monthly figure per buyer, and each doubling above the reference makes paying less likely. One-time prices are spread over 12 months, and exchange rates are fixed in the app, not looked up. The price check can say which of 7 prices the rule favours, not what a market will pay.
- **The detail answers are hand-set offsets.** Pain, switching effort, channel, trust kinds and the provider side each move fixed rates by fixed amounts. None is fitted to data, and the backtest predates them.
- **Region and age band in customer data don't change the rule-based numbers.** They pass the privacy filter ([privacy.ts](<src/engine/privacy.ts>)) only so the file loads; the simulated population ignores them.
- **Saved runs live in one browser.** Use Back up runs. The `RunStore` interface is ready for a shared store. Roadmap: [shared storage and accounts](#later-only-once-real-data-supports-it).
- **Rate limits are per server instance.** Each instance counts separately. Roadmap: [distributed rate limiting](#later-only-once-real-data-supports-it).
- **The AI audit's risks are not checked.** It names laws and platform rules from the model's own knowledge, with no search behind them, so it can miss a rule or describe one wrongly. Treat each risk as a question for a lawyer or the platform's policy page.
- **There is no chat with a simulated customer.** It was built and then removed: the AI could only reword the customer's own record, which the card already shows. Each card states what the customer did, from the log, with no AI.