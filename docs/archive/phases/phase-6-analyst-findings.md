# Phase 6 · Analyst and findings

| | |
|---|---|
| Status | **Built** (analyst, findings and the findings screen) |
| Size | L |
| Depends on | Phase 4 (event log); Phase 5 for branch comparisons |
| Milestone | **M5 · Explains itself** |
| Progress | 5 built, 1 partial |

## What exists now

- `app/lib/analyst/tools.mjs` — seven pure query tools over a loaded run: who is in a state, what happened, why one event happened, who heard a post, one segment over time, a branch comparison, and evidence search. `runTool` validates a model's arguments and returns an error rather than throwing into the loop.
- `app/lib/analyst/findings.mjs` — four detectors (cascade, tipping point with a named trigger, segment divergence, friction by stated reason). Every finding carries the event sequence numbers behind it and one real-world test that would kill it. A flat log produces nothing.
- `app/lib/analyst/answer.mjs` — the two-turn loop: plan with tools, then answer in sentences that each carry IDs. `validateAnswer` checks every ID against the run and **drops a sentence whose citations do not resolve** rather than footnoting it. `localAnswer` is the keyless path, built from the same findings.
- `POST /api/analyst` — answers from the run's log through the tools. Without a key it answers locally and says so, instead of refusing.

## Goal

Make the system able to say what happened and why, with every statement pointing at agents, events or evidence. Replace summary-fed chat with an analyst that queries the run.

## Tasks

- [x] **P6-01 · Query tools over the run** — `app/lib/analyst/tools.mjs`, seven pure functions over a loaded run, plus `validIds` and `runTool`. Tested on a real engine run: a cause chain ends with the event asked about and cites only real causes; a reach tree contains only genuine exposures to that post; a segment series recomputes to the full segment at every tick; two runs of the same seed compare as identical and different seeds do not.
- [x] **P6-02 · Finding detectors** — `app/lib/analyst/findings.mjs`. Cascades (a post that reached people and moved some into use), tipping points with the signal, intervention or posts that preceded them, segment divergence beyond a threshold, and frictions counted by the agents' own stated reasons. Every finding is filtered on having at least one real event, so a detector that found nothing says nothing. **Tested against an isolated population, where all four return empty.**
- [x] **P6-03 · Analyst loop** — plan-then-execute, which needs no tool-calling endpoint: one call to choose up to four tool calls, one to answer. Step and call limits are structural. Tested with an injected provider: two calls, the answer turn receives the tool results, an invalid plan entry is ignored.
- [~] **P6-04 · Citation contract** — the server-side half is built and tested: every sentence carries agent, event and evidence IDs, unknown IDs are stripped, and a sentence whose citations all fail is dropped. **Not built:** the UI chips that select and highlight a cited agent or event. The client shows the citation summary as a line of text.
- [x] **P6-05 · Findings view** — `app/public/findings.mjs`, card per detector with its event chips, agents, day and test. Findings are also drawn on the timeline as markers and tabulated in the flow lens, from the same list.
- [x] **P6-06 · Report v2** — the report is built from the same view model as the studio: one-paragraph summary, findings as cards with what would settle each, plan triage when the run has one, next steps, then the numbers and an appendix. No model call.
- [ ] **P6-07 · Agent interviews** — not built. Nothing writes back into a run today, so the guarantee holds by construction rather than by test.
- [ ] **P6-08 · Critique from observation** — not built as a view, but the machinery is: `detectFrictions` produces the frictions a critique would be built from, and `nextTestFor` names the test for each finding.
- [ ] **P6-09 · Grounding target** — no threshold is set yet. V6 exists and is measured; it currently reports the engine baseline, which displays no market claims.

## Exit criteria

- The analyst answers "why" questions with cause chains that can be followed **on screen**. **Half met**: the chains exist and are returned with the answer, and the client has no way to select them.
- Findings and report meet the citation contract. **Not met**: there is no findings view or report v2.
- No surface presents a model-written rationale that is not backed by events. **Met** where a surface exists: the analyst drops unresolvable citations, and the keyless path is built from findings.

## Out of scope

Scheduled monitoring and scoring against reality (Phase 7).

## Risks

| Risk | Mitigation |
|---|---|
| The analyst narrates beyond the data | Citation contract and rejection of unknown IDs; uncited sentences are visibly marked. |
| Endpoints without tool calling | The JSON plan-then-execute fallback mirrors the existing structured-output fallback. |
| Interviews read as real customer voices | Persistent synthetic label; answers bounded to the agent's recorded memory. |

## Progress log

- **2026-11-28** — The analyst landed before the views, in the same order as Phase 2. The citation contract is the part that has to be true before anything is displayed, because a view that renders an invented citation is worse than no view: it looks like evidence.
- **2026-11-28 — a fabricated citation is dropped, not flagged.** The first version kept the sentence and marked it uncited, which put a claim on screen with a warning beside it. Now an answer that cites an event that does not exist is not shown: the claim was invented, not merely under-referenced.
- **2026-11-28 — the analyst answers without a key.** It used to return 503 and let the client invent a local reply. Now the server runs the same detectors and the same citation check, so the keyless answer is built from the log by the same rules as the paid one.


## Progress log

- **2026-11-30** · The findings screen exists (`app/public/findings.mjs`). Cards grouped by detector, each with the **event sequence numbers** behind it as chips that open that event in the inspector, the agents involved, a **Show day N** button that moves the world, and the sentence from `nextTestFor` describing what would settle it. A run whose log is flat says **No findings** and explains why that is the honest answer.

- **2026-11-30** · Findings are served by `GET /api/runs/:id/findings`, computed once and stored, with `?recompute=1` to walk the log again. Recomputing the same log returns the same findings, and a test asserts it. The two examples are seeded with their findings so the screen opens on real cards.

- **2026-11-30** · **A finding now names its day.** Every detector sets `tick`, and `detectFindings` derives one from the cited events if a detector could not, so a marker is never placed by guess. The timeline draws a marked day as a cyan hairline with a count; the aria-label and title say how many findings that day has, and the day's table equivalent carries a `Findings` column with their titles. An undated finding is drawn nowhere rather than on day zero.

- **2026-11-30** · **The report includes findings, and is written to be explained.** The front page is one paragraph (what was run, where it ended, what the log supports), then the findings as cards with the sentence that would settle each one, then a *what to do next* section, and only then the numbers. The day-by-day table moved to an appendix. `render` takes the findings from the view and, when the run has a pivot, its triage from `GET /api/runs/:id/triage`.

- **2026-11-30** · The plan triage is a new artefact (`app/lib/analyst/triage.mjs`), not a finding: it answers the founder's own question about the plan they brought. Its **exercised** test is deliberate — the words of an item must appear in the run's own vocabulary (findings, segments, event payloads), which is why "the run gives no reason for this" is a claim it can actually support. A plan item the log never mentions becomes a *narrow* (current plan) or a *remove* (future plan), each saying so in words rather than borrowing authority from the findings that do cite events.

- **2026-11-30** · Still open: agent interviews (P6-07) and a grounding threshold (P6-09), which this work does not touch.

- **2026-11-30** · The setup and report now review each listed feature and possible pivot with a plain verdict, the reason for it, any matching simulation finding, and a real-customer next step. The baseline cannot justify cutting a feature, so items without a clear clue say to test before cutting; possible changes are always marked **NOT TESTED**. PawsMatch and Tallyline demonstrate different current features and pivots. Their supplied strategy PDFs informed the layout, not generic market claims.
