# Phase 1 · Simulator shell

| | |
|---|---|
| Status | **Done** except browser verification |
| Size | L |
| Depends on | Phase 0 (run store v2, converter) |
| Can run alongside | Phase 2 |
| Milestone | **M1 · Looks like a simulator** |
| Progress | 15 / 16 done · 1 open (P1-16) |
| Tests | 78 passing (was 28 at the start of Phase 0) |

## Goal

Replace the chat-centred layout with an instrument: world view at the centre, timeline beneath it, inspector beside it, language in a dock. Built on v2 runs, so legacy three-tick runs and later thirty-tick runs use the same screen.

## Where it stands

**`/` is the studio.** The chat application is gone: `app.js`, `styles.css`, `views.mjs`, `grid.mjs`, `client.mjs`, `report.js` and the old `index.html` were deleted, and `studio.html` became `index.html`. The public bundle fell from ~200 KB of app code to ~106 KB across ten small files.

A fresh visitor gets:

- A **30-day, 100-agent, 401-edge run** loaded at the last day, with a transport, a clock and a scrubber.
- **Three lenses** on one population: Segments, Flow, Network. Each has a **Table** equivalent with the same numbers.
- An **inspector** for the run, a person or an event, replacing the modal dialog.
- An **event feed** that cannot show a day in the future.
- A **docked analyst** that answers from the run's own numbers when no model key is set.
- A **New run** page (five steps) that starts a live run and streams its progress.
- A **print-ready report** built from the same view model, with no model call.

## Status by task

- [x] **P1-01 · Surface brief** — `.impeccable/surfaces/app-public-studio-html.md`; the thesis moved from "floor directory beside a conversation" to the instrument.
- [x] **P1-02 · Visual system update** — `DESIGN.md` rewritten for the new regions, tokens kept per D5. New: `base.css` (self-contained tokens and primitives, including the font declarations), a stage scale that pairs colour with a glyph, tabular numerals, the One-Definition Rule.
- [x] **P1-03 · Shell layout and routing** — the studio grid: run bar, rail, world, timeline, feed, inspector, analyst dock. Navigation is rail state, not hash routes; deep links are still absent.
- [x] **P1-04 · Client store and v2 adapter** — one state object in `studio.mjs`; `app/lib/viewmodel.mjs` is the single server-side adapter, so a legacy session and a v2 run arrive in the same shape.
- [x] **P1-05 · Segments lens** — segment cards, stage-mix bar, one dot per agent with colour **and** glyph, roving tabindex.
- [x] **P1-06 · Flow lens** — stacked stage bands with a dashed cursor at the current day.
- [x] **P1-07 · Timeline** — a column per day plus a scrubber; future days are dimmed; drives every region at once.
- [x] **P1-08 · Network lens scaffold** — canvas renderer, deterministic force layout, click hit-testing, honest empty state.
- [x] **P1-09 · Inspector** — run summary, agent record, event detail.
- [x] **P1-10 · Event feed** — newest first, capped at the current day, filterable, explicit empty state.
- [x] **P1-11 · Analyst dock** — docked panel and composer, no avatar, bubbles or suggestion chips. 503 without a key, then a local answer that says it is local. **The command palette is built** (added after Phase 4, closing the D2 half this task left open): `app/public/palette.mjs` holds the command list, the filter and the render, all pure and tested; `Cmd/Ctrl+K` opens it, arrows move, Enter runs, Escape closes. A command the run cannot support is shown disabled with its reason rather than hidden — a network lens is not offered on a run with no graph.
- [x] **P1-12 · Setup page** — five steps (idea, evidence, context, provider, run plan), website auto-fill, a visible cost estimate, submit, SSE progress and cancel.
- [x] **P1-13 · Responsive and accessibility pass** — rail becomes a strip, inspector and analyst become bottom sheets; keyboard transport, arrows/space, `aria-pressed`, live readouts, a skip link, and **a table equivalent for every lens**.
- [x] **P1-14 · Running and empty states** — empty world stage, empty feed, empty run list, and a live run strip with progress and cancel. **Note:** the strip counts model calls rather than days, because there is no tick engine yet; Phase 4 replaces it.
- [x] **P1-15 · Remove retired code** — the switch is done. `/` is the studio; the chat shell, its styles, its modules and the old report are deleted. The PDF report was rebuilt on the view model (`report.mjs`, ~9 KB) so the feature was not lost.
- [ ] **P1-16 · Browser verification** — **open.** No browser automation is available in this session. Evidence gathered instead: 78 hermetic tests including a DOM-shim render pass over every lens, panel and the report; an HTTP smoke test of all ten assets and both API families; and a live-server run confirming the retired routes now 404.

## Exit criteria

| Criterion | State |
|---|---|
| With text blurred, not mistakable for a chat product | **Met.** No conversation column, composer or chat history exists anywhere in the app; a test asserts the shell contains no `chat-panel`, `chatInput` or conversation text. |
| Every number on screen is traceable to `metrics` or events | **Met.** Stage histories are derived from events and the inspector reads them. |
| Legacy runs and fixture v2 runs both open | **Met.** One adapter, two sources, tested. |
| Tests cover the store, flow layout, force layout and keyboard navigation | **Met.** Roving focus is asserted: exactly one tabbable dot, focus preserved across re-render, arrows wrap, Home returns to the first agent. |

## Honest gaps

- No human or automated look at the rendered page. Layout regressions are possible in a way tests cannot catch.
- The analyst has no tool calls yet; answer quality depends on Phase 6.
- Deep links to a run or a day do not exist.
- A live run still lands as a three-checkpoint legacy-shaped run until Phase 4.

## Progress log

- **2026-11-28** — Fixture generator, view model and studio routes. Per-tick metrics bug found and fixed (cumulative events, not a per-tick slice).
- **2026-11-28** — Shell, three lenses, timeline, inspector, feed, analyst dock. Three defects fixed before testing.
- **2026-11-28** — Setup page, lens tables, roving focus, report rebuilt on the view model, chat shell deleted, `/` switched to the studio. 77 → 78 tests.
