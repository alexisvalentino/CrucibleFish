# SEA consumer app backtest set

This is a frozen, purposively selected challenge set of ten Southeast Asian
consumer app launches: five later scaled or were acquired as active products,
and five later shut down. It is not a representative sample of startup outcomes.
The balanced split makes a no-information majority baseline 50% by construction.

`cases.json` contains launch metadata and paths to prediction inputs.
`outcomes.json` is the separate outcome key. The simulator receives only the
brief named by each case. Do not add outcome facts or post-launch traction to a
brief. Launch and outcome sources document labels; they are not evidence inputs.

Each `cutoff` is on or before the earliest documented launch date. The run
collector accepts a source publication date at or before that cutoff, or a
Wayback capture of a known URL made by that cutoff. Archive capture dates are
not original publication dates. Missing sources, later publications, and later
captures are dropped. The cutoff can be earlier than the launch when sources
provide only a month or year. RedMart's public launch date is recorded only to
year precision, so its cutoff is conservatively set to the end of the preceding
year.

Run the challenge set only after the live-cost gate is cleared. Pass the saved
run ID of the exact `live-cost-idea.json` fixture; the runner checks for a
completed run, provider-reported tokens and cost, and the US$2 ceiling. It reads
the cases and briefs but never reads `outcomes.json` while generating predictions.
The default Quick preset uses the OpenAI search connector and keeps the run
sequence inside the shared per-run, daily, monthly, and rate limits:

```powershell
npm run backtest:run -- --m2-gate-run=<saved-live-cost-run-id> --batch-id=sea-launches-2026-12
```

The runner executes cases sequentially with their listed paths and cutoffs. It
saves each simulation under its stable run ID and stores resumable progress under
`data/runs/backtests/<batch-id>/`. Re-run the same command to resume a paused
batch; already completed cases are reused, failed attempts get new IDs, and an
uncertain in-flight run blocks automatic retry to avoid duplicate paid work. The
runner writes `predictions.json` only after all ten runs have completed. It
combines each Quick run's two replicate price intervals by taking the median
lower and median upper endpoint; the verdict is the saved rules-table label.
The ten live predictions are separate paid runs: each retains the US$2 hard
cap, and shared daily/monthly and Firecrawl guards can pause the batch. Quick
uses no Firecrawl credits and uses budget-gated OpenAI web search for source
discovery. Resume later with the same `--batch-id` after a cap pause.

After the predictions file is frozen, score it. Keep the model verdict and the
binary outcome mapping visible for every case, including misses. Use “Go test
it” as the positive direction; the other three verdicts are negative. Compare
with a baseline that predicts the conservative negative direction for every
case (50% accuracy on this intentionally balanced set).

After all ten predictions are frozen, put their saved run IDs and fixed verdicts
in a separate JSON file with this shape (price ranges may be `null`):

```json
{
  "schemaVersion": 1,
  "frozenAt": "2026-12-03T12:00:00.000Z",
  "predictions": [
    {
      "caseId": "hooq_ph",
      "runId": "saved-simulation-run-id",
      "verdict": "Go test it",
      "priceRange": { "lower": 100, "upper": 250, "currency": "PHP", "cadence": "month" }
    }
  ]
}
```

Include one record for every case, without editing the verdict after seeing the
outcome key. Then run `npm run backtest:score -- path/to/frozen-predictions.json`.
The scorer rejects missing or duplicate cases and reports directional misses,
the always-negative baseline, and price-proxy coverage. Price ranges only score
when the interval has a numeric range and matching currency and cadence; cases
without a comparable launch-price benchmark remain unscored.

Only HOOQ Philippines and Viu Malaysia have comparable, documented monthly
subscription launch prices in this set. For those two cases, report whether the
simulated monthly price interval contains the launch price, with matching
currency. This is a price-compatibility proxy, not observed willingness to pay
or proof that price caused the later outcome. Report the denominator and leave
other cases unscored; do not treat missing price data as a hit.

## Current status

- The ten-case selection and outcome sources are documented.
- The original batch and the archive-enabled rerun are frozen and scored. The
  latest predictions and score are `results/bt-20261204-wayback-predictions.json`
  and `results/bt-20261204-wayback-score.json`.
- Search-result dates are preserved, while missing or post-cutoff results are
  checked against exact-URL Wayback captures. The rerun found zero eligible
  captures across the ten cases, so every case remained at zero evidence and
  insufficient coverage. The archive date is a capture timestamp, not the
  original publication date. This bounded lookup path is not a full-text archive
  search.
- Runtime provider configuration is read by the existing app configuration
  helper. Automated tests disable file-based configuration and make no network
  or paid calls.
- A historical score is evidence about this selected case set only; it does not
  establish forecast accuracy or actual willingness to pay.
