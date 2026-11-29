---
name: CrucibleFish
description: A simulation studio — a grounded population, a clock, and an event log you can inspect.
colors:
  primary: "#155eef"
  primary-deep: "#0e4fc4"
  canvas: "#f5f8fc"
  paper: "#ffffff"
  ink: "#12233d"
  muted: "#596d85"
  line: "#d9e3ef"
  line-strong: "#b9cbe0"
  blue-soft: "#eaf1ff"
  success: "#19734f"
  caution: "#805500"
  danger: "#b13c46"
  info: "#0f6572"
typography:
  display:
    fontFamily: "Montserrat, Arial, sans-serif"
    fontSize: "25px"
    fontWeight: 700
    lineHeight: 1.28
    letterSpacing: "-0.03em"
  body:
    fontFamily: "Montserrat, Arial, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0em"
  label:
    fontFamily: "Montserrat, Arial, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0em"
rounded:
  control: "6px"
  panel: "10px"
  round: "50%"
spacing:
  tight: "4px"
  control: "8px"
  group: "16px"
  section: "24px"
  wide: "32px"
components:
  transport-button:
    backgroundColor: "transparent"
    textColor: "#41597a"
    rounded: "{rounded.control}"
    width: "30px"
    height: "30px"
  transport-play:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    width: "30px"
    height: "30px"
  lens-active:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.primary}"
    rounded: "5px"
    height: "28px"
  agent-node:
    rounded: "{rounded.round}"
    width: "15px"
    height: "15px"
  chip:
    backgroundColor: "{colors.paper}"
    textColor: "#4a6178"
    rounded: "999px"
    height: "20px"
  branch-badge:
    backgroundColor: "#eaf1ff"
    textColor: "#0e4fc4"
    rounded: "999px"
    height: "20px"
  fork-panel:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "0px"
    padding: "12px 16px"
  flow-range:
    backgroundColor: "#dbe7ff"
    rounded: "0px"
    height: "30px"
  inspector-caveat:
    backgroundColor: "#fffaf0"
    textColor: "#6b4c00"
    rounded: "{rounded.control}"
    padding: "8px 10px"
---

## Overview

CrucibleFish is a simulation studio. The screen shows a population moving through time: a world stage, a transport with a real clock, a stacked timeline, an event feed, an inspector, and a docked analyst. White paper, pale canvas, navy ink and exact rules give it the density of a research instrument.

**The Evidence-First Rule.** Density must come from actual agents, ticks, events or state transitions, never decorative dashboard machinery.

**The One-Definition Rule.** "Active" means the same thing in every region on screen. Where a run cannot honour that, the caveat is shown rather than smoothed over.

## Colors

Action blue marks the active lens, the active rail item, the play button and the timeline cursor — nothing else. Stage colours are a separate, fixed scale: unaware grey, aware pale blue, trial teal, active blue, paying green, lapsed amber, churned grey-blue. Semantic colours mark caveats (amber) and errors (red).

**The Active-Blue Rule.** Saturated blue always means an action or the current state, never ambient decoration.

## Typography

Montserrat, self-hosted under its OFL licence. Functional labels never fall below 9.5px in the studio chrome and 10.5px in content. Numbers are tabular everywhere a count, day or percentage appears, so columns line up.

**The Readable-Density Rule.** Fit content through scrolling, wrapping and pane changes rather than shrinking functional type.

## Layout

The studio grid is `208px · flexible · 340px` across three rows — world, timeline, feed — with the inspector spanning the first two and the analyst in the third column of the last. The run bar is 56px.

- **Wide desktop:** rail, world, inspector all visible; feed and analyst share the bottom band.
- **1180px and below:** the rail contracts to 172px and the secondary run facts drop out of the bar.
- **900px and below:** the rail becomes a 44px horizontal strip, the world takes the full width, and the inspector and analyst become bottom sheets over the world.
- **Scroll ownership:** the world stage owns its scroll; the feed owns its own; the inspector owns its own. Nothing scrolls the page.

## Elevation & Depth

Structure comes from one-pixel rules and tonal surfaces. The stage lenses are flat at rest; the only shadows are the bottom sheets and the active lens pill.

**The Flat-at-Rest Rule.** Borders describe the workspace; elevation is reserved for temporary overlays and the active lens.

## Shapes

Controls use 6px corners. Segment cards and panels use 10px. Agent nodes are circles because they are units in a population, not UI affordances. Chips and status pills are the only fully round shapes.

## Components

### Run bar

Brand, run identity with a fixture/legacy/live badge, transport, clock, and run facts (active, paying, seed, events). The clock reads `Day n / max` and is the anchor for every other region.

### Transport

Restart, previous, play/pause, next, then the clock. Play is the only filled button in the bar. Selected state uses `aria-pressed`. Arrow keys and space work when focus is not in a field.

### World stage and lens switch

Segments, Flow and Network are three views of one population, chosen by a segmented control. A lens that a run cannot support is disabled with a reason, never faked.

- **Segments** — one card per segment, a stage-mix bar, and a dot per agent. Dot colour and glyph both encode stage.
- **Flow** — stacked stage bands across the whole run with a dashed cursor at the current day.
- **Network** — canvas graph, deterministic force layout, click to inspect. Only drawn when the run has edges.

### Timeline

One column per day, stacked by stage, above a scrubber. Days after the cursor are dimmed. Clicking a column or moving the scrubber sets the day for every region at once.

### Inspector

Three states: run summary, agent record, event detail. It replaces the old modal dialog so the world stays visible behind the selection. Caveats appear here as an amber note, at the point of reading.

### Event feed

A log, newest first, capped at the current day. Filters by type. Selecting an event shows it in the inspector. An empty filter says so rather than showing nothing.

### Analyst dock

A named character, a log of questions and answers, and a composer. No avatar, no bubbles, no suggestion chips. Answers are short and cite the run's own numbers; when no model is configured the dock answers locally and says so.

﻿### Fork control and branch badge

A `Fork` button sits with the lens actions, not in the transport: it starts a new run, it does not move the clock. Open, it is one inline row — day, the one change, a size slider, a note, then Fork or Cancel — under the world head, above the stage. The parent stays exactly as it was. A branch names its fork day in the run bar as a soft-blue badge, never as a warning colour: a branch is a legitimate run, not a problem.

### Range strip

When a run has replicates, the Flow lens grows a second, shorter strip under the stacked chart with its own caption — `5 runs · active share, median with p10–p90`. It is drawn there rather than over the stack because the stack already owns one scale.

**The One-Scale Rule.** A band and the chart it annotates share an axis or they do not share an area. Two scales in one rectangle is how a chart starts lying.

## Do's and Don'ts

### Do:
- **Do** keep one definition of "active" and one "current day" across every region.
- **Do** pair every stage colour with a glyph or label.
- **Do** show a caveat where the claim is made, not in a separate dialog.
- **Do** disable a lens a run cannot support and say why.

### Don't:
- **Don't** ship a conversation column, composer-first layout, or a chat history rail.
- **Don't** draw a graph for a run that has no edges.
- **Don't** present a fixture or an illustrative run without its badge.
- **Don't** let a page-level scroll appear; each region owns its own.
- **Don't** draw a replicate band on top of the stacked stage chart; give it its own strip and its own caption.
- **Don't** change the parent when forking. A branch is a new run, and the comparison only holds because the parent did not move.
