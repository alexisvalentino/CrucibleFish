# Test results

Every test suite and its latest result, plus the live runs in each mode. Latest run: 9 December 2026 for every suite in the table, including the live ones against the dev server with live OpenAI keys. The live-mode tables further down are from 7 December 2026. How to run each suite is in the README under [Testing](<../README.md#testing>).

> **Action names.** These results record the action ids the app stores. The app now shows each by a short name: PROTOTYPE is **Build small**, WAIT BEFORE PIVOT is **Keep going**, HOLD is **Fix first**, TRIM is **Narrow it** and TEST FIRST is **Unclear**. The rules behind them are unchanged.

[Back to the README](<../README.md>)

| Suite | What it checks | Result |
| --- | --- | --- |
| `npm test` | Engine and server rules, with providers mocked | 196 of 196 passed |
| `npm run check` | Type check | No errors |
| `npm run backtest` | 34 Southeast Asian launches with frozen predictions | 6 of 6 checks passed. The model itself scores at chance: 8 of 18 calls right, AUC 0.42 ([Experiment 3](<experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>)) |
| `npm run e2e` | HomeSwarm end to end, including live AI and market evidence, the decision log, renaming a published idea and "what would change the action" | 32 of 32 passed with the live steps, 27 of 27 offline |
| `journey.mjs` | A commission in SGD with every detail answer, with fixed AI replies | 16 of 16 steps passed |
| `npm run e2e:live` | The two live runs below | All three modes ran for both ideas, 0 console errors |
| `evidence.mjs`, `controls.mjs`, `token.mjs` | Market evidence, chart and dialog controls, the API token | 8 of 8, 12 of 12 and 4 of 4 passed |
| `day14.mjs` | Day-14 loop: logging, correction, compare, backup and restore | 16 of 16 steps passed |
| `responsive.mjs` | 12 screen sizes from 375px to 2560px | No overflow or off-screen controls at any size, and no errors |
| `csp-check.mjs` | Security headers on the production build | 0 CSP violations |
| `npm run accuracy` | Hidden-answer and sanity tests on synthetic logs | 22 of 22 passed ([below](#accuracy-and-usefulness-tests)) |
| `npm run accuracy:live` | Three ideas in all three modes, AI 3 times each, audits scored | 9 runs and 9 audits completed. Every audit names the action by its short name, with 0 old ids in 27 AI text fields and 0 numbers the run doesn't contain |
| `npm run accuracy:ui` | HomeSwarm in all three modes in the browser | 6 of 6 steps passed |

### Live runs in each mode

[e2e/live.mjs](<../e2e/live.mjs>) runs two subscription ideas through all three run modes with real AI calls, about 14 calls in all. The raw output, including every AI review reason and audit item, is saved in [live-run.json](<../e2e/results/live-run.json>). The customer files are synthetic exports with extra columns, such as names, emails and phones, to show what the privacy filter removes.

- **SprintDeck:** an agile team management platform for engineering managers, sold to small businesses at $20/month, launching globally.
- **PawPlan:** a pet wellness plan for dog and cat owners in Sydney and Melbourne at A$29/month, with health ticked as a trust risk and medicine as a regulated product.

| Mode | SprintDeck | PawPlan |
| --- | --- | --- |
| Baseline (rules only) | PROTOTYPE, P50 32.0%, P10 to P90 26.6% to 37.6% | WAIT BEFORE PIVOT, P50 12.0%, 9.4% to 12.6% |
| AI-Assisted (4 calls) | PROTOTYPE, P50 33.0% (AI +1.0 pt) | WAIT BEFORE PIVOT, P50 13.0% (AI +1.0 pt) |
| Customer Data (CSV upload) | PROTOTYPE, P50 51.0%, from 120 rows | PROTOTYPE, P50 29.0%, from 80 rows |

What each run showed:

- **Baseline** gives the same numbers every time. Both ideas matched the run before to the decimal.
- **AI-Assisted** varies from run to run. Across three live runs, SprintDeck's AI effect was +1, +5 and +1 points and PawPlan's 0, +3 and +1, and the action never changed. Most groups changed nothing because the brief gave no concrete advantage over the tools people use today.
- **Customer Data** starts from the uploaded customers, about 40% of whom were already using or paying, so it scores higher than Baseline. It is not a better forecast. The filter removed `email`, `name` and `plan` from SprintDeck's file and `customer_id`, `phone`, `notes` and `petType` from PawPlan's. About half of each file (63 of 120 and 61 of 80 rows) fell in groups under 5 and was rolled into Other.
- **CSV template:** the downloaded template has the 5 allowed columns and 6 example rows. Uploading it unedited is refused with "Expected 10–10,000 rows, found 6".
- **AI audit:** for SprintDeck it flagged data-protection law in each region and the API terms for Slack, GitHub, Jira, Trello and Linear. For PawPlan it flagged vet telehealth rules in New South Wales and Victoria, supplying vaccines and flea treatments, urgent cases on video calls, and Australian Consumer Law on renewals.
- **Logged outcome (SprintDeck only):** the pass rule froze at go 6 of 40, stop below 3. Logging 5 of 40 by day 14 gave 12.5% observed against 15.5% predicted, graded **FIX**, Brier 0.110. A 6-person price survey gave an acceptable range of $16 to $26.7, so $20 is inside it. The report showed the audit, the outcome, the price survey and the frozen pass rule.

Two problems found in an earlier live run are fixed: CSV files were refused, and the audit read the internal USD price as a second price ("A$29, or 18.85?").

## Accuracy and usefulness tests

These suites check whether the numbers are right where a right answer exists, and whether the advice is usable. They use three ideas with different buyers, prices and currencies, defined in [ideas.ts](<../e2e/accuracy/ideas.ts>):

- **HomeSwarm:** home-service robots in San Francisco, consumer, $300/month, home access as the trust risk.
- **LedgerLoop:** overdue-invoice reminders for UK agencies, small business, £39/month, high pain, warm channel, money and data trust risks.
- **StudyStreak:** a revision streak app for students in Malaysia, freemium at RM4.90/month, low pain, paid ads.

| Suite | What it checks | Result |
| --- | --- | --- |
| `npm run accuracy` (hidden answer) | Forecasts from day-14 logs against a hidden day-30 answer, and whether 5 logged tests correct the forecast | 2 of 2 passed. Numbers below |
| `npm run accuracy` (sanity) | Each input moves the result the right way, exact repeats, the AI's limits, customer data that ignores row order and extra columns | 19 of 19 passed |
| `npm run accuracy:live` | All three modes per idea with live AI, the AI review 3 times per idea, and an AI audit per mode | All 9 runs and 9 audits completed. Scores below |
| `npm run accuracy:ui` | HomeSwarm in the browser in all three modes, uploading a file converted from synthetic Stripe and usage logs | 6 of 6 steps passed, 0 console errors |

### How the hidden answer works

There is no real launch data for these ideas, so [synthetic-logs.ts](<../e2e/accuracy/synthetic-logs.ts>) makes a hidden customer process for each idea, written by hand and separate from the simulator's rules. Each customer joins a waitlist or signs up, may start using the product during a 7-day trial, may pay, logs in on some days, and may go quiet or cancel. There are three versions, strong, middling and weak, so 9 cases in all.

From each process it writes the files a founder would have: Stripe-style billing events, an app usage log and a waitlist CSV, with the usual mess. That includes repeated webhook events, staff test accounts, upper-case emails with spaces, three timestamp formats, refunds, usage rows with no email, and events after the export date. A conversion script, written as a founder would, turns the files as of day 14 into the upload, with `email`, `plan` and `notes` columns left in. The hidden answer is the same script run on day 30 with every event.

Each case is scored against a simple benchmark: "day 30 looks the same as day 14".

### Results

**Customer Data forecasts (300 customers, day 14 to day 30):**

| | Mean error | Mean bias | Hidden answer inside P10 to P90 |
| --- | --- | --- | --- |
| Customer Data | 8.6 pts | +2.6 pts | 4 of 9 |
| "Day 30 = day 14" | 4.7 pts | −4.3 pts | n/a |
| Baseline, among people reached | 18.0 pts | +8.4 pts | n/a |

Customer Data ranks the three processes correctly for every idea: strong above middling above weak. But it does worse than assuming nothing changes. It pulls every starting point toward its built-in rates. For the weak processes it forecast 17% to 21% against a hidden 4% to 7%, and for the strong ones it forecast too low. The P10 to P90 band held the hidden answer in only 4 of 9 cases, because it covers seed noise and not doubt about the rates.

**Correcting with 5 logged tests (40 people each, 14 days):** the tool's own fix for a wrong forecast. Each test was drawn from the hidden process, and the true rate came from 4,000 simulated pilot customers.

| | Mean error before | Mean error after | Cases improved |
| --- | --- | --- | --- |
| Baseline forecast at day 14 | 12.1 pts | 4.7 pts | 8 of 9 |

The correction is limited to ×0.25 to ×4. It used to stop at ×1.5, which applied in 6 of 9 cases and left the mean error at 5.9 points. With the matched limit it applies in 2 of 9. HomeSwarm's strong case is still 19 points low after correcting: its 5 tests asked for ×3.15, but one rate (trial to regular use) can't lift the run that far, because the other rates still hold awareness and trial back.

**Sanity checks:**

- Paying customers never rose when the price went up. For StudyStreak, at RM4.90 against a $10 reference, the rule's top price boost already applies, so ⅓×, 1× and 3× the price all give 16.0% paying, and 10× gives 8.6%.
- At its limits (±1 on 3 rates for every group), the AI review could move day-30 P50 from 19.0% to between 1.0% and 57.0% for HomeSwarm, 29.0% to between 4.0% and 58.0% for LedgerLoop, and 44.0% to between 8.0% and 70.0% for StudyStreak. In practice it moved much less (below).

**Live runs** (raw output in [live-modes.json](<../e2e/results/live-modes.json>)):

| Idea | Baseline | AI-Assisted, 3 runs | Customer Data, middling process |
| --- | --- | --- | --- |
| HomeSwarm | 19.0%, WAIT BEFORE PIVOT | +1.0, +0.0, +3.0 pts, action unchanged | 16.0%, HOLD |
| LedgerLoop | 29.0%, PROTOTYPE | +7.0, +4.0, +5.0 pts, action unchanged | 25.0%, PROTOTYPE |
| StudyStreak | 44.0%, TEST FIRST | −2.0, +4.0, −1.0 pts; the +4 run changed the action to PROTOTYPE | 22.0%, HOLD |

The audits (one per mode per idea) were scored on a checklist. All 9 cited the run for every suggestion, contained no numbers missing from the run, said the result is simulated, and named the action. None claimed real demand. Every suggestion was specific to the idea (for example "add a CSV invoice import before asking users to connect accounting software"). But only 1 of 9 audits gave a test with a sample size and a length, so the founder still gets those from the built-in plan. In every mode the plan's pass marks were valid (stop mark at or below go mark, both out of 40).

### Bugs found and fixed

- **Re-sorting a customer file changed the forecast.** Profiles picked a customer group by its place in a list that followed file order. The same 300 rows gave 29% sorted one way and 31% another. The groups are now in a fixed order ([privacy.ts](<../src/engine/privacy.ts>)).
- **Plural personal columns passed as ordinary extra columns.** `notes`, `emails` and `comments` were dropped but not reported as personal data. Plurals now match ([privacy.ts](<../src/engine/privacy.ts>)).
- **A correction could leave the run unchanged.** For HomeSwarm, 5 tests asking for ×1.5 moved the run ×1.00, because the run's median moves in whole-profile steps. The fit now checks the run the founder sees and steps the shift on until the median moves ([correction.ts](<../src/engine/correction.ts>)). Mean error after correcting fell from 7.1 to 5.9 points.

All three have unit tests in `npm test`, which now has 196 tests.
