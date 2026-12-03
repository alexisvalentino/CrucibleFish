# CrucibleFish architecture

## Product contract

CrucibleFish v2 collects public evidence about a specific offer, builds evidence-backed
segments and synthetic personas, records how those personas react, and produces a
versioned report. The report is a research aid, not a sales forecast. Public posts and
reviews are qualitative evidence, not a representative survey.

The required flow is intake conversation → evidence review → one recorded simulation
→ fixed report → follow-up answers from the saved run. A changed input creates a new
version; real results are stored separately and may create a recalibrated version.

## Decisions for this build

| Decision | Default |
|---|---|
| Initial market | Southeast Asian consumer mobile apps; Philippines is the first evidence locale |
| LLM provider | OpenAI |
| High-volume jobs | GPT-6 Luna for intake, extraction, personas, swarm reactions, and follow-up |
| Stronger jobs | GPT-6.2 Sol for clustering and report wording |
| UI stack | React, already in the repository |
| Per-run OpenAI cap | US$2 |
| Aggregate OpenAI guardrails | US$6/day and US$60/month, configurable |
| Firecrawl | 10 credits/run and 30 credits/month, configurable |

The OpenAI prices above are standard synchronous token rates checked on 2026-12-03:
GPT-6 Luna is US$0.10 input / US$0.50 output per million tokens; GPT-6.2 Sol is
US$2 input / US$10 output. OpenAI web search adds US$10 per 1,000 calls plus model
tokens. Firecrawl search costs 2 credits per 10 results, then 1 credit per page when
full Markdown is scraped. Firecrawl lists 1,000 free credits per month; the app's
30-credit limit is a product guardrail, not a provider-plan limit. Recheck provider
prices before release because they can change.

- [OpenAI API pricing](https://developers.openai.com/api/docs/pricing)
- [GPT-6 Luna model](https://developers.openai.com/api/docs/models/gpt-6-luna)
- [GPT-6.2 Sol model](https://developers.openai.com/api/docs/models/gpt-6.2-sol)
- [Firecrawl pricing](https://www.firecrawl.dev/pricing)

## Existing reusable system

The current application is a local Node.js ESM server with a React chart bundle and
vanilla modules for the surrounding interface. `app/server.mjs` serves the UI and API.
`app/lib/runstore.mjs` stores versioned run directories with manifests, briefs, events,
metrics, and snapshots. The existing run store is the persistence base for v2 lineage.

Keep and extend these modules rather than replacing them:

- `app/lib/signals/connectors/` for public source integrations.
- `app/lib/signals/` guarded fetch, evidence storage, query planning, scrubbing,
  injection safety, source relevance, trends, and research summaries.
- `app/lib/openai.mjs` for the OpenAI-compatible client and streaming behavior.
- `app/public/customer-data.mjs` for the grouped-count import contract; raw customer
  rows stay out of stored runs.
- `app/public/report.mjs` and report styles for the PDF and report layout.

## v2 data flow

1. Intake answers form an immutable run input. Unknown answers remain unknown.
2. A query plan expands the idea into competitors, alternatives, pain phrases, review
   searches, and price pages. Search-trend evidence is not yet integrated into v2.
3. All fetched text passes through the guarded fetch, scrub, and safety checks. Each
   evidence item stores provenance and a source quote.
4. Extraction emits fields that reference evidence IDs and exact quote spans. Fields
   without a valid quote are discarded. Coverage determines whether the run can proceed.
5. Evidence clusters form 3–6 segments. Personas retain the evidence IDs behind them.
   Persona batches use three controlled prompt lenses and temperatures across segments
   to vary framing without adding model calls.
6. Personas answer fixed reaction instruments. The simulator compares prices with
   cited alternatives and applies disclosed switching-cost and setup-effort heuristics.
   Stated purchase probabilities remain uncalibrated; no stated-to-actual multiplier is used.
7. Aggregation produces segment metrics and objections. A deterministic rules table
   maps those metrics to one of four verdicts. The current CLI uses deterministic
   wording; any future model-written wording must not change the verdict or its
   rule-based reason.
8. The saved JSON contains the input, evidence, personas, reactions, aggregates,
   verdict, cost, model IDs, seeds, and schema version. Follow-up chat reads only this
   saved record. What-if and recalibrated results are sibling versions.

## Spend and reliability boundary

Before any paid request, the shared budget gate checks run, daily, monthly, token,
credit, rate, and concurrency limits. Retries consume the same budget. It settles the
reservation from actual provider usage and stores cost totals without credentials.
Budget exhaustion fails the run visibly; it cannot produce a fallback verdict.

`npm test` uses mocks and recorded fixtures only. One explicitly recorded live run may
be added outside the test command, with its cost noted. Source connectors must observe
their declared rate limits and date cutoffs. Every displayed objection must resolve to
at least one real source quote.

Historical runs require source publication dates. Firecrawl and OpenAI search results
preserve a provider-supplied date when available, and Hacker News uses its post creation
date. Results without a publication date are excluded when a cutoff is active; current
App Store catalog fields are not treated as historical snapshots. A connector's
retrieval time must never stand in for the publication date.

OpenAI search summaries are discovery hints, not source quotes. The optional search
connector fetches each linked page through the existing guarded fetch and passes the
scrubbed page text into evidence extraction. The search-generated summary never enters
the evidence quote path.

The budget ledger uses a local file lock so concurrent processes on this machine
cannot reserve the same remaining allowance. It is not an account-wide ledger across
multiple machines. The simulator's active paid paths are OpenAI and Firecrawl. Optional
OpenAI web search is explicitly enabled with `SIM_WEB_SEARCH_PROVIDER=openai` when
Firecrawl is unavailable for the selected preset; its fixed search fee and reserved
model tokens are included in the pre-run estimate and its reported usage settles
through the same budget gate.

## Simulator formulas and limits

- Coverage is `enough` at 8 or more evidence items, 3 or more independent hosts,
  4 or more extracted fields, and 12 or more exact quotes. `thin` begins at 3 items,
  2 hosts, 2 fields, and 4 quotes. Otherwise the run blocks with `insufficient`.
- Segment shares are shares of extracted pain references in this evidence sample;
  they are not estimates of market prevalence. Unsupported budget values remain
  unknown. An observed alternative price is only recorded from a cited quote with a
  parseable currency and period.
- Feature priority uses balanced best-worst MaxDiff tasks. Each response must select
  one most-valued and one least-valued feature from the supplied set; scores are
  normalized by exposure count.
- Persona reactions are synthetic. Their 0–100 purchase-probability response uses
  a Juster-style question format, but the output is not a conversion forecast. Human
  intention-behavior validity varies by product and question design; those studies do
  not validate synthetic LLM personas or provide their conversion factor. No universal
  stated-to-actual multiplier is applied. Calibrate only from this idea's observed
  customer outcomes; the launch backtest scores verdict and price-range direction.
  See [Juster's purchase-probability experiment](https://www.nber.org/books-and-chapters/consumer-buying-intentions-and-purchase-probability-experiment-survey-design)
  and [Morwitz et al. (2007)](https://doi.org/10.1016/j.ijforecast.2007.05.015).
- The current status-quo and setup penalties subtract 4 and 3 percentage points,
  respectively, per reported 1–5 scale level. These are transparent, uncalibrated
  heuristics informed by [status-quo bias research](https://doi.org/10.1007/BF00055564)
  and [switching-cost research](https://doi.org/10.1177/0092070302250897); the
  studies do not establish those numeric coefficients.
- The four Van Westendorp thresholds form an indicative stated range. It is neither
  observed purchase behavior nor validated pricing guidance. Each saved replicate
  includes an all-respondent interval alongside segment intervals; the historical
  backtest freezes median lower and upper endpoints across its two Quick replicates.

The one authorized live run has not yet been recorded: `OPENAI_API_KEY` is not set
in the current process environment. The CLI intentionally does not load `.env` files.
The mock-only strong, weak, and overpriced sensitivity cases pass, but they do not
substitute for a live provider cost fixture or a Southeast Asian launch backtest.

## Implementation gates

Use [`TRACKER.md`](TRACKER.md) as the source of truth for tasks and exit checks.
Milestones 2 (core sensitivity) and 3 (backtest) must pass before building the new
chat-first UI. Existing connectors, fetch safety, scrubbing, customer-data rules, run
storage, and report/PDF layout remain reusable foundations.
