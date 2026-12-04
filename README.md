# CrucibleFish

CrucibleFish is a local founder experimentation workbench. It helps a founder
turn a product decision and available evidence into a concrete test with real
people, then record what happened. Source-backed public research and synthetic
customer reactions support that work; they are hypotheses, not customer proof
or a reliable forecast.

This is a research aid, not a sales forecast. Synthetic personas are not
interviews, public posts are not a representative sample, and unsupported
claims are not shown as findings.

## Use the app

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:4740/`. The current v2 flow is served at `/`; the earlier
simulation studio remains at `/studio`. The dev command rebuilds the React app
bundle before starting the local server. Runs, evidence, and real-result records
are stored under `data/`.

The app guides the founder through the idea, customer, alternative, price,
features, and decision; collects and reviews evidence; shows a pre-run estimate
and cap; then produces a versioned report with a real-world test plan before
the synthetic customer reactions. Follow-up answers retrieve only the saved
run. A what-if changes one input and creates a sibling version. Real tests are
logged separately and scored against the frozen prediction.

The verdict is selected by a deterministic rules table: **Go test it**, **Fix
this first**, **Change the offer**, or **Not enough signal**. The model must
repeat a complete source excerpt exactly before it can appear as an objection;
unsupported summaries are dropped. Founder-added quotes are checked against
the linked public page before use. A founder may explicitly override an
insufficient evidence gate, but that run remains labeled **Not enough signal**.

The earlier studio at `/studio` also supports a customer-data run. Download its
CSV template (which opens in Excel) or JSON example, then provide 10–10,000 rows.
The browser accepts only status, broad age band, broad region, recent activity,
and optional current-feature use. It sends grouped counts to the app, not the
source rows. Those counts set the starting mix for computer-made customers;
later reactions are still simulated and are not a direct analysis of individual
customer records.

## Defaults and budgets

- Initial target: Southeast Asian consumer apps, starting with the Philippines.
- Provider: OpenAI; model IDs and prices are configured in the app.
- OpenAI hard cap: US$2 per run, US$6 per day, and US$60 per month by default.
- Firecrawl cap: 10 credits per run, 50 per UTC day, and 1,000 per month by default.
- Wider-web Firecrawl search is opt-in before evidence collection; its estimated
  credits and all three caps appear before the request. Cached searches spend no new credits.
- Automated provider tests use mocks and recorded fixtures. `npm test` makes no
  network or paid calls.

API keys are read from process configuration and are never saved in run files.
The CLI does not load `.env` files. See [`ARCHITECTURE.md`](ARCHITECTURE.md) for
the budget gate, model pricing references, and source policies.

## Offline examples and checks

```bash
npm run sim:demo
npm test
npm run check
```

The demo exercises strong, weak, overpriced, and core-feature-removed offers
using synthetic `.example` sources. It makes zero network or paid calls. These
fixtures check that the engine responds to changed inputs; they are not market
findings.

## Backtest status

Ten Southeast Asian app launches were scored in `bt-20261204-v2`, with
predictions frozen before outcome comparison. The simulator returned **Not
enough signal** for all ten cases. Direction accuracy was 5/10 (50%), tied with
the always-negative baseline. The price proxy scored 0/2 eligible cases, so its
coverage is 0%. The strict publication-date cutoff left nine cases with no
evidence and Razer Pay with one item. An archive-enabled rerun also returned
**Not enough signal** for all ten cases: no pre-cutoff Wayback captures were
found for the searched URLs, and the result still ties the baseline. Archive
dates are capture times, not original publication dates. This does not validate
predictive accuracy. See [`TRACKER.md`](TRACKER.md) and
[`docs/backtest/README.md`](docs/backtest/README.md) for the case-level results.

One authorized live M2 run completed at US$0.0005134 (one provider call, 2,858
tokens). It had two evidence items and correctly returned **Not enough signal**
for insufficient coverage. The original ten-run backtest cost US$0.1250505; the
archive-enabled rerun added US$0 in provider cost. These are development
measurements, not a price promise or evidence of market validity.

## Known limits

- The archive-enabled historical backtest still ties a trivial baseline and has
  no eligible evidence. Do not treat it as predictive validation.
- Price ranges and persona reactions are synthetic and uncalibrated against
  actual purchases. The app keeps the stated-to-actual factor unknown until five
  usable real tests exist for that idea.
- A landing-page URL is saved as context; the page is not analyzed automatically.
- Google services (including Google Play), YouTube, Reddit, G2, Capterra, GetApp,
  and Software Advice are excluded from automated scraping/search until
  source-specific permission is verified.

The active milestones, verified checks, and remaining blocker are in
[`TRACKER.md`](TRACKER.md). The technical flow and source rules are in
[`ARCHITECTURE.md`](ARCHITECTURE.md).
