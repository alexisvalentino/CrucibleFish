// Memory and reflection. Contract: docs/interfaces.md I5.
//
// Memory is what an agent can still remember when the policy asks it to decide.
// Reflection is the cheap, deterministic summary of that memory: after enough
// entries, an agent stops carrying every event and carries a conclusion instead.
// Both are seeded by nothing — they are pure functions of what happened — so a
// replay produces the same memory without a model.

export const MEMORY_LIMIT = 6;
export const REFLECT_EVERY = 3;

/** Themes an agent can conclude, keyed by the action that produced the memory. */
const THEMES = {
  engage: "heard about it",
  trial: "tried it",
  adopt: "kept using it",
  pay: "started paying",
  lapse: "stopped using it",
  churn: "gave up on it",
};

const GOOD = new Set(["engage", "trial", "adopt", "pay"]);
const BAD = new Set(["lapse", "churn"]);

/**
 * Appends one memory entry, dropping the oldest when the list is full. Returns
 * the entry so the caller can cite it.
 */
export function remember(agent, { tick, action = "ignore", text = "", salience = 0.5, sourceSeq = null }) {
  if (!agent) throw new Error("remember needs an agent.");
  agent.memory = Array.isArray(agent.memory) ? agent.memory : [];
  const entry = {
    tick,
    text: String(text || (THEMES[action] ? `${THEMES[action]}.` : "")).slice(0, 240),
    salience: Math.min(1, Math.max(0, Number(salience) || 0.5)),
    action,
    sourceSeq: Number.isInteger(sourceSeq) ? sourceSeq : null,
  };
  agent.memory.push(entry);
  while (agent.memory.length > MEMORY_LIMIT) agent.memory.shift();
  agent.reflection = null; // stale until the next reflect()
  return entry;
}

/**
 * Summarises an agent's memory into one line, or returns null when there is not
 * enough to conclude anything. The summary is derived from the actions, so it
 * cannot disagree with the record.
 */
export function reflect(agent) {
  const memory = Array.isArray(agent?.memory) ? agent.memory : [];
  if (memory.length < REFLECT_EVERY) return null;
  const good = memory.filter((entry) => GOOD.has(entry.action)).length;
  const bad = memory.filter((entry) => BAD.has(entry.action)).length;
  const lastSeq = memory.reduce((latest, entry) => Math.max(latest, entry.sourceSeq || 0), 0) || null;

  let tone;
  if (good > bad * 2) tone = "this is working for me";
  else if (bad > good) tone = "this is not working for me";
  else if (good && bad) tone = "it is worth it some days and not others";
  else tone = "nothing has happened either way";

  const first = memory[0]?.tick ?? 0;
  return {
    tick: memory[memory.length - 1]?.tick ?? 0,
    text: `After ${memory.length} things since day ${first}: ${tone}.`,
    good,
    bad,
    of: memory.length,
    sourceSeq: lastSeq,
  };
}

/** Recomputes an agent's reflection in place and returns it (null when too early). */
export function refreshReflection(agent) {
  const summary = reflect(agent);
  agent.reflection = summary;
  return summary;
}

/** The two most salient memories, which is what a prompt carries. */
export function recentMemory(agent, limit = 2) {
  const memory = Array.isArray(agent?.memory) ? agent.memory : [];
  return [...memory].sort((a, b) => (b.salience - a.salience) || (b.tick - a.tick)).slice(0, limit);
}
