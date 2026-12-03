// Plan notes: what was and was not actually tested in this run.
//
// A founder arrives with two lists — what they have today, and what they are
// thinking of changing. This module creates a cautious next step for each item
// and the only evidence it is allowed to use is the run's own log:
//
//   clicked  what actually moved, from the findings (each with its day)
//   planReview current features and possible changes with a rationale and action
//   keep/narrow/remove legacy buckets kept for existing API callers
//
// The honesty rule is the same one the detectors follow: a line that cannot
// point at something in the log says "no event in this run mentions it" rather
// than inventing a verdict. A triage is a reading of one run, not a measurement
// of a market, and the report says so in the same breath.

import { actionPlanFor } from "./findings.mjs";
import { MAX_CURRENT_PLAN_ITEMS, MAX_FUTURE_PLAN_ITEMS } from "../brief.mjs";

const STOPWORDS = new Set([
  "that", "this", "with", "from", "they", "them", "then", "than", "have", "has", "had", "will", "would",
  "could", "should", "about", "into", "over", "more", "most", "some", "such", "only", "also", "just",
  "like", "make", "made", "made", "been", "were", "what", "when", "where", "which", "while", "your",
  "ours", "their", "there", "here", "because", "between", "through", "under", "after", "before", "very",
  "each", "every", "other", "same", "much", "many", "does", "doing", "done", "need", "needs", "want",
  "wants", "keep", "keeps", "remove", "removes", "narrow", "add", "adds", "change", "changes", "plan",
  "plans", "idea", "product", "feature", "features", "user", "users", "people", "customer", "customers",
]);

export const TRIAGE_BUCKETS = Object.freeze(["clicked", "keep", "narrow", "remove"]);

export const BUCKET_LABELS = Object.freeze({
  clicked: "Patterns in this run",
  keep: "Related wording in the run",
  narrow: "Not shown clearly in the run",
  remove: "Proposed changes not tested",
});

const MAX_ITEMS = 12;
const MAX_EVIDENCE = 6;

/** Distinct, meaningful words in a line of prose. */
export function tokens(text) {
  const words = String(text || "").toLowerCase().match(/[a-z][a-z0-9'-]{3,}/g) || [];
  return [...new Set(words)].filter((word) => !STOPWORDS.has(word));
}

/**
 * One list item per line, or per bullet, or per semicolon. A founder writing
 * "pricing, offline mode, referrals" means three items, not one.
 */
export function planItems(text, { max = MAX_ITEMS } = {}) {
  const parts = String(text || "")
    .split(/\r?\n|;|\u2022/)
    .map((part) => part.replace(/^\s*(?:[-*+\u2022]|\d+[.)])\s*/, "").trim())
    .filter((part) => part.length >= 3);
  return parts.slice(0, max).map((part) => ({ text: part.slice(0, 200), tokens: tokens(part) }));
}

/** Adds a token to the vocabulary under one day's worth of context. */
function note(vocab, token, { seq = null, kind = null, segment = null } = {}) {
  if (!vocab.has(token)) vocab.set(token, { seqs: [], kinds: new Set(), segments: new Set() });
  const entry = vocab.get(token);
  if (Number.isInteger(seq) && !entry.seqs.includes(seq)) entry.seqs.push(seq);
  if (kind) entry.kinds.add(kind);
  if (segment) entry.segments.add(segment);
}

/**
 * Every word the run itself used, with the events and segments behind it. This
 * is the only thing an item is matched against, so "the run exercised this"
 * means the log contains the word, not that a model felt it was relevant.
 */
export function runVocabulary(run) {
  const vocab = new Map();
  const segmentOf = new Map((run?.population?.agents || []).map((agent) => [agent.id, agent.segmentId]));

  for (const segment of run?.population?.segments || []) {
    for (const token of [...tokens(segment.id), ...tokens(segment.name)]) note(vocab, token, { segment: segment.id });
  }

  for (const finding of run?.findings || []) {
    const segments = [...new Set((finding.agentIds || []).map((id) => segmentOf.get(id)).filter(Boolean))];
    const seq = (finding.eventSeqs || [])[0] ?? null;
    for (const token of [...tokens(finding.title), ...tokens(finding.detail)]) {
      note(vocab, token, { seq, kind: finding.kind });
      for (const segment of segments) note(vocab, token, { segment, kind: finding.kind });
    }
  }

  for (const event of run?.events || []) {
    const payload = event.payload || {};
    const text = [payload.text, payload.reason, payload.label, payload.detail, payload.to].filter((value) => typeof value === "string").join(" ");
    if (!text.trim()) continue;
    const kind = event.type === "post.created" ? "post" : event.type === "agent.decided" ? "decision" : event.type;
    const segment = event.actor ? segmentOf.get(event.actor) : null;
    for (const token of tokens(text).slice(0, 24)) note(vocab, token, { seq: event.seq, kind, segment });
  }

  return vocab;
}

const POSITIVE_KINDS = new Set(["cascade", "tipping-point"]);

/** What one plan item looks like after the log has been read. */
function assess(item, vocab) {
  const hits = item.tokens.map((token) => vocab.get(token)).filter(Boolean);
  const kinds = new Set(hits.flatMap((hit) => [...hit.kinds]));
  const exercised = hits.length > 0;
  const positiveHits = hits.filter((hit) => [...hit.kinds].some((kind) => POSITIVE_KINDS.has(kind)));
  const frictionHits = hits.filter((hit) => hit.kinds.has("friction"));
  const citedHits = positiveHits.length || frictionHits.length ? [...positiveHits, ...frictionHits] : hits;
  const seqs = [...new Set(citedHits.flatMap((hit) => hit.seqs))].slice(0, MAX_EVIDENCE);
  const segments = [...new Set(citedHits.flatMap((hit) => [...hit.segments]))];
  const positive = positiveHits.length > 0;
  const friction = frictionHits.length > 0;
  return {
    text: item.text,
    exercised,
    eventSeqs: seqs,
    segments,
    positive,
    friction,
    signal: !exercised ? "unmentioned" : positive && friction ? "mixed" : friction ? "friction" : positive ? "promising" : "mentioned",
  };
}

function closestFinding(item, findings, kinds) {
  const itemTokens = new Set(item.tokens);
  return (findings || [])
    .filter((finding) => !kinds?.length || kinds.includes(finding.kind))
    .map((finding) => {
      const findingTokens = new Set(tokens(`${finding.title || ""} ${finding.detail || ""}`));
      const overlap = [...itemTokens].filter((token) => findingTokens.has(token));
      return { finding, overlap };
    })
    .filter((candidate) => candidate.overlap.length > 0)
    .sort((a, b) => b.overlap.length - a.overlap.length || (b.finding.weight || 0) - (a.finding.weight || 0))[0]?.finding || null;
}

function relatedEventClue(item, found, run) {
  const itemTokens = new Set(item.tokens);
  const candidates = (run?.events || [])
    .filter((event) => found.eventSeqs.includes(event.seq))
    .map((event) => {
      const payload = event.payload || {};
      const text = [payload.text, payload.reason, payload.detail, payload.label, payload.to]
        .find((value) => typeof value === "string" && value.trim()) || "";
      const overlap = tokens(text).filter((token) => itemTokens.has(token)).length;
      return { event, text, overlap };
    })
    .filter((candidate) => candidate.text && candidate.overlap)
    .sort((a, b) => b.overlap - a.overlap || (b.event.tick || 0) - (a.event.tick || 0));
  const match = candidates[0];
  if (!match) return null;
  const day = Number.isInteger(match.event.tick) ? `Day ${match.event.tick + 1}: ` : "";
  return {
    title: `${day}“${match.text}”`,
    detail: "An example message from this simulation, not real customer feedback.",
    tick: Number.isInteger(match.event.tick) ? match.event.tick : null,
    kind: "simulation-mention",
    eventSeqs: [match.event.seq],
  };
}

function featureValidation(verdict, text = "this feature") {
  const name = `“${text}”`;
  if (verdict === "FIX FIRST" || verdict === "CHECK FIRST") return {
    measure: "For each person, record whether they get a useful result and where they need help.",
    decisionRule: "If two or more hit the same real barrier, fix that step before adding features. If they do not, do not cut this feature based on the simulation alone.",
  };
  if (verdict === "FOCUS NEXT") return {
    measure: "Count how many complete the main task without help. Note what they do next.",
    decisionRule: "Choose your pass mark before the test. If fewer customers complete the task than your mark, simplify or improve this feature before building more around it.",
  };
  if (verdict === "SCENARIO ONLY") return {
    measure: "For both versions, record who finishes the task and which one each person chooses.",
    decisionRule: "This what-if is only one clue. Keep working on the change only if real customers also finish the task more often or choose it over the current version.",
  };
  if (verdict === "NOT TESTED") return {
    measure: "Record which version each person completes and chooses.",
    decisionRule: "Set your pass mark before testing. Build the change only if it improves the target behavior; if there is no clear winner, keep the current version while you learn more.",
  };
  if (verdict === "CHECK WITH CUSTOMERS") return {
    measure: "Count who completes the task and where anyone hesitates.",
    decisionRule: "If two or more struggle at the same step, improve that step and test again. A mention in the simulation alone is not proof that the feature works.",
  };
  if (verdict === "TEST BEFORE CUTTING") return {
    measure: "Record who finishes the main task and where anyone gets stuck.",
    decisionRule: "If two or more people hit the same barrier, improve that step. Do not remove the feature based on this simulation alone.",
  };
  return {
    measure: "Record who finishes without help and where anyone gets stuck.",
    decisionRule: "Choose a pass mark before testing. If the feature misses it, improve the task and check again before deciding to keep or remove it.",
  };
}

function currentPlanAction(item, run, vocab) {
  const found = assess(item, vocab);
  const findingKinds = found.friction ? ["friction"] : found.positive ? [...POSITIVE_KINDS] : [];
  const finding = findingKinds.length ? closestFinding(item, run?.findings, findingKinds) : null;
  const secondaryFinding = found.signal === "mixed"
    ? closestFinding(item, run?.findings, [...POSITIVE_KINDS])
    : null;
  const toClue = (entry) => entry ? {
    title: entry.title,
    detail: entry.detail,
    tick: Number.isInteger(entry.tick) ? entry.tick : null,
    kind: entry.kind,
    weight: entry.weight,
    eventSeqs: (entry.eventSeqs || []).slice(0, MAX_EVIDENCE),
  } : null;
  const clue = toClue(finding);
  const secondaryClue = toClue(secondaryFinding);
  const mention = found.exercised && !found.friction && !found.positive
    ? relatedEventClue(item, found, run)
    : null;

  if (found.friction) {
    const count = Number(finding?.weight || finding?.title?.match(/^(\d+)/)?.[1] || 0);
    const evidence = count ? `${count} computer-made profiles shared a similar stopping reason.` : "A similar stopping reason appeared among computer-made profiles.";
    return {
      text: item.text,
      verdict: "CHECK FIRST",
      signal: found.signal,
      rationale: found.signal === "mixed"
        ? `The run links this feature wording to both a positive clue and a repeated stopping reason. ${evidence} Check both with real customers; neither proves this feature caused the result.`
        : `${evidence} Check this feature with real customers before changing it; the run cannot prove the feature caused them to stop.`,
      nextStep: `Test “${item.text}” with five real customers before changing it.`,
      ...featureValidation("CHECK FIRST", item.text),
      clue,
      secondaryClue,
    };
  }

  if (found.positive) {
    return {
      text: item.text,
      verdict: "FOCUS NEXT",
      signal: found.signal,
      rationale: clue
        ? "More example customers started using the idea after related activity. That does not prove this feature caused the increase, but it is worth checking with real customers."
        : "The run has a positive clue related to this feature. Check whether it helps people get started or return; the run cannot prove it works.",
      nextStep: `Try “${item.text}” with five real customers and compare it with the current version.`,
      ...featureValidation("FOCUS NEXT", item.text),
      clue,
    };
  }

  if (found.exercised) {
    return {
      text: item.text,
      verdict: "CHECK WITH CUSTOMERS",
      signal: found.signal,
      rationale: mention
        ? "The run includes this example message, but it does not show whether the feature caused a result. Check it with real customers before deciding whether it helps."
        : "The run mentions something related, but it does not show that this feature caused a result. Ask real customers to use it before deciding whether it helps.",
      nextStep: `Ask five real customers to try “${item.text}” without help.`,
      ...featureValidation("CHECK WITH CUSTOMERS", item.text),
      clue: mention,
    };
  }

  return {
    text: item.text,
    verdict: "TEST BEFORE CUTTING",
    signal: found.signal,
    rationale: "The run did not show a clear result for this feature. That is not a reason to remove it; the run did not test it directly.",
    nextStep: `Test “${item.text}” during the main task before deciding whether to remove it.`,
    ...featureValidation("TEST BEFORE CUTTING", item.text),
    clue: null,
  };
}

function observedFeatureUse(item, run) {
  const featureUsage = run?.manifest?.customerData?.featureUsage;
  if (!featureUsage) return null;
  const observed = featureUsage.features?.find((entry) => entry.feature?.trim().toLowerCase() === item.text.trim().toLowerCase());
  if (!observed) return null;
  if (observed.status !== "available") {
    return {
      status: "suppressed",
      note: "Your file included feature-use data, but there are fewer than five records in one or both groups. Add more records before comparing use.",
    };
  }
  const observedRecordCount = observed.usedCount + observed.notUsedCount;
  return {
    status: "available",
    observedRecordCount,
    usedCount: observed.usedCount,
    notUsedCount: observed.notUsedCount,
    note: `In your uploaded records, ${observed.usedCount} of ${observedRecordCount} people used this feature. This shows use only; it does not show satisfaction or prove the feature caused an outcome.`,
  };
}

function matchingBranchChange(item, run) {
  const candidates = run?.manifest?.branch?.interventions || [];
  const itemWords = tokens(item.text);
  if (!itemWords.length) return null;
  return candidates.find((intervention) => {
    const appliedWords = new Set(tokens(`${intervention.label || ""} ${intervention.detail || ""}`));
    const overlap = itemWords.filter((word) => appliedWords.has(word)).length;
    return overlap >= Math.min(2, itemWords.length);
  }) || null;
}

function sentenceBody(text, fallback) {
  return String(text || fallback).trim().replace(/[.!?]+$/, "");
}

function includeWorkaroundCheck(decision, brief = {}) {
  const workaround = String(brief.currentWorkaround || "").replace(/\s+/g, " ").trim().slice(0, 240);
  if (!workaround || !decision?.next) return decision;
  const asksAboutWorkaround = decision.next.match(/\b(Ask [^.]*?)\s+how they solve (?:this|the) problem today/i);
  if (asksAboutWorkaround) {
    const prefix = asksAboutWorkaround[1].trimEnd();
    const hasActionVerb = /\b(?:show|explain|describe|tell)\s*$/i.test(prefix);
    let next = decision.next.replace(
      asksAboutWorkaround[0],
      `${prefix}${hasActionVerb ? " " : " to show "}their current workaround (“${workaround}”)`,
    );
    if (!/compare what they choose and why/i.test(next)) next += " Compare what they choose and why.";
    return { ...decision, next };
  }
  if (/\b(?:show|explain|describe)\b[^.]*\bhow they solve (?:this|the) problem today/i.test(decision.next)) return decision;
  return {
    ...decision,
    next: `${decision.next} Ask each person to show how they solve the problem today (“${workaround}”), then compare what they choose and why.`,
  };
}

function includeCustomerTask(decision, brief = {}) {
  const task = String(brief.firstUsefulTask || "").replace(/\s+/g, " ").trim().slice(0, 240);
  if (!task || !decision) return decision;
  const quotedTask = `“${task}”`;
  const specify = (value) => String(value || "").replace(/\b(?:(?:the|this) )?(?:main|first|customer) task\b/gi, quotedTask);
  const next = specify(decision.next);
  const measure = specify(decision.measure);
  return {
    ...decision,
    title: specify(decision.title),
    next: next.toLowerCase().includes(task.toLowerCase())
      ? next
      : `${next} During the test, ask each person to complete ${quotedTask} and note whether they finish without help.`,
    ...(decision.measure ? { measure: measure.toLowerCase().includes(task.toLowerCase())
      ? measure
      : `${measure} Track who completes ${quotedTask} without help.` } : {}),
  };
}

function includeBuyerCheck(decision, brief = {}) {
  if (!decision?.next) return decision;
  const buyer = String(brief.buyerRole || "").replace(/\s+/g, " ").trim().replace(/[.,;:!?]+$/, "").trim().slice(0, 200);
  const enteredPrice = String(brief.proposedPricing || "").replace(/\s+/g, " ").trim().slice(0, 200);
  const unknownPrice = /^(?:tbd|unknown|not set|to be determined|n\/a)$/i.test(enteredPrice);
  const price = unknownPrice ? "" : enteredPrice;
  const freePrice = /^(?:free|no charge)\b/i.test(price);
  const measure = String(decision.measure || "").trim();

  if (!buyer) {
    if (!price || freePrice) return decision;
    const alreadyChecksPrice = decision.next.toLowerCase().includes(price.toLowerCase())
      && /\b(?:book|booking|pay|payment|purchase|checkout)\b/i.test(decision.next);
    if (alreadyChecksPrice) return decision;
    return {
      ...decision,
      next: `${decision.next} Show the offer at ${price} before the test; count completed bookings or payments, not verbal interest.`,
      measure: measure
        ? `${measure} Count completed bookings or payments at ${price}; separate them from stated interest.`
        : `Count completed bookings or payments at ${price}; separate them from stated interest.`,
    };
  }

  const alreadyChecksBuyer = decision.next.toLowerCase().includes(buyer.toLowerCase())
    && /\b(?:approve|budget|payment|purchase|signs off)\b/i.test(decision.next);
  if (alreadyChecksBuyer) return decision;
  const buyerStep = price && !freePrice
    ? `Ask the ${buyer} whether they would approve a paid pilot at ${price}. Record the decision and reason.`
    : freePrice
      ? `Ask the ${buyer} to approve a no-cost pilot and say what budget decision would follow. Record the decision.`
      : `Ask the ${buyer} what proof or budget they need before approving a purchase; record who signs off.`;
  const buyerMeasure = price && !freePrice
    ? `Record whether the ${buyer} approves a paid pilot at ${price}, and why.`
    : freePrice
      ? `Record whether the ${buyer} approves a no-cost pilot and what budget decision follows.`
      : `Record the approver, their decision, and what proof or budget they need.`;
  return {
    ...decision,
    next: `${decision.next} ${buyerStep}`,
    measure: measure ? `${measure} ${buyerMeasure}` : buyerMeasure,
  };
}

function includeTaskInAction(item, task, source) {
  const quotedTask = `“${task}”`;
  const specify = (value) => String(value || "").replace(/\b(?:(?:the|this) )?(?:main|first|customer) task\b/gi, quotedTask);
  const next = specify(item.nextStep);
  const measure = specify(item.measure);
  return {
    ...item,
    nextStep: next.toLowerCase().includes(task.toLowerCase())
      ? next
      : source === "future"
        ? `${next} Ask people to complete ${quotedTask} in both versions and record which one they finish and choose.`
        : `${next} Have them complete ${quotedTask} using “${item.text}”; record whether they finish without help.`,
    ...(item.measure ? { measure: measure.toLowerCase().includes(task.toLowerCase())
      ? measure
      : `${measure} Track who completes ${quotedTask} without help.` } : {}),
  };
}

function includeTaskInFounderAction(action, task) {
  const quotedTask = `“${task}”`;
  const next = String(action.next || "").replace(/\b(?:(?:the|this) )?(?:main|first|customer) task\b/gi, quotedTask);
  if (next.toLowerCase().includes(task.toLowerCase())) return { ...action, next };
  const compare = action.label === "PROTOTYPE NEXT";
  return {
    ...action,
    next: `${next} Ask five real customers to complete ${quotedTask}${compare ? " in both versions and note which they choose" : " and record whether they finish without help"}.`,
  };
}

function proposedPlanAction(item, hasCurrent, run) {
  const applied = matchingBranchChange(item, run);
  if (applied) {
    return {
      text: item.text,
      verdict: "SCENARIO ONLY",
      rationale: "This separate practice run changed general customer-response assumptions using this feature's name. It did not model the feature itself, so treat this as a what-if, not a feature test.",
      nextStep: "Compare this what-if with the original, then show both versions to five real customers.",
      ...featureValidation("SCENARIO ONLY", item.text),
      clue: { title: applied.label || item.text, detail: applied.detail || "This change was applied in the saved branch.", tick: Number.isInteger(applied.startTick) ? applied.startTick : null, kind: "intervention" },
    };
  }
  return {
    text: item.text,
    verdict: "NOT TESTED",
    rationale: "This change was not applied in the simulation, so the results cannot show whether it helps or hurts.",
    nextStep: hasCurrent
      ? `Compare the current version with one that changes only “${item.text}”. Ask five real customers to try both and watch what they choose.`
      : `Show “${item.text}” to five real customers and compare it with how they solve the problem today. Watch what they do before building it.`,
    ...featureValidation("NOT TESTED", item.text),
    clue: null,
  };
}

function decisionFor(result, run, brief = {}) {
  const current = String(result.current || "").trim();
  const future = String(result.future || "").trim();
  const nextChange = planItems(future)[0]?.text;
  const checkFirst = result.planReview?.current.find((item) => item.verdict === "CHECK FIRST");
  const simulatedChange = result.planReview?.proposed.find((item) => item.verdict === "SCENARIO ONLY");

  if (checkFirst) {
    return {
      word: "CHECK FIRST",
      title: `Check “${checkFirst.text}” with real customers before changing it.`,
      reason: checkFirst.rationale,
      next: checkFirst.nextStep,
      measure: checkFirst.measure,
      decisionRule: checkFirst.decisionRule,
    };
  }

  const topFriction = result.clicked?.find((finding) => finding.kind === "friction");
  if (topFriction) {
    const guidance = actionPlanFor(topFriction);
    const count = Number(topFriction.weight || topFriction.title?.match(/^(\d+)/)?.[1] || 0);
    if (!result.hasPivot && count < 5) {
      const sampleSize = Number(result.profileCount || run?.population?.agents?.length || 0);
      const support = count && sampleSize
        ? `${count} of ${sampleSize} computer-made profiles shared this reason`
        : "Only a small number of computer-made profiles shared this reason";
      const noPrice = String(brief?.proposedPricing || "").trim()
        ? ""
        : " No price was entered, so the modeled paying count cannot show whether customers would pay at your price.";
      const bookingPath = /\b(book|booking)\b/i.test(`${brief?.oneLinePitch || ""} ${brief?.businessModel || ""}`);
      const next = bookingPath
        ? "Choose one customer group and a price, then watch five real customers try to book and complete the real payment step. Record completed bookings, payments, and where anyone stops."
        : "Choose one customer group, then watch five real customers complete the main task. Record who succeeds without help and where anyone stops.";
      return {
        word: "HOLD",
        title: "Hold feature changes until you verify this small clue.",
        reason: `${support}. That is a weak clue, not enough to name a first fix. No current features or next idea were listed, so this run cannot say what to keep or cut.${noPrice}`,
        next,
        measure: bookingPath
          ? "Count completed bookings and actual payments at the price you choose. Note where each person needs help or drops out."
          : "Count who completes the main task without help and note where each person stops.",
        decisionRule: "Choose your pass mark before the test. If people complete the task and make the real commitment, keep testing this direction. If they do not, fix the step they struggled with before adding features or pivoting.",
      };
    }
    return {
      word: "CHECK FIRST",
      title: "Check the repeated stopping point with customers before changing the product.",
      reason: `The simulation found ${count || "several"} computer-made profiles sharing this stopping point. Treat it as a priority for real-world checking, not proof that it caused the problem.`,
      next: guidance.nextTest,
      measure: guidance.measure,
      decisionRule: guidance.decisionRule,
    };
  }

  if (current && future) {
    if (simulatedChange) {
      return {
        word: "COMPARE",
        title: "Compare the changed run with the original, then check with customers.",
        reason: "A separate practice run changed general response assumptions using this idea's name. It did not model the feature itself.",
        next: simulatedChange.nextStep,
        measure: simulatedChange.measure,
        decisionRule: simulatedChange.decisionRule,
      };
    }
    return {
      word: "COMPARE",
      title: "Compare the current version with one new idea.",
      reason: "This run did not compare the two versions, so it cannot show which one works better.",
      next: `Show the current version and one that changes “${nextChange || "your new idea"}” to five real customers. Ask each person to try both, then compare what they do.`,
      measure: "Record which version each person finishes, which one they choose, and where they need help.",
      decisionRule: "Before testing, choose what result would make you switch. If the results are mixed, keep the current version and test one change at a time.",
    };
  }

  if (future) {
    if (simulatedChange) {
      return {
        word: "REVIEW",
        title: "Review the changed run before building the change.",
        reason: "A separate practice run tried this change. Check its result with real target customers before deciding.",
        next: simulatedChange.nextStep,
        measure: simulatedChange.measure,
        decisionRule: simulatedChange.decisionRule,
      };
    }
    return {
      word: "TEST",
      title: "Test the new idea before building it.",
      reason: "This idea was not tried in the run, so the results cannot show whether it helps or hurts.",
      next: `Try “${nextChange || "the new idea"}” with five real customers. Keep the rest of the product the same and watch whether they complete the main task.`,
      measure: "Record who completes the task, what they choose, and what gets in the way compared with the current version.",
      decisionRule: "Decide in advance what improvement would justify building it. If the test does not meet that mark, revise the idea or hold off.",
    };
  }

  if (current) {
    return {
      word: "WAIT",
      title: "Wait before changing direction.",
      reason: "This run did not test each current feature separately, so it cannot tell you what to keep or remove.",
      next: "Ask five real customers to try the current version. Watch what they use, where they get stuck, and what they would change before deciding what to build or remove.",
      measure: "Record who finishes the main task without help, which features they use, and where they pause.",
      decisionRule: "If two or more people hit the same barrier, work on that step first. Do not remove a feature until real customers have tried it.",
    };
  }

  if (!result.hasPivot) {
    const findings = result.clicked || [];
    const topFriction = findings.find((finding) => finding.kind === "friction");
    const topGroup = findings.find((finding) => finding.kind === "segment-divergence");
    const topPositive = findings.find((finding) => POSITIVE_KINDS.has(finding.kind));
    const guidance = actionPlanFor(topFriction || topPositive || {});

    if (topFriction) {
      return {
        word: "CHECK FIRST",
        title: "Check the repeated stopping point before adding features.",
        reason: topFriction.detail || "Several example customers stopped for a similar simulated reason. Check it with real people before changing the product.",
        next: guidance.nextTest,
        measure: guidance.measure,
        decisionRule: guidance.decisionRule,
      };
    }

    if (topGroup) {
      const group = String(topGroup.title || "the group that responded differently").replace(/ ended .*/i, "");
      const groupGuidance = actionPlanFor(topGroup);
      return {
        word: "FOCUS",
        title: `Check the next task with ${group.toLowerCase()} first.`,
        reason: `${sentenceBody(topGroup.detail, "The example groups responded differently.")}. These groups are assumptions; confirm the difference with real customers.`,
        next: groupGuidance.nextTest,
        measure: groupGuidance.measure,
        decisionRule: groupGuidance.decisionRule,
      };
    }

    if (topPositive) {
      const repeat = topPositive.kind === "tipping-point";
      return {
        word: repeat ? "REPEAT" : "RETEST",
        title: repeat
          ? "Repeat this jump before building around it."
          : "Retest the message that spread before building around it.",
        reason: `${sentenceBody(topPositive.detail, topPositive.title)}. This is a clue from the simulation, not proof that the change caused the result.`,
        next: guidance.nextTest,
        measure: guidance.measure,
        decisionRule: guidance.decisionRule,
      };
    }

    return {
      word: "UNCLEAR",
      title: "No clear pattern yet. Test the main task with real customers.",
      reason: "This run did not show a repeated behavior or a clear difference between groups, so it cannot point to a stronger next move yet.",
      next: guidance.nextTest,
      measure: guidance.measure,
      decisionRule: guidance.decisionRule,
    };
  }
  const guidance = actionPlanFor({});
  return { word: "TEST", title: "Test the idea with real customers before committing.", reason: "This run can help choose what to check next, but it cannot prove what customers will do.", next: guidance.nextTest, measure: guidance.measure, decisionRule: guidance.decisionRule };
}

function directionFor(result) {
  const decision = result.decision || {};
  const current = String(result.current || "").trim();
  const future = String(result.future || "").trim();

  if (current && future) {
    const scenarioOnly = result.planReview?.proposed?.some((item) => item.verdict === "SCENARIO ONLY");
    return {
      word: "WAIT BEFORE PIVOT",
      title: "Keep the current offer as the baseline. Check its biggest blocker before switching.",
      reason: scenarioOnly
        ? "The what-if changed general response assumptions; it did not model the feature itself. Compare it with the current offer using real customers before pivoting."
        : "The proposed change was not tested as a feature. Compare it with the current offer using real customers before pivoting.",
    };
  }
  if (future) {
    return {
      word: "TEST BEFORE BUILDING",
      title: "Try one proposed change with real customers before building it.",
      reason: "This idea was not tested in the run, so its result is unknown.",
    };
  }
  if (current) {
    return {
      word: "KEEP TESTING CURRENT OFFER",
      title: "Test the current offer before trimming or removing features.",
      reason: "This run tracks overall customer behavior, not direct feature use. It cannot support a feature cut.",
    };
  }

  const directions = {
    HOLD: {
      word: "HOLD CHANGES",
      title: "Hold major product changes while you check this weak clue.",
      reason: "Only a small number of computer-made profiles shared this reason. It is too weak to name a fix.",
    },
    "CHECK FIRST": {
      word: "CHECK FIRST",
      title: "Verify the repeated stopping point before adding or cutting features.",
      reason: "A repeated simulated pattern gives you a focused question for real customers; it does not prove what caused the problem.",
    },
    FOCUS: {
      word: "TEST THIS GROUP FIRST",
      title: "Check the main task with this customer group first.",
      reason: "The groups are assumptions, so confirm the difference with real target customers.",
    },
    RETEST: {
      word: "RETEST BEFORE SCALING",
      title: "Retest the promising message before increasing spend or reach.",
      reason: "A simulated spread is a clue, not evidence that the message caused growth.",
    },
    REPEAT: {
      word: "REPEAT BEFORE SCALING",
      title: "Repeat this jump before building a strategy around it.",
      reason: "One simulated jump may not happen again, and timing does not prove what caused it.",
    },
    UNCLEAR: {
      word: "NO DECISION YET",
      title: "Test the main task with real customers before changing direction.",
      reason: "This run did not show a repeated behavior or a clear difference between groups.",
    },
    WAIT: {
      word: "KEEP TESTING CURRENT OFFER",
      title: "Test the current version with customers before changing direction.",
      reason: "The run did not test each feature separately, so it cannot tell you what to keep or remove.",
    },
  };
  return directions[decision.word] || {
    word: "CONTINUE VALIDATION",
    title: "Test the main customer task before committing to a bigger change.",
    reason: "This run helps choose a test; it does not establish whether the idea will succeed in the market.",
  };
}

function founderActionsFor(result) {
  if (!result.hasPivot) {
    const findings = result.clicked || [];
    const positive = findings.find((item) => POSITIVE_KINDS.has(item.kind));
    const friction = findings.find((item) => item.kind === "friction");
    const sampleSize = Number(result.profileCount || 0);
    const frictionCount = Number(friction?.weight || friction?.title?.match(/^(\d+)/)?.[1] || 0);
    const frictionSupport = frictionCount && sampleSize
      ? `${frictionCount} of ${sampleSize} computer-made profiles shared this stopping reason.`
      : friction ? "A stopping reason repeated among computer-made profiles." : "No repeated stopping reason stood out.";
    const decision = result.decision || {};
    return [
      {
        label: "POSSIBLE WIN",
        title: positive?.title || "No strong positive signal stood out",
        why: positive
          ? `${positive.detail || positive.title} This is a simulated clue, not proof that the message or strategy caused the result.`
          : "The run did not show a repeated positive pattern. That does not prove the idea will fail with real customers.",
        next: positive?.nextTest || "Test one message or customer path with five real people and record what they do.",
      },
      {
        label: "POSSIBLE PROBLEM",
        title: friction?.title || "No repeated stopping reason stood out",
        why: friction
          ? `${frictionSupport} This is not customer evidence and does not prove a feature caused the problem.`
          : "The run did not find a repeated stopping reason. It cannot identify what needs fixing.",
        next: friction?.nextTest || "Watch five real target customers try the main task before changing the product.",
      },
      {
        label: "FEATURE DECISION",
        title: "Not assessed: no current features or next idea were listed",
        why: "This run tracked overall activity, not feature-by-feature use or impact. It cannot tell you what to keep, fix, build, trim, or cut.",
        next: "List the features customers can use today and one possible next change. Say which customer task each should improve.",
      },
      {
        label: "NEXT MOVE",
        title: decision.title || "Hold feature changes until you test with real customers",
        why: decision.reason || "The simulation can help choose a test, but it cannot prove what customers will do.",
        next: decision.next || "Pick one customer group and watch five people complete the main task.",
      },
    ];
  }

  const current = result.planReview?.current || [];
  const proposed = result.planReview?.proposed || [];
  const keep = current.find((item) => item.verdict === "FOCUS NEXT");
  const observedFeature = current.find((item) => item.observedUse?.status === "available")
    || current.find((item) => item.observedUse);
  const hasObservedFeatureUse = current.some((item) => item.observedUse);
  const check = current.find((item) => item.verdict === "CHECK FIRST");
  const friction = result.clicked?.find((finding) => finding.kind === "friction");
  const nextIdea = proposed[0];
  const frictionPlan = friction ? actionPlanFor(friction) : null;
  const frictionCount = Number(friction?.weight || friction?.title?.match(/^(\d+)/)?.[1] || 0);
  const frictionReason = friction?.detail?.match(/[“\"]([^”\"]+)[”\"]/)?.[1];
  const frictionTitle = frictionReason
    ? `${frictionCount ? `${frictionCount} example customers` : "Example customers"}: “${frictionReason}”`
    : friction?.title;

  return [
    {
      label: "KEEP TESTING",
      title: keep
        ? `Keep testing “${keep.text}”`
        : observedFeature
          ? `Test “${observedFeature.text}” with customers before deciding to keep it`
          : "No feature has a clear keep signal yet",
      why: keep
        ? "Related activity is a useful clue, but the run cannot prove this feature caused it."
        : observedFeature?.observedUse.status === "available"
          ? `Your uploaded records show that ${observedFeature.observedUse.usedCount} of ${observedFeature.observedUse.observedRecordCount} people used it. That measures use, not whether it helped them.`
          : observedFeature
            ? "Your file includes feature-use data, but there are too few records in both groups to show counts safely."
            : "This run tracks overall behavior, not which features each person used.",
      next: keep?.nextStep || (observedFeature
        ? `Ask five real customers to use “${observedFeature.text}” for the main task. Watch whether they finish without help and ask what they would miss if it were gone.`
        : "Watch five real target customers use the current version before deciding what to keep."),
    },
    {
      label: "CHECK FIRST",
      title: check?.text
        ? `Check “${check.text}” with customers before changing it`
        : frictionTitle || "No repeated stopping point stood out",
      why: check?.rationale || (friction
        ? "This reason repeated among computer-made profiles. It is a lead to check, not proof that a feature caused the problem."
        : "The run did not show a repeated reason for stopping."),
      next: check?.nextStep || frictionPlan?.nextTest || "Ask five real target customers to try the main task without help.",
    },
    {
      label: "PROTOTYPE NEXT",
      title: nextIdea
        ? `Prototype “${nextIdea.text}” before building it`
        : "No next idea was listed for this run",
      why: nextIdea?.verdict === "SCENARIO ONLY"
        ? "The what-if changed general responses; the feature itself was not tested."
        : nextIdea
          ? "This idea was not tested in the simulation, so its result is unknown."
          : "Add one possible next change to compare it with the current offer.",
      next: nextIdea
        ? "Make a simple demo and compare it with the current version using five target customers."
        : "Choose one small change and test it with real target customers before building it.",
    },
    {
      label: "DON'T CUT YET",
      title: "No feature cuts are supported by this run",
      why: hasObservedFeatureUse
        ? "Your file shows which people used each feature, but neither that usage nor this simulation shows what would happen if a feature were removed."
        : "The simulation does not record feature-by-feature use, so silence is not evidence that a feature fails.",
      next: "Watch five real target customers use the current version before trimming or removing a feature.",
    },
  ];
}

/**
 * The triage itself.
 *
 * @param {object} options
 * @param {object} options.run      a stored run: population, events, findings
 * @param {object} options.brief    the founder's brief, with currentPlan/futurePlan
 * @returns {{hasPivot:boolean, current:string, future:string, clicked:Array, keep:Array, narrow:Array, remove:Array, planReview:object, buckets:object}}
 */
export function planTriage({ run, brief = {} } = {}) {
  const current = String(brief?.currentPlan || "").trim();
  const future = String(brief?.futurePlan || "").trim();
  const hasPivot = Boolean(current || future);

  const clicked = (run?.findings || []).slice(0, 5).map((finding) => ({
    ...actionPlanFor(finding),
    bucket: "clicked",
    title: finding.title,
    detail: finding.detail,
    tick: Number.isInteger(finding.tick) ? finding.tick : null,
    kind: finding.kind,
    weight: finding.weight,
    eventSeqs: (finding.eventSeqs || []).slice(0, MAX_EVIDENCE),
    agentIds: (finding.agentIds || []).slice(0, MAX_EVIDENCE),
    why: Number.isInteger(finding.tick) ? `Day ${finding.tick}, from ${(finding.eventSeqs || []).length} events in this log.` : "",
  }));

  const result = { hasPivot, current, future, clicked, profileCount: run?.population?.agents?.length || 0, keep: [], narrow: [], remove: [], planReview: { current: [], proposed: [] }, buckets: {} };
  if (!hasPivot) {
    result.buckets = { clicked: clicked.length, keep: 0, narrow: 0, remove: 0 };
    result.decision = includeBuyerCheck(includeCustomerTask(includeWorkaroundCheck(decisionFor(result, run, brief), brief), brief), brief);
    result.direction = directionFor(result);
    const task = String(brief.firstUsefulTask || "").replace(/\s+/g, " ").trim().slice(0, 240);
    result.actions = founderActionsFor(result).map((action) => task ? includeTaskInFounderAction(action, task) : action);
    return result;
  }

  const vocab = runVocabulary(run);

  for (const item of planItems(current, { max: MAX_CURRENT_PLAN_ITEMS })) {
    const found = assess(item, vocab);
    const action = currentPlanAction(item, run, vocab);
    const observedUse = observedFeatureUse(item, run);
    if (observedUse) action.observedUse = observedUse;
    result.planReview.current.push(action);
    if (!found.exercised || found.friction) {
      result.narrow.push({
        bucket: "narrow",
        source: "current",
        text: found.text,
        signal: found.signal,
        positive: found.positive,
        friction: found.friction,
        eventSeqs: found.eventSeqs,
        segments: found.segments,
        why: found.signal === "mixed"
          ? "Related wording appears in both a positive clue and a repeated stopping reason. Neither shows that this part of the offer caused the result; check both with real customers."
          : found.exercised
            ? "Related wording appeared alongside a repeated simulated reason for stopping. This does not show that this part of the offer caused the problem; ask real customers."
          : "No related wording appeared in the run. That does not mean this part fails; the run did not test it directly.",
      });
    } else {
      result.keep.push({
        bucket: "keep",
        source: "current",
        text: found.text,
        signal: "mentioned",
        positive: false,
        friction: false,
        why: "Related wording appeared in a simulated event. This does not show that this part of the offer caused the result.",
        eventSeqs: found.eventSeqs,
        segments: found.segments,
      });
    }
  }

  for (const item of planItems(future, { max: MAX_FUTURE_PLAN_ITEMS })) {
    const action = proposedPlanAction(item, Boolean(current), run);
    result.planReview.proposed.push(action);
    result.remove.push({
      bucket: "remove",
      source: "future",
      text: item.text,
      signal: action.verdict === "SCENARIO ONLY" ? "scenario-only" : "not-tested",
      positive: false,
      friction: false,
      why: action.rationale,
      eventSeqs: action.clue?.eventSeqs || [],
    });
  }

  result.buckets = {
    clicked: result.clicked.length,
    keep: result.keep.length,
    narrow: result.narrow.length,
    remove: result.remove.length,
  };
  const task = String(brief.firstUsefulTask || "").replace(/\s+/g, " ").trim().slice(0, 240);
  if (task) {
    result.planReview.current = result.planReview.current.map((item) => includeTaskInAction(item, task, "current"));
    result.planReview.proposed = result.planReview.proposed.map((item) => includeTaskInAction(item, task, "future"));
  }
  result.decision = includeBuyerCheck(includeCustomerTask(includeWorkaroundCheck(decisionFor(result, run, brief), brief), brief), brief);
  result.direction = directionFor(result);
  result.actions = founderActionsFor(result).map((action) => task ? includeTaskInFounderAction(action, task) : action);
  return result;
}

/**
 * One paragraph for the report: what the run did not test, stated before any
 * plan labels can be mistaken for a recommendation.
 */
export function triageSentence(triage) {
  if (!triage?.hasPivot) return "";
  if (triage.planReview?.proposed?.some((item) => item.verdict === "SCENARIO ONLY")) {
    return "A separate practice run changed general response assumptions using this idea's name; it did not model the feature itself. Compare this what-if with the original, then check both versions with real customers.";
  }
  if (triage.current && triage.future) {
    return "This run did not test each current feature separately or try the new ideas. Its clues can help you choose what to check next, but they cannot prove which features work. Compare one idea with the current version using real customers.";
  }
  if (triage.future) {
    return "This run did not try the new ideas, so it cannot show whether they help or hurt. Compare one with the current version using real customers.";
  }
  return "This run did not test each current feature separately. Its clues can help you choose what to check, but they cannot prove what to keep or remove. Watch real customers try the current version before deciding.";
}
