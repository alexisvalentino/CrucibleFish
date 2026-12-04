# CrucibleFish v2 tracker

The completed v2 build history and exit checks remain below. New product work
follows the founder experiment workbench milestones first, one milestone at a
time.

## Current product direction — 2026-12-04

CrucibleFish helps a founder turn a product decision and the evidence they have
into a concrete test with real people, then record what happened. Source-backed
public research and the synthetic simulation support that workflow; neither is
presented as customer proof or a reliable forecast. Keep the exact-quote rules,
visible assumptions, fixed verdict table, run history, and outcome record.

### Milestone A — Put the real-world test first

- [x] Show the founder's decision, proposed test, measure, and pass rule directly
  after the rules-based result.
- [x] Put synthetic reactions and price/feature scenarios after the test plan and
  label them as hypotheses.
- [x] Keep the existing real-result record linked to the frozen prediction.
- **Exit check:** passed; a founder can see what to test next before reading simulated
  reactions; an unset pass rule stays visibly unset.

### Milestone B — Organize founder evidence

- [ ] Support anonymized founder-supplied interview notes and customer evidence
  alongside public sources, without requiring a public URL for a private interview.
- [ ] Preserve source/date/context and exact quote; mark whether each item
  supports, contradicts, or does not answer the decision.
- [ ] Keep personal identifiers and private message dumps out of the default
  import; review the existing CSV/JSON customer template before expanding it.
- **Exit check:** every surfaced claim points to its source or is labeled as an
  assumption, and the UI shows evidence that disagrees as clearly as evidence
  that supports.

### Milestone C — Close the experiment loop

- [ ] Tie the proposed test to a measurable outcome, denominator, date window,
  and prewritten pass rule.
- [ ] Make it easy to record the source and aggregate result when the test ends.
- [ ] Preserve the original prediction and show the actual outcome beside it.
- **Exit check:** a founder can move from decision to test plan to recorded
  outcome without treating a simulation as a real result.

### Milestone D — Test the product with founders

- [ ] Put the evidence-to-test workflow in front of a small set of founders and
  observe whether they can use it to choose and run a real test.
- [ ] Record what they understood, what they ignored, whether they completed a
  test, and whether they returned with an outcome.
- [ ] Decide from those observations whether the synthetic simulation deserves
  further investment or should remain a small supporting feature.
- **Exit check:** document the observed result and make an explicit continue,
  narrow, or stop decision before expanding the simulator.

**Active milestone:** B — organize founder-supplied evidence. Milestone A passed:
the app bundle built successfully and the saved report visibly places the real
test brief before synthetic reactions.

## Builder rules

- [x] Work one milestone at a time; report its exit check before starting the next.
- [x] Build the core and backtest before new UI work.
- [x] Work on the `v2` branch; leave `main` available as the current product.
- [x] Keep `npm test` offline and use mocked providers for automated tests.
- [x] Allow a single recorded live provider run as a fixture, with its cost recorded.
- [x] Put the shared budget gate in place before any swarm or paid-provider path.
- [x] Compute the verdict from a fixed rules table. The model may write its explanation only.
- [x] Require each displayed objection to reproduce a complete exact source excerpt; drop paraphrases and unsupported claims.
- [x] Preserve reusable connectors, fetch guard, scrub and safety modules, run store,
  customer-data import, and report/PDF layout.

## Previous implementation status — 2026-12-04

- [x] Intake now keeps the current question in a continuous conversation, with prior answers and the live summary still editable.
- [x] Firecrawl opt-in is visible beside the search action. The UI reports 10 credits/run, 50/day, and 1,000/month; the old 10/day and 30/month defaults migrate to the new ceilings. Lower custom caps remain supported.
- [x] Live provider path confirmed. Two Firecrawl searches returned five pages each. The first extraction kept 3 items across 3 sources and 4 exact quotes, but only 2 pain findings; the evidence gate stopped before persona and reaction generation. The second search mostly returned unrelated or company-authored pages, not direct target-customer accounts.
- [x] Offline demo still shows five distinct mocked cases with 0 paid calls and 0 network calls.
- [x] Live web research connected, but did not consistently return enough relevant customer evidence to pass the persona gate. Keep this as an unresolved limitation of public-source simulation, not the sole measure of product value.

## 0. Decisions and setup

- [x] First market: Southeast Asian consumer mobile apps, with the Philippines as
  the initial evidence locale; keep market packs separate so another country can be added.
- [x] Provider: OpenAI. Use GPT-6 Luna for intake, extraction, persona generation,
  swarm reactions, and follow-up; GPT-6.2 Sol for clustering and report wording.
- [x] Set a US$2 hard cap per run. Proposed configurable aggregate guards: US$6/day
  and US$60/month.
- [x] Firecrawl cap: 1,000 credits/month, 50/day, and 10/run. Treat the cap as an app
  guard even though Firecrawl currently lists a larger free allowance.
- [x] UI stack: React, already present in the project. Do not build it before milestones 2–3 pass.
- [x] Create the `v2` branch and keep `main` as the current baseline.
- [x] Write and keep a one-page product spec: flow, four verdicts, versioning, and scope.
- [x] Review provider and scraper budgets after the measured run: the US$2 run cap
  remains ample; the run used no Firecrawl credits. Firecrawl stays at 10 credits/run,
  50/day, and 1,000/month.
- [x] Keep provider keys in runtime configuration only; no key values are in the repo
  or saved run fixture. Secret values are not inspected or copied into project files.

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
- [x] Enforce per-run dollars, tokens, Firecrawl credits, daily/monthly spend and daily Firecrawl credits, rate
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
- [x] Audit automated Play Store and G2/Capterra sourcing. Those domains are now excluded
  until access permission is verified; search requests and result filtering enforce it.
- [x] Audit automated Reddit sourcing. Reddit is excluded until access permission is
  verified; permitted public forums remain eligible through the general search path.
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
- [x] Add a bounded Wayback capture fallback for known URLs during historical
  runs. Keep the strict cutoff; label archive capture time separately from original
  publication date; cap lookups at three URLs per run and six requests/minute; use
  guarded fetch, domain restrictions, and the existing PII scrub.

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
- [x] Doubling the price lowers simulated price fit; removing the core feature and
  changing to a mismatched audience lower simulated try intent.
- [x] Repeating the fixture is stable across the tested seeded replicates or flagged
  when verdicts differ.
- [x] Measure cost under the US$2 cap on a real provider; record one live run as a fixture.
- [x] Every displayed objection is the complete exact excerpt from a public source URL;
  paraphrases and weakly matched claims are dropped.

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
- [x] Use only evidence published before each launch or captured by Wayback before the cutoff. Preserve publication dates, label capture dates as captures, and drop later or unsupported material.
- [x] Save predictions before comparing them with known outcomes; the frozen file is `docs/backtest/results/bt-20261204-v2-predictions.json`.
- [x] Freeze and score the archive-enabled rerun separately in `docs/backtest/results/bt-20261204-wayback-predictions.json` and `docs/backtest/results/bt-20261204-wayback-score.json`.
- [x] Score verdict direction and the limited price-compatibility proxy. Only HOOQ Philippines and Viu Malaysia have comparable documented monthly launch prices, and this proxy is not observed willingness to pay; neither produced a usable range, so price coverage is 0/2.
- [x] Compare with a simple baseline and record every case, including misses, in this tracker; see `docs/backtest/results/bt-20261204-v2-score.json`.

**Latest milestone status:** Archive-enabled batch `bt-20261204-wayback` froze ten predictions before scoring. All ten runs had insufficient coverage and predicted **Not enough signal**. Direction accuracy is 5/10 (50%), tied with the always-negative baseline; misses were `grab_mytaksi`, `carousell`, `redmart`, `shopee`, and `viu_my`. Price compatibility had two eligible cases and scored 0/2. The archive connector checked known search-result URLs, but found no eligible pre-cutoff captures; every run retained zero evidence. The rerun recorded US$0 additional provider cost and zero Firecrawl credits. Daily/monthly OpenAI ledger usage remains US$0.1409743 against the US$6/day and US$60/month caps. The earlier batch `bt-20261204-v2` and its result remain preserved. This challenge set still does not validate predictive accuracy.

### Milestone 3 exit check

- [x] The simulator beats the baseline, or the failure mode and next change are documented; see the current milestone status above.
- [x] Do not start UI work if it performs worse than the baseline; this batch ties the baseline at 50%.

## 4. Intake chat and evidence check — complete

### Intake

- [x] Ask about the idea, audience, current alternative, price, features, and decision.
- [x] Ask adaptive follow-ups; consumer intake stops at seven prompts and business
  intake asks the buyer question, with an eight-prompt ceiling.
- [x] Show an editable live summary and preserve unknowns as unknown.
- [x] Accept and save a landing-page URL as context. The page itself is not analyzed;
  screenshot ingestion remains optional and is deferred.
- [x] Treat chat input as data and keep prompt-injection protections.

### Evidence check

- [x] Show pains, alternatives, prices, and topic-attention series with their exact
  source text or source-reported values, source, date, and reliability notes.
- [x] Let the founder exclude or correct collected evidence and add a public URL plus
  an exact founder-supplied quote, labeled unverified.
- [x] Show coverage; warn on thin evidence and block insufficient evidence unless a
  recorded override is used. An override still produces **Not enough signal**.
- [x] Show editable evidence-derived segments and their linked quotes.
- [x] Show estimate, cap, and cost before enabling “Run simulation.”
- [x] Offer wider-web Firecrawl search only by explicit opt-in; show its credit estimate
  and run/day/month caps before searching, and share one budget scope with simulation.

### Progress

- [x] Show persona, reaction, and aggregation stages.
- [x] Support cancel and retry within the same run budget; describe partial failures.
- [x] Never open a half-finished report.

### Milestone 4 exit check

- [x] Adaptive intake, evidence review, coverage gate, progress, cancellation, and
  retry are covered by offline API tests; browser QA confirmed the new intake and
  report render at desktop and mobile widths.

## 5. Report and follow-up chat — complete

### Report

- [x] Lead with the rule-based verdict, one-sentence reason, and what could change it.
- [x] Show up to five source excerpts that synthetic personas echoed, each linked to
  its exact public source quote. Do not paraphrase or invent objections to reach a minimum count.
- [x] Show price ranges, feature priority, and segment interest.
- [x] Label evidence coverage and grounding on findings; distinguish synthetic output
  from source evidence and unknown fields.
- [x] Generate a real-world test plan with landing-page copy, price test, interview
  script, prototype disclosure, and an explicit unknown pass rule when none was given.
- [x] Keep one concise limits note and reuse the existing print/PDF report layout.
- [x] Give saved synthetic customer reactions a visible report section with a clear
  insufficient-evidence explanation when the evidence gate prevents persona generation.
- [x] Show a small sample of clearly labeled deterministic mock-persona reactions in
  the offline demo so the reaction flow can be inspected without paid or network calls.
- [x] Keep recent completed reports accessible on narrow screens where the workspace
  rail is hidden, so users can reopen a saved simulation after refresh.

### Follow-up

- [x] Answer supported follow-up questions only from the saved run and cite stored
  evidence or persona IDs. Unsupported questions return unknown.
- [x] Never regenerate or edit the report during follow-up.
- [x] Retrieve an individual persona's saved reaction and label it synthetic; include
  only objections with a matching source quote. No new model call is made.
- [x] Offer a new what-if version when a question changes an input.

### Optional drill-downs

- [x] Keep persona selection inside a small saved-response control; no broad filters
  are added without a decision need.
- [x] Keep adoption-over-time views hidden until validated and useful.

### Milestone 5 exit check

- [x] Offline lifecycle and API tests cover deterministic follow-up, exact source
  citations, persona responses, and the saved test plan.

## 6. What-if versions — complete

- [x] Change one input per version: price, audience, feature, or positioning.
- [x] Reuse evidence and personas; rerun affected reactions.
- [x] Compare verdict, objections, price range, and intent side by side.
- [x] Label differences smaller than stability noise “no real change.”
- [x] Keep labeled version history and never overwrite prior results.

### Milestone 6 exit check

- [x] API tests verify one-input copy-on-write, parent lineage, and the original
  report remains unchanged.

## 7. Real results and recalibration — complete

- [x] Add a real-results form for test type, sample size, dates, and aggregate outcomes.
- [x] Store real results separately from simulated data with source and date; discard
  customer identities and row-level fields.
- [x] Score direction and price-range hit/miss against the original prediction.
- [x] Estimate an idea-specific stated-to-actual adjustment from logged outcomes;
  leave it unknown until five usable tests support it.
- [x] Create an “updated with real data” version and keep the original prediction.
- [x] Add a track record of predictions, outcomes, and hit rate.
- [x] Do not pool market-level calibration; idea-specific calibration has a five-test
  minimum. Revisit market pooling only after a documented basis exists.

### Milestone 7 exit check

- [x] API tests cover aggregate-only storage, scoring, calibration minimum, updated
  version lineage, and the track record.

## 8. Quality, safety, and release — complete with follow-up blocker

- [x] Test verdict rules, evidence schema, aggregation, budgets, and versioning.
- [x] Keep provider tests mocked and network-free.
- [x] Record the one authorized live M2 run and its cost; never call paid services in
  `npm test`.
- [x] Add automatic price, feature, and audience sensitivity checks.
- [x] Keep scraped personal data out of storage beyond the permitted quote.
- [x] Preserve customer-data import rules; never store raw customer rows in run files.
- [x] Review source terms and rate limits; enforce declared connector limits and block
  automated sources whose permissions have not been verified.
- [x] Check responsive behavior, keyboard use, and accessible labels after UI work.
- [x] Update the README with the flow, evidence, backtest results, and limits.

### Milestone 8 exit check

- [x] `npm test` passes: 415 passed, 1 skipped, 0 failed (416 total). `npm run check` validates
  138 JavaScript modules; the offline demo reports zero paid/network calls; browser
  smoke checks pass at mobile width with no overflow or new console errors; and
  `git diff --check` passes. The commit is recorded in the progress log.

## Parked

- [ ] Thousands of agents.
- [ ] Fear & Greed index or regression forecasts.
- [ ] Raw CRM or support-ticket import.
- [ ] Continuous watch mode.
- [ ] Markets beyond the first target.

## Current follow-ups

- [x] **Customer-data templates:** Added an Excel-friendly CSV template and local
  CSV parser alongside JSON. Both formats keep the existing strict field allowlist,
  10–10,000 row bounds, browser-side aggregation, consent, and no-raw-row storage.
- [x] **Evidence quote integrity:** Public quote submissions now fetch the linked
  page through the existing safety guard and require an exact text match. Edited
  quotes must be rechecked; generated objections must reproduce the full source
  excerpt; platform listing summaries are excluded from quote-based analysis.
- [x] **Idea-specific evidence search:** The V2 flow previews an editable search
  phrase before collection. Search planning prioritizes the stated problem and
  customer, considers relevant features and workarounds, and carries the audience,
  geography, and current workaround into wider-web searches. Evidence relevance
  filtering now considers the workaround as well.
- [x] **Evidence source attribution:** The results view reports each connector's
  completion status and result count, and states when Firecrawl was not selected or
  is unavailable. Empty results no longer leave provider usage ambiguous.
- **Historical evidence coverage — blocker for predictive validation:** The exact-URL
  Wayback path is implemented and covered, but the ten-case rerun found no eligible
  captures. Keep the strict cutoffs. Next workday, curate genuinely pre-launch source
  URLs without using the outcome key, then rerun before treating the score as
  predictive validation.
- **Screenshot ingestion:** Optional intake enhancement deferred; landing-page URLs are
  saved as context, but the linked page and screenshots are not analyzed automatically.
- [x] **Source policy refresh:** Rechecked official Internet Archive, Firecrawl,
  Wikimedia, Google, YouTube, OpenAI, and Apple documentation on 2026-12-04. Google
  services and YouTube are now excluded from automated sourcing; current links and
  local caps are documented in `ARCHITECTURE.md`. Recheck before release.

## Progress log

- 2026-12-04: Added a downloadable CSV customer-data template, Excel-compatible upload,
  and semicolon-separated feature-use cells with explicit known-none versus unknown
  handling. Imported rows remain local; only the existing grouped summary is sent.
- 2026-12-04: Fixed evidence quote integrity. Manual and edited quotes are checked
  against the fetched public page, exact excerpts receive short-lived server proof,
  synthetic objections must copy a full excerpt, and constructed App Store listing
  summaries cannot be treated as customer quotes. The React bundle built, `npm run
  check` validated 140 modules, and `git diff --check` passed. The automated test
  suite was not run for this request.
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
- 2026-12-04: User approved one capped M2 retry. `m2-live-20261204-retry-03ca3304` completed at US$0.0005134 (one call, 2,858 tokens, two evidence items) and correctly returned **Not enough signal** for insufficient coverage. This supersedes the earlier “retry not authorized” status above.
- 2026-12-04: Backtest `bt-20261204-v2` scored 5/10 (50%), tied with the always-negative baseline; the limited price proxy scored 0/2. Historical-source coverage remains a blocker for predictive validation, not for completing the v2 product flow.
- 2026-12-04: Added an offline audience-shift sensitivity alongside strong, weak, overpriced, and core-feature-removal demos. The mock audience change lowers simulated try intent; this checks input sensitivity and is not market evidence.
- 2026-12-04: Source-access audit disabled automated Google Play, Reddit, G2, Capterra, GetApp, and Software Advice sourcing until permissions are verified. Added a source-specific rate gate for Apple Search, Hacker News, Wikimedia, Firecrawl, and OpenAI web search; updated Wikimedia's contact-bearing User-Agent to this repository.
- 2026-12-04: Surfaced dated Wikimedia topic-attention series in evidence review and added retrieval of an individual persona's saved synthetic response without another model call. Both are bounded by stored sources/reactions and keep the synthetic-data label visible.
- 2026-12-04: Browser QA caught and fixed a stale `QUESTIONS` reference that stopped the intake render. Final verification: `npm test` 407 passed / 1 skipped / 0 failed; `npm run check` 138 modules; five-case offline demo 0 paid calls / 0 network calls; mobile intake, demo, and report have no horizontal overflow or new console errors; keyboard traversal reaches the skip link and controls. `npm run build:validation` and `git diff --check` pass.
- 2026-12-04: Committed the completed v2 implementation and QA as `7fe7031` on branch `v2`; scratch data under `tmp/` remains uncommitted.
- 2026-12-04: Completion audit found the retained legacy AI policy could finish with rule output when its request ceiling was reached, and budget-ledger lock/read failures could be downgraded to provider/source failures. Those stop conditions now fail the run without a fallback verdict; Firecrawl cap/ledger errors also propagate through connector boundaries. New regression tests reproduced both paths before the fixes.
- 2026-12-04: Added the missing Firecrawl daily credit cap (10 by default), alongside 10/run and 30/month. The v2 UI now offers wider-web search only by explicit opt-in, shows the 7-credit estimate and caps first, reuses a shared budget scope, and reports Firecrawl usage. API tests use a mocked Firecrawl response and verify cached searches do not spend again. No live paid call was made.
- 2026-12-04: Rechecked the current OpenAI model catalog and pricing: GPT-6 Luna remains US$0.10/US$0.50 and GPT-6.2 Sol US$2/US$10 per million input/output tokens; `model-prices.mjs` records the check date.
- 2026-12-04: Completion audit closed two fail-open budget paths: legacy model policy and Firecrawl/source connectors now stop on call-cap or unreadable/locked budget-ledger errors. Added a UTC daily Firecrawl credit cap of 10 alongside 10/run and 30/month; v2 offers Firecrawl only by explicit opt-in, shows the estimate and limits before collection, shares a run budget scope, and reports actual credit use. Mocked API coverage verifies no call before opt-in and no extra charge on cache hits.
- 2026-12-04: Final verification after the audit changes: `npm test` 415 passed / 1 skipped / 0 failed (416 total); `npm run check` validates 138 modules; `npm run build:validation` succeeds; the five-case offline demo reports 0 paid / 0 network calls; and `git diff --check` passes. Fresh browser smoke after restarting the server shows the intake and all five distinct demo outcomes. `/api/v2/config` reports the approved USD caps and provider readiness; Firecrawl is not configured in this process, so its opt-in control is correctly unavailable. No further live provider call was made.
- 2026-12-04: Committed the final budget, Firecrawl, UI, regression-test, and documentation audit as `3132bfc` on branch `v2`; `tmp/` remains uncommitted scratch data.
- 2026-12-04: Confirmed both runtime providers are available through the app's configuration helper; `/api/v2/config` exposed only readiness booleans and the agreed caps (US$2/run, US$6/day, US$60/month; Firecrawl 10/run, 10/day, 30/month). A bounded Firecrawl smoke search returned five pages and settled seven credits; ledger totals are 7/10 daily and 7/30 monthly. No additional Firecrawl calls were made in the backtest.
- 2026-12-04: Reviewed official source policies and limits. Excluded Google services and YouTube, corrected the Firecrawl Google-result filter, and refreshed `ARCHITECTURE.md`. Wayback's CDX API is documented as beta and exact-URL lookup; its local rate cap is six requests/minute, with at most three URLs per run.
- 2026-12-04: Added offline Wayback cutoff, source-identity, PII-scrubbing, restricted-domain, rate-gate, simulator-integration, and configured-cap tests. `npm test` passes 419 tests with one skipped; `npm run check` validates 140 modules; `npm run sim:demo` reports zero network and paid calls; `npm run build:validation` and `git diff --check` pass.
- 2026-12-04: Ran and froze archive-enabled batch `bt-20261204-wayback`. Wayback found zero eligible captures; all ten cases remained at zero evidence and **Not enough signal**, direction score 5/10 (50%, tied with baseline), and price proxy 0/2. The rerun added no provider cost and used zero Firecrawl credits. Frozen predictions and score are in `docs/backtest/results/`.
- 2026-12-04: Committed the Wayback, source-policy, runtime-configuration, regression-test, and backtest follow-up on branch `v2`; `tmp/` remains untracked.
- 2026-12-04: Fixed the V2 evidence flow so founders can inspect and edit the idea-based search phrase before collection. The query planner now weighs the problem, customer, related features, and workaround; the wider-web query includes the audience, geography, and current workaround; evidence relevance checks include workaround terms. Offline idea comparisons and the UI bundle build passed; no automated tests or live provider calls were run.
- 2026-12-04: Confirmed Firecrawl is available in the running app configuration, but the V2 flow sends it only when the founder selects the wider-web opt-in. Added per-connector status and result counts to the evidence screen so an empty result identifies which providers ran. No provider search was triggered.
- 2026-12-04: Ran the local V2 flow end to end with a fictional PawPath QA brief. Wikipedia and Hacker News returned no usable quote sources; App Store listings were correctly excluded from customer-quote evidence; Firecrawl was not selected. After the explicit evidence override, the saved report correctly returned **Not enough signal** at zero cost and with zero provider calls, before persona generation. Added a visible Customer simulation section that renders saved synthetic reactions for evidence-complete runs and explains this evidence-gate outcome for empty runs. Added a narrow-screen saved-report selector after finding that a refresh returned to intake and hid the workspace rail; browser review confirms the PawPath report reopens through it. Added three deterministic mock-persona responses per offline-demo case; browser review confirms the sample responses render. The five-case demo reports zero paid and network calls.
- 2026-12-04: Reworked intake into a continuous chat-style question loop, moved the Firecrawl opt-in next to the search button, and made empty/catalog-only searches report that they produced no quote-eligible pages. Updated Firecrawl hard ceilings to 10/run, 50/day, and 1,000/month in the API, simulator, backtest runner, example config, and product docs. The running config confirms those limits; the prior 10/day and 30/month defaults are upgraded without editing `.env`.
- 2026-12-04: Live PawPath QA used two Firecrawl searches (5 pages each; 21 total credits including the prior 7-credit smoke search). The first extraction produced 4 exact quoted findings from 3 sources, but only 2 qualifying pain findings, so the evidence gate stopped before personas and synthetic reactions. The second search returned mostly unrelated or company-authored material. No override was used. Current ledger remains under cap at 21/50 daily and 21/1,000 monthly Firecrawl credits, and US$0.1414976/US$6 daily OpenAI spend. The user-facing browser is left on the returned-source list; this is an evidence-quality blocker, not a Firecrawl connectivity failure.
- 2026-12-04: Product direction reset to a founder experiment workbench. Milestone A moved the founder's decision, real-world test draft, measures, pass rule, and interview prompts directly after the rules-based result; synthetic reactions follow as hypotheses. Updated the README and active tracker. `npm run build:validation` and `git diff --check` pass; the saved PawPath report was reviewed in the local browser. No automated tests or live provider calls were run. Narrow-screen visual review remains for a browser with viewport controls.
