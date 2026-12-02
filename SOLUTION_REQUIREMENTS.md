# CrucibleFish — solution requirements

**Purpose:** reusable product and engineering guide for continuing this repository or rebuilding the platform from scratch.  
**Status:** living specification; research claims are not validated by the existence of a simulator.  
**Inputs:** *Customer Simulation & Quantitative Sentiment Engine — Solution Requirements Document* (3 pages), the supplied founder/AI discussion, and the current CrucibleFish implementation reviewed on 2026-12-02.

## 1. Product objective

Build a research workbench that helps a founder pressure-test one startup decision at a time. Given a product, a first customer group, an offer, current features, and a possible change, the platform should show a traceable customer scenario and make a firm recommendation about the **next action**: what to keep testing, fix, trim, compare, or stop investing in.

The long-term research question is whether customer simulations grounded in permitted customer observations and cited market signals improve predictions or founder decisions on later, unseen outcomes. This is a hypothesis to test. Do not describe the current platform as an accurate human-behavior predictor, a market forecast, or proof of demand.

**Decision rule for the product:** be decisive about the next test; be precise about how weak or strong the evidence is. A firm recommendation is not a claim that a business will succeed.

## 2. Intended user and job

- **Primary user:** a founder or product operator validating a new offer or deciding whether to keep, change, or remove a feature.
- **Job:** decide what to test with real people before spending more time or money.
- **Secondary user:** a researcher or product team evaluating whether simulation outputs match later customer outcomes.

The product should work for a first-time founder who does not know “agent-based model,” “Monte Carlo,” or “calibration.” Use plain labels in the flow and expose technical definitions beside the chart or metric that needs them.

## 3. Inputs the simulation needs

Ask for information that changes the decision. Keep optional information optional, but surface what becomes an assumption when it is missing.

### Core scenario

- Product or startup name.
- A short description of the offer and the problem it solves.
- The first customer group to target; ask for the payer separately when user and buyer differ.
- The current way customers solve the problem.
- Current features or steps the user wants reviewed.
- At most one clearly defined feature, price, message, or channel change per comparison.
- Price and business model, or a visible “not set” assumption.
- Geography when it changes the source search or target group; disclose that geography alone does not encode local buying behavior.
- Optional: the founder's own success threshold and the real-world action rule.

### Evidence and context

- Optional research notes and measured totals, each labelled with source, date, denominator, outcome, and observation window where known.
- Optional public-source search, with the query, source, retrieval date, source link, results, and failure/coverage notes visible.
- Optional imported customer summary, with consent confirmation, preview, accepted field list, row count, and a clear explanation of how it affects the run.

Do not imply that filling a long form makes a run true. If core details are missing, the run may proceed where safe, but the report must name those assumptions and lower or withhold its conclusion.

## 4. Run modes

The interface must present these as three understandable ways to create a scenario. Each mode must disclose its data source, behavior policy, provider use, limits, and cost before starting.

1. **Free practice run:** fictional customer profiles, simple rules, no AI request. Current default: 100 profiles over 30 days.
2. **AI-assisted run:** fictional profiles with an optional configured AI policy. Current default: 100 profiles over 30 days, with a displayed request estimate and ceiling. The AI provider may charge. AI generation is not evidence of higher accuracy.
3. **Use existing customer data:** current implementation reads a bounded JSON summary and uses approved status/activity groups to initialize 100 fictional profiles; it is rules-only and makes no AI requests. Explain that the imported people are not replayed and later behavior is simulated.

The modes share the same core report structure where metrics are comparable. Do not present them as direct accuracy comparisons until they have been tested against the same real outcomes.

## 5. Customer-data contract and privacy

### Current import behavior

The current browser import accepts a JSON file smaller than 1 MB with 10–10,000 records. `status` is required; broad `ageBand`, `region`, `activeDaysLast30`, and optional `featuresUsed` are supported. The parser rejects IDs, names, contact fields, free text, and unsupported fields. The browser reduces accepted rows to grouped counts. Saved runs keep grouped counts and fictional profiles, not the source rows. The customer-data mode does not send source rows to an AI provider.

Feature-use counts are descriptive. They do not prove that the feature caused retention, payment, satisfaction, or any later choice. Age and region can label groups; they must not silently drive purchase behavior. Suppress small groups and show denominators.

### Expansion gates

- Treat CSV/CRM support as a future format adapter, not a reason to widen the data collected. Map only fields required by a defined study question.
- Do not accept user IDs, hashed identifiers, emails, phone numbers, exact addresses, raw support tickets, or message histories by default. Hashing does not automatically make data anonymous.
- Do not claim automatic PII removal can make arbitrary uploads safe. Validate the schema, reject unknown fields, show a preview and clear errors, and document local storage, retention, deletion, and any provider transmission.
- Add free text or retrieval-augmented customer memory only after source rights, consent, PII controls, retention, prompt-injection handling, and retrieval-quality checks are specified.
- Add lookalike expansion only after it is tested against held-out real behavior and shown to improve the relevant outcome over a simple baseline.

## 6. Simulation and comparison behavior

- Keep the product scope narrow: customer response to a product or offer, in a defined group and time window.
- Store a reproducible seed, input brief, policy, imported summary, source evidence, model/provider selection, and run version with each result.
- Record each customer state transition and its recorded causes so a founder can inspect why a simulated profile changed state.
- Preserve the original baseline. A what-if should change one specified input and name when it takes effect.
- Repeat scenarios with distinct random seeds. Show replicate count and the spread; do not call a small-sample range a confidence interval for the market.
- If the observed difference falls within the baseline's repeat-run spread or the evidence is too thin, say there is no clear simulated difference.
- AI, simple rules, and imported-customer modes must not silently borrow one another's assumptions.

## 7. Founder-facing result and report

Every completed run must give a direct answer before the technical detail.

### Overall decision

Use a short action label such as **HOLD THE PIVOT**, **TEST THIS CHANGE**, **KEEP THE CURRENT BASELINE**, **REWORK THE OFFER**, or **NO CLEAR DECISION**. The exact label must match the evidence and be followed by one sentence explaining what the founder should do next.

### Feature-by-feature decisions

For every feature the founder supplied, say what the scenario supports and assign one clear action:

- **KEEP TESTING** when the feature is supported by the run and still needs real-world confirmation.
- **FIX** when a specific friction is visible and a concrete change can be tried.
- **TRIM** when a smaller version is the recommended test.
- **TEST REMOVAL** when removing it is a hypothesis worth a controlled customer test.
- **DO NOT CUT YET** when the run does not justify removal.
- **UNASSESSED** when the feature was not represented or the data cannot speak to it.

Use **CUT** only when the user supplied a real decision threshold and adequate real-world evidence meets it. Synthetic behavior alone can recommend a test of removal, not prove the feature is worthless.

For each item, show:

1. What worked or failed in the scenario, in plain language.
2. The specific supporting event or observation, source, cohort denominator, and replicate count.
3. What the evidence cannot establish.
4. The next real-customer task, who to test with, what to measure, and the pass/stop threshold.

Future ideas must be labelled **not tested** until the scenario explicitly includes them. Do not claim an untested pivot works because its description sounds appealing.

### Web report and PDF

- Both use the same saved run and agree on the overall direction, feature actions, evidence, sources, assumptions, and next steps.
- Put decision and action items first; keep method, cohort, and evidence details available underneath.
- Show whether each item is synthetic, imported aggregate data, founder-provided, or public-source evidence.
- Include sample size, denominator, observation period, missing data, replicate count, and a plain explanation of uncertainty wherever applicable.
- Print cleanly at common paper sizes. Do not hide caveats, cut off a recommendation, or let charts disagree with the report text.

## 8. Signals and quantitative methods

Trading-terminal design can help a user notice movement. Trading labels do not make customer behavior a financial market, and a polished chart does not validate a model.

- Keep public discussion sentiment, customer-reported outcomes, simulated choices, adoption stages, churn, and search volume as separate series with separate sources.
- A future **Fear & Greed** or “market mood” score needs a published formula, component weights, source coverage, retrieval window, bot/spam handling, missing-data behavior, sensitivity analysis, and comparison with a defined real outcome. Show no composite score when coverage is inadequate.
- Current public-series trend detection uses robust slope and spike/change-point checks. Any linear-regression forecast must name its target and window, show the data points and uncertainty, compare with a simple baseline, and pass a later-period holdout check. Regression is not causal evidence.
- Monte Carlo or ensemble output must identify what varies, how many runs were used, and which quantiles are displayed. A few repeated seeds describe the simulator's own variability; they do not estimate human sampling error or market probability.
- Never use “Fear & Greed,” an adoption gauge, or a regression line to force a GO/NO-GO decision if the underlying evidence is missing or unvalidated.

## 9. Research validation plan

Before any forecast claim:

1. Define one outcome, eligible cohort, product/offer version, exposure, denominator, and time window before looking at the result.
2. Collect consented, pseudonymous actual outcomes with source, date, and known missingness. Keep synthetic labels out of the observed outcome set.
3. Save each model's prediction before the actual outcome is available.
4. Compare the cold-start simulation, customer-data simulation, AI-assisted policy, and a simple baseline on later held-out cohorts. Prevent the same customer or future event from leaking across time splits.
5. Report counts, calibration, Brier score or log loss, subgroup errors, drift, uncertainty, and coverage. State abstention conditions.
6. Use randomized tests or defensible comparison groups for claims about the effect of a feature, price, or message.
7. Retain a more complex model only if it improves future-cohort accuracy or decision quality over a transparent baseline.

The Stanford study cited in the discussion is relevant as a warning and a research lead, not as validation of this product: the updated paper evaluates response replication from rich interviews and surveys, and reports different results for incentivized economic choices. See the exact paper and current comparison in the README's [research section](README.md#evidence-that-informs-the-research).

## 10. Usability, accessibility, and reliability

- Use ordinary words in setup and reports. Explain terms such as “replicate,” “signal,” or “confidence” next to the result.
- Keep all three modes findable. Explain uploaded-data handling before the user selects a file and show validation errors without losing the rest of the form.
- Show honest run progress, completion, cancellation, partial failure, and retry. Never show a report as complete while the engine is still running.
- Keep key actions, chart reading, report navigation, and customer-data preview usable by keyboard and assistive technology.
- Verify setup → run → progress → decision → report/PDF on desktop, tablet, and mobile layouts. Preserve readable controls, tables, and print output.
- Keep routine automated tests offline; mock AI providers and public sources. Never make paid provider calls in the test suite.

## 11. Architecture and implementation constraints

- Preserve the local-first Node.js application and existing React chart components unless a measured requirement justifies a change.
- Treat the PDF's proposed libraries, databases, scraping stack, 1,000–5,000-agent count, and collaborative canvas as options, not mandatory architecture.
- Add external services only when they solve an observed need and have a source, privacy, cost, and failure plan.
- Build in stages from [TODO.md](TODO.md). Keep requirement status and evidence in [docs/requirements-build-tracker.md](docs/requirements-build-tracker.md).

## 12. Definition of done

A feature is done only when its acceptance checks pass in the relevant mode, evidence appears in the web report and PDF, limitations are stated, privacy behavior is verified, and it has been inspected at the screen sizes it supports. Predictive research is not complete until later real outcomes have been evaluated against a declared baseline. Synthetic demos prove the software path works; they do not prove human-behavior accuracy.

## Reference sources

- User-provided local brief: *Customer Simulation Platform — Solution Requirements Document (2).pdf*.
- [Stanford HAI brief cited in the discussion](https://hai.stanford.edu/policy/simulating-human-behavior-with-ai-agents).
- [Stanford-authored paper, latest version](https://arxiv.org/abs/2411.10109).
- [MiroFish source project](https://github.com/666ghj/MiroFish).
- [CrucibleFish customer prediction roadmap](docs/customer-prediction-roadmap.md).

