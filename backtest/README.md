# Backtest: 34 Southeast Asian consumer app launches

> **Action names.** These results record the action ids the app stores. The app now shows each by a short name: PROTOTYPE is **Build small**, WAIT BEFORE PIVOT is **Keep going**, HOLD is **Fix first**, TRIM is **Narrow it** and TEST FIRST is **Unclear**. The rules behind them are unchanged.

## The case set

34 consumer app launches in Southeast Asia, 17 that later scaled or were acquired
(positive) and 17 that shut down, were wound up or left the market (negative).
The set is purposive and balanced on purpose: cases were picked knowing their
outcomes. It is not a representative sample of startups, so its hit rates say
nothing about how often ideas succeed in general.

| Batch | Cases | Source |
| --- | --- | --- |
| 1 | 10 (5 + 5) | Re-coded from the earlier cruciblefish backtest briefs |
| 2 | 24 (12 + 12) | Researched in Dec 2026: 6 each from commerce, fintech and media, transport and delivery, and consumer services. Marked `addedIn: "batch-2"` with a `domain` |

- `cases.json` holds the prediction inputs: a generic name, launch and cutoff
  dates, the brief, the market inputs, and one sentence per input explaining how
  it was coded. Only pre-launch facts are used.
- `outcomes.json` is the outcome key, with a source for each batch-2 outcome. It
  is read only by the scorer, never when predicting or coding inputs.

Batch 2 notes worth knowing before relying on a single case:

- Every outcome URL was fetched and checked against the summary. Three were
  only partly readable (Kaodim's article body, Hodlnaut's article body, Zipmex
  through a reader proxy). Each was confirmed from the headline and a second
  source. Sorabel's source is a Wayback Machine copy.
- Several launch dates are known only to the year or month (PropertyGuru,
  Halodoc, Airy, Lyka, Rakuten, Gojek, LINE MAN). Their cutoffs are the end of
  the month or year before.
- Gojek and GoViet share a parent company; they are different apps in
  different markets.

## How the inputs were coded

The same rules apply to every case (see `codingRules` in `cases.json`):

- **buyer**: all are `consumer`.
- **pricePerMonth**: the recurring USD fee for the service. Goods, groceries and
  fares bought through an app are not a service fee. 30 of the 34 document no
  service fee, so they are coded 0 (with `priceKnown: false`, or `true` when
  the launch was documented as free). Four have real prices, converted at the
  launch-year average: HOOQ PHP 199 = USD 4.37, Viu MYR 10 = USD 2.42, JOOX
  MYR 14.90 = USD 3.81, TikTok Music USD 2.96.
- **frequency**: how often a typical user does the first useful task: commuting
  and music daily; taxis, food delivery, groceries, payments and video weekly;
  marketplace buying or selling, and investing, monthly; travel, property,
  jobs and doctor visits rarely.
- **trustRisk**: true only when the app holds or moves the user's money, or
  touches children, health, home access or sensitive data.
- **currentSpend**: not set; no brief documents it.

## Scoring

The frozen verdict maps to a direction call:

| Verdict | Call |
|---|---|
| PROTOTYPE | positive |
| TRIM | negative |
| TEST FIRST, WAIT BEFORE PIVOT, HOLD | abstain |

Abstentions are not counted as negative calls. The old scorer did that, which
guarantees a 50% tie with "always negative" on a balanced set whenever the model
abstains on everything. Here they reduce coverage instead. The score reports
coverage (committed / n), accuracy among committed calls, a majority-direction
baseline (50% on this set), and a rank check: mean p50 for positive vs negative
cases and the share of positive/negative pairs where the positive case has the
higher p50 (AUC; ties count 0.5; 0.5 is chance).

## Running

```
npm run backtest
```

(script: `vitest run --config backtest/vitest.config.ts --silent=false`). It
does not run under `npm test`.

The run writes `results/predictions.json`, then opens the outcome key and writes
`results/score.json`, and prints a table. If `predictions.json` already exists it
is not overwritten. Cases in `cases.json` that have no prediction yet are
predicted and appended (with their own `frozenAt`) before the outcome key is
opened; existing predictions are never re-run. Any drift between the frozen file
and the current engine is printed. Set `BACKTEST_REFREEZE=1` to re-freeze
everything deliberately.

To add cases: append to `cases.json` and `outcomes.json` with the same coding
rules, then run `npm run backtest`.

## Result (34 cases)

| | Batch 1 | Batch 2 | All |
| --- | --- | --- | --- |
| Committed calls | 6 of 10 | 12 of 24 | 18 of 34 |
| Correct | 3 | 5 | 8 (44%) |
| AUC | 0.38 | 0.42 | 0.42 |

8 or more right out of 18 happens by chance 76% of the time, so this is
chance-level. The 34 cases produce only 9 distinct predictions.

## Limits

- The baseline rule engine reads only five inputs (buyer, price, frequency,
  trust risk, current spend). 30 of the 34 cases are free consumer apps, so the
  engine sees many of them as the same idea, and nothing in the brief text
  changes the result. Adding more cases of the same kind won't change that;
  the engine would need inputs that differ between these apps.
- 18 committed calls are still few: about 13 of 18 must be right to beat 50%
  at p < 0.05 (one-sided binomial).
- Input coding involves judgement (especially frequency). The rules were fixed
  before scoring and applied uniformly; do not adjust them toward known outcomes.
