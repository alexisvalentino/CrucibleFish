# Adaptive customer studies

Harness extracts known facts and uses `study_intake` to identify useful missing
questions. It proposes a study plan for the idea. The user reviews the plan and
population before the app computes journeys. The normal `create_run` accepts
`study: { seed, plan }`. `study_prepare` can attach or revise a draft later.
Use `study_review` to inspect profiles and journeys in pages of 20, followed by
`study_approve` and `study_run` after the user approves. The desktop **Customer
behavior** tab supports review, draft editing and approval in one action.

Plans define geography and relative location weights, typed profile fields,
discovery channels, optional profile rules, an interaction surface, a time
window, a directed acyclic journey graph, metrics and denominators. Numeric
fields have explicit bounds and steps. Categories and locations have relative
weights. A profile rule can set a field when another field, location or channel
matches. Journey edges can adjust their relative weights using those same
conditions. Nodes may delay by a number of days. Paths beyond the window stop
without counting the future event. Model repeated events as distinct nodes in
time order. A study permits up to three breakdown fields, with bands for numeric
fields.

Each profile receives one seeded path, including people who ignore the offer.
Metrics count an event among the specified denominator, and report both counts.
The app computes group breakdowns and retains the plan and seed. An approved
study is frozen. Create a linked run to explore different assumptions.
The older rules simulation and historical idea check remain separately visible.
Written customer stories are available as a separate, optional workflow.

## Evidence and limitations

Use `assumptions` when inputs are illustrative. `source_informed` requires
source URLs, access dates, the claim each source supports and its limitations.
`user_supplied` identifies user-provided context. Harness must actually access
sources before citing them. The app does not fetch or verify sources. If web
tools are unavailable, ask for material or label assumptions. Location weights
and edge weights do not become measured probabilities through citation. A study
is a scenario probe and cannot establish market demand or real behavior.

## Ask Jojo run

`npm run seed` updates the existing Ask Jojo run in place. The saved brief,
inputs, rules results, written customers and audit remain intact. The previous
customer behavior revision is archived and linked from the current run. The
update requires an existing Ask Jojo run and can be repeated safely.

The support study uses the saved Philippine target and models repair status,
repair requests, warranty, human handoff, repeat support and potential product
inquiries. The live status was reported by the user. Segment shares, channel
weights, timing and transition rates are assumptions. No measured customer
outcomes were supplied. The study makes no live submissions or customer contacts.

Install the updated skill with `npm run sync:harness` and start a new Harness
chat. Rebuild and reopen the desktop app to load the new code. Slash routing
depends on the Harness installation.
