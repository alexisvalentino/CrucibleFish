// Trimmed to what still has a caller. The single-pass pipeline that used the
// rest was removed in P4-16; legacy runs on disk are converted by
// app/lib/migrate/v1-to-v2.mjs, which needs no schema.

const str = { type: "string" };
const num = { type: "number" };
const obj = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const choices = (...values) => ({ type: "string", enum: values });

// One decision per agent, in one batched call. Strict-mode friendly: `post` is
// flattened to a kind + text pair rather than a nullable object.
const decision = obj({
  id: str,
  action: choices("engage", "trial", "adopt", "pay", "lapse", "churn", "ignore"),
  propensity: num,
  reason: str,
  postKind: choices("none", "praise", "complaint"),
  postText: str,
});

export const DECISION_SCHEMA = obj({
  decisions: { type: "array", items: decision, minItems: 1, maxItems: 60 },
});

// Composed posts: one line per speaker, written from the voice the agent already
// has. A separate call so the crowd gets composed text too, without paying for a
// whole extra decision pass.
const post = obj({
  id: str,
  kind: choices("praise", "complaint"),
  text: str,
});

export const POST_SCHEMA = obj({
  posts: { type: "array", items: post, minItems: 1, maxItems: 40 },
});

// The analyst's first turn: what to look at. It names tools and arguments only,
// so a bad plan costs one small call and changes nothing.
const toolCall = obj({
  tool: choices("agentsWhere", "eventsWhere", "causeChain", "reachTree", "segmentSeries", "compareBranches", "evidenceSearch"),
  reason: str,
  args: str, // JSON object as a string: strict mode dislikes free-form objects
});

export const ANALYST_PLAN_SCHEMA = obj({
  looks: { type: "array", items: toolCall, minItems: 1, maxItems: 4 },
});

// The analyst's last turn: sentences, each with the IDs that support it.
const citedSentence = obj({
  text: str,
  agentIds: { type: "array", items: str },
  eventSeqs: { type: "array", items: { type: "integer" } },
  evidenceIds: { type: "array", items: str },
});

export const ANALYST_ANSWER_SCHEMA = obj({
  sentences: { type: "array", items: citedSentence, minItems: 1, maxItems: 12 },
  confidence: choices("low", "medium", "high"),
});
