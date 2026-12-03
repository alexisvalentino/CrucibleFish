# CrucibleFish

CrucibleFish is being rebuilt as a research workbench for founders who need to
decide what to test next. The intended v2 flow starts with an adaptive intake
conversation, gathers public evidence for review, simulates reactions to one
specific offer, and saves a report that can be compared with later versions.

The report is a research aid, not a sales forecast. Synthetic personas are not
interviews, reviews do not represent the whole market, and unsupported claims
must not appear as findings.

## Product flow

1. Describe the idea, audience, current alternative, price, features, and decision.
2. Review sourced evidence and correct or remove anything that does not fit.
3. Run the simulation once and save its inputs, evidence, reactions, cost, and verdict.
4. Ask follow-up questions against that saved run; answers do not regenerate it.
5. Change one input to create a new version, or log real results to create a
   separately labeled recalibrated version.

The four rule-based verdicts are **Go test it**, **Fix this first**,
**Change the offer**, and **Not enough signal**. The rules table determines the
verdict; the current simulator also writes its reason deterministically.

## Build status

Work is happening on the `v2` branch. The existing local app is still the earlier
prototype while the new evidence-first core is built. Milestone 2 (core sensitivity)
and milestone 3 (backtest) are exit gates before new intake or report UI work starts.
The implementation status and next tasks are in [`TRACKER.md`](TRACKER.md).

## Run the current prototype

Requirements: Node.js 20 or newer.

```bash
npm install
npm run dev
```

Open the local URL printed by the command. Stop with Ctrl+C. The current app uses
the existing dashboard; it does not yet provide the v2 chat-first flow.

## Run the v2 simulator

The first v2 milestone is a CLI with no new UI. Prepare an idea JSON file with a
pitch, target customer and geography, proposed price, current workaround, and at
least one concrete feature. Set `OPENAI_API_KEY` in the process environment, then
run:

```bash
npm run sim -- path/to/idea.json --preset=standard
```

Choose `quick`, `standard`, or `deep`; `--cutoff=YYYY-MM-DD` limits evidence to
items published by that date, and `--seed=1` selects the replicate seed offset.
The CLI reads process environment variables directly and never loads `.env` files.
It applies the per-run and aggregate spend limits before provider calls and saves
each result as a new version under `data/runs/`. `quick` does not use Firecrawl;
`standard` and `deep` may use it when `FIRECRAWL_API_KEY` is configured.
When Firecrawl is unavailable, optional OpenAI web search can be enabled by setting
`SIM_WEB_SEARCH_PROVIDER=openai` in the process environment; its fixed search fee and
token usage count toward both the pre-run estimate and the run cap.

The simulation output is synthetic research evidence, not a customer survey or sales
forecast. A Juster-style purchase-probability response and Van Westendorp range are
still uncalibrated against local launches or real outcomes. Switching and setup
penalties are disclosed heuristics. Read [`ARCHITECTURE.md`](ARCHITECTURE.md) for
the formulas and current limitations; see [`TRACKER.md`](TRACKER.md) for the exit
gates before any new UI work.

To inspect the deterministic sensitivity examples without credentials, run
`npm run sim:demo`. It uses synthetic `.example` sources, makes no network or paid
calls, and writes its temporary records outside the project; these examples are for
checking engine behavior only, not market conclusions.

## Historical backtest

The ten-case launch set, its separate outcome key, date cutoffs, and scoring limits
are documented in [`docs/backtest/README.md`](docs/backtest/README.md). No historical
predictions have been run or frozen yet. `npm run backtest:run` provides a resumable,
budget-gated batch after the measured live-cost fixture passes. A price-compatibility
check is possible for two subscription launches; it is not a measure of observed
willingness to pay.

## Trust and data boundaries

- Public-source text is untrusted input. Keep guarded fetching, scrubbing, and
  prompt-injection handling in every evidence path.
- Every objection shown in a report must link to an exact source quote. Drop claims
  that cannot be traced to a source.
- Backtest evidence needs a source publication date on or before its cutoff. Drop
  undated evidence; a retrieval time is not a publication date.
- Customer uploads remain grouped summaries. Do not store or replay raw customer rows.
- API keys stay in runtime configuration and never enter saved run files.
- `npm test` must use mocks and recorded fixtures only; it makes no live paid calls.

## Defaults for v2

The initial market is Southeast Asian consumer mobile apps, with the Philippines as
the first evidence locale. OpenAI is the selected provider; GPT-6 Luna is assigned to
high-volume jobs and GPT-6.2 Sol to clustering and report wording. The planned cap is
US$2 per run, with configurable US$6/day and US$60/month guards. Firecrawl is capped
at 10 credits per run and 30 credits per month. The v2 simulator enforces these
budgets before paid requests.

See [`ARCHITECTURE.md`](ARCHITECTURE.md) for the system design and provider price
references. See [`TRACKER.md`](TRACKER.md) for the milestone checklist and exit checks.
