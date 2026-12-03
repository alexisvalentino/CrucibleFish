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
collector must retain a source publication date at or before that cutoff; it
drops sources with a missing or later date. The cutoff can be earlier than the
launch when sources provide only a month or year. RedMart's public launch date
is recorded only to year precision, so its cutoff is conservatively set to the
end of the preceding year.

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
- The backtest has not run and no predictions have been frozen.
- The v2 collectors previously discarded search-result publication dates at
  connector boundaries. The date-provenance regression is now fixed and covered
  offline, but the collector's historical-source coverage still needs a live
  backtest review.
- The measured M2 provider-cost fixture is still blocked until an OpenAI key is
  available in the process environment. No key is stored here and no `.env`
  file was accessed.
- UI work stays gated until the M2 and M3 exit checks pass.
