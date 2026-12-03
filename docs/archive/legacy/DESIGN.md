---
name: CrucibleFish
description: A simulation desk — a grounded population, a clock, and a tape of counts you can inspect.
colors:
  canvas: "#070a0f"
  paper: "#0b1017"
  paper-2: "#0f151e"
  ink: "#dbe4ef"
  muted: "#8b9cb1"
  faint: "#74879d"
  line: "#1a2330"
  line-strong: "#2a3646"
  accent: "#ffb02e"
  accent-dim: "#c9861a"
  accent-soft: "#241a08"
  cyan: "#4ed6e3"
  green: "#3ad29b"
  red: "#ff6b6b"
  amber: "#c9a227"
typography:
  display:
    fontFamily: "Montserrat, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "0.06em"
  body:
    fontFamily: "Montserrat, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  label:
    fontFamily: "Montserrat, Arial, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.12em"
  figure:
    fontFamily: "ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.02em"
rounded:
  control: "2px"
  panel: "2px"
  round: "50%"
spacing:
  tight: "4px"
  control: "7px"
  group: "12px"
  section: "16px"
components:
  tape-item:
    height: "30px"
    textColor: "#dbe4ef"
    borderColor: "#1a2330"
  transport-play:
    backgroundColor: "{colors.accent}"
    textColor: "#120c02"
    rounded: "{rounded.control}"
    width: "40px"
    height: "40px"
  branch-badge:
    backgroundColor: "{colors.accent-soft}"
    textColor: "{colors.accent}"
    rounded: "{rounded.control}"
    height: "20px"
  agent-node:
    rounded: "{rounded.round}"
    width: "20px"
    height: "20px"
  chip:
    backgroundColor: "transparent"
    textColor: "#8b9cb1"
    rounded: "{rounded.control}"
    height: "34px"
  tier-badge:
    backgroundColor: "transparent"
    textColor: "#8b9cb1"
    rounded: "{rounded.control}"
    height: "16px"
  finding-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 12px"
  inspector-caveat:
    backgroundColor: "#171207"
    textColor: "#e8c88a"
    rounded: "{rounded.control}"
    padding: "7px 9px"
---

## Overview

CrucibleFish is a simulation desk. The screen shows a population moving through time: a world stage, a transport with a real clock, a strip of live counts, a stacked timeline, an event log, an inspector, a docked analyst, and the controls to fork or replicate the run.

The ground is ink, not paper. A trading desk reads all day in low light and the studio is the same kind of instrument: one dark ground, hairline rules, monospace figures, and colour used sparingly enough that it means something. The print report stays a light document, because a report is read on paper and the studio is read on a screen.

**The Evidence-First Rule.** Density must come from actual agents, ticks, events or state transitions, never decorative dashboard machinery. The tape carries counts and nothing else.

**The One-Definition Rule.** "Active" means the same thing in every region on screen. Where a run cannot honour that, the caveat is shown rather than smoothed over.

**The One-Scale Rule.** A band, a range or a comparison gets its own strip and its own caption. Two scales in one rectangle is how a chart starts lying.

## Colors

Amber is the only saturated colour in the chrome, and it means one of two things: the current state, or an action you can take. It is not decoration, not a hover tint, and not a series colour.

The stage scale is separate and fixed, tuned for a dark ground: unaware slate, aware blue, trial cyan, active amber, paying green, lapsed ochre, churned grey-blue. Every stage colour is paired with a glyph, because colour alone fails both in low light and for a third of readers.

Semantics are conventional and never borrowed for anything else: green a rise, red a fall, amber a caveat, cyan an identity (a comparison line, an event type, a replicate count).

**The Active-Amber Rule.** Saturated amber always means an action or the current state, never ambient decoration.

## Typography

Two families with two jobs. Montserrat carries words: names, labels, sentences. The monospace stack carries figures: counts, days, percentages, ids, deltas. Nothing that is a number is set in the sans, and nothing that is a sentence is set in the mono.

Micro-labels are 10–11px in chrome and 11–12px in dense evidence rows. Main copy is 12–13px, with figures large enough to scan at arm's length. The headline metric in the inspector is 19px mono. Figures are tabular everywhere, so a column of counts lines up and can be read down.

**The Tabular Rule.** Numbers use tabular figures and a monospace face, so alignment is a property of the type and not of a spacer.

**The Readable-Density Rule.** Fit content through scrolling, wrapping and pane changes rather than shrinking functional type. Functional labels stay at least 10px and explanatory copy at least 11px; primary labels, controls and body copy use 12px or more.

## Layout

The shell is a responsive simulation workspace, with a 50px run bar and 30px figure tape above it. Wide screens keep the customer world, timeline, event feed, inspector and analyst visible together. The rail and inspector use bounded widths so the chart receives the space between them.

- **Wide desktop:** the section rail, customer world, inspector, day chart, activity feed and analyst share the workspace. The world header may wrap into two calm rows when its controls would otherwise collide.
- **1060px and below:** the section rail becomes a full-width navigation row and saved runs use a labelled chooser. A second row switches between Customers, Timeline, Details, Activity and Ask so every region has room.
- **780px and below:** navigation and the saved-run chooser stack, while the selected task fills the remaining height. At 380px and below, the run name moves into the saved-run chooser to preserve playback controls.
- **Orientation and safe areas:** the workspace responds to iPad portrait and landscape, short landscape screens, and mobile safe areas; the document itself does not gain sideways scroll.
- **Scroll ownership:** desktop world, feed and inspector own their scroll. In compact workspaces, the chosen pane owns its scroll while the run bar, section navigation and pane switch remain visible.

## Elevation & Depth

There is no elevation. Structure comes from one-pixel rules, a slightly raised panel tone, and a two-pixel amber edge on the selected row. The only shadow in the product belongs to the command palette and the toast, which are temporary overlays.

**The Flat-at-Rest Rule.** Borders and tone describe the workspace; elevation is reserved for temporary overlays.

## Shapes

Controls, panels, chips and badges use 2px corners. Agent nodes are circles because they are units in a population, not UI affordances. Nothing is a pill; a rounded pill reads as a marketing tag and this is an instrument.

## Components

### Run bar and tape

The bar carries brand, run identity with its fixture/legacy/branch badge, the transport and the clock. The tape under it carries the day's counts — day, active with its day-on-day delta, paying, trial, lapsed, churned, posts, exposures, calls, seed — separated by hairlines, every figure monospace.

The tape does not animate, scroll itself, or invent a figure. If a number is not known it says so.

### Transport

Restart, previous, play/pause, next, then the clock. Play is the only filled amber control in the bar. Selected state uses `aria-pressed`. Arrow keys and space work when focus is not in a field.

### World stage and lens switch

Segments, Flow and Network are three views of one population. A lens a run cannot support is disabled with a reason, never faked.

- **Segments** — one card per segment, a stage-mix bar, and a dot per agent. Dot colour and glyph both encode stage.
- **Flow** — a responsive React SVG chart shows stacked stage bands across the run with a dashed amber cursor at the current day. The timeline is also a React chart with a keyboard-operable day scrubber. Repeat runs and branch comparisons stay in separate strips, each with its own declared scale and a plain-language note. The bundle is built locally; the charts do not depend on a remote CDN.
- **Network** — canvas graph, deterministic force layout, click to inspect. Only drawn when the run has edges.

### Timeline

One column per day, stacked by stage, above a scrubber. Days after the cursor are dimmed. Clicking a column or moving the scrubber sets the day for every region at once.

**Findings are marked on the day they happened**: a two-pixel cyan line at the top of the column with the count of that day's findings, and the finding's own title on hover. Cyan, because a finding is an identity and never an action; the Active-Amber Rule keeps amber for the cursor and for things you can press. A finding that cannot name a day is drawn nowhere rather than on day zero, and the day's table equivalent carries the same titles in a `Findings` column.

### Inspector

Three states: run summary, agent record, event detail. It carries the caveats at the point of reading, the branch's lineage and range, and — when Compare is on — the metric deltas and then the agents whose final stage differs, each with both runs' stages named.

### Event feed

A log, newest first, capped at the current day, in mono with the event type in cyan. Filters by type. Selecting an event shows it in the inspector. An empty filter says so rather than showing nothing.

### Signals view

The rail's second place. Its order is the pipeline's order and may not be rearranged: the plan before anything is fetched, then what each source did, then the coverage statement, then the trends, then the evidence, then the brief. A reader who stops after the coverage line has still learned the most important thing on the screen.

- **The plan** is shown and edited before a fetch, because a wrong term is cheap to fix there and expensive to discover in a brief.
- **Sources** report per connector: what it returned, or that it was unavailable and why. A failed source degrades the brief; it never fails the screen.
- **Coverage** is the brief's own sentences, verbatim, not a summary of them.
- **Every evidence row carries its tier.** `model_inferred` is dashed and red, and `founder_supplied` is visually distinct from anything observed.
- **A demonstration is marked twice**: a dark banner above, and the brief's own coverage line below, so the caveat survives being copied out of the screen.

### Findings view

Cards, not a narrative. Each card is one detector's output: the kind, the title with its numbers, the detail, the event sequence numbers as selectable chips, the agents, the day, and what would settle it.

**The No-Story Rule.** A detector that cannot point at sequence numbers says nothing. An empty log shows an empty state that says why, never a plausible explanation.

### Plan triage

Above the finding cards, and only for a run that was given a current and a future plan. Four lists, in the order a founder reads them: **what clicked**, **what to keep**, **what to narrow**, **what to remove**. Each line states the item in the founder's own words, then why in one sentence, then what it rests on — the events it cites, or the fact that this run never mentions the item at all. A bucket with nothing in it says so in a sentence rather than showing an empty frame. The block closes with its own caveat: a triage is a reading of one run's log, not a test of the market.

The report follows the same order and adds nothing to it. One paragraph first — what was run, where it ended, what the log supports — then the findings as cards with the sentence that would settle each, then the triage, then what to test next, and only then the numbers. The day-by-day table is an appendix, because a reader who wanted the explanation had to walk past thirty rows to find it.

### Rail

Customers, Public info, Patterns and Report are direct places in one instrument. Switching keeps the run bar and figure tape. On compact screens, Customers contains a task switcher so the timeline, details, activity and analyst remain easy to reach. Selecting an event sequence from a pattern opens it in the customer workspace without losing the run.

### Fork panel

A `Fork` button sits with the lens actions, not in the transport: it starts a new run, it does not move the clock. Open, it is one inline row — day, the one change, a size slider, a note, then Fork or Cancel — under the world head. The parent stays exactly as it was. A branch names its fork day in the run bar, and the badge is a button back to the parent.

### Analyst dock

A named character, a log of questions and answers, and a composer. No avatar, no bubbles, no suggestion chips. Answers are short and cite the run's own numbers; when no model is configured the dock answers locally and says so.

## Do's and Don'ts

### Do:
- **Do** keep one definition of "active" and one "current day" across every region.
- **Do** pair every stage colour with a glyph or label.
- **Do** show a caveat where the claim is made, not in a separate dialog.
- **Do** disable a lens a run cannot support and say why.
- **Do** set every figure in the monospace face with tabular figures.
- **Do** give a band or a comparison its own strip and its own caption.

### Don't:
- **Don't** ship a conversation column, composer-first layout, or a chat history rail.
- **Don't** draw a graph for a run that has no edges.
- **Don't** present a fixture or an illustrative run without its badge.
- **Don't** let a page-level scroll appear; each region owns its own.
- **Don't** draw a replicate band or a baseline on top of the stacked stage chart.
- **Don't** change the parent when forking. A branch is a new run, and the comparison only holds because the parent did not move.
- **Don't** animate the tape, or any figure that is a measurement rather than an event.
- **Don't** show a claim from the signal layer without its tier beside it, or a demonstration without saying so in the text.
