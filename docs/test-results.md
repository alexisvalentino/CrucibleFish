# Test results

Every test suite and its latest result, plus the live runs in each mode. Latest run: 7 December 2026, against the dev server with live OpenAI keys. How to run each suite is in the README under [Testing](<../README.md#testing>).

[Back to the README](<../README.md>)

| Suite | What it checks | Result |
| --- | --- | --- |
| `npm test` | Engine and server rules, with providers mocked | 130 of 130 passed |
| `npm run check` | Type check | No errors |
| `npm run backtest` | 34 Southeast Asian launches with frozen predictions | 6 of 6 checks passed. The model itself scores at chance: 8 of 18 calls right, AUC 0.42 ([Experiment 3](<experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>)) |
| `npm run e2e` | HomeSwarm end to end, including live AI and market evidence | 27 of 27 steps passed live. After adding steps for the decision log, renaming a published idea and "what would change the action", 24 of 24 passed with live AI off (`E2E_LIVE=0`) |
| `journey.mjs` | A commission in SGD with every detail answer, with fixed AI replies | 16 of 16 steps passed |
| `npm run e2e:live` | The two live runs below | All three modes ran for both ideas, 0 console errors |
| `evidence.mjs`, `controls.mjs`, `token.mjs` | Market evidence, chart and dialog controls, the API token | 8 of 8, 12 of 12 and 4 of 4 passed |
| `responsive.mjs` | 12 screen sizes from 375px to 2560px | No overflow or off-screen controls at any size, and no errors |
| `csp-check.mjs` | Security headers on the production build | 0 CSP violations |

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
