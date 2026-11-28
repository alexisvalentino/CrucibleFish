// Adapt a v1 session (one object from data/sessions/*.json) to the harness shape.
// Shared by the paid runner and the offline baseline so both measure the same thing.

export function activeStage(persona) {
  if (persona?.finalLifecycleStatus === "CHURNED_PERMANENTLY") return "churned";
  if (persona?.finalLifecycleStatus === "PAYING_CHAMPION") return "paying";
  return "active";
}

export function sessionToHarness(session) {
  const telemetry = session?.telemetry || {};
  const personas = Array.isArray(session?.personas) ? session.personas : [];
  return {
    metrics: {
      summary: {
        day1Adoption: telemetry.day1Adoption ?? 0,
        day14Active: telemetry.day14Active ?? 0,
        day30Active: telemetry.day30Active ?? 0,
        day30Paying: telemetry.day30Paying ?? telemetry.pivotedPaying ?? 0,
        statedWillingnessToPayMonthly: telemetry.day30StatedWtpMonthly ?? telemetry.pivotedMonthlyGmv ?? 0,
        cleanliness: telemetry.cleanliness,
      },
    },
    agents: personas.map((persona) => ({
      id: `a${String(persona.id).padStart(3, "0")}`,
      attrs: { name: persona.name },
      state: { stage: activeStage(persona) },
      record: persona,
      memory: [],
    })),
    events: [],
    ontology: session?.ontology,
    input: session?.input,
  };
}
