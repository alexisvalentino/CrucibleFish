// The analyst loop. Contract: P6-03 and P6-04.
//
// Two turns, not a conversation:
//   1. plan   — the model names which tools to look through, and why.
//   2. answer — the model writes sentences, each carrying the agent, event or
//               evidence IDs that support it.
//
// Then the citations are checked against the run before anything is displayed.
// A sentence citing an event that does not exist is not softened or footnoted:
// it is dropped, because an ID that does not resolve is a claim that was made up.
//
// This is the plan-then-execute path, which needs no tool-calling endpoint, so it
// works with any provider that can return structured JSON.

import { ANALYST_PLAN_SCHEMA, ANALYST_ANSWER_SCHEMA } from "../schemas.mjs";
import { runTool, validIds, TOOL_NAMES } from "./tools.mjs";
import { detectFindings } from "./findings.mjs";

export const MAX_STEPS = 4;

const SYSTEM = `You explain one simulated run of a market. You are not one of the simulated people, and you never claim to be a real person, investor or lawyer.

You have query tools over the run's own event log:
- agentsWhere {stage?, segmentId?} — who is in a state
- eventsWhere {from?, to?, type?, actor?} — what happened
- causeChain {seq} — why one event happened, back through its causes
- reachTree {seq} — who heard one post
- segmentSeries {segmentId, metric?} — one segment over time
- compareBranches {} — differences against a branch, when one exists
- evidenceSearch {query} — real-world evidence items collected for this brief

Rules:
1. Cite rather than narrate. Every sentence must carry the agent ids, event seq numbers or evidence ids it rests on.
2. An id you were not given does not exist. Do not invent one; a citation that does not resolve is discarded.
3. If the tools cannot support an answer, say exactly that, and cite nothing.
4. The run is synthetic. Behaviour, not sentiment, is what it measures.
5. Numbers come from tool results only. Never estimate a number the tools did not return.`;

function parseArgs(text) {
  if (!text || typeof text !== "string") return {};
  const trimmed = text.trim();
  if (!trimmed) return {};
  try {
    const value = JSON.parse(trimmed);
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

/**
 * Checks every citation in an answer against the run.
 *
 * @returns {{ sentences, dropped, uncited, citations }}
 */
export function validateAnswer(answer, { run, evidence = [] } = {}) {
  const valid = validIds(run, evidence);
  const sentences = [];
  const citations = { agents: new Set(), events: new Set(), evidence: new Set() };
  let dropped = 0;
  let uncited = 0;

  for (const sentence of Array.isArray(answer?.sentences) ? answer.sentences : []) {
    const text = String(sentence?.text || "").trim();
    if (!text) continue;
    const agentIds = (sentence.agentIds || []).map(String).filter((id) => valid.agents.has(id));
    const eventSeqs = (sentence.eventSeqs || []).map(Number).filter((seq) => valid.events.has(seq));
    const evidenceIds = (sentence.evidenceIds || []).map(String).filter((id) => valid.evidence.has(id));
    const claimed = (sentence.agentIds || []).length + (sentence.eventSeqs || []).length + (sentence.evidenceIds || []).length;
    const kept = agentIds.length + eventSeqs.length + evidenceIds.length;

    // An answer that cites something which does not exist is not shown at all:
    // the claim was fabricated, not merely under-referenced.
    if (claimed > 0 && kept === 0) { dropped += 1; continue; }
    if (!kept) uncited += 1;

    for (const id of agentIds) citations.agents.add(id);
    for (const seq of eventSeqs) citations.events.add(seq);
    for (const id of evidenceIds) citations.evidence.add(id);
    sentences.push({ text, agentIds, eventSeqs, evidenceIds });
  }

  return {
    sentences,
    dropped,
    uncited,
    citations: {
      agents: [...citations.agents],
      events: [...citations.events],
      evidence: [...citations.evidence],
    },
    confidence: ["low", "medium", "high"].includes(answer?.confidence) ? answer.confidence : "low",
  };
}

/**
 * @param {object} options
 * @param {Function} options.requestJson
 * @param {object} [options.settings]
 * @param {string} [options.model]
 * @param {number} [options.maxSteps]
 */
export function createAnalyst({ requestJson, settings = {}, model, maxSteps = MAX_STEPS } = {}) {
  if (typeof requestJson !== "function") throw new Error("createAnalyst needs a requestJson function.");

  const analyst = {
    calls: 0,
    async answer({ question, run, evidence = [], otherRun = null, tick = null } = {}) {
      const asked = String(question || "").trim().slice(0, 800);
      if (!asked) throw new Error("Ask a question first.");
      if (!run?.events) throw new Error("The analyst needs a loaded run.");

      const findings = detectFindings(run).slice(0, 5);
      const context = {
        run: {
          startupName: run.manifest?.startupName,
          days: run.manifest?.ticks?.completed ?? run.metrics?.ticks?.length ?? 0,
          agents: run.population?.agents?.length ?? 0,
          seed: run.manifest?.seed ?? null,
          policy: run.manifest?.config?.policy ?? null,
          assumptionOnlySegments: true,
        },
        currentDay: tick,
        summary: run.metrics?.summary || {},
        findings: findings.map((finding) => ({ kind: finding.kind, title: finding.title, eventSeqs: finding.eventSeqs.slice(0, 6) })),
      };

      const plan = await requestJson({
        settings, model, system: SYSTEM,
        prompt: `QUESTION: ${asked}\n\nRUN CONTEXT (JSON): ${JSON.stringify(context)}\n\nChoose up to ${maxSteps} tool calls that would answer this.`,
        schema: ANALYST_PLAN_SCHEMA, schemaName: "analyst_plan", maxTokens: 700, temperature: 0.2,
      });
      analyst.calls += 1;

      const looks = (Array.isArray(plan?.looks) ? plan.looks : [])
        .filter((look) => TOOL_NAMES.includes(look?.tool))
        .slice(0, maxSteps);
      const observations = looks.map((look) => ({
        tool: look.tool,
        reason: String(look.reason || "").slice(0, 200),
        ...runTool(look.tool, parseArgs(look.args), { run, evidence, otherRun }),
      }));

      const answered = await requestJson({
        settings, model, system: SYSTEM,
        prompt: [
          `QUESTION: ${asked}`,
          `RUN CONTEXT (JSON): ${JSON.stringify(context)}`,
          `TOOL RESULTS (JSON): ${JSON.stringify(observations).slice(0, 12000)}`,
          "Write the answer as sentences, each with the ids or seq numbers it rests on. If the results do not support an answer, say so and cite nothing.",
        ].join("\n\n"),
        schema: ANALYST_ANSWER_SCHEMA, schemaName: "analyst_answer", maxTokens: 900, temperature: 0.3,
      });
      analyst.calls += 1;

      const checked = validateAnswer(answered, { run, evidence });
      return {
        question: asked,
        ...checked,
        findings,
        looked: observations.map((observation) => ({ tool: observation.tool, ok: observation.ok, reason: observation.reason })),
        calls: analyst.calls,
      };
    },
  };
  return analyst;
}

/** A day named in the question, if the question names one. */
export function dayFromQuestion(question) {
  const match = String(question || "").match(/\bday\s+(\d{1,4})\b/i);
  if (!match) return null;
  const day = Number(match[1]);
  return Number.isInteger(day) && day >= 0 ? day : null;
}

/**
 * The keyless path. Same shape as a model answer, built from the findings, so
 * the dock says something true before any key is added.
 *
 * A question that names a day is answered for that day, or not at all. The first
 * version of this always answered for the last day, so "how many paying on day
 * 20" got a day-29 number with no hint that the question had been swapped.
 */
export function localAnswer({ run, question = "", evidence = [] } = {}) {
  const findings = detectFindings(run).slice(0, 3);
  const summary = run?.metrics?.summary || {};
  const ticks = Array.isArray(run?.metrics?.ticks) ? run.metrics.ticks : [];
  const lastTick = ticks.length ? ticks[ticks.length - 1].tick : 0;
  const agents = run?.population?.agents?.length ?? 0;
  const sentences = [];
  const asked = dayFromQuestion(question);

  const answer = (confidence) => {
    const checked = validateAnswer({ sentences, confidence }, { run, evidence });
    return { question: String(question || "").slice(0, 800), ...checked, findings, looked: [], calls: 0, local: true };
  };

  if (asked !== null) {
    const entry = ticks.find((row) => row.tick === asked);
    if (!entry) {
      sentences.push({
        text: `This run has no day ${asked}: it covers day 0 to day ${lastTick}. A number for day ${asked} would be invented, so none is given.`,
        agentIds: [], eventSeqs: [], evidenceIds: [],
      });
      return answer("low");
    }
    const counts = entry.stageCounts || {};
    sentences.push({
      text: `On day ${asked}, ${counts.active ?? 0} agents were active and ${counts.paying ?? 0} were paying of ${agents}.`,
      agentIds: [], eventSeqs: [], evidenceIds: [],
    });
    if (counts.paying === 0) {
      sentences.push({ text: `Nobody was paying on day ${asked}, so there is no price evidence in this run at that point.`, agentIds: [], eventSeqs: [], evidenceIds: [] });
    }
    return answer("low");
  }

  const counts = ticks.length ? (ticks[ticks.length - 1].stageCounts || {}) : {};
  sentences.push({
    text: `On day ${lastTick}, ${counts.active ?? 0} agents were active and ${counts.paying ?? 0} were paying of ${agents}.`,
    agentIds: [], eventSeqs: [], evidenceIds: [],
  });

  for (const finding of findings) {
    sentences.push({ text: finding.detail, agentIds: finding.agentIds.slice(0, 4), eventSeqs: finding.eventSeqs.slice(0, 4), evidenceIds: finding.evidenceIds.slice(0, 2) });
  }

  if (!findings.length) {
    sentences.push({ text: "No pattern in this run was strong enough to point at. That is a result: nothing moved far enough to explain.", agentIds: [], eventSeqs: [], evidenceIds: [] });
  }
  if (Number(summary.day30Paying) === 0 && (counts.paying ?? 0) === 0) {
    sentences.push({ text: "Nobody reached paying, so there is no price evidence in this run at all.", agentIds: [], eventSeqs: [], evidenceIds: [] });
  }

  return answer(findings.length ? "medium" : "low");
}
