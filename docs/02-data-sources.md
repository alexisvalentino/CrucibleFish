# 02 · Real-world data sources

Catalogue of connectors for the signal layer (Phase 2), with what each is for and whether it was verified.

"Verified" means a live request from this machine on **2026-11-28** returned usable data. Everything else must be confirmed in the Phase 2 spike (`P2-01`) before a connector is built. Terms of use, quotas and availability change; re-check each source when implementing it.

---

## Tier A · No credentials

| Source | Use | Gives | Status |
|---|---|---|---|
| Hacker News search (Algolia) | Tech and founder discussion, launches | Stories and comments with points, dates | **Verified.** Full-text relevance is loose for consumer topics ("pet health app" returned unrelated threads). Needs a relevance filter; strongest for B2B and developer products. |
| Wikimedia Pageviews | Interest over time for a topic | Daily or monthly views per article | **Verified.** 22 months returned for one article. Good trend series. Requires choosing the right articles in the query plan. |
| World Bank indicators | Budget bands and market context by country | GDP per capita and other indicators | **Verified.** Philippines 2023–2025 returned. |
| iTunes Search | Competitor apps by country | Name, price, currency, rating, rating count, description, release and update dates | **Verified** with `country=ph`. Good for incumbents and price anchors. |
| Stack Exchange | Questions people ask in a domain | Questions with tags, views, scores, dates | **Verified.** Keyless quota was 300 requests/day. Coverage depends on a matching site existing. |
| iTunes customer-reviews feed | Complaints and praise in users' words | Review text, rating, date | Not verified. Confirm the endpoint and its limits in the spike. |
| GDELT DOC 2.0 | News volume and tone over time, by country | Timeline series, article lists | Not verified: the request ran but the response type could not be read by the tool used here. Confirm with a direct `fetch` in the spike. |
| RSS / Atom feeds | Publications and blogs the founder names | Titles, summaries, dates | Not verified per feed. Generic parser; founder supplies feed URLs. |
| GitHub search | Developer-tool markets | Repositories, stars, activity | Not verified. Low unauthenticated rate limit expected. |
| Package download stats | Developer-tool adoption trends | Downloads over time | Not verified. |
| Founder-supplied URLs | Specific pages worth reading | Page text | Existing `discover.mjs` path, to be moved behind the new fetch guard. |
| Founder-supplied files | Interviews, survey exports, analytics | `.txt`, `.md`, `.csv`, `.json` | No network. PDF and Office parsing are out of scope without dependencies (see decision D1). |

## Tier B · Needs the user's credentials

| Source | Use | Note |
|---|---|---|
| Reddit | Community discussion, the richest consumer text | **Unauthenticated JSON returned HTTP 403 on 2026-11-28.** Requires the user's own API application. Off by default. |
| Web search API | General discovery: competitors, pricing pages, articles | One adapter interface, one provider chosen in decision D7. Without a key, the query plan still works from Tier A plus founder URLs. |
| Video platform data API | Demand and creator signals | Key required. |
| Launch-platform API | Comparable launches and reception | Token required. |
| Search-interest data | The most direct demand trend | No dependable keyless route confirmed. Treat as optional; verify access options at build time. Wikimedia pageviews and news volume are the default substitutes. |

## Tier C · The founder's own numbers

The highest-value input, because it replaces reference-class guesses with measurements.

| Input | Replaces |
|---|---|
| Analytics export (signups, activation, retention by cohort) | Awareness, trial and retention bands |
| Payments export (conversion, churn) | Paid-conversion band |
| Interview notes, support tickets | Segment pains and voice |
| Waitlist or survey export | Segment shares |

This is the old Evidence Log and Calibration idea returning in a form the engine can use directly.

---

## Connector contract

Every connector exports the same shape so the pipeline, tests and UI treat them identically.

```js
export const meta = {
  id: "wikimedia",
  tier: "A",
  needs: [],                    // credential names, if any
  kinds: ["series_point"],
  terms: "URL of the terms this connector operates under",
  rateLimit: { perMinute: 30 },
  ttlHours: 24,
};

// Never throws past this boundary. Returns items, series and a status.
export async function collect(query, { fetch, now, credentials, signal }) {
  return { items: [], series: [], status: { ok: true, fetched: 0, skipped: 0, note: "" } };
}
```

Rules:

- All network access goes through the injected guarded `fetch`. No connector imports `node:https` directly.
- Tests use recorded fixtures in `app/scripts/fixtures/signals/`. `npm test` makes no network calls.
- A failing connector degrades the signal brief; it never fails the run.
- Each item gets a reliability tier at the connector, not later.

## Reliability tiers

| Tier | Meaning | Examples |
|---|---|---|
| `primary` | The founder's own measured data | Analytics export |
| `platform` | Counted by a platform | Ratings, pageviews, indicators |
| `press` | Reported | News articles |
| `community` | Individual voices | Reviews, forum posts |
| `founder_supplied` | Asserted by the founder, unverified | Pasted notes |
| `model_inferred` | Produced by a model with no source | Must be labelled wherever shown |

The interface shows the tier beside every fact. `model_inferred` is never styled like evidence.

## Known gaps

- Consumer social platforms that matter most in many markets (short video, messaging groups, closed communities) have no open route. The plan does not depend on them. Founder-supplied exports are the path.
- Coverage outside English and outside the US is thinner in every listed source. The query plan must record locale and the signal brief must state coverage, so a thin brief is visible as thin.
- Volume is not sentiment, and sentiment is not purchase. Trend cards describe attention; the simulation, not the card, estimates behaviour.
