# Requirements-to-build tracker

This tracker maps the Customer Simulation Platform requirements to Cruciblefish's current product and records a staged path to a dependable end-to-end simulator. It complements the engineering phases in [the build plan](README.md); it does not replace them.

Last reviewed: 2026-12-02  
Source requirements: the three-page Customer Simulation Platform solution requirements document and the supplied SimuMarket terminal screenshot.

## How to use this tracker

- Keep each item open until its acceptance check is evidenced in code, a test, a rendered screen, or a saved QA note.
- Update the status and evidence when work lands. `In progress` means implementation or verification is underway; `Decision-gated` means evidence or a product decision is needed before building it.
- `Complete` means every acceptance check in that row has evidence recorded below.
- The PDF is a reference. Its proposed stack and sample sizes are not automatically product requirements. Predictions must stay separate from recommendations, causal effects, and real customer evidence.

## What we will adopt, adapt, or gate

| Reference idea | Product decision | Current position |
|---|---|---|
| Structured zero-to-one inputs and a baseline-versus-pivot mode | Adopt. Keep the founder's pitch, audience, price, current features, and proposed changes visible before a run. Compare one change at a time against an unchanged baseline. | Setup accepts a pitch, audience, geography, price, up to five current features, and two future ideas. Branching and range comparison exist; end-to-end feature-level A/B evidence still needs verification. |
| Grounding in live public discussion and search data | Adapt. Use relevant, cited public sources with clear retrieval dates, tier labels, source-specific failures, and explicit provider opt-in. Do not imply that a public post is a customer interview. | Keyless connectors and a cited signal brief exist. The default search plan and source relevance need repair; general AI web search is optional and may be billed. |
| 1,000–5,000 customer agents per cohort | Gate behind performance, cost, and validity evidence. A larger synthetic population does not create more real-world evidence or guarantee statistical significance. | Standard runs use 100 agents; deep runs use 300; the server currently caps runs at 400. |
| RAG over current customer discourse | Gate until source rights, privacy, retention, retrieval relevance, and prompt-injection boundaries are defined and tested. Keep evidence sourced and inspectable. | Public-source material is scrubbed and cited; there is no live vector database. |
| Fear & Greed score, narrative velocity, linear regression | Adapt. Define and validate any sentiment measure before naming it or showing it as a decision signal. Keep sentiment, adoption, churn risk, and external search trends as separate measures. | The engine reports lifecycle stages and ranges; it has no validated sentiment index or regression forecast. |
| Monte Carlo P10/P50/P90 adoption curves | Adopt the uncertainty view, but describe exactly what varies and how many repeats were run. Never call five repeated runs “thousands.” | The ensemble engine reports P10/P50/P90-style bands from 2–12 replicates (default 5). The report and dashboard must show replicate count and sample limits beside the band. |
| Dark, high-density terminal with ticker, central charts, cohorts, feature matrix, and live feed | Adopt as a layout reference, adapted to the evidence the app actually records. Keep readable labels, keyboard access, responsive layouts, and visible synthetic-data caveats. | The studio already has a dark terminal, run tape, population lenses, timeline, inspector, event feed, and React charts. The cohort/feature comparison hierarchy and real-browser checks remain open. |
| React/Next.js, ECharts, scraping services, vector/time-series databases | Treat as suggested options, not a mandate. Keep the current local-first architecture unless a measured product need justifies a migration or new service. | The server is local Node.js; React is used for chart components. Automated tests must stay offline and must not call paid providers. |

## Active build tracker

### Stage 0 — trustworthy demos and public-source search

| ID | Task and acceptance check | Status | Evidence / next action |
|---|---|---|---|
| R0-01 | Make PawsMatch's pitch, price, current features, future ideas, simulated messages, source-search plan, and report describe one consistent mobile pet-care concept. Label all customer behavior as synthetic. | Complete | Example generator version 17 labels profiles as pet owners and keeps them in Metro Manila; prices use PHP. `studio.test.mjs` checks customer roles, location and business-specific messages; `screens.test.mjs` checks currency. Latest 4-page browser PDF export shows the same brief, decision, feature actions and synthetic-data caveats. A live keyless search returned relevant Philippine App Store listings with citations. |
| R0-02 | Make Tallyline's pitch, business model, price, current features, future ideas, simulated messages, source-search plan, and report describe the same small-firm accounting product. No spreadsheet feature may contradict the “without a spreadsheet” pitch. | Complete | Tallyline profiles use accounting roles and Metro Manila locations. Its praise describes checking the first receipt match before manual follow-up; it does not imply the future automatic-matching idea already exists. Tests cover role, location, message and search-plan consistency. Latest 4-page browser PDF export agrees with its brief and actionable feature review. |
| R0-03 | An edited main search phrase updates every affected source query, article candidate, storefront context, and result label. Clearing or invalid input must give a recoverable message rather than silently using stale terms. | Complete | Query-plan and HTTP tests prove edits reach the sources, blank searches return 400, and an empty Wikipedia plan never falls back to an unrelated default article. |
| R0-04 | Select sources by product and audience. Skip app-store results for non-mobile B2B products; show an honest empty/unavailable note when a source has no relevant items. | Complete | Live keyless PawsMatch search returned 15 relevant Philippine App Store listings and filtered 9 unrelated results. Wikipedia and Hacker News each showed an honest zero-result note; a successful Wikipedia search is no longer labelled unavailable. Tallyline skips the App Store and searches accounting topics. Connector and screen tests cover empty, filtered and failed results. |
| R0-05 | AI web search runs only after an explicit opt-in, uses the selected OpenAI connection, returns source links with clearly labelled AI summaries, and reports provider errors without losing keyless results. | Complete | HTTP tests verify opt-in, selected connection, source links, cached repeats, no-key fallback, and that keyless sources still work when AI search is off. The live AI provider path was not called. |
| R0-06 | A demo run and its PDF use the same example brief, customer messages, feature verdicts, action steps, and synthetic-data caveat. Refresh stale saved demos when the example version changes. | Complete | Example version 17 refreshes stale saved demos. Latest PawsMatch and Tallyline reports were printed from their saved run views and visually checked: each 4-page A4 PDF carries its example brief, decision, keep/fix/prototype/no-cut guidance, one customer path, feature review and synthetic-data caveat. No model call is needed to create the report. |

### Stage 1 — clear inputs and an honest run

| ID | Task and acceptance check | Status | Evidence / next action |
|---|---|---|---|
| R1-01 | Before a run, collect or clearly mark as unknown: product name, plain-language pitch/value, target customer/cohort and location, price/business model, current features, and one optional feature or pivot to compare. | In progress | Most fields exist. Review requiredness, examples, and missing-value language against the PDF workflow. |
| R1-02 | Explain the selected run mode, synthetic population size, duration, source assumptions, provider use, estimated calls, and user-visible cost limits before launch. | In progress | Setup has a cost estimate and explains rule/model modes; verify all facts and avoid implying market data tunes the population when it does not. |
| R1-03 | A real run visibly progresses through its actual days and events; results stay unavailable until the engine completes, fails, or is cancelled. | In progress | Browser check completed a 30-day rule-based run and showed progress before results. Cancellation, provider interruption, reconnect, and partial-run behavior remain to verify. |
| R1-04 | Validate required fields and feature-list limits in both browser and server. Keep source upload and AI provider failures recoverable without discarding the brief. | In progress | Validation exists; test malformed, oversized, empty, and interrupted inputs through the real setup flow. |
| R1-05 | Keep generated customer locations within the target geography, and use audience-appropriate roles when the product brief supports them. Disclose when a location or role is only a broad model assumption. | Complete | New runs derive illustrative locations and common role examples from the entered target customer and geography, save the choices with the population, and disclose that mix and behavior are assumptions rather than local research. Unknown geography creates no invented city; the inspector says “Market not specified.” `world.test.mjs`, `http.test.mjs`, and `studio.test.mjs` cover the mapping, persisted run labels and missing-location wording. |

### Stage 2 — decision-quality results and feature comparisons

| ID | Task and acceptance check | Status | Evidence / next action |
|---|---|---|---|
| R2-01 | Show one concise decision first, followed by what to keep testing, what to fix, what to prototype, and what not to cut yet. Each action points to recorded run evidence and an actionable real-customer check. | In progress | Founder-action triage and PDF summary exist; validate ordinary, weak-signal, mixed, and empty runs. |
| R2-02 | For each cohort, show the denominator, the observed synthetic behavior, and the uncertainty. Do not present the cohort size as a real survey sample. | In progress | Segment lens and metric tables exist; verify denominator and uncertainty labels in screen and report. |
| R2-03 | For feature/pivot comparisons, preserve the baseline and change only the chosen input. Use the same population and paired random seeds where applicable; report the replicate count and the range of differences. | In progress | Browser check completed a 30-day “same-day delivery” what-if and compared it with its saved original. The report now shows 52%→55% still using and 2→10 paying, labelled as one pair of computer-made runs. This is not a paired, repeated experiment; replicate counts and ranges remain open. |
| R2-04 | Any sentiment measure has a documented formula, input coverage, missing-data rule, and validation against observed outcomes before it affects a recommendation. | Decision-gated | The PDF's Fear & Greed label is not yet a validated metric. Do not surface it as a verdict until the definition and tests are agreed. |
| R2-05 | Only show regression or adoption forecasts when there are enough timestamped observations to fit and check the model. Label whether inputs are real public signals, founder data, or synthetic runs. | Decision-gated | Current adoption ranges come from repeated synthetic runs, not a validated market forecast. Define a backtest before adding forecast language. |
| R2-06 | Web report and PDF agree with the completed run, show the same verdict and next steps, cite support, disclose assumptions, and remain readable when printed. | Complete | A completed MarketCart branch report and browser-exported PDF use the same saved run: the PDF shows 52%→55% still using and 2→10 paying, the same “check the repeated stopping point” decision, feature actions and a warning that one paired run does not prove a real feature effect. The latest A4 export is 4 pages; every page was visually inspected. Print CSS prevents a mostly empty final limits page, keeps the customer-path heading with its example and summarizes only the strongest repeated pattern. HTTP and browser-shell tests cover the print rules. |

### Stage 3 — terminal-inspired UI and responsive use

| ID | Task and acceptance check | Status | Evidence / next action |
|---|---|---|---|
| R3-01 | Reorganize the studio around a clear run header, adoption/range chart, cohort breakdown, feature-impact comparison, parameters, and customer-event feed, using only measures the engine supports. | In progress | The existing studio is already dark and terminal-like; inspect the rendered desktop screen before changing its structure. |
| R3-02 | Charts name their measure, units, period, cohort, and replicate count; uncertainty bands have a separate label and are not mistaken for observed customers. | In progress | React chart components exist; audit axes, legends, empty states, and screen-reader equivalents. |
| R3-03 | Complete the main setup → progress → decision → report flow at 1440px, 1280px, tablet/iPad width, and 390px mobile without clipped controls or unreadable tables. | In progress | Browser geometry confirms no horizontal page overflow at 1440px and 1280×800; at 1280px the shell columns are 205/755/320px. Screenshots at 1024×900 and 768×1024 showed the single-column tablet layout and readable chart controls. At 390×844, the setup form fits within the viewport (348px form, 298px fields, fixed actions visible) with no horizontal overflow; the report comparison cards stack into one column. The in-app screenshot capture was narrower than the requested wide viewport, so wide-screen visual inspection is still limited. Repeat the full flow on a normal desktop browser and verify other report tables at mobile widths. |
| R3-04 | Use familiar plain-language labels in the founder path while keeping precise source/metric definitions available beside technical details. | In progress | Existing UI still contains technical terms; review customer, public information, patterns, report, setup, and result screens as one flow. |

### Stage 4 — sources, scientific validation, and scale

| ID | Task and acceptance check | Status | Evidence / next action |
|---|---|---|---|
| R4-01 | Each live source has documented terms, supported use, query limits, provenance, retrieval time, expiry, and a fixture. Unsupported or unavailable sources degrade clearly. | In progress | Three keyless connectors exist; complete live-source verification and relevance checks before adding more. |
| R4-02 | Continuous ingestion and retrieval-augmented agent context have an approved source policy, data-retention rule, PII controls, injection handling, and retrieval-quality evaluation. | Decision-gated | The PDF suggests crawlers, embeddings, and a vector store. Keep manual/explicit collection until these conditions are settled. |
| R4-03 | Benchmark 100, 300, and 400 agents locally, record time/memory/event size, and enforce cancellation and provider-call ceilings. Increase the limit only after measured capacity and useful validity evidence. | Not started | Current server cap is 400; the PDF's 1,000–5,000 target is not a promise of accuracy. |
| R4-04 | Establish outcome definitions and a consented, pseudonymous actuals format before model fitting. Keep missing outcomes distinct from negative outcomes. | Not started | The customer prediction roadmap defines this direction; connect it to the intake and data-management plan. |
| R4-05 | Compare every predictive model with a simple baseline on later, held-out cohorts. Report sample size, Brier score/log loss, calibration, subgroup errors, drift, and abstention conditions. | Not started | No neural or regression model is called predictive until this backtest exists. |
| R4-06 | Add neural customer-behavior models only if representative longitudinal data is sufficient and they outperform a simple baseline on held-out outcomes. | Decision-gated | This is a future research stage, not a current capability. |

### Stage 5 — completion and release evidence

| ID | Task and acceptance check | Status | Evidence / next action |
|---|---|---|---|
| R5-01 | Keep automated tests hermetic: mock provider and source calls, use dummy keys, and prove the sample/demo path never writes live evidence. | In progress | Existing tests use mocks; extend coverage for the new search route and demo refresh. |
| R5-02 | Complete a browser pass of setup, a rule run, an AI-assisted run when a provider is configured, a pivot comparison, findings, public-source search, and PDF export. Record what could not be checked. | In progress | `http://localhost:4740` served the app. The saved rule-based run and same-day-delivery branch completed; the browser report and 4-page PDF agree on the comparison, decision, action steps and limits. PawsMatch and Tallyline PDFs were also exported and inspected. Prior live keyless connector checks remain recorded above. AI-provider execution was not called. Responsive geometry/screenshots cover 1440px, 1280×800, 1024×900, 768×1024, and 390×844; repeat the full flow in a normal desktop browser and run the AI-assisted flow when configured. |
| R5-03 | Update the README with the actual setup path, AI/key configuration, search options, run limits, demo labels, report export, and research limits. | Complete | README explains the free 100-customer/30-day run, AI request ceiling and provider cost, public-source and optional AI search, worked-example status, concise PDF summary, and limits of synthetic results. Browser PDF export itself remains open under R5-02. |
| R5-04 | Release only when tests, syntax checks, keyless demo, provider-mocked flows, source fallback, responsive browser checks, and known-limit notes pass. | Not started | Final gate for the whole build. |

## Current execution order

1. Close R0-01 through R0-06: accurate examples, usable public-source search, tested demo/report parity.
2. Verify R1-01 through R1-04 and R2-01 through R2-06 across a new simulation and a feature/pivot comparison.
3. Reshape the existing terminal UI around the image's information hierarchy, then verify desktop, tablet, and mobile.
4. Implement the research and scale work only behind the scientific and privacy gates above.
5. Complete the browser, regression, documentation, and release checks.
