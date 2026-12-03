# Phase 2 · Real-world signal layer

| | |
|---|---|
| Status | **Built** (library, screen, and founder-file import) |
| Size | L |
| Depends on | Phase 0 |
| Can run alongside | Phase 1 |
| Milestone | **M2 · Knows the real world** |
| Progress | 11 built, 1 partial |

## What exists now

The whole signal layer is in `app/lib/signals/`, and it runs with **no credentials and no network in tests**:

- `safety.mjs` — the only way out. Public addresses only, resolved once and pinned, no private or loopback range, redirect cap, size cap, timeout, per-host rate limit.
- `store.mjs` — evidence as JSONL, series as JSON, a TTL cache, de-duplication by digest. An item without a tier and a URL is refused.
- `connectors/` — `wikimedia` (pageview series), `itunes-search` (incumbents and prices), `hackernews` (community, with a relevance filter). Each returns items, series and a status, and never throws past its boundary.
- `queryplan.mjs` — terms, phrases, store front and article names from the brief, with no model call, shown for editing before anything is fetched.
- `scrub.mjs` — emails, phone numbers and long digit strings removed, handles replaced by stable pseudonyms, fetched text wrapped as delimited data, injected instructions detected and withheld from prompts.
- `trends.mjs` — Theil–Sen slope, robust spike detection, a two-line change-point test, and a confidence with every label.
- `brief.mjs` — the cited brief, with a size budget, a coverage statement W6 measures, and V6's evidence share.

Two endpoints use it: `POST /api/signals/plan` and `POST /api/signals/collect`.

## Tasks

- [ ] **P2-01 · Source spike** — S
  - Confirm each "not verified" source with a direct request: endpoint, limits, terms, response shape. Record a fixture for each.
  - Done when: 02-data-sources has no unverified row among the connectors chosen for P2-06.
  - **Not done.** It needs a live request to each source, which this session does not make. The three connectors that exist were built against the shapes 02-data-sources records as verified, and their fixtures say they are recorded shapes rather than live captures.

- [x] **P2-02 · Guarded outbound fetch** — M
  - `app/lib/signals/safety.mjs`. A URL is vetted before anything is resolved; a name is resolved once and the socket goes to that exact address while the certificate is still checked against the name; every redirect hop is vetted again; bodies, time and redirects are capped; a host is not hit more often than its budget.
  - Done when: tests cover private ranges, rebinding, oversized bodies and redirect loops. **Eight tests do**, including a redirect that points at a private address and a second DNS answer that differs from the first.
  - `discover.mjs` still has its own fetch path. Moving it here is a small task that needs the same treatment; it is not done.

- [x] **P2-03 · Evidence store** — M
  - `app/lib/signals/store.mjs`. Items in JSONL, series in JSON, a TTL cache, de-duplication by digest. A stored item must have a tier and, unless it is the founder's own, a source URL.
  - Done when: re-collecting the same query within TTL makes no network calls. **Tested**: one production, one cache hit, then a re-production after expiry.

- [x] **P2-04 · Connector contract and fixture harness** — S
  - `connectors/contract.mjs`. `runConnector` turns a throw into a degraded status row, so a failing source is reported in the brief's coverage rather than failing the pass.
  - Done when: a connector that throws is reported as degraded, not as a failed collection. **Tested.**

- [~] **P2-05 · Connectors, batch 1** — M
  - Built: `wikimedia.mjs`, `itunes-search.mjs`, `hackernews.mjs`, each with a recorded fixture and a test.
  - **Not built:** `worldbank.mjs`, `stackexchange.mjs`.
  - Done when: each passes the shared test and returns tiered items. Three of five do.

- [ ] **P2-06 · Connectors, batch 2** — M
  - App reviews, news volume, RSS, founder-supplied URLs. Nothing built: two of these are unverified sources and one needs P2-01 first.

- [x] **P2-07 · File import** — `app/lib/signals/founderfile.mjs` plus `POST /api/intake/file`. Reads `.txt`, `.md`, `.csv`, `.tsv` and `.json` (no network, no PDF or Office, per D1), 512 KB ceiling, and turns the file into `founder_supplied` evidence that the brief may cite. A CSV or JSON column naming `awareness`, `trial`, `retention` or `paid` yields a rate that **replaces a guessed band** through `bandsFor(brief)`, so every engine path — new run, fork, ensemble — is anchored to the measurement without knowing it exists. Prose sets no rate and says why. A row it does not recognise is reported, never mapped onto something else. The run records `referenceClass.measured`, so the report can say which bands were measured and which are assumptions.

- [x] **P2-08 · Query plan** — S
  - `queryplan.mjs` builds terms, phrases, store front and articles from the brief deterministically, and `editQueryPlan` lets a founder correct them. The plan is what collection reads, so collection cannot start without one.
  - Done when: collection never starts without a visible plan. **Tested**: planning makes no request, and `collect` requires a plan.

- [~] **P2-09 · Scrub, wrap, theme** — M
  - Built: email, phone and long-digit removal, stable handle pseudonyms, delimited wrapping with the delimiters neutralised inside the text, and injection detection that withholds a suspicious quote from a prompt.
  - Built: **connectors tag their own items**, so a brief is no longer one `untagged` theme. iTunes results take their store genre (`primaryGenreName`, then the second genre), and Hacker News hits take the plan terms they actually contain — a theme is a match, not a guess. `untagged` survives only as the honest fallback for an item that carries no label at all, and a test pins both halves.
  - **Not built:** theme labelling by batched model call, which would let a theme be inferred rather than matched.
  - Done when: an injection fixture changes no output field except that item's own text. The fixture exists and the quote is withheld, but there is no model call downstream to prove the stronger claim.
  - Done when: an injection fixture changes no output field except that item's own text. The fixture exists and the quote is withheld, but there is no model call downstream to prove the stronger claim.

- [~] **P2-10 · Credentialed sources** — S
  - Built: `connectors/websearch.mjs` — one adapter interface, a **null implementation that is unavailable rather than broken**, and a connector that reports itself as tier B and needs a key. With no key the system behaves identically, which is the requirement that matters, and a test asserts the null path.
  - **Not built:** the community-forum connector (Reddit needs the founder's own application) and the Settings screen that would collect the key.
  - Done when: the app behaves identically with no credentials configured. **Met.**

- [x] **P2-11 · Trend detection** — M
  - `trends.mjs`. Robust slope, a spike label that says "a spike, not a trend", a two-line change-point test, minimum length and coverage checks, and a confidence on every label.
  - Done when: synthetic rising, falling, flat, spiky and step series return the right label and a confidence. **Tested**, and the change-point test was rewritten twice before it stopped calling every steady climb a break.

- [x] **P2-12 · Signal brief** — S
  - `brief.mjs`. Incumbents with prices, themes with counts, trend cards, scrubbed quotes, and a coverage statement that names the sources that failed. Every line carries evidence IDs, model-inferred items are excluded from citation, and the whole thing is checked against a 6,000-character budget.
  - Done when: the brief fits a fixed size budget and every line carries evidence IDs. **Tested.**

- [ ] **P2-13 · Signals view** — M
  - Not built. The data is served; there is no screen for it yet. A run currently says `assumptionOnly` and points at the neutral segments, which is honest but not M2.

- [ ] **P2-14 · Replace model-invented market data** — S
  - Not built. Nothing in the interface displays a market number today, so nothing is mislabelled; the critic that used to invent them is deleted.

- [ ] **P2-15 · Interim grounding of the swarm** — S
  - Not built. There is no swarm any more: personas come from the sampler, so the interim step this task describes no longer has a target. Grounding the *population* from evidence is P3-01.

- [x] **P2-16 · Grounding metric** — S
  - `V6` in `app/scripts/eval/harness.mjs`, built on `evidenceShare`. It reports the share of displayed claims that carry evidence and fails when an unsourced claim is displayed as fact rather than labelled `model_inferred`.

## Exit criteria

- **Partly met.** From a brief alone with no credentials the system produces a cited brief from three sources and states its coverage — verified against fixtures, not against the live sources.
- `npm test` makes no network calls. **Met.**
- Trend cards exist for at least two series types. **Not met**: one series type is wired (pageviews); the store and the card renderer take any series, but only one connector produces one.
- The injection fixture passes. **Met** at the scrub boundary; not proven end to end without a model call.
- A fresh scorecard is committed with V6. **Met.**

## Out of scope

Deriving the population from evidence (Phase 3), injecting signals during a run (P4-09), scheduled refresh (Phase 7).

## Risks

| Risk | Mitigation |
|---|---|
| Thin coverage for non-English or niche markets | The coverage statement is mandatory and prominent; founder files are the fallback. |
| Sources change or block | Each connector is isolated and optional; fixtures document the expected shape and date. |
| Evidence text manipulates prompts | P2-09 plus structured extraction; never free-form "follow the page". |
| Volume read as demand | Trend cards say what they measure; behaviour estimates come only from the simulation. |

## Progress log

- **2026-11-28** — The library landed before any view. That order is deliberate: the parts that decide what a run may believe should be testable without a screen, and they are, in 22 tests across `safety`, `trends` and `signals`.
- **2026-11-28 — the change-point test was wrong twice.** The first version compared the two halves' medians, which labels every steady climb a break. The second compared detrended halves with a t-test, which was sensitive enough to fire on a noisy flat series. The working version fits a line to each side and measures whether they *meet at the seam*, which is the question a founder is asking.
- **2026-11-28 — the store refuses an item without a source.** It would have been easier to store first and label later; the schema rejects that, so an unsourced claim cannot become evidence by being persisted.


## Progress log

- **2026-11-30** · The screen exists. `app/public/signals.mjs` renders the pipeline in its own order: the **plan** before anything is fetched, a row per **source** with what it returned or why it was unavailable, the brief's **coverage statements** verbatim, **trend cards** with a sparkline and a confidence, **themes and incumbents** with their tiers, the **evidence list** with a tier badge per row, and the **brief's own text**.

- **2026-11-30** · A **demonstration tape** (`app/lib/signals/demo.mjs`) lets the screen be read without a network: the real plan, the real connectors, the real scrubbing, the real trend detection and the real brief run against recorded responses. Two rules keep it honest and both are enforced in code: every item carries `demo: true` and points at **example.com**, a reserved domain; and the brief's own coverage line says it is a demonstration, so the caveat travels with the text and not only with the screen. A demonstration is **never written to the evidence store** — a test asserts the file does not appear.

- **2026-11-30** · Two defects found by building the screen, both in the library:
  - `incumbentsFrom` fell back to the item's headline, so a Hacker News discussion thread appeared in the brief's incumbent list. Only an item that names a competitor is now an incumbent.
  - No connector ever set `themes`, so every theme in every brief was `untagged` — a feature that could not fire. iTunes results are now themed by their store genre, and a Hacker News hit by the plan terms it actually contains.
