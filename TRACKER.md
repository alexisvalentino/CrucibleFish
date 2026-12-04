# CrucibleFish v2 tracker

This is the single work list for the v2 build. Complete milestones in order and
record the exit check before moving on. Milestones 2 and 3 must pass before any
new customer-facing UI work begins.

## Builder rules

- [x] Work one milestone at a time; report its exit check before starting the next.
- [x] Build the core and backtest before new UI work.
- [x] Work on the `v2` branch; leave `main` available as the current product.
- [x] Keep `npm test` offline and use mocked providers for automated tests.
- [x] Allow a single recorded live provider run as a fixture, with its cost recorded.
- [x] Put the shared budget gate in place before any swarm or paid-provider path.
- [x] Compute the verdict from a fixed rules table. The model may write its explanation only.
- [x] Require a resolvable source quote for every displayed objection; drop unsupported claims.
- [x] Preserve reusable connectors, fetch guard, scrub and safety modules, run store,
  customer-data import, and report/PDF layout.

## 0. Decisions and setup

- [x] First market: Southeast Asian consumer mobile apps, with the Philippines as
  the initial evidence locale; keep market packs separate so another country can be added.
- [x] Provider: OpenAI. Use GPT-6 Luna for intake, extraction, persona generation,
  swarm reactions, and follow-up; GPT-6.2 Sol for clustering and report wording.
- [x] Set a US$2 hard cap per run. Proposed configurable aggregate guards: US$6/day
  and US$60/month.
- [x] Firecrawl cap: 30 credits/month and 10 credits/run. Treat the cap as an app
  guard even though Firecrawl currently lists a larger free allowance.
- [x] UI stack: React, already present in the project. Do not build it before milestones 2–3 pass.
- [x] Create the `v2` branch and keep `main` as the current baseline.
- [x] Write and keep a one-page product spec: flow, four verdicts, versioning, and scope.
- [ ] Review provider and scraper budgets after the first measured live run.
- [ ] Check credential rotation locally if a key was ever shared; do not put secrets in this repo.

## 1. Cleanup before building

- [x] Check for the four saved `UI journey check` runs. None are present in the current run index.
- [x] Remove the ensemble “Repeat runs” button and all user-facing ensemble output.
- [x] Remove the `message` intervention because no model reads its text.
- [x] Move Philippine names, cities, and occupations from global defaults into a
  Philippines market data pack.
- [x] Check the day-count label. The current clock uses one-based day numbers and
  the planned count; no `Day 29 / 29` versus `30 days` mismatch was found.
- [x] Remove the separate post-run AI check; verdict and report recommendations stay on the deterministic rules path.
- [x] Archive old phase and analysis documents under `docs/archive/`.
- [x] Consolidate product, roadmap, requirements, and old TODO material into
  `README.md`, `ARCHITECTURE.md`, and this `TRACKER.md`.
- [x] Remove the stale “no frontend framework” claim from the active product docs; old notes are archived.
- [x] Pass `npm test` after cleanup; tests must make no network or paid calls.

## 2. Core engine, with no UI

### 2.0 Budget and provider gate — build first

- [x] Route the v2 simulator's OpenAI and Firecrawl requests through one shared budget gate.
- [x] Enforce per-run dollars, tokens, Firecrawl credits, daily/monthly spend, rate
  limits, and concurrency. Stop with a clear error; never fall back to a verdict.
- [x] Count retries against the same budget and rate limit.
- [x] Add an editable model price table and calculate cost from provider token usage.
- [x] Add a pre-run estimate, cost ceiling, and final cost to the saved simulation data.
- [x] Configure separate model IDs for intake, extraction, clustering, personas,
  swarm, report wording, and follow-up chat.
- [x] Cache source results by query and URL for seven days. Reuse for what-if versions
  is pending the what-if milestone.
- [x] Batch persona reactions up to the model batch limit and put shared instructions first.
- [x] Add Quick, Standard, and Deep presets with bounded persona and Firecrawl counts.
- [x] Keep all API keys outside run files and redact them from errors/logs.
- [x] Route optional OpenAI web search through the shared gate, including its fixed
  per-search provider charge and reported token usage. Its one-call token reservation
  and fixed fee are included in the pre-run estimate; it requires explicit CLI opt-in.

### 2a. Evidence collection

- [x] Define evidence items: `id`, `sourceUrl`, `sourceType`, `retrievedAt`,
  `publishedAt`, `quote`, extracted fields, reliability tier, and content hash.
- [x] Reuse App Store/iTunes, Hacker News, Wikimedia, Firecrawl, guarded fetch,
  scrubbing, and safety modules.
- [x] Add targeted competitor/alternative review searches for Play Store and G2/Capterra
  domains where results exist; Firecrawl keeps the search inside the product credit cap.
- [x] Add targeted Reddit/forum search and classify returned evidence by source domain.
- [x] Extract competitor/alternative prices from exact cited text and retain source
  date, currency, and period when those fields can be parsed.
- [x] Include permitted Wikimedia Pageviews topic-attention series in saved simulation
  data, detect trends, and stop monthly points at the backtest cutoff. Label these as
  attention to a topic, not demand for the product.
- [x] Extend the query plan with competitors, alternatives, and pain keywords.
- [x] Deduplicate and score relevance; discard unrelated results.
- [x] Run all fetched text through existing scrub and safety checks.
- [x] Cap results per source and per run, and record what was cut.
- [x] Enforce source date cutoffs for backtests.

### 2b. Evidence extraction and coverage

- [x] Extract pain, current alternative, switching cost, objection, price paid,
  and customer wording as structured fields.
- [x] Link every extracted field to an exact source quote; discard fields without one.
- [x] Calculate coverage by field and independent source count.
- [x] Define `enough`, `thin` (warn), and `insufficient` (block) thresholds.

### 2c. Evidence-derived segments

- [x] Cluster cited pains and alternatives into 3–6 evidence-backed segments.
- [x] Store each segment’s name, pains, linked alternatives and price anchors, unknown
  budget and basis, sample share and basis, source quotes, and evidence IDs.
- [x] Label sample-share basis and unknown fields; omit unsupported segment details.
- [x] Replace `neutralSegments()` in the v2 run path.

### 2d. Grounded personas

- [x] Generate 30–50 personas per segment using real quotes from that segment.
- [x] Include workaround, switching cost, skepticism, and problem severity. Monthly
  budget remains unknown because public alternative prices do not establish ability to pay.
- [x] Vary persona-generation framing and temperature across evidence segments. A
  second model remains optional and is not configured.
- [x] Store the evidence IDs behind every persona.

### 2e. Reaction instruments

- [x] Comprehension: summarize what the offer does and compare it with the founder’s description.
- [x] First reaction: try / maybe / no plus one biggest objection.
- [x] Willingness to pay: all four Van Westendorp thresholds and an indicative range.
- [x] Feature priority: balanced best-worst MaxDiff tasks with validated choices and
  per-segment scores. The output labels the method and exposure counts.
- [x] Switching: identify what would make a persona leave its workaround.
- [x] Social round: show sampled peer reactions and allow one update.
- [x] Use and disclose the Juster-style response format while keeping the actual-purchase
  factor null: these LLM persona reactions are synthetic, and human intention-behavior
  validity varies by product and question design. The sources do not validate synthetic
  outputs or support a universal conversion multiplier. Calibrate from this idea's
  observed real-customer outcomes only.

### 2f. Behavior adjustments

- [x] Compare price with cited competitor prices instead of `REFERENCE_MONTHLY`.
- [x] Add a status quo penalty scaled by switching cost.
- [x] Add a setup-effort penalty for migration and learning.
- [x] Document formulas, research sources, and the fact that penalty coefficients are
  uncalibrated heuristics.

### 2g. Aggregation and deterministic verdict

- [x] Rank objections by frequency and segment share, with linked real quotes.
- [x] Produce willingness-to-pay ranges, MaxDiff feature rankings, and behavior-adjusted
  try/pay intent per segment. The stated-to-actual conversion factor remains uncalibrated.
- [x] Run 2–3 seeded replicates and flag results that change across seeds.
- [x] Map results to exactly one verdict:
  - [x] **Go test it** — intent is strong and price fits.
  - [x] **Fix this first** — one objection dominates.
  - [x] **Change the offer** — price misses the acceptable range or the core feature ranks low.
  - [x] **Not enough signal** — coverage is thin or results are unstable.
- [x] Implement verdict thresholds as a small rules table, with tests; do not ask an LLM to choose.
- [x] Keep old `triage.mjs` verdict logic out of the v2 path.

### 2h. Versioned output and CLI

- [x] Save inputs, evidence, segments, personas, reactions, aggregates, verdict,
  costs, model IDs, seeds, and schema version as JSON.
- [x] Add `npm run sim -- idea.json`.
- [x] Add `npm run sim:demo` to inspect strong, weak, overpriced, and core-removal
  scenarios offline with prominent synthetic-data labels.
- [x] Never overwrite an earlier run or version.

### Milestone 2 exit check

- [x] Mocked strong, weak, and overpriced cases produce distinct rules-table results:
  Go test it, Fix this first, and Change the offer. These are sensitivity checks, not
  market findings.
- [x] Doubling the price lowers simulated price fit; removing the core feature lowers
  simulated try intent.
- [x] Repeating the fixture is stable across the tested seeded replicates or flagged
  when verdicts differ.
- [x] Measure cost under the US$2 cap on a real provider; record one live run as a fixture.
- [x] Every displayed objection requires a relevant exact source quote and public URL;
  unsupported or weakly matched objections are dropped. The offline demo checks this.

**Current milestone status:** mock sensitivity checks pass and the completed live
fixture `m2-live-20261204-retry-03ca3304` records provider-reported usage: 2,858 tokens
and US$0.0005134 against the US$2 cap. It returned **Not enough signal** with
insufficient coverage, which is recorded as the honest live result. The earlier
attempt `m2-live-20261204-e38b71bc` used US$0.0154104 before failing on GPT-6's
unsupported custom temperature; the GPT-6 request fix is committed and covered by
offline tests. The measured-cost exit check now passes.

## 3. Backtest set

- [x] Select ten Southeast Asian consumer app launches with five positive and five adverse outcomes; see `docs/backtest/cases.json`.
- [x] Record launch window, launch offer, known or unknown price, outcome measure, source, and source date in `docs/backtest/`.
- [x] Use only evidence published before each launch; enforce the cutoff in v2 evidence normalization and retain connector publication dates. Undated and later material is dropped.
- [x] Save predictions before comparing them with known outcomes; the frozen file is `docs/backtest/results/bt-20261204-v2-predictions.json`.
- [x] Score verdict direction and the limited price-compatibility proxy. Only HOOQ Philippines and Viu Malaysia have comparable documented monthly launch prices, and this proxy is not observed willingness to pay; neither produced a usable range, so price coverage is 0/2.
- [x] Compare with a simple baseline and record every case, including misses, in this tracker; see `docs/backtest/results/bt-20261204-v2-score.json`.

**Current milestone status:** Batch `bt-20261204-v2` froze ten predictions before scoring. All ten runs had insufficient coverage and predicted **Not enough signal**. Direction accuracy is 5/10 (50%), tied with the always-negative baseline (5/10); it does not beat the baseline. Misses: `grab_mytaksi`, `carousell`, `redmart`, `shopee`, `viu_my`. Hits: `honestbee`, `qlapa`, `razer_pay`, `zipster`, `hooq_ph`. Price compatibility had two eligible cases, zero scored, and 0% coverage. The batch cost US$0.1250505; total OpenAI usage recorded for 2026-12-04 is US$0.1409743, within the US$6 daily cap. Firecrawl usage was zero. Failure mode: OpenAI search returned current or undated pages, and the strict historical cutoff removed them (9 cases retained zero evidence; Razer Pay retained one, still insufficient). Next change: add dated historical/archive sources and rerun the backtest without weakening cutoffs. This failure mode and next change are documented; the result ties rather than underperforms the baseline, so the UI guard does not block the next milestone.

### Milestone 3 exit check

- [x] The simulator beats the baseline, or the failure mode and next change are documented; see the current milestone status above.
- [x] Do not start UI work if it performs worse than the baseline; this batch ties the baseline at 50%.

## 4. Intake chat and evidence check — blocked until milestones 2 and 3 pass

### Intake

- [ ] Ask about the idea, audience, current alternative, price, features, and decision.
- [ ] Ask adaptive follow-ups; stop within about eight questions when required fields are filled.
- [ ] Show an editable live summary and preserve unknowns as unknown.
- [ ] Optionally accept a landing-page URL or screenshot.
- [ ] Treat chat input as data and keep prompt-injection protections.

### Evidence check

- [ ] Show pains, alternatives, prices, and trends with quote, source, date, and reliability.
- [ ] Let the founder remove, correct, or add evidence.
- [ ] Show coverage; warn on thin evidence and block insufficient evidence unless a recorded override is used.
- [ ] Show editable evidence-derived segments and quotes.
- [ ] Show estimate, cap, and cost before enabling “Run simulation.”

### Progress

- [ ] Show persona, reaction, and aggregation stages.
- [ ] Support cancel and retry; describe partial failures clearly.
- [ ] Never open a half-finished report.

## 5. Report and follow-up chat

### Report

- [ ] Lead with the rule-based verdict, one-sentence reason, and what could change it.
- [ ] Show 3–5 objections with persona wording and linked source quotes.
- [ ] Show price ranges, feature priority, and segment interest.
- [ ] Label grounding strength on every finding; distinguish assumptions from evidence.
- [ ] Generate a real-world test plan with copy, price test, interview script, and pass rule.
- [ ] Keep one concise limits note and reuse the existing PDF layout.

### Follow-up

- [ ] Answer only from the saved run and cite evidence, quotes, or personas.
- [ ] Never regenerate or edit the report during follow-up.
- [ ] Label “interview this persona” responses synthetic and grounded in stored data.
- [ ] Offer a new what-if version when a question changes an input.

### Optional drill-downs

- [ ] Add persona filters if they support a real decision.
- [ ] Keep adoption-over-time views hidden unless validated and useful.

## 6. What-if versions

- [ ] Change one input per version: price, audience, feature, or positioning.
- [ ] Reuse evidence and personas; rerun only affected reactions.
- [ ] Compare verdict, objections, price range, and intent side by side.
- [ ] Label differences smaller than stability noise “no real change.”
- [ ] Keep labeled version history and never overwrite prior results.

## 7. Real results and recalibration

- [ ] Add a real-results form for test type, sample size, dates, and outcomes.
- [ ] Store real results separately from simulated data with source and date.
- [ ] Score direction and price-range hit/miss against the original prediction.
- [ ] Estimate an idea-specific stated-to-actual adjustment from logged human test
  outcomes and segment results; leave it unknown when the sample cannot support it.
- [ ] Create an “updated with real data” version and keep the original prediction.
- [ ] Add a track record of predictions, outcomes, and hit rate.
- [ ] Reuse market-level calibration only after a documented minimum sample (default proposal: five).

## 8. Quality, safety, and release

- [ ] Test verdict rules, evidence schema, aggregation, budgets, and versioning.
- [ ] Keep provider tests mocked and network-free.
- [ ] Commit one recorded live run fixture with its cost; never call paid services in `npm test`.
- [ ] Add automatic price, feature, and audience sensitivity checks.
- [ ] Keep scraped personal data out of storage beyond the permitted quote.
- [ ] Preserve customer-data import rules; never store raw customer rows in run files.
- [ ] Verify source terms and rate limits for every public connector.
- [ ] Check responsive behavior and accessibility after the UI milestones.
- [ ] Update the README with the flow, evidence, backtest results, and limits.

## Parked

- [ ] Thousands of agents.
- [ ] Fear & Greed index or regression forecasts.
- [ ] Raw CRM or support-ticket import.
- [ ] Continuous watch mode.
- [ ] Markets beyond the first target.

## Current follow-ups

- **Historical evidence coverage:** Ten completed Quick runs tied the baseline because
  dated pre-launch customer evidence was not found. Add an archival/historical source
  path and rerun this backtest before treating the score as predictive validation.
- **UI milestones:** M2 and M3 exit checks are complete; the next UI milestone may start.

## Progress log

- 2026-12-03: User approved the proposed market, provider, UI stack, and budget defaults.
- 2026-12-03: Created branch `v2`; existing uncommitted user edits were preserved.
- 2026-12-03: Current saved-run index contains no `UI journey check` entries; no run data was deleted.
- 2026-12-03: Official OpenAI standard pricing checked: GPT-6 Luna $0.10/$0.50 and GPT-6.2 Sol $2/$10 per million input/output tokens. Firecrawl lists a free 1,000-credit monthly tier. See the vendor pricing pages linked in `ARCHITECTURE.md`.
- 2026-12-03: Milestone 1 cleanup passed `npm test`: 347 passed, 1 skipped, 0 failed. The suite used mocks/fixtures; no paid provider was called.
- 2026-12-03: Milestone 2 offline suite passed `npm test`: 361 passed, 1 skipped, 0 failed. The tests make no live network or paid calls.
- 2026-12-03: Mock sensitivity fixtures returned **Go test it** for the strong offer, **Fix this first** for the weak offer, and **Change the offer** for the overpriced offer. Doubling price reduced simulated fit; removing the core feature reduced simulated try intent.
- 2026-12-03: No `OPENAI_API_KEY` or `FIRECRAWL_API_KEY` is set in the process environment. No `.env` file was opened. The approved live run and its cost fixture remain pending.
- 2026-12-03: The stated-to-actual conversion factor is intentionally null. Research on human purchase-intent questions does not validate LLM-generated personas, and the 5–10 launch backtest only scores verdict/price-direction performance. Calibrate actual conversion only from this idea's observed customer outcomes.
- 2026-12-03: User authorized continuing the full build through backtest, UI, report, what-if, real-results, and release milestones. Continue sequentially; do not pause at the earlier milestone 2 review gate.
- 2026-12-03: Added `npm run sim:demo`, an explicitly offline, temporary-output demo command so the user can inspect the four mock sensitivity cases without API keys.
- 2026-12-03: The offline demo exposed a citation mismatch (objections could point to a price quote). Reactions now select exact source findings using meaningful-term overlap, consolidate repeated objections across segments, and the demo verifies every citation against its objection.
- 2026-12-03: Added validated best-worst MaxDiff choices, segment and overall behavior-adjusted pay intent, and persisted Wikimedia trend summaries filtered by complete monthly period at cutoff.
- 2026-12-03: Varied persona prompt lens and temperature across segments without adding provider calls; added a focused offline assertion for the three settings.
- 2026-12-03: Current full suite passes `npm test`: 368 passed, 1 skipped, 0 failed. `npm run check` passes syntax validation for 118 JavaScript modules. `npm run sim:demo` prints all four deterministic outcomes and declares zero network/paid calls.
- 2026-12-03: Added Firecrawl domain-targeted searches for Google Play, Reddit, G2, and Capterra alongside general web results, source-type labeling, and a preflight estimate that fits the current standard preset within 9 of 10 credits. Optional OpenAI web search is explicitly opt-in and budget-gated.
- 2026-12-03: Revalidated `npm test`: 368 passed, 1 skipped, 0 failed; `npm run check`: 118 JavaScript modules; `npm run sim:demo`: all four offline mock scenarios pass with zero network or paid calls. Standard live-run preflight estimates US$0.16115 and 9/10 Firecrawl credits, within the configured caps.
- 2026-12-03: Rechecked process environment: `OPENAI_API_KEY` remains absent. No live provider call or paid fixture was attempted. M2 stays open at its required measured-cost gate; no M3/backtest or new UI work starts before it passes.
- 2026-12-03: Prepared `app/scripts/fixtures/live-cost-idea.json` as a clearly labeled, fictional Philippines sample brief. Schema validation passes; quick preflight is US$0.1271 with 23 model calls and no Firecrawl, while standard is US$0.16115 with 32 calls and 9/10 Firecrawl credits. These are estimates only; no provider request was made because the process key is absent.
- 2026-12-03: Offline audit found optional OpenAI web search was cost-gated at execution but its fixed US$0.01 fee and token reservation were missing from the pre-run estimate. The estimator and CLI now include one bounded search call when explicitly enabled; tests verify the added estimate and that a cap breach stops before evidence collection. Latest verification: 370 passed, 1 skipped, 0 failed; syntax check covers 118 modules; offline demo still reports zero paid/network calls.
- 2026-12-03: Following the user's instruction to keep progressing around blockers, prepared a balanced ten-case backtest pack while the paid M2 run remains blocked. Inputs and the outcome key are separate; each cutoff precedes the documented launch window. The price compatibility proxy is available for HOOQ Philippines and Viu Malaysia only and is not actual customer willingness-to-pay evidence.
- 2026-12-03: Backtest cutoff audit found Firecrawl, OpenAI web search, and Hacker News connector boundaries discarded publication dates. They now preserve provider dates; missing dates are not replaced with retrieval time for cutoff decisions. Regression tests passed for dated, undated, and post-cutoff items. The three offline case-pack checks also pass.
- 2026-12-03: Optional OpenAI search summaries were excluded from source quotes. The connector now fetches cited pages through guarded fetch and submits scrubbed page text for evidence extraction. Focused offline tests pass for exact page text, publication dates, and the connected research route.
- 2026-12-03: Added deterministic backtest scoring and `npm run backtest:score` for a separately frozen prediction file. It validates one prediction and saved run ID per case, scores the fixed verdict direction against an always-negative baseline, and reports price-proxy hits, misses, and coverage. Focused tests and syntax check pass; no predictions have been generated or scored.
- 2026-12-03: Added `npm run backtest:run` to execute the ten cases sequentially after verifying a completed, provider-metered run of the approved live-cost fixture. Each run gets a stable ID and cutoff; progress resumes without rerunning completed cases, stops on uncertain in-flight runs, and freezes predictions only when all cases complete. The runner reads no outcome data. The simulation artifact now includes an all-respondent Van Westendorp interval per replicate, and the frozen prediction uses the median endpoints across Quick's two replicates. Automated runner tests use injected mock runs only. The runtime key remains absent, so this path has not made provider calls or created predictions.
- 2026-12-03: Verified the backtest runner and price interval changes with `npm test`: 383 passed, 1 skipped, 0 failed; `npm run check`: 126 JavaScript modules. The live runner exits before reading the M2 run or starting a provider process when `OPENAI_API_KEY` is absent.
- 2026-12-04: Rechecked the process key (absent) and confirmed there is no saved provider-metered run of the live-cost fixture; no paid call was made. Auditing the outcome sources found that Grab's 45 million figure was app downloads, not bookings. Corrected the `grab_mytaksi` outcome summary and added a regression assertion against that mix-up; the source is Grab's official fifth-anniversary report. Replaced Viu's annual-results URL with PCCW's official 2024 results announcement, which directly reports 15.5 million subscribers and 15% subscription revenue growth.
- 2026-12-04: First two live-cost-fixture invocations recorded zero provider usage because the shared evidence-collection cache key did not identify the active provider. Added a regression test and versioned the key to include provider mode and preset; the regression failed before the fix and passes after it.
- 2026-12-04: One capped live attempt reached OpenAI, recorded 2 calls / 30,120 tokens / US$0.0154104, then failed on GPT-6's unsupported custom temperature. Updated structured and streaming requests to omit custom temperature for GPT-6; focused offline tests pass and preserve prior settings for older models. Official model/pricing documentation was checked; configured rates still match. A second paid attempt is not authorized by the one-run allowance and is listed as a blocker.
- 2026-12-04: Full offline verification after these fixes: `npm test` passed; `npm run check` reports 126 valid modules; `npm run sim:demo` reports zero paid and network calls; `git diff --check` passed. Historical backtest brief inputs use generic startup names, with no company-name leakage found.
- 2026-12-04: User approved one capped retry of the M2 fixture. Run `m2-live-20261204-retry-03ca3304` completed with provider-reported usage (2,858 tokens, US$0.0005134, 1 call; 2 evidence items). Its verdict is `Not enough signal` because coverage is insufficient; the cost exit check passes.
- 2026-12-04: Completed and froze `bt-20261204-v2` before scoring. All ten runs returned `Not enough signal`; 5/10 direction hits (50%) tie the always-negative baseline. Misses: `grab_mytaksi`, `carousell`, `redmart`, `shopee`, `viu_my`. Hits: `honestbee`, `qlapa`, `razer_pay`, `zipster`, `hooq_ph`. The two price cases scored 0/2 because neither produced a usable price range. Frozen predictions and the score report are saved under `docs/backtest/results/`.
- 2026-12-04: Source audit showed the strict pre-launch cutoff removed current or undated search pages, leaving 9 cases with zero evidence and Razer Pay with one. Keep the cutoff; next M3 follow-up is historical/archive source retrieval. Since the result ties rather than falls below the baseline and the failure mode is documented, M3 exit checks are complete and UI work can start.
