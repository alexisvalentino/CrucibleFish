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

Run a case only after the live-cost gate is cleared, using its listed cutoff:

```powershell
npm run sim -- app/scripts/fixtures/backtest/grab-mytaksi.json --preset=quick --cutoff=2012-05-31
```

Use the remaining paths and cutoffs in `cases.json`. Freeze all ten saved
simulation outputs before opening `outcomes.json` for scoring. Keep the model
verdict and the binary outcome mapping visible for every case, including
misses. Use “Go test it” as the positive direction; the other three verdicts
are negative. Compare with a baseline that predicts the conservative negative
direction for every case (50% accuracy on this intentionally balanced set).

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
