# Research study

How CrucibleFish got to V4: the question, the four versions, the theories we tried, what the experiments showed and the decisions that followed. Moved out of the [README](<../README.md>) so the README covers using the app. The roadmap stays in the README.

> **Action names.** These results record the action ids the app stores. The app now shows each by a short name: PROTOTYPE is **Build small**, WAIT BEFORE PIVOT is **Keep going**, HOLD is **Fix first**, TRIM is **Narrow it** and TEST FIRST is **Unclear**. The rules behind them are unchanged.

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

**Result so far:** the AI review orders six hand-written ideas the way a working review should, after four rounds of fixes (see [Experiment 2](<experiments.md#experiment-2-does-the-ai-review-tell-good-ideas-from-bad>)). The rule engine alone does no better than chance on the 34-case backtest (see [Experiment 3](<experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>)). Before either, the first V4 engine barely read the brief at all, which [Experiment 1](<experiments.md#experiment-1-does-the-idea-even-matter>) found and fixed. The scoring loop works end to end, but no real founder outcomes have been logged yet.

### Theory 5, not yet tested: brain responses as a demand signal

**Bet:** how people's brains respond to a pitch predicts market results better than what they say. Neuroforecasting studies support this for small groups in a scanner: responses predicted Kickstarter funding and ad response that the same people's ratings missed. [TRIBE v2](https://github.com/facebookresearch/tribev2) predicts average brain responses from a video, audio or text alone, so it could make this cheap.

**Why it isn't built:** it scores the pitch, not the business, so it can't see price, need or habit. Predicted responses have not been shown to forecast markets. It could also reward polish over the idea, the same trap as Theory 1. It is on the roadmap as a scored experiment on real A/B tests, kept out of the adoption numbers.

## 5. Experiments and results

We ran six experiments on V4. Each one below gives the question, what we found and what changed because of it. The full write-ups, with every table and round, are in [Experiments and results](<experiments.md>).

**[Experiment 1: Does the idea even matter?](<experiments.md#experiment-1-does-the-idea-even-matter>)** The first V4 engine looked like a causal simulator, so we fed it an absurd idea: a $400/month fax repair plan for teenagers who don't own fax machines. It scored 25%, within 1 point of a real pet-care app. Renaming "PawsMatch" to "Pawsmatch" moved the result by 5 points and flipped the action, because the name was part of the random seed. We fixed the seed and added the **Market inputs** box, so price, who pays, frequency and trust risk drive the numbers. Afterwards the fax idea scored 4% (TRIM) and renaming had no effect. *Lesson: test a simulator with an absurd input and a rename before trusting it.*

**[Experiment 2: Does the AI review tell good ideas from bad?](<experiments.md#experiment-2-does-the-ai-review-tell-good-ideas-from-bad>)** We ran five ideas, from strong to unsafe, with and without the AI review. The first prompt lowered the bad ideas but raised everything else by 16 to 26 points, and it ranked a weak emoji meal app first for being "novel and engaging". Over five rounds we limited the AI to 3 changes per group, stopped it counting the market inputs twice, and told it to credit concrete steps such as background checks but not general claims of safety. In the final round, the AI's effect on each idea matches what a working review should do:

| Idea | Expected | AI effect, round 1 | AI effect, round 5 |
| --- | --- | --- | --- |
| ShiftPal, restaurant scheduling | Strong | +26 pts | +6 to +7 pts |
| TutorLoop, vetted tutoring | Decent | not tested | +4 pts |
| FixFinder, home repair | Decent | +16 to +18 pts | +2 pts |
| KidRide, unvetted child rides | Bad, unsafe | −8 to −9 pts | 0 pts |
| PetRock Cloud | Bad | −3 pts | −4 pts |
| MealMoji, emoji meals | Weak | +21 to +25 pts | −5 to −7 pts |

*Still open: a borderline idea can get a different action on a second run, and six hand-written ideas show direction, not accuracy against real customers.*

**[Experiment 3: Backtest on 34 Southeast Asian launches](<experiments.md#experiment-3-backtest-on-34-southeast-asian-launches>)** We coded 34 real app launches from pre-launch facts, 17 that scaled or were acquired and 17 that shut down. Each prediction was frozen before its outcome was scored. The rules did no better than chance: 8 of 18 directional calls were right (44%), and the AUC was 0.42, where 0.5 is chance. They gave only 9 distinct predictions across the 34 apps, because 30 of them are free consumer apps and look identical on five inputs. Tokopedia and JD.ID got the same result. *Lesson: the action picks a test; it doesn't predict success. Details are in [backtest/README.md](<../backtest/README.md>).*

**[Experiment 4: Is a difference real or noise?](<experiments.md#experiment-4-is-a-difference-real-or-noise>)** Every comparison, such as AI against baseline, runs on the same seeds, so we compare seed by seed. A difference is labelled *consistent* only if every seed moves the same way by at least 1 point. In one HomeSwarm run, a competitor price cut lowered the median by 2.0 points, but the seeds disagreed, so the app shows "seeds disagree" instead of an effect.

**[Experiment 5: Does the scoring loop work end to end?](<experiments.md#experiment-5-does-the-scoring-loop-work-end-to-end>)** A browser test plays a founder through the whole loop. It publishes, which freezes the pass rule, logs 9 of 120 households converting, and opens the report. The result was graded FIX (7.5% observed against 9.5% predicted, Brier 0.070). Re-running after publishing never changed the published prediction. The loop works, but no real founder outcomes have been logged yet.

**[Experiment 6: Does it forecast a hidden answer?](<test-results.md#accuracy-and-usefulness-tests>)** We wrote hidden customer behaviour for three ideas, in strong, middling and weak versions. From it we generated messy Stripe, usage and waitlist exports, uploaded day 14, and hid days 15 to 30. Customer Data ranked the versions correctly every time. But its day-30 forecast missed by 8.6 points on average, worse than assuming nothing changes (4.7 points), because it pulls results toward its built-in rates. Five logged tests cut the Baseline error from 12.1 to 4.7 points, once the correction was allowed to raise the rate as far as it can lower it. The test also found three bugs, including a customer file that gave a different forecast when re-sorted. *Lesson: customer data says which idea is ahead, not where it lands; logged tests do more for accuracy.*

## 6. Decisions

| Decision | Why | Evidence |
| --- | --- | --- |
| **Rules set the numbers; AI can only adjust them** | AI-written customers reflected the model, not the idea. | Theory 1 audit (6 of 7 runs at 42–49% Day-14 activity) |
| **The AI may change at most 3 transitions per segment, and the baseline is always shown beside it** | Unbounded nudges inflated every idea by 16 to 26 points. | Experiment 2, round 1 |
| **AI-Assisted is the default when a key is set** | The baseline reads only the market inputs, never the wording. The bounded review reads the wording and ranked the 5 test ideas correctly. | Experiment 2, round 2 |
| **Market inputs drive the numbers, the text fields don't, and every idea uses the same fixed seed** | The absurd fax idea scored like a real one, and renaming an idea moved P50 by up to 5 points. | Experiment 1 |
| **Predictions are compared as conversions among people reached** | A real test counts conversions among the people exposed, not across a whole simulated market. | Experiment 1 |
| **Same-seed comparisons labelled "no real change" or "seeds disagree"** | A 1 to 2 point gap is often noise, and "AI +X pts" now appears on every run. | Experiment 4 |
| **The founder sets the pass rule, and publishing freezes it** | Previously the model set its own bar from its P50. | V3's pre-run decision field; [advice.ts](<../src/engine/advice.ts>) |
| **Outcomes are graded GO / FIX / STOP** | A grade in the founder's terms is easier to act on than a Brier score. Brier is kept for calibration. | — |
| **Measured or estimated outcomes** | Guesses shouldn't move the calibration. Estimated results are shown but not scored. | — |
| **Several outcomes per run, with JSON backup and CSV export** | V4 used to overwrite the previous outcome, and runs live in one browser. | V1's evidence log |
| **Rates are corrected from the first measured test, shrunk toward the model** | One odd test shouldn't move the model all the way. The correction pools observed and expected conversions over every test of the idea and adds 4 expected conversions on each side, limited to 0.25× to 4×, and is saved as a new run so the original prediction stays. It used to wait for 5 tests at identical inputs, which a founder who changed the price after a FIX grade never reached. | V3's feedback rule, which was never tested on real data |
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
| **Keys stay on the server, and a public deployment needs a token** | A security audit found no leaked secrets in any commit and 0 `npm audit` issues. The one real gap was that anyone with the URL could spend the OpenAI and Firecrawl credit. Fixes: per-address rate limits, a constant-time token check, client-sent provider keys ignored, a Content-Security-Policy, and a token field in the UI. | Security audit, see [Privacy and safety](<../README.md#privacy-and-safety>) |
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
| It agrees with whoever asks | In 6 of 7 V1 runs on very different ideas, AI-written customers landed at 42 to 49% Day-14 activity. The first AI review prompt raised every idea that wasn't obviously bad by 16 to 26 points ([Experiment 2](<experiments.md#experiment-2-does-the-ai-review-tell-good-ideas-from-bad>)) | Rules set the numbers. The AI may change at most 3 transitions per group by at most ±1, and the rules-only baseline is always shown beside it |
| The answer changes when you ask again | Free-text answers vary run to run, and a rename can shift tone | Same inputs, same seed, same result, every time. Renaming has no effect ([Experiment 1](<experiments.md#experiment-1-does-the-idea-even-matter>)) |
| You can't see why | A paragraph of reasoning has no knobs | Every number is tagged assumption, your input, AI or measured. Each driver's effect is measured by turning it off |
| Nothing holds it to account | A chat answer is never checked against what happened | The prediction and pass mark are frozen before the test, then scored with Brier score and a grade. From the first measured test, the trial-to-use rate is corrected toward the results |

The AI is still used where it is good: reading the wording of the brief (the AI review), judging web pages (market evidence) and writing up the run (the AI audit). It is kept away from the numbers it would bias.

### Why not AI agents?

An agent swarm, where each simulated customer is an AI deciding its own day, is the obvious upgrade. We built it in V2 and dropped it:

- **Cost.** One run is 100 customers × 30 days × 5 seeds, so 15,000 model calls. The AI review here uses 4 per run, one per customer group. V2's agent mode never ran against a real provider for this reason ([Theory 2](#theory-2-ai-deciding-each-customers-day-v2)).
- **Same bias, more of it.** Agents inherit the model's habits. More agents give a bigger sample of the model's opinion, not of your market.
- **Harder to check.** A swarm result can't be traced back to an assumption you can change, so a wrong answer teaches you nothing.

We also tried letting an AI speak as one simulated customer. It was removed: it could only reword that customer's rule-made record, which the Customers tab now states in plain words without AI.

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

**What comes next** is tracked in the [Roadmap](<../README.md#roadmap>).
