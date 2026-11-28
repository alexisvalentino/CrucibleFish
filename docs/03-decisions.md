# 03 · Decisions

Decided 2026-11-28: **all twelve recommendations accepted.** This file is now a record, not a question list. Change an entry only with a dated note.

| ID | Decision | Taken | Status |
|---|---|---|---|
| D1 | Zero-dependency rule | **Keep.** Node 20 built-ins, vanilla JS, canvas/SVG, JSONL. No `npm install`. | Decided |
| D2 | The guide | **Becomes the Analyst.** Docked panel plus `Cmd/Ctrl+K` palette. Cites events. No avatar, bubbles or conversation column. Custom name kept. | Decided |
| D3 | Agent interviews | **Allowed**, answered from that agent's recorded memory, labelled synthetic, never written back into the run. | Decided |
| D4 | Scope | **Product launches to a population.** Not a general forecaster. | Decided |
| D5 | Visual identity | **Layout first, keep the current tokens.** Tune typography and stage encoding while replacing regions; no new visual world. | Decided |
| D6 | Storage | **Run directories with JSONL.** No SQLite; Node 20 stays the floor. | Decided |
| D7 | Web search provider | **Adapter interface with a null implementation.** No provider required; add one when a key exists. | Decided |
| D8 | Default run ceiling | **100 model calls** for Standard. Estimate shown before start; hard ceiling pauses. | Decided |
| D9 | Market sizing and VC shortlist | **Removed from the default view.** Market claims only when evidence-backed; the critique stays. | Decided |
| D10 | Legacy runs | **Converted on read, never rewritten.** `data/sessions/` is untouched. | Decided |
| D11 | Mobile | **Usable, desktop-first.** | Decided |
| D12 | Demo | **Seeded rule-policy simulation** replaces hardcoded demo data. | Decided |

## Consequences to keep in mind

- D1 means the graph layout, force simulation, alluvial diagram and CSV parsing are written by hand. They are small enough, and each is a pure function with unit tests.
- D2 means `/api/chat` becomes `/api/analyst` and `buildGuidePrompt` is replaced. Until Phase 6 the analyst answers from the run summary; from Phase 6 it calls tools.
- D9 means `renderMarket` loses its sizing table and VC list. `MarketSegmentStat` and `VCTargetMatch` survive in the schema for legacy runs only.
- D12 means `app/lib/demo-data.mjs`, `applyDemoPivot` and `demoGuideReply` are deleted in Phase 4 (P4-15).

## Documents updated by this decision

| File | Change | Task |
|---|---|---|
| `PRODUCT.md` | Remove "ChatGPT-style conversation as a reference"; guide becomes the analyst; branching replaces the Round-3-only rule; remove the "only conversational persona" clause | P0-01 |
| `ROADMAP.md` | Point at `docs/`; unpark sequential passes and calibration; restate scope as product launches | P0-01 |
| `DESIGN.md` | Rewrite Layout, Navigation and Conversation sections for the instrument shell | P1-02 |
| `README.md` | Rewritten at release | P8-05 |
