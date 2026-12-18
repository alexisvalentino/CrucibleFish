# Optional Plan tab

The workbench's primary output is deliberately two-part:

1. **Simulation:** what modeled buyers do under stored assumptions.
2. **Idea check:** how coded inputs rank against past launches.

The optional **Plan** tab does not add a third verdict. It turns stored run facts
into a founder-readable interpretation: what the simulation means, the biggest risk
to check, the smallest useful real test, and a precommitted stop/revise condition.

## Why it is optional

Advice is useful for turning a run into action, but it is not the same as evidence.
The Harness may write and explain the plan, while the app stores the numerical run.
The plan must cite stored facts and identify itself as derived advice. It cannot
discover a market fact, invent a sample size, or silently combine the Simulation
and Idea check into a success rating. Human judgment remains required.

The Overview stays concise: it shows only the two primary cards. Full plan details
are in this tab so founders can read them when useful without making the main
results look like a long generic recommendation card.

## Required plan shape

- **What the run says:** rule action and plain-language meaning.
- **Biggest risk:** the strongest stored driver, evidence gap, or assumption.
- **Offer and customer:** promise, job, trigger, buyer and value gap.
- **Acquisition:** first channel hypothesis and message to test.
- **Sales motion:** consumer, small-business, enterprise or developer motion,
  without inventing cycle length or procurement facts.
- **Pricing/business model:** stored model and its value or affordability question.
- **Smallest useful test:** behavior to observe with a defined population and time.
- **Pass/stop condition:** set before collecting observations; do not derive it
  after seeing the outcome.
- **Basis and limits:** fact IDs, analog/evidence scope, unknown inputs, and the
  caveat that fictional customers are not respondents.

When the problem is episodic, such as Metro Manila home services, the plan should
measure booking completion, safe access and job resolution rather than assume daily return
is the right success metric. Use the precommitted experiment tools for supported
counts; those decisions are descriptive thresholds, not statistical power tests.

## Relationship to V4

This follows V4's useful plain-language plan idea—meaning, blockers, a next test,
and go/stop thinking—without copying retired or unverified AI behavior. V5 keeps
the Plan optional and fact-linked, while Simulation, Idea check and real-world
observations remain visibly separate.

## Completion rule

Recommendations must be distinct decision-specific actions rather than repeated
versions of the same generic interview instruction. Exact duplicate action lists
across ready sections are rejected. This is a narrow anti-repetition check, not a
semantic judge: the Harness remains responsible for reading the actual run and
writing concrete, grounded steps. Missing historical references must not be
misrepresented as an unclear product offer. Overview no longer displays the first
quant suggestion as a third result card; authored guidance belongs in Plan.

The Harness now persists the actual authored content through `set_founder_plan`.
All twelve sections are required: interpretation, customer, offer, marketing,
sales, pricing, risks, experiment, execution, decision, followup and limitations.
Each includes summary, concrete steps, valid fact IDs and ready/unavailable status.
An unavailable section needs a reason. Invalid or incomplete replacements are
rejected atomically. Citations are checked for existence, not semantic truth.

The Plan UI renders the saved authored sections. Older runs without this record
explicitly show an incomplete-plan notice and rule-derived starting points.
`run_completion` reports missing deliverables; it cannot prevent a chat process
from exiting. No chart or source should be fabricated to satisfy readiness.

The Harness should fill every section from stored facts or explicitly mark it
unavailable before calling a run complete. This does not mean web browsing happens
automatically. Competitor and market claims require sourced research through the
market workflow; a missing source is labeled “not researched” rather than replaced
with a generic fact. Human judgment remains required.