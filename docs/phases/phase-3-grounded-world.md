# Phase 3 · Grounded world

| | |
|---|---|
| Status | Not started |
| Size | L |
| Depends on | Phase 2 (signal brief), Phase 0 |
| Unlocks | Phase 4 |
| Progress | 0 / 12 |

## Goal

Replace the fixed five-archetype cast with a population, a social graph and base rates built from evidence. The founder can inspect and correct the world before any simulation runs.

## Tasks

- [ ] **P3-01 · Segment derivation** — M
  - New: `app/lib/world/segments.mjs`. One model call reads the signal brief and proposes 4–8 segments: share, pains, incumbents, channels, budget band. Each field carries evidence IDs or an explicit `assumption` flag.
  - Done when: schema validation rejects a segment whose share has neither.

- [ ] **P3-02 · Segment editor** — M
  - Setup's Population step: adjust shares, rename, add, remove, read the evidence behind each. Edits are recorded as founder assumptions.
  - Done when: shares always sum to 100 and every edit is visible in the run manifest.

- [ ] **P3-03 · Attribute sampling** — M
  - New: `app/lib/world/population.mjs`. Code, not the model, samples age band, location, budget, incumbents and traits from segment distributions with the seed. Unique names guaranteed.
  - Done when: same seed gives an identical `population.json`.

- [ ] **P3-04 · Voice writing** — M
  - Batched model calls write a short persona card for each pre-sampled attribute set. The model may not change attributes.
  - Done when: validation rejects a card whose attributes differ from the input.

- [ ] **P3-05 · Trait model** — S
  - Activity, influence, price sensitivity, skepticism per agent, drawn from segment-level distributions.
  - Done when: distributions are documented and unit-tested for range and seed stability.

- [ ] **P3-06 · State machine** — S
  - New: `app/lib/engine/state.mjs`. Stages and allowed transitions from [../01-target-design.md](../01-target-design.md) §3.3, including `unaware`.
  - Done when: every illegal transition throws in tests; a return from `lapsed` requires a cause.

- [ ] **P3-07 · Social graph** — M
  - New: `app/lib/world/graph.mjs`. Homophily within segments, preferential attachment for hubs, communities mapped to channels found in evidence. Seeded.
  - Done when: degree distribution and clustering fall in documented ranges across 20 seeds.

- [ ] **P3-08 · Base rates** — M
  - New: `app/lib/world/baserates.mjs` and a curated reference-class file. Bands for awareness, trial, retention and paid conversion. **Every number has a source URL and date, or is marked an assumption.** Founder data from P2-07 overrides.
  - Done when: the file fails validation if any band lacks a source or flag.

- [ ] **P3-09 · Launch plan** — S
  - Brief gains channels and initial reach. These choose which agents start `aware`.
  - Done when: reach of zero leaves every agent `unaware`.

- [ ] **P3-10 · World page and Network lens** — M
  - Enable the Network lens for runs with a graph. World page shows segments, graph statistics, base-rate bands with sources. Inspector shows an agent's ties.
  - Done when: a built world is fully inspectable before running.

- [ ] **P3-11 · Persist and pin** — S
  - Write `population.json`, `graph.json`; pin the evidence digest in the manifest.
  - Done when: a world can be rebuilt identically from manifest plus pinned evidence.

- [ ] **P3-12 · Bridge to the existing pipeline** — S
  - Until Phase 4, the three-round pipeline uses derived segments in place of the fixed archetype plan.
  - Done when: the archetype enum is no longer referenced by new runs.

## Exit criteria

- Two unrelated briefs produce clearly different segment sets, graphs and bands.
- Same seed and pinned evidence reproduce the world byte for byte.
- No duplicate names. No segment share without evidence or a flag.
- A fresh scorecard is committed; V1 and V7 compared with baseline.

## Out of scope

Running the world forward (Phase 4).

## Risks

| Risk | Mitigation |
|---|---|
| Segments are still the model's guess, now with citations attached | Citations are checked to exist and to contain the cited theme; the editor shows the evidence; thin evidence yields fewer, flagged segments. |
| No good public base rates for a niche | Bands widen and are labelled assumptions; founder data is requested explicitly. |
| A graph of 100 nodes is too small to show diffusion | Communities and launch reach are tuned in P3-07 tests; Phase 4 hybrid policy allows larger worlds. |
| Personas echo real individuals from reviews | Voice cards use themes and paraphrase, never names or handles; P2-09 scrubs upstream. |

## Progress log

_Add dated notes here as tasks close._
