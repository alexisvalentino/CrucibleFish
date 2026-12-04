// Standard synchronous text-token rates in USD per million tokens.
// Edit this table when the provider or job model changes. Checked 2026-12-04.
// Sources: https://developers.openai.com/api/docs/pricing
export const MODEL_PRICE_TABLE = Object.freeze({
  "gpt-6-luna": Object.freeze({ inputUsdPerMillion: 0.10, cachedInputUsdPerMillion: 0.01, outputUsdPerMillion: 0.50 }),
  "gpt-6.2-sol": Object.freeze({ inputUsdPerMillion: 2, cachedInputUsdPerMillion: 0.10, outputUsdPerMillion: 10 }),
});

export const DEFAULT_JOB_MODELS = Object.freeze({
  intake: "gpt-6-luna",
  extraction: "gpt-6-luna",
  clustering: "gpt-6.2-sol",
  personas: "gpt-6-luna",
  swarm: "gpt-6-luna",
  report: "gpt-6.2-sol",
  followup: "gpt-6-luna",
});
