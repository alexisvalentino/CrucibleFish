# Backtest: 10 Southeast Asian consumer app launches

## The case set

Ten consumer app launches in Southeast Asia, taken from the earlier cruciblefish
backtest. Five later scaled or were acquired (positive) and five shut down or
were wound up (negative). The set is purposive and balanced on purpose. It is not
a representative sample of startups, so its hit rates say nothing about how often
ideas succeed in general.

- `cases.json` holds the prediction inputs: a generic name, launch and cutoff
  dates, the brief, the market inputs, and one sentence per input explaining how
  it was coded. Only pre-launch facts from the old briefs are used.
- `outcomes.json` is the outcome key. It is read only by the scorer, never when
  predicting or coding inputs.

## How the inputs were coded

The same rules apply to every case (see `codingRules` in `cases.json`):

- **buyer**: all ten are `consumer`.
- **pricePerMonth**: the recurring USD fee for the service. Goods, groceries and
  fares bought through an app are not a service fee. Eight of the ten briefs
  document no service fee (taxi app, classifieds, two grocery services, two
  marketplaces, e-wallet, transit app), so they are coded 0 with
  `priceKnown: false`. The two video services have real prices: HOOQ PHP 199 at
  about PHP 45.5/USD (2015) = USD 4.37, and Viu MYR 10 at about MYR 4.14/USD
  (2016) = USD 2.42.
- **frequency**: how often a typical user does the first useful task: commuting
  daily; taxis, groceries, payments and video weekly; marketplace buying or
  selling monthly.
- **trustRisk**: true only when the app holds the user's money (the e-wallet).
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
is not overwritten; the existing file is scored and any drift from the current
engine is printed. Set `BACKTEST_REFREEZE=1` to re-freeze deliberately.

## Limits

- Ten cases are too few. To beat 50% at p < 0.05 (one-sided binomial), about 9
  of 10 committed calls must be right; 8/10 gives p ≈ 0.055. Plan for 30 or more
  cases before reading anything into accuracy.
- The baseline rule engine reads only five inputs (buyer, price, frequency,
  trust risk, current spend). Most cases here are free consumer apps, so the
  engine sees many of them as the same idea, and nothing in the brief text
  changes the result.
- Input coding involves judgement (especially frequency). The rules were fixed
  before scoring and applied uniformly; do not adjust them toward known outcomes.
