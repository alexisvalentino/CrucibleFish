// Sampling a population and its social graph.
//
// Shared by the fixture and by any run started from a brief, so there is one
// sampler to reason about. Everything here is a pure function of the seed.

import { createRng } from "../engine/rng.mjs";

const FIRST = ["Paolo", "Cheska", "Miguel", "Andrea", "Luis", "Beatriz", "Gabriel", "Rafael", "Sofia", "Diego", "Carla", "Nicole", "Marco", "Bianca", "Jasmine", "Adrian", "Katrina", "Enzo", "Patricia", "Joaquin", "Rina", "Tomas", "Alma", "Ben", "Cora", "Dante"];
const LAST = ["Santos", "Cruz", "Ramos", "Garcia", "Lim", "Aquino", "Reyes", "Bautista", "Ocampo", "Villanueva", "Mendoza", "Torres", "Navarro", "Salazar", "Domingo"];
const CITIES = ["BGC, Taguig", "Ortigas, Pasig", "Quezon City", "Makati", "Marikina", "Cebu City", "Mandaluyong", "Alabang, Muntinlupa", "Pasay", "Davao City", "Iloilo City", "Baguio"];
const OCCUPATIONS = ["Product designer", "Call center team lead", "Freelance photographer", "Bank analyst", "Restaurant supervisor", "Software engineer", "Online seller", "Nurse", "Teacher", "Operations manager", "Logistics coordinator", "Architect"];

const clamp01 = (value) => Math.min(1, Math.max(0, value));

/** Allocates the exact segment mix to slots, then shuffles so IDs are not striped. */
function slotsFor(segments, count) {
  const total = segments.reduce((sum, segment) => sum + (Number(segment.samplingShare ?? segment.share) || 0), 0) || 1;
  const slots = [];
  for (const segment of segments) {
    const size = Math.round(((Number(segment.samplingShare ?? segment.share) || 0) / total) * count);
    for (let index = 0; index < size; index += 1) slots.push(segment);
  }
  while (slots.length < count) slots.push(segments[0]);
  return slots.slice(0, count);
}

/**
 * Builds `count` agents with a documented, exact segment mix and unique names.
 * Segment traits drive the agent's traits, so a population is reproducible.
 */
export function buildPopulation({ seed = 1, count = 100, segments, cities = CITIES, sampling = null } = {}) {
  if (!Array.isArray(segments) || !segments.length) throw new Error("buildPopulation needs at least one segment.");
  if (!Array.isArray(cities)) throw new Error("buildPopulation cities must be a list.");
  const rng = createRng(seed, "population/agents");
  const slots = rng.shuffle(slotsFor(segments, count));
  const usedNames = new Set();

  const agents = slots.map((segment, index) => {
    let name = `${rng.pick(FIRST)} ${rng.pick(LAST)}`;
    let guard = 0;
    while (usedNames.has(name.toLowerCase()) && guard < 80) {
      name = `${rng.pick(FIRST)} ${String.fromCharCode(65 + rng.int(26))}. ${rng.pick(LAST)}`;
      guard += 1;
    }
    usedNames.add(name.toLowerCase());
    const jitter = () => rng.gaussian(0, 0.07);
    const base = segment.traits || {};
    const city = cities.length ? rng.pick(cities) : "";
    const location = city ? " in " + city : "";
    return {
      id: `a${String(index + 1).padStart(3, "0")}`,
      segmentId: segment.id,
      attrs: {
        name,
        ageBand: `${25 + rng.int(30)}`,
        city,
        occupation: rng.pick(segment.occupations?.length ? segment.occupations : OCCUPATIONS),
        budgetBand: segment.budgetBand || "mid",
        incumbents: [...(segment.incumbents || [])],
      },
      voice: segment.pains?.length
        ? segment.name + location + ". Cares about " + segment.pains[0] + "."
        : segment.name + location + ".",
      channels: [...(segment.channels || [])],
      traits: {
        activity: clamp01((base.activity ?? 0.5) + jitter()),
        influence: clamp01((base.influence ?? 0.3) + jitter()),
        priceSensitivity: clamp01((base.priceSensitivity ?? 0.5) + jitter()),
        skepticism: clamp01((base.skepticism ?? 0.5) + jitter()),
      },
      state: { stage: "unaware", satisfaction: 0.5, trust: 0.5, habit: 0 },
      memory: [],
    };
  });

  return {
    seed,
    segments: segments.map(({ traits, target, ...rest }) => ({ ...rest, evidenceIds: rest.evidenceIds || [], assumption: rest.assumption ?? true })),
    agents,
    ...(sampling ? { sampling } : {}),
  };
}

/**
 * Homophilous ties: more likely inside a segment, plus a few hubs so influence
 * is not uniform. Communities come from the segments' channels.
 */
export function buildGraph({ seed = 1, agents, channels = null } = {}) {
  if (!Array.isArray(agents) || !agents.length) throw new Error("buildGraph needs agents.");
  const rng = createRng(seed, "population/graph");
  const bySegment = new Map();
  for (const agent of agents) {
    if (!bySegment.has(agent.segmentId)) bySegment.set(agent.segmentId, []);
    bySegment.get(agent.segmentId).push(agent.id);
  }

  const edges = new Set();
  const addEdge = (a, b) => {
    if (a === b) return;
    edges.add(a < b ? `${a}|${b}` : `${b}|${a}`);
  };

  for (const agent of agents) {
    const ties = 3 + rng.int(3);
    for (let index = 0; index < ties; index += 1) {
      const local = rng.next() < 0.72;
      const pool = local ? bySegment.get(agent.segmentId) : agents.map((entry) => entry.id);
      addEdge(agent.id, rng.pick(pool));
    }
  }
  for (const agent of agents.filter((entry) => entry.traits?.influence > 0.55).slice(0, 8)) {
    for (let index = 0; index < 6; index += 1) addEdge(agent.id, rng.pick(agents).id);
  }

  const channelList = channels?.length ? channels : ["community:everyone"];
  const members = new Map(channelList.map((channel) => [channel, []]));
  for (const agent of agents) {
    const joined = channelList.filter((channel) => agent.channels?.includes(channel));
    const list = joined.length ? joined : [channelList[0]];
    for (const channel of list) members.get(channel)?.push(agent.id);
  }

  return {
    edges: [...edges].map((key) => { const [source, target] = key.split("|"); return { source, target, weight: 1 }; }),
    communities: channelList.map((channel) => ({ channel, members: members.get(channel) || [] })),
  };
}

export { FIRST, LAST, CITIES, OCCUPATIONS };
