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
| Firecrawl | 10 credits/run, 10 credits/UTC day, and 30 credits/month, configurable |

The OpenAI prices above are standard synchronous token rates checked on 2026-12-04:
GPT-6 Luna is US$0.10 input / US$0.50 output per million tokens; GPT-6.2 Sol is
US$2 input / US$10 output. OpenAI web search adds US$10 per 1,000 calls plus model
tokens. Firecrawl search costs 2 credits per 10 results, then 1 credit per page when
full Markdown is scraped. Firecrawl lists 1,000 free credits per month; the app's
30-credit limit is a product guardrail, not a provider-plan limit. Recheck provider
prices before release because they can change.

The v2 intake offers Firecrawl only as an explicit checkbox before source collection.
It shows the maximum 5-result query estimate (7 credits), the run/day/month caps, and
uses the same budget-run ID through evidence search and simulation. Search results are
cached by query and location; a cache hit does not spend credits.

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

### Public source policy and rate limits (reviewed 2026-12-04)

The public connectors are limited by both their source-specific rate gate and guarded
fetch. Apple Search is capped at 20 requests/minute; Hacker News and Wikimedia are
app-capped at 30/minute; Firecrawl is capped at 10/minute and also uses the per-run,
per-day, and monthly credit gate; optional OpenAI web search is app-capped at 10/minute and uses the OpenAI
budget gate. The OpenAI provider's actual RPM/TPM limits vary by project and model, so
the app's cap does not replace provider limits. A provider rejection is shown as a
failed or degraded source.

Automated discovery excludes Google Play, Reddit, G2, Capterra, GetApp, and Software
Advice domains. Search requests send an exclusion list and the app filters returned
URLs before retaining or fetching them. This is a conservative policy while the
sources' automated access requirements have not been verified for this product. A
founder may still add a public URL and quote manually; it is labeled founder-supplied
and unverified.

Rate limits and access rules should be rechecked before release:

- [Apple iTunes Search API](https://performance-partners.apple.com/search-api)
  documents an approximate 20 calls/minute limit.
- [Hacker News Algolia API](https://hn.algolia.com/api) documents its search API
  request allowance; the app's 30/minute cap is substantially lower.
- [Wikimedia API rate limits](https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits)
  require a meaningful contact-bearing User-Agent and observing server backoff.
- [Firecrawl rate limits](https://docs.firecrawl.dev/rate-limits) vary by plan;
  the app also applies its own 10/minute, 10/day, 10/run, and 30/month credit caps.
- [OpenAI API rate limits](https://developers.openai.com/api/docs/guides/rate-limits)
  are assigned by organization/project/model.
- Automated crawling is disabled for [Google services](https://policies.google.com/terms),
  [Reddit](https://redditinc.com/policies/user-agreement), and
  [G2/Capterra](https://legal.g2.com/terms-of-use) until access is verified.

The guarded fetch User-Agent identifies the actual repository URL as its contact
reference. Search snippets are discovery hints only: the app fetches and scrubs a
permitted page before using its text as evidence.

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

One authorized live M2 fixture completed on 2026-12-04 at US$0.0005134: one provider
call, 2,858 tokens, and two evidence items. Coverage was insufficient, so the fixed
rules table returned **Not enough signal**. The ten-case backtest also completed and
is recorded in `docs/backtest/results/`; see `TRACKER.md` for its baseline comparison
and historical-source coverage limitation. The offline strong, weak, overpriced, and
core-feature-removal cases remain sensitivity checks, not market findings.

## Implementation gates

Use [`TRACKER.md`](TRACKER.md) as the source of truth for tasks and exit checks.
Milestones 2 (core sensitivity and measured cost) and 3 (backtest) passed their
documented gates before the new intake and report UI was built. Historical evidence
coverage remains a follow-up blocker for predictive validation. Existing connectors,
fetch safety, scrubbing, customer-data rules, run storage, and report/PDF layout remain
reusable foundations.
