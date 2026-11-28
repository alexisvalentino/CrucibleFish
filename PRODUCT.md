# CrucibleFish product truth

## Product

CrucibleFish is a local market simulator for product launches. It builds a population from real-world evidence, runs that population forward day by day through a social graph, and shows what happened, why, and how sure it is.

The screen is an instrument: a world view, a timeline, an event feed, an inspector, and a language dock. A founder reads the population's state first and interrogates it second. Conversation is a tool for asking questions about the run, not the product's centre.

Every result is a directional hypothesis with a stated range, never a forecast, customer research, or proof of demand.

## Origin

Built from a network of builders who use AI heavily and wanted a deliberate check on that habit. MiroFish inspired the swarm mechanics; this product keeps them local, inspectable, and calibrated against real signals. Human discernment is the decision-maker.

## Primary user and job

A founder or product operator is deciding what to build, remove, automate, or charge for before committing more implementation time. They need a fast, critical, inspectable test of an idea against a population, grounded in evidence they can check, with an honest statement of uncertainty.

## Required workflows

- **Setup** is a page, not a dialog: idea, evidence, population, world, run plan. The system shows what it inferred at each step and lets the founder correct it.
- **Evidence** comes from connectors (public sources, no credentials required) and from founder-supplied files. Every fact carries a source, a retrieval time and a reliability tier. Anything without provenance is labelled an assumption.
- **Population and world** are derived from that evidence: segments with sources, agents sampled from segment distributions, a social graph, and base rates anchored to cited reference classes.
- **Running** is watching: the clock advances, agents change stage, posts and exposures appear, and every event records its causes.
- **Inspecting** works from a thing: an agent, a post, a spike, a trend card. "Why" walks the recorded cause chain rather than inventing a rationalisation.
- **Intervening** forks the world at a chosen day and compares branches. The unchanged baseline is always preserved.
- **Reading results** means ranges across replicates, not single numbers.
- **The analyst** is one persistent named character, docked beside the world. It answers with citations to events, agents and evidence. Individual agents may be interviewed; their answers come from recorded memory, are labelled synthetic, and are never written back into the run.
- **Findings and the report** are built deterministically from recorded results, label every synthetic claim, and cite what supports them.

## Constraints and trust boundaries

- API keys are sent only to the local Node server over same-origin requests. They are never written into run files or returned by configuration APIs. Browser persistence is an explicit user choice; `.env` remains private.
- Outbound fetching goes through one guard: public addresses only, no TLS downgrade, size and time limits, identifiable client.
- Founder-supplied traction is never restated as a measured fact. Model-generated market claims are labelled `model_inferred` and are visually distinct from evidence.
- Synthetic output is labelled at the point of reading, and the limits dialog reports measured validity rather than a promise.
- A baseline always represents the idea as described. An intervention only ever produces a fork, and the baseline stays readable.
- No paid provider calls during automated tests. `npm test` makes no network call at all.

## Platform

web

Responsive web application, desktop-first for dense comparison work and fully usable on mobile. The server binds to localhost by default.

## Stack

Node.js 20+ built-in HTTP, fetch and test modules; vanilla HTML, CSS and JavaScript; canvas and SVG for the world views; JSONL for event logs. No frontend framework, no package installation. Start with `npm start`; test with `npm test`. Default local URL: `http://localhost:4740`.

## Completion evidence

Mocked provider and engine tests, hermetic validity checks, HTTP workflow checks, a production syntax check, and real-browser verification at desktop and mobile sizes. Live provider quality and billing cannot be verified without the user's credentials; demo and mocked paths must not be described as live-provider verification.

The build plan and its phase tracker live in `docs/`.
