const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function retryDelay(response, now) {
  const value = response?.headers?.get?.("retry-after") ?? response?.headers?.["retry-after"];
  const text = String(value || "").trim();
  if (/^\d+(?:\.\d+)?$/.test(text)) return Math.max(0, Number(text) * 1000);
  const date = Date.parse(text);
  return Number.isFinite(date) ? Math.max(0, date - now) : 5_000;
}

/**
 * Enforces each connector's declared per-minute limit and serializes requests
 * to the same source. Provider calls with paid budgets use budget/gate.mjs.
 */
export function createConnectorRateGate({ now = Date.now, sleep = wait } = {}) {
  const states = new Map();

  function stateFor(id) {
    if (!states.has(id)) states.set(id, { queue: Promise.resolve(), starts: [], blockedUntil: 0 });
    return states.get(id);
  }

  async function run(meta, operation) {
    const id = String(meta?.id || "unknown");
    if (typeof operation !== "function") throw new Error("Connector rate gate needs an operation.");
    const state = stateFor(id);
    const previous = state.queue;
    let release;
    state.queue = new Promise((resolve) => { release = resolve; });
    await previous;
    try {
      const limit = Math.max(1, Math.floor(Number(meta?.rateLimit?.perMinute) || 30));
      while (true) {
        const current = now();
        state.starts = state.starts.filter((startedAt) => current - startedAt < 60_000);
        const rateLimitAt = state.starts.length >= limit ? state.starts[0] + 60_000 : 0;
        const retryAt = Math.max(state.blockedUntil, rateLimitAt);
        if (retryAt <= current) break;
        await sleep(retryAt - current);
      }
      state.starts.push(now());
      const response = await operation();
      if ([429, 503].includes(Number(response?.status))) {
        state.blockedUntil = Math.max(state.blockedUntil, now() + retryDelay(response, now));
      }
      return response;
    } finally {
      release();
    }
  }

  return Object.freeze({ run });
}
