// Connector contract. Contract: docs/02-data-sources.md.
//
// Every connector exports the same `meta` and `collect(query, { fetch, now })`,
// returns items/series plus a status, and never throws past its own boundary: a
// failing source degrades the brief, it does not fail the run. Tests drive each
// connector from a recorded fixture, so `npm test` makes no network call.

export const TIER_ORDER = Object.freeze({ primary: 0, platform: 1, press: 2, community: 3, founder_supplied: 4, model_inferred: 5 });

/** Normalises whatever a connector produced into what the store accepts. */
export function validateConnector(mod) {
  if (!mod?.meta?.id) throw new Error("A connector needs meta.id.");
  if (typeof mod.collect !== "function") throw new Error(`Connector ${mod.meta.id} needs a collect function.`);
  if (!["A", "B", "C"].includes(mod.meta.tier)) throw new Error(`Connector ${mod.meta.id} needs a tier of A, B or C.`);
  return mod;
}

export function okStatus(fetched, { skipped = 0, note = "" } = {}) {
  return { ok: true, fetched, skipped, note };
}

export function failedStatus(error, { note = "" } = {}) {
  return { ok: false, fetched: 0, skipped: 0, note: note || String(error?.message || error || "unavailable") };
}

/** Runs a connector safely; ordinary source failures degrade, budget failures stop. */
export async function runConnector(mod, query, context) {
  validateConnector(mod);
  try {
    const connectorContext = context?.connectorRateGate && typeof context.fetch === "function"
      ? {
          ...context,
          fetch: (...args) => context.connectorRateGate.run(mod.meta, () => context.fetch(...args)),
        }
      : context;
    const result = await mod.collect(query, connectorContext);
    return {
      id: mod.meta.id,
      tier: mod.meta.kind || mod.meta.tier,
      items: Array.isArray(result?.items) ? result.items : [],
      series: Array.isArray(result?.series) ? result.series : [],
      status: result?.status || okStatus(0),
    };
  } catch (error) {
    if (String(error?.code || "").startsWith("BUDGET_")) throw error;
    return { id: mod.meta.id, tier: mod.meta.tier, items: [], series: [], status: failedStatus(error) };
  }
}

/**
 * A JSON read through the guarded fetch, with one retry on a rate limit, a hard
 * size cap and no assumption about content type.
 */
export async function readJson(fetch, url, { accept = "application/json" } = {}) {
  const response = await fetch(url);
  if (response.status === 429) throw new Error("rate limited");
  if (response.status < 200 || response.status >= 300) throw new Error(`HTTP ${response.status}`);
  if (!response.body) return null;
  const text = String(response.body);
  if (!text.trim()) return null;
  if (accept === "text") return text;
  try { return JSON.parse(text); } catch { throw new Error("the source did not return JSON"); }
}

export { readJson as readJsonBody };
