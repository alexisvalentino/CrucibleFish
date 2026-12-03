export const SIMULATION_PRESETS = Object.freeze({
  quick: Object.freeze({ personaCountPerSegment: 30, evidenceCap: 20, sourceCap: 8, firecrawlResults: 0, seeds: [1, 2] }),
  standard: Object.freeze({ personaCountPerSegment: 40, evidenceCap: 35, sourceCap: 10, firecrawlResults: 5, seeds: [1, 2, 3] }),
  deep: Object.freeze({ personaCountPerSegment: 50, evidenceCap: 40, sourceCap: 10, firecrawlResults: 5, seeds: [11, 22, 33] }),
});

export function resolveSimulationPreset(name = "standard") {
  const key = Object.hasOwn(SIMULATION_PRESETS, name) ? name : "standard";
  return { name: key, ...SIMULATION_PRESETS[key], seeds: [...SIMULATION_PRESETS[key].seeds] };
}
