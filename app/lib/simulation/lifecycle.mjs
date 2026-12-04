import { randomUUID } from "node:crypto";
import { decideVerdict } from "./verdict.mjs";

const MAX_FACTOR = 1.5;
const MIN_FACTOR = 0.25;
const DEFAULT_MINIMUM = 5;
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const text = (value, max = 500) => String(value ?? "").trim().slice(0, max);
const validDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""))
  && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`))
  && new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;

function planItems(value) {
  return String(value || "").split(/\r?\n|;|•/).map((item) => item.trim()).filter(Boolean);
}

/** Copy-on-write, single-input change for a versioned what-if run. */
export function applyWhatIf(brief = {}, change = {}) {
  const kind = String(change.kind || "");
  const value = text(change.value, kind === "feature" ? 200 : 800);
  if (!value) throw new Error(`Enter a value for the ${kind || "what-if"} change.`);
  const next = structuredClone(brief);
  let label = "";
  if (kind === "price") {
    next.proposedPricing = text(value, 200);
    label = `price ${next.proposedPricing}`;
  } else if (kind === "audience") {
    next.targetCustomer = text(value, 400);
    label = `audience: ${next.targetCustomer}`;
  } else if (kind === "positioning") {
    next.oneLinePitch = text(value, 800);
    label = `positioning: ${next.oneLinePitch}`;
  } else if (kind === "feature") {
    const action = String(change.action || "add");
    const items = planItems(next.currentPlan);
    const target = text(change.target, 200);
    if (action === "add") {
      if (items.some((item) => item.toLowerCase() === value.toLowerCase())) throw new Error("That feature is already in the offer.");
      items.push(value);
      label = `feature added: ${value}`;
    } else if (action === "remove") {
      const index = items.findIndex((item) => item.toLowerCase() === (target || value).toLowerCase());
      if (index < 0) throw new Error("Choose a feature that exists in the saved offer.");
      label = `feature removed: ${items[index]}`;
      items.splice(index, 1);
    } else if (action === "replace") {
      const index = items.findIndex((item) => item.toLowerCase() === target.toLowerCase());
      if (!target || index < 0) throw new Error("Choose a feature that exists in the saved offer.");
      label = `feature changed: ${items[index]} → ${value}`;
      items[index] = value;
    } else throw new Error("Choose add, remove, or replace for a feature change.");
    next.currentPlan = items.join("\n");
  } else throw new Error("Change exactly one supported input: price, audience, feature, or positioning.");

  const changed = Object.keys({ ...brief, ...next }).filter((key) => JSON.stringify(brief[key]) !== JSON.stringify(next[key]));
  const expected = kind === "price" ? "proposedPricing"
    : kind === "audience" ? "targetCustomer"
      : kind === "positioning" ? "oneLinePitch" : "currentPlan";
  if (changed.length !== 1 || changed[0] !== expected) throw new Error("A what-if version may change only one input.");
  return { brief: next, label, changedField: expected };
}

/** Summarize a paired comparison and ignore movement below replicate noise. */
export function compareWhatIf(original = {}, changed = {}) {
  const before = original.aggregates?.[0] || {};
  const after = changed.aggregates?.[0] || {};
  const intentDelta = Number(after.behaviorAdjustedTryIntent || 0) - Number(before.behaviorAdjustedTryIntent || 0);
  const threshold = Number(original.verdict?.metrics?.stabilityThreshold) || 0.08;
  const priceBefore = before.priceRange;
  const priceAfter = after.priceRange;
  const rangeDelta = priceBefore && priceAfter
    ? Math.max(Math.abs(priceAfter.lower - priceBefore.lower), Math.abs(priceAfter.upper - priceBefore.upper))
      / Math.max(1, Math.abs(priceBefore.upper - priceBefore.lower))
    : null;
  const sameVerdict = original.verdict?.label === changed.verdict?.label;
  const noRealChange = sameVerdict && Math.abs(intentDelta) < threshold && (rangeDelta === null || rangeDelta < threshold);
  return {
    originalRunId: original.id,
    changedRunId: changed.id,
    originalVerdict: original.verdict?.label || "Not enough signal",
    changedVerdict: changed.verdict?.label || "Not enough signal",
    intentDelta,
    priceRangeDelta: rangeDelta,
    noRealChange,
    note: noRealChange ? "No real change: differences are smaller than this run's stability noise." : "This comparison is based on synthetic persona reactions; validate changes with people.",
  };
}

/** Accept aggregate experiment outcomes only; extra fields (including identities) are discarded. */
export function validateRealResult(input = {}) {
  const testType = String(input.testType || "");
  if (!["landing-page", "fake-door", "interview", "beta", "other"].includes(testType)) throw new Error("Choose a supported real-world test type.");
  const sampleSize = Number(input.sampleSize);
  if (!Number.isInteger(sampleSize) || sampleSize < 1 || sampleSize > 1_000_000) throw new Error("Sample size must be a whole number from 1 to 1,000,000.");
  const startDate = String(input.startDate || "");
  const endDate = String(input.endDate || "");
  if (!validDate(startDate) || !validDate(endDate) || startDate > endDate) throw new Error("Enter valid dates in order.");
  const source = text(input.source, 400);
  if (source.length < 5 || /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\+?\d[\s().-]?){9,}/i.test(source)) throw new Error("Give a source label or link without anyone's contact details.");
  const count = (key) => {
    if (input[key] === undefined || input[key] === null || input[key] === "") return null;
    const value = Number(input[key]);
    if (!Number.isInteger(value) || value < 0 || value > sampleSize) throw new Error(`${key} must be a whole number between 0 and the sample size.`);
    return value;
  };
  const exposed = count("exposed");
  const signups = count("signups");
  const payments = count("payments");
  const interviews = count("interviews");
  const positiveInterviews = count("positiveInterviews");
  if (signups !== null && exposed === null) throw new Error("Add the number of people exposed before recording sign-ups.");
  if (signups !== null && exposed !== null && signups > exposed) throw new Error("Sign-ups cannot exceed the number of people exposed.");
  if (payments !== null && (signups === null || payments > signups)) throw new Error("Payments need sign-up counts and cannot exceed sign-ups.");
  if (positiveInterviews !== null && interviews === null) throw new Error("Add the number of interviews before recording positive interviews.");
  if (positiveInterviews !== null && interviews !== null && positiveInterviews > interviews) throw new Error("Positive interviews cannot exceed the interview count.");
  if (exposed === null && interviews === null) throw new Error("Enter exposure counts or interview counts to score the result.");
  const actualPrice = input.actualPrice === undefined || input.actualPrice === null || input.actualPrice === "" ? null : Number(input.actualPrice);
  if (actualPrice !== null && (!Number.isFinite(actualPrice) || actualPrice <= 0)) throw new Error("Actual price must be greater than zero.");
  const currency = text(input.currency, 5).toUpperCase();
  if (actualPrice !== null && !/^(PHP|USD|SGD|MYR|IDR|THB|VND)$/.test(currency)) throw new Error("Choose the currency for the actual price.");
  return {
    testType, sampleSize, startDate, endDate, source,
    exposed, signups, payments, interviews, positiveInterviews,
    actualPrice, currency,
  };
}

/** Score one real test against the saved, pre-test prediction. */
export function scoreRealResult(simulation = {}, result = {}) {
  const aggregate = simulation.aggregates?.[0] || {};
  const predictedIntent = Number(aggregate.behaviorAdjustedTryIntent) || 0;
  const denominator = result.exposed || result.interviews || 0;
  const numerator = result.signups ?? result.positiveInterviews ?? result.payments ?? 0;
  const observedRate = denominator ? numerator / denominator : null;
  const predictedDirection = predictedIntent >= 0.4 ? "positive" : "cautious";
  const actualDirection = observedRate === null ? null : observedRate >= 0.2 ? "positive" : "cautious";
  const range = aggregate.priceRange;
  const priceRangeHit = result.actualPrice === null || result.actualPrice === undefined || !range
    || String(range.currency || "").toUpperCase() !== String(result.currency || "").toUpperCase()
    ? null
    : result.actualPrice >= range.lower && result.actualPrice <= range.upper;
  return {
    predictedIntent,
    observedRate,
    absoluteError: observedRate === null ? null : Math.abs(predictedIntent - observedRate),
    predictedDirection,
    actualDirection,
    directionHit: actualDirection === null ? null : predictedDirection === actualDirection,
    priceRangeHit,
    scoringNote: "Direction uses a 40% simulated-intent threshold and a 20% observed conversion threshold. These are app scoring rules, not validated market benchmarks.",
  };
}

/** Five usable human tests are required before deriving an idea-specific factor. */
export function calibrationFromResults(results = [], minimum = DEFAULT_MINIMUM) {
  const usable = results.filter((row) => Number.isFinite(row?.score?.observedRate)
    && Number.isFinite(row?.score?.predictedIntent) && row.score.predictedIntent > 0);
  if (usable.length < minimum) return { status: "insufficient-data", factor: null, points: usable.length, minimum };
  const ratios = usable.map((row) => clamp(row.score.observedRate / row.score.predictedIntent, MIN_FACTOR, MAX_FACTOR)).sort((a, b) => a - b);
  const mid = Math.floor(ratios.length / 2);
  const factor = ratios.length % 2 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;
  return { status: "calibrated-for-this-idea", factor: Number(factor.toFixed(4)), points: usable.length, minimum };
}

/** Draft customer tests from founder inputs without inventing a pass threshold. */
export function buildRealWorldTestPlan(brief = {}) {
  const customer = text(brief.targetCustomer, 200) || "your target customer";
  const task = text(brief.firstUsefulTask, 200) || text(brief.oneLinePitch, 240) || "solve this problem";
  const price = text(brief.proposedPricing, 100);
  const features = planItems(brief.currentPlan);
  return {
    landingPageHeadline: text(brief.oneLinePitch, 240) || "A clearer way to solve this problem",
    landingPageCopy: `For ${customer}: ${text(brief.oneLinePitch, 600) || "Describe the offer in one sentence."}`,
    priceTest: price ? `Show ${price} beside the core task. Record visits, sign-ups, and paid commitments separately.` : "Price is unknown. Choose a price before running a price test.",
    interviewScript: [
      `Tell me about the last time you needed to ${task}.`,
      `How do you handle that today${brief.currentWorkaround ? ` (you mentioned ${text(brief.currentWorkaround, 160)})` : ""}?`,
      "What was hardest about the last attempt?",
      price ? `After seeing ${price}, what would you do next and why?` : "What would you expect to pay, and what would make that feel too expensive?",
      ...(features.length ? [`Which matters most for the task: ${features.slice(0, 5).join(", ")}?`] : []),
    ],
    passRule: text(brief.realWorldTestRule, 500) || "Unknown. Set a measurable pass threshold before collecting results.",
    prototypeDisclosure: "Label mockups and waitlists as prototypes. Do not collect payment unless the offer is real and terms are clear.",
  };
}

/** Create a new immutable run version; the original prediction is never edited. */
export function updatedWithRealData(simulation = {}, results = [], { id = `sim-${randomUUID().slice(0, 12)}`, createdAt = new Date().toISOString() } = {}) {
  if (simulation.status !== "complete") throw new Error("Only a completed prediction can receive a real-data version.");
  const calibration = calibrationFromResults(results);
  const factor = calibration.factor;
  const aggregates = (simulation.aggregates || []).map((aggregate) => factor === null ? structuredClone(aggregate) : {
    ...structuredClone(aggregate),
    behaviorAdjustedTryIntent: clamp((Number(aggregate.behaviorAdjustedTryIntent) || 0) * factor),
    segments: (aggregate.segments || []).map((segment) => ({
      ...segment,
      behaviorAdjustedTryIntent: clamp((Number(segment.behaviorAdjustedTryIntent) || 0) * factor),
    })),
  });
  const verdict = aggregates.length ? decideVerdict({ aggregate: aggregates[0], replicates: aggregates, coverage: simulation.coverage?.status || "insufficient" }) : structuredClone(simulation.verdict);
  return {
    ...structuredClone(simulation),
    id, version: (Number(simulation.version) || 1) + 1, parentRunId: simulation.id,
    createdAt, updatedFromRealData: true, resultsCount: results.length,
    aggregates, verdict,
    limits: {
      ...(simulation.limits || {}),
      realDataCalibration: {
        ...calibration,
        note: factor === null
          ? `Need ${calibration.minimum} usable tests for an idea-specific stated-to-actual adjustment; the original rates remain unchanged.`
          : `Applied the median observed-to-predicted ratio from ${calibration.points} tests to try intent only. This is an idea-specific adjustment, not market-wide calibration.`,
      },
    },
  };
}

/** Deterministic retrieval over the saved report; no new model response can change it. */
export function answerFromSavedSimulation(simulation = {}, question = "") {
  const asked = text(question, 800);
  if (!asked) throw new Error("Ask a question about the saved report.");
  if (/what if|instead|change the price|change.*audience|new feature/i.test(asked)) return {
    text: "That changes an input, so it needs a new saved what-if version. The original report stays as it is.",
    citations: { evidence: [], personas: [] }, suggestWhatIf: true,
  };
  const evidence = new Map((simulation.evidence || []).map((item) => [item.id, item]));
  const aggregate = simulation.aggregates?.[0] || {};
  if (/interview|ask (?:this|that|a|the) persona|persona response/i.test(asked)) {
    const personas = simulation.personas || [];
    const requested = asked.toLowerCase();
    const persona = personas.find((row) => requested.includes(String(row.id || "").toLowerCase())
      || (row.label && requested.includes(String(row.label).toLowerCase()))) || personas[0];
    const reaction = (simulation.reactions?.[0]?.reactions || []).find((row) => row.personaId === persona?.id);
    if (!persona || !reaction) return {
      text: "This saved run has no matching persona reaction to retrieve. No new persona response was generated.",
      citations: { evidence: [], personas: [] }, suggestWhatIf: false,
    };
    const citations = (reaction.objectionEvidence || [])
      .filter((row) => evidence.get(row.evidenceId)?.quote === row.quote)
      .slice(0, 2);
    const basis = citations[0] || (persona.evidenceIds || [])
      .map((id) => evidence.get(id))
      .filter((row) => row?.quote && row?.sourceUrl)
      .slice(0, 1)
      .map((row) => ({ evidenceId: row.id, quote: row.quote, sourceUrl: row.sourceUrl }))[0];
    const lines = [`Synthetic saved response from ${persona.label || persona.id}; this is a modeled reaction, not a real interview.`];
    if (reaction.comprehension) lines.push(`Understanding of the offer: “${text(reaction.comprehension, 400)}”`);
    if (reaction.wouldTry) lines.push(`Saved reaction: ${reaction.wouldTry}${Number.isFinite(Number(reaction.tryPurchaseProbability)) ? `; stated try intent ${Math.round(Number(reaction.tryPurchaseProbability) * 100)}% (not a conversion forecast)` : ""}.`);
    if (reaction.objection && citations.length) lines.push(`Saved objection: “${text(reaction.objection, 280)}.” Source quote: “${citations[0].quote}”`);
    else if (reaction.objection) lines.push("A saved objection had no matching source quote, so it is omitted.");
    if (reaction.switchTrigger) lines.push(`Saved switch condition: “${text(reaction.switchTrigger, 240)}”`);
    if (basis && !citations.some((row) => row.evidenceId === basis.evidenceId)) citations.push(basis);
    return {
      text: lines.join(" "),
      citations: { evidence: citations.map((row) => row.evidenceId), personas: [persona.id] },
      sources: citations.map((row) => ({ ...row, sourceUrl: evidence.get(row.evidenceId)?.sourceUrl || row.sourceUrl })),
      suggestWhatIf: false,
    };
  }
  if (/objection|why|concern|pain|complain|issue|hard|difficult/i.test(asked)) {
    const objection = aggregate.topObjections?.[0];
    if (!objection?.evidence?.length) return { text: "The saved report has no source-backed objection that answers this question.", citations: { evidence: [], personas: [] }, suggestWhatIf: false };
    const citation = objection.evidence.find((row) => evidence.has(row.evidenceId)) || objection.evidence[0];
    const source = evidence.get(citation.evidenceId);
    return {
      text: `The saved simulation's leading objection is “${objection.text}.” Its linked source quote is “${citation.quote}.”`,
      citations: { evidence: source ? [citation.evidenceId] : [], personas: [] },
      sources: source ? [{ evidenceId: source.id, quote: citation.quote, sourceUrl: source.sourceUrl }] : [],
      suggestWhatIf: false,
    };
  }
  if (/price|pay|cost|willing/i.test(asked)) {
    const range = aggregate.priceRange;
    const personaIds = (simulation.reactions?.[0]?.reactions || []).slice(0, 3).map((row) => row.personaId);
    return range ? {
      text: `The synthetic persona responses gave an indicative stated price range of ${range.currency || ""} ${range.lower}–${range.upper}. This is not observed purchase behavior.`,
      citations: { evidence: [], personas: personaIds }, suggestWhatIf: false,
    } : { text: "The saved report has no usable simulated price range.", citations: { evidence: [], personas: personaIds }, suggestWhatIf: false };
  }
  if (/segment|audience|who/i.test(asked)) {
    const top = [...(aggregate.segments || [])].sort((a, b) => (b.behaviorAdjustedTryIntent || 0) - (a.behaviorAdjustedTryIntent || 0))[0];
    if (!top) return { text: "The saved report does not contain enough segment results to answer this.", citations: { evidence: [], personas: [] }, suggestWhatIf: false };
    const ids = top.evidenceIds || [];
    const quote = ids.map((id) => evidence.get(id)).find(Boolean);
    return {
      text: `The most interested saved segment is “${top.name}” at ${Math.round((top.behaviorAdjustedTryIntent || 0) * 100)}% behavior-adjusted simulated try intent.${quote ? ` One linked source quote is “${quote.quote}.”` : ""}`,
      citations: { evidence: quote ? [quote.id] : [], personas: [] },
      sources: quote ? [{ evidenceId: quote.id, quote: quote.quote, sourceUrl: quote.sourceUrl }] : [],
      suggestWhatIf: false,
    };
  }
  return { text: "I can answer from the saved objections, segments, simulated price range, and evidence. This report does not contain enough information for that question.", citations: { evidence: [], personas: [] }, suggestWhatIf: false };
}
