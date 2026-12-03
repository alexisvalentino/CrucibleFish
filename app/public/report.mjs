// Print-ready report, built from the same view model the studio reads.
// No model call, no extra provider cost.
//
// The report is written to be read by a person who was not in the room, and to
// be explained out loud in a demo: one paragraph that says what happened, the
// findings in plain words with what would settle each one, and the tables moved
// to an appendix where they cannot crowd the explanation.

import { STAGES, STAGE_LABELS, stageAt, stageCountsAt } from "./lens.mjs";
import { decisionFocusLabel, featureVerdictLabel } from "./decision-copy.mjs";

const $ = (selector) => (typeof document === "undefined" ? null : document.querySelector(selector));
const params = typeof location === "undefined" ? new URLSearchParams() : new URLSearchParams(location.search);
const runId = params.get("run");

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function section(title, note) {
  const node = el("section", "rep-section");
  node.append(el("h2", null, title));
  if (note) node.append(el("p", "rep-note", note));
  return node;
}

function table(caption, head, rows, foot) {
  const node = el("table", "rep-table");
  node.append(el("caption", null, caption));
  const thead = el("thead");
  const headRow = el("tr");
  for (const label of head) headRow.append(el("th", null, label));
  thead.append(headRow);
  node.append(thead);
  const tbody = el("tbody");
  for (const row of rows) {
    const tr = el("tr");
    for (const value of row) tr.append(el("td", null, String(value)));
    tbody.append(tr);
  }
  if (foot) {
    const tr = el("tr", "rep-total");
    for (const value of foot) tr.append(el("td", null, String(value)));
    tbody.append(tr);
  }
  node.append(tbody);
  const wrap = el("div", "rep-table-wrap");
  wrap.append(node);
  return wrap;
}

function reportDate(value) {
  if (!value) return "date not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(date);
}

function safeResearchUrl(value) {
  try {
    const url = new URL(String(value || ""));
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const localHost = host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local");
    const ipLiteral = host.includes(":") || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
    return ["http:", "https:"].includes(url.protocol) && host && !url.username && !url.password && !localHost && !ipLiteral ? url.href : "";
  } catch { return ""; }
}

const RESEARCH_SOURCE_LABELS = {
  wikimedia: "Wikipedia",
  "itunes-search": "Apple App Store",
  hackernews: "Hacker News",
  "web-search": "Web search",
  firecrawl: "Wider web search",
};
const RESEARCH_TIER_LABELS = {
  primary: "firsthand source",
  platform: "public platform",
  press: "article or website",
  community: "community discussion",
  founder_supplied: "founder notes",
  model_inferred: "AI estimate",
};

function publicResearchSection(research) {
  const box = section("Public sources", "Public information adds context. It is not customer feedback and did not change the simulated behavior or recommendation.");
  box.className += " rep-public-research";
  if (!research?.sources?.length) {
    box.append(el("p", "rep-note", "No live public sources were saved with this run. The decision uses your inputs and the simulated customer behavior."));
    return box;
  }

  box.append(el("p", "rep-research-search", `Search: ${research.search || "not recorded"} · Sources saved ${reportDate(research.collectedAt)}`));
  const list = el("ol", "rep-research-list");
  for (const source of research.sources) {
    const item = el("li", "rep-research-item");
    const linkUrl = safeResearchUrl(source.url);
    if (linkUrl) {
      const link = el("a", "rep-research-title", source.title || "Untitled source");
      link.href = linkUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      item.append(link);
    } else {
      item.append(el("strong", "rep-research-title", source.title || "Untitled source"));
    }
    const publisher = RESEARCH_SOURCE_LABELS[source.source] || String(source.source || "Public source").replace(/[-_]+/g, " ");
    const kind = RESEARCH_TIER_LABELS[source.tier] || "source type not recorded";
    item.append(el("p", "rep-research-meta", `${publisher} · ${kind}${source.sourceDate ? ` · date in source ${reportDate(source.sourceDate)}` : ""}`));
    list.append(item);
  }
  box.append(list);
  return box;
}

function keyFigure(label, value, note) {
  const box = el("div", "rep-figure");
  box.append(el("strong", null, String(value)), el("span", null, label));
  if (note) box.append(el("small", null, note));
  return box;
}

function decisionReviewSection(review, { available = false, runReview = null, example = false } = {}) {
  if (example && !review) return null;
  const box = section("Optional AI check", "A separate check of whether the advice fits your answers and these results. It cannot confirm that real customers want the product, and it does not change the verdict above.");
  box.className += " rep-ai-review";
  if (review?.checks) {
    const fitCopy = {
      fits_record: ["Fits the saved run", "The AI found the verdict broadly consistent with the supplied inputs and results."],
      needs_review: ["Needs a closer look", "The AI found missing details or signals that may point in different directions."],
      overstates_record: ["May overstate the result", "The AI thinks the recommendation may claim more than this run can support."],
    };
    const actionLabel = (value) => value >= 1.5 ? "Clear next step" : value >= 0.5 ? "Say what to track" : "Add a clearer next step";
    const detailLabel = (value) => value >= 1.5 ? "Enough detail" : value >= 0.5 ? "Add more detail" : "Add key details";
    const checks = [
      ["Does the advice fit this run?", ...(fitCopy[review.checks.recommendationFit] || ["Could not classify", "Review the main recommendation directly."])],
      ["Next step", actionLabel(Number(review.checks.actionability) || 0), "Does it say what to do, what to watch, and how to decide?"],
      ["Information provided", detailLabel(Number(review.checks.inputCoverage) || 0), "Does the report use the details needed for this decision?"],
      ["Claims about customers", Number(review.checks.realWorldClaimRisk) >= 0.5 ? "Check this wording" : "No obvious overclaim found", "Checks that computer-made results are not described as proof from real customers."],
    ];
    const grid = el("div", "rep-ai-checks");
    for (const [label, result, detail] of checks) {
      const card = el("article", "rep-ai-check");
      card.append(el("strong", null, label), el("span", "rep-ai-result", result), el("p", "rep-note", detail));
      grid.append(card);
    }
    box.append(grid);
    box.append(el("p", "rep-note", `AI check saved ${review.reviewedAt ? reportDate(review.reviewedAt) : "with this report"}. This check has not been compared with what real customers did later.`));
  } else if (!example) {
    box.append(el("p", "rep-note", available
      ? "Run an optional AI check after you’ve reviewed the simulation’s own recommendation."
      : "Optional AI review is not set up on this server. Your simulation and recommendations are complete without it; ask the person who manages this app to enable the extra check."));
  }
  if (available && typeof runReview === "function") {
    const button = el("button", "button secondary rep-ai-run", review ? "Run check again" : "Check recommendation with AI");
    button.type = "button";
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.textContent = "Checking saved run…";
      try {
        const updated = await runReview();
        box.replaceWith(decisionReviewSection(updated, { available, runReview, example }));
      } catch (error) {
        button.disabled = false;
        button.textContent = review ? "Run check again" : "Check recommendation with AI";
        box.append(el("p", "rep-caveat", error.message || "The AI check could not be completed. The simulation verdict is unchanged."));
      }
    });
    box.append(button);
  }
  return box;
}

const KIND_WORD = {
  cascade: "word of mouth",
  "tipping-point": "a sudden change",
  "segment-divergence": "groups responding differently",
  friction: "a repeated simulated reason for stopping",
};

const KIND_TABLE_WORD = {
  cascade: "Word spread",
  "tipping-point": "Sudden jump",
  "segment-divergence": "Groups differed",
  friction: "Reason repeated",
};

const DEFAULT_DECISION = {
  word: "TEST",
  title: "Test the idea with real customers before committing.",
  reason: "This run can help you choose a real-world check, but it cannot prove what customers will do.",
  next: "Show the idea to five target customers and watch them try the main task.",
};

const RATE_COPY = {
  awareness: "hearing about the idea",
  trial: "trying it",
  retention: "continuing to use it",
  paid: "paying for it",
};

const lowerFirst = (text) => String(text || "").replace(/^(\p{Lu})(\p{Ll})/u, (_, first, rest) => first.toLowerCase() + rest);

/**
 * One paragraph for the front page. It says what was run, where it ended, and
 * what the log supports — in that order, because that is the order a reader
 * needs it in. No jargon a founder would have to look up.
 */
export function summaryParagraph(view, tick, findings = []) {
  const counts = stageCountsAt(view, tick);
  const active = counts.active + counts.paying;
  const total = view.agents.length;
  const days = view.ticks?.planned || view.series.length || 0;
  const day = Number.isInteger(tick) ? tick + 1 : 1;
  const sentences = [];

  sentences.push(`The simulation followed ${total} computer-made customer profile${total === 1 ? "" : "s"} for ${days} days.`);
  sentences.push(`By day ${day}, ${active} of ${total} were still using the idea, including ${counts.paying} paying; ${counts.churned} had left for good.`);
  sentences.push(String(view.brief?.proposedPricing || "").trim()
    ? "The paying count is simulated, not an actual sale."
    : "No price was entered, so the paying count is only a model assumption—not evidence anyone would pay.");

  if (findings.length) {
    const strongest = findings.find((finding) => finding.kind === "friction") || findings[0];
    const where = Number.isInteger(strongest.tick) ? ` on day ${strongest.tick + 1}` : "";
    const title = String(strongest.title || "a pattern").replace(/^day\s+\d+:\s*/i, "");
    if (strongest.kind === "friction") {
      const count = Number(strongest.weight || strongest.title?.match(/^(\d+)/)?.[1]);
      const reason = strongest.detail?.match(/[“\"]([^”\"]+)[”\"]/)?.[1];
      const repeated = count ? `${count} profiles shared this stopping point` : "Profiles shared this stopping point";
      sentences.push(reason ? `${repeated}${where}: “${reason}”.` : `${repeated}${where}.`);
    } else {
      sentences.push(`The clearest clue was ${KIND_WORD[strongest.kind] || "a pattern"}${where}: ${lowerFirst(title)}.`);
    }
  } else {
    sentences.push("No repeated behavior stood out in this run; that does not tell us whether the idea will work with real customers.");
  }
  return sentences.join(" ");
}

export function reportTick(seriesLength, requestedDay) {
  const lastTick = Math.max(0, seriesLength - 1);
  if (requestedDay === null || requestedDay === undefined || String(requestedDay).trim() === "") return lastTick;
  const requested = Number(requestedDay);
  return Number.isInteger(requested) ? Math.max(0, Math.min(requested, lastTick)) : lastTick;
}

const JOURNEY_LABELS = Object.freeze({
  trial: "Tried it",
  active: "Started using it",
  paying: "Started paying",
  lapsed: "Stopped for now",
  churned: "Left for good",
});

/** Select distinct example paths from the outcomes visible on the chosen day. */
export function selectCustomerPaths(view, tick, limit = 3) {
  const candidates = (view?.agents || []).map((agent) => ({
    agent,
    stage: stageAt(agent, tick),
    steps: (agent.changes || []).filter((change) => change.tick <= tick).length,
  }));
  const selected = [];
  const used = new Set();
  const addBest = (predicate) => {
    if (selected.length >= limit) return;
    const candidate = candidates
      .filter((item) => !used.has(item.agent.id) && predicate(item.stage))
      .sort((a, b) => b.steps - a.steps || String(a.agent.id).localeCompare(String(b.agent.id)))[0];
    if (!candidate) return;
    used.add(candidate.agent.id);
    selected.push({ ...candidate, events: [] });
  };

  addBest((stage) => stage === "paying");
  addBest((stage) => stage === "active");
  addBest((stage) => stage === "lapsed" || stage === "churned");
  while (selected.length < limit) {
    addBest((stage) => stage !== "unaware");
    if (selected.length >= limit || candidates.every((item) => used.has(item.agent.id) || item.stage === "unaware")) break;
  }
  return selected.map(({ agent, stage }) => ({ agent, stage, events: [] }));
}

/** Return the recorded stage changes and their matching simulated reasons. */
export function customerJourneySteps(agent, events = [], tick = Number.POSITIVE_INFINITY) {
  const relevant = (events || []).filter((event) => event.actor === agent?.id && event.tick <= tick);
  const reasons = new Map(relevant
    .filter((event) => event.type === "agent.decided" && event.payload?.action !== "ignore")
    .map((event) => [event.tick, String(event.payload?.reason || "")]));
  let changes = relevant
    .filter((event) => event.type === "agent.state_changed" && JOURNEY_LABELS[event.payload?.to])
    .sort((a, b) => a.tick - b.tick || (a.seq || 0) - (b.seq || 0))
    .map((event) => ({ tick: event.tick, stage: event.payload.to, reason: reasons.get(event.tick) || "" }));

  if (!changes.length) {
    changes = (agent?.changes || [])
      .filter((change) => change.tick <= tick && JOURNEY_LABELS[change.stage])
      .map((change) => ({ tick: change.tick, stage: change.stage, reason: "" }));
  }
  return changes.slice(-4).map((change) => ({
    day: change.tick + 1,
    label: JOURNEY_LABELS[change.stage],
    reason: change.reason,
  }));
}

export function reportAvailability(view) {
  if (view?.status === "complete") return null;
  if (view?.status === "running") {
    return "This simulation is still running. The results and PDF will be ready after all days finish.";
  }
  return "This simulation did not finish, so it has no final results or PDF.";
}

export function customerDataDisclosure(customerData) {
  if (!customerData?.recordCount) return "";
  const fields = (customerData.fields || []).filter((field) => field !== "feature use").join(", ") || "customer status";
  const featureUse = customerData.featureUsage
    ? "Feature-use counts come from the uploaded records where groups are large enough. They show what people used, not whether they liked it or whether it caused an outcome."
    : "The file did not include feature-by-feature use.";
  return `Starting profiles use grouped ${fields} from ${customerData.recordCount} customer records. The original rows were not kept; only grouped counts are saved with this run. All later customer choices are simulated, including feature feedback. ${featureUse} Age and broad region label groups only—they do not predict how those groups buy.`;
}

function showUnavailableReport(view) {
  const root = $("#reportRoot");
  if (!root) return;
  const print = $("#printReportBtn");
  if (print) print.disabled = true;
  root.textContent = "";
  root.setAttribute("aria-busy", "false");
  const box = el("section", "rep-section rep-unavailable");
  box.append(el("h1", null, view?.status === "running" ? "Simulation still running" : "No finished report yet"));
  box.append(el("p", "rep-caveat", reportAvailability(view)));
  const back = el("a", "rep-back", "Return to the studio");
  back.href = "/";
  box.append(back);
  root.append(box);
}

function decisionSection(decision = DEFAULT_DECISION, { direction = null, decisionRule = "", example = false } = {}) {
  const result = { ...DEFAULT_DECISION, ...(decision || {}) };
  const move = direction || {};
  const box = el("section", "rep-section rep-decision");
  const head = el("div", "rep-decision-head");
  head.append(el("h2", null, "Direction for now"));
  head.append(el("span", "rep-decision-word", move.word || result.word));
  box.append(head);
  box.append(el("h3", "rep-decision-title", move.title || result.title));
  if (move.reason) box.append(el("p", "rep-decision-why", move.reason));
  if (result.reason) {
    const basis = el("div", "rep-decision-next");
    basis.append(el("strong", null, "What the run shows"), el("p", null, result.reason));
    box.append(basis);
  }
  const next = el("div", "rep-decision-next");
  next.append(el("strong", null, "Next step"), el("p", null, result.next));
  box.append(next);
  if (result.measure) {
    const measure = el("div", "rep-decision-next");
    measure.append(el("strong", null, "What to track"), el("p", null, result.measure));
    box.append(measure);
  }
  const rule = el("div", "rep-decision-next");
  const ruleText = decisionRule || result.decisionRule || "Before testing, write down what result would make you keep, change, or pause this idea.";
  rule.append(
    el("strong", null, decisionRule ? (example ? "Example pass rule" : "Your pass rule") : "Decide before testing"),
    el("p", null, ruleText),
  );
  box.append(rule);
  box.append(el("p", "rep-decision-limit", "This is a recommendation for what to test next, not a verdict from real customers."));
  return box;
}

function founderActionsSection(triage) {
  if (!Array.isArray(triage?.actions) || !triage.actions.length) return null;
  const hasFeaturePlan = Boolean(triage.hasPivot);
  const box = section(
    hasFeaturePlan ? "What to keep, fix, and try" : "What the run suggests",
    hasFeaturePlan
      ? "Each feature has a clear next step. Simulated clues do not prove that a feature caused an outcome."
      : "Possible wins and problems are simulated clues. With no feature list, this run cannot say what to keep, change, build, or remove.",
  );
  box.className += " rep-action-summary";
  const grid = el("div", "rep-action-grid");
  for (const action of triage.actions) {
    const card = el("article", "rep-action-card");
    card.append(el("p", "rep-action-label", action.label));
    card.append(el("h3", null, action.title));
    card.append(el("p", "rep-action-why", action.why));
    const next = el("div", "rep-action-next");
    next.append(el("strong", null, "Do next"), el("p", null, action.next));
    card.append(next);
    grid.append(card);
  }
  box.append(grid);
  return box;
}

function recommendationUnavailable() {
  const box = el("section", "rep-section rep-decision rep-decision-unavailable");
  box.append(el("h2", null, "Recommendation unavailable"));
  box.append(el("p", "rep-decision-why", "The recommendation could not be loaded. Reload this report to try again; the saved run details are still below."));
  return box;
}

function degradedPolicyNotice(events = []) {
  if (!events.length) return null;
  const reasonEvents = (needle) => events.filter((item) => String(item.payload?.reason || "").includes(needle));
  const dayDescription = (items) => {
    const days = [...new Set(items
      .map((item) => item.tick ?? item.payload?.tick)
      .filter(Number.isInteger)
      .map((tick) => tick + 1))].sort((a, b) => a - b);
    if (!days.length) return "";
    if (days.length > 1 && days.every((day, index) => index === 0 || day === days[index - 1] + 1)) {
      return `on days ${days[0]}–${days[days.length - 1]}`;
    }
    if (days.length === 1) return `on day ${days[0]}`;
    return `on days ${days.slice(0, -1).join(", ")} and ${days[days.length - 1]}`;
  };
  const details = [];
  const incomplete = reasonEvents("AI response incomplete");
  if (incomplete.length) {
    const when = dayDescription(incomplete);
    details.push(`Some AI replies were incomplete${when ? ` ${when}` : ""}; those customer choices stayed unchanged.`);
  }
  const unavailable = reasonEvents("AI service unavailable");
  if (unavailable.length) {
    const when = dayDescription(unavailable);
    details.push(`AI stopped responding${when ? ` ${when}` : ""}; simple rules finished those days.`);
  }
  const limited = reasonEvents("AI request limit reached");
  if (limited.length) {
    const when = dayDescription(limited);
    details.push(`The AI request limit was reached${when ? ` ${when}` : ""}; simple rules finished those days.`);
  }
  const budget = reasonEvents("call budget reached");
  if (budget.length) {
    const when = dayDescription(budget);
    details.push(`The run used its AI call allowance${when ? ` ${when}` : ""}; remaining planned replies used simple rules.`);
  }
  const messageWriting = reasonEvents("AI message writing unavailable");
  if (messageWriting.length) {
    const when = dayDescription(messageWriting);
    details.push(`AI could not write some customer messages${when ? ` ${when}` : ""}; the run kept the simple messages.`);
  }
  if (!details.length) return null;
  return el("p", "rep-caveat rep-degraded", "AI run note: " + details.join(" ") + " Treat these patterns as questions to check with real customers, not a final verdict.");
}

function customerJourneysSection(paths = [], tick = 0) {
  const box = section("Example customer paths", "A few computer-made profiles from this run. Their names and reasons are generated, not interview feedback.");
  box.className += " rep-customer-paths";
  if (!paths.length) {
    box.append(el("p", "rep-note", `No example customer moved beyond hearing about the idea by day ${tick + 1}.`));
    return box;
  }

  const grid = el("div", "rep-path-grid");
  for (const path of paths) {
    const agent = path.agent || {};
    const card = el("article", "rep-customer-path");
    const head = el("div", "rep-path-head");
    head.append(el("strong", null, agent.name || "Example customer"));
    head.append(el("span", "rep-path-status", STAGE_LABELS[path.stage] || "Example path"));
    card.append(head);
    const context = [agent.segmentName, agent.region ? `Region: ${agent.region.replaceAll("-", " ")}` : agent.city, agent.customerType || agent.occupation].filter(Boolean).join(" · ");
    if (context) card.append(el("p", "rep-path-context", context));

    const steps = customerJourneySteps(agent, path.events, tick);
    if (steps.length) {
      const list = el("ol", "rep-journey-steps");
      for (const step of steps) {
        const item = el("li", "rep-journey-step");
        item.append(el("strong", null, `Day ${step.day} · ${step.label}`));
        if (step.reason) {
          item.append(el("small", null, "Computer-generated reason"));
          item.append(el("p", null, step.reason));
        }
        list.append(item);
      }
      card.append(list);
    } else {
      card.append(el("p", "rep-note", "No later change was recorded for this person by the selected day."));
    }
    grid.append(card);
  }
  box.append(grid);
  return box;
}

function findingCard(finding, repeatedGuidance = false) {
  const card = el("article", "rep-finding");
  const head = el("div", "rep-finding-head");
  head.append(el("span", "rep-finding-kind", KIND_WORD[finding.kind] || "pattern"));
  head.append(el("strong", null, finding.title || "Untitled pattern"));
  card.append(head);
  if (finding.detail) card.append(el("p", "rep-finding-detail", finding.detail));
  const foot = el("div", "rep-finding-foot");
  if (Number.isInteger(finding.tick)) foot.append(el("span", null, `Day ${finding.tick + 1}`));
  if (finding.eventSeqs?.length) foot.append(el("span", null, `${finding.eventSeqs.length} linked updates shown`));
  card.append(foot);
  if (finding.nextTest) {
    const test = el("div", "rep-finding-test");
    if (repeatedGuidance) {
      test.append(el("p", null, "Use the same customer check described above. This is a separate clue to compare with what real customers do."));
    } else {
      test.append(el("b", null, "Next customer check"));
      test.append(el("p", null, finding.nextTest));
      if (finding.measure) {
        test.append(el("b", "rep-guide-label", "What to track"));
        test.append(el("p", null, finding.measure));
      }
      if (finding.decisionRule) {
        test.append(el("b", "rep-guide-label", "Decide before testing"));
        test.append(el("p", null, finding.decisionRule));
      }
    }
    card.append(test);
  }
  return card;
}

function findingsSection(findings) {
  const box = section("Patterns in this run", "These are clues from a simulation. Check them with real customers before making a decision.");
  box.className += " rep-findings";
  if (!findings.length) {
    box.append(el("p", "rep-note", "No clear pattern showed up in this run. Talk with real customers or try a small real-world test before deciding what it means."));
    return box;
  }
  const guidanceSeen = new Set();
  for (const finding of findings) {
    const guidance = JSON.stringify([finding.nextTest, finding.measure, finding.decisionRule].map((value) => String(value || "").trim()));
    const repeatedGuidance = Boolean(finding.nextTest && guidanceSeen.has(guidance));
    if (finding.nextTest) guidanceSeen.add(guidance);
    box.append(findingCard(finding, repeatedGuidance));
  }
  return box;
}

function triageSection(triage) {
  if (!triage) return null;
  const legacyCurrent = [...(triage.keep || []), ...(triage.narrow || [])].filter((line) => line.source === "current").map((line) => ({
    text: line.text,
    verdict: "TEST BEFORE CUTTING",
    rationale: line.why,
    nextStep: "Ask real target customers to try this feature before deciding whether to keep or remove it.",
  }));
  const legacyProposed = (triage.remove || []).filter((line) => line.source === "future").map((line) => ({
    text: line.text,
    verdict: "NOT TESTED",
    rationale: line.why,
    nextStep: "Compare this idea with today's offer using real target customers.",
  }));
  const review = triage.planReview || { current: legacyCurrent, proposed: legacyProposed };
  const hasCurrent = Boolean(String(triage.current || "").trim()) || (review.current || []).length > 0;
  const hasProposed = Boolean(String(triage.future || "").trim()) || (review.proposed || []).length > 0;
  const hasPlan = Boolean(triage.hasPivot || hasCurrent || hasProposed);
  const title = hasCurrent && !hasProposed
    ? "Current feature review"
    : hasCurrent && hasProposed
      ? "Current features and proposed change"
      : hasProposed
        ? "Proposed idea review"
        : "Feature and idea suggestions";
  const box = section(title, triage.sentence || "");
  box.className += " rep-triage";
  if (!hasPlan) {
    box.append(el("p", "rep-note", "No current features or next idea were entered. Add them in the next run to get advice on what to keep, change, or test."));
    return box;
  }
  const bucket = (title, note, lines, emptyText) => {
    const group = el("div", "rep-bucket");
    group.append(el("h3", null, `${title} · ${lines.length}`));
    group.append(el("p", "rep-note", note));
    if (!lines.length) {
      group.append(el("p", "rep-bucket-empty", emptyText));
      return group;
    }
    const list = el("ul", "rep-bucket-list");
    for (const line of lines) {
      const item = el("li", "rep-plan-item");
      const head = el("div", "rep-plan-head");
      head.append(el("strong", null, line.text));
      head.append(el("span", "rep-plan-verdict", featureVerdictLabel(line.verdict)));
      item.append(head);
      const rationale = el("div", "rep-plan-rationale");
      rationale.append(el("p", null, line.rationale || line.why || "The run does not give a clear answer for this item."));
      item.append(rationale);
      if (line.observedUse?.note) item.append(el("p", "rep-note", line.observedUse.note));
      const clues = [line.clue, line.secondaryClue].filter(Boolean);
      for (const [index, clue] of clues.entries()) {
        const clueBox = el("div", "rep-plan-clue");
        clueBox.append(el("strong", null, index === 0 ? "Simulation clue" : "Another simulation clue"));
        clueBox.append(el("p", null, clue.title || clue.detail || "A related pattern appeared in the run."));
        if (clue.detail && clue.title) clueBox.append(el("p", "rep-plan-detail", clue.detail));
        item.append(clueBox);
      }
      const next = el("div", "rep-plan-next");
      next.append(el("strong", null, "Do next"), el("p", null, line.nextStep || "Check this with real target customers before deciding."));
      item.append(next);
      list.append(item);
    }
    group.append(list);
    return group;
  };

  if (hasCurrent || hasProposed) {
    box.append(bucket("What customers can use today", "These verdicts point to what is worth checking next. They do not prove that a feature works or fails.", review.current || [], "No current features were listed."));
  }
  const simulatedChange = (review.proposed || []).some((item) => item.verdict === "SCENARIO ONLY");
  if (hasProposed) {
    box.append(bucket(
      simulatedChange ? (hasCurrent ? "Change to compare · what-if only" : "Proposed idea · what-if only") : (hasCurrent ? "Change to compare · not tested" : "Proposed idea · not tested"),
      simulatedChange ? "The run changed general customer-response assumptions using this name; it did not model the feature itself. Compare this what-if with the original, then check it with customers." : "This change was not tested in the run. Compare it with the current version before deciding whether to build it.",
      review.proposed || [],
      "No proposed change was listed.",
    ));
  }
  box.append(el("p", "rep-caveat", "This run alone is not enough reason to remove a feature. Check it with real customers before deciding."));
  return box;
}

function rangeCount(value, total) {
  if (!Number.isFinite(value?.median)) return "Not available";
  const middle = Math.round(value.median);
  const low = Number.isFinite(value.low) ? Math.round(value.low) : middle;
  const high = Number.isFinite(value.high) ? Math.round(value.high) : middle;
  return `${middle} of ${total} · range ${low}–${high}`;
}

function rangePercent(value) {
  if (!Number.isFinite(value?.median)) return "Not available";
  const middle = Math.round(value.median);
  const low = Number.isFinite(value.low) ? Math.round(value.low) : middle;
  const high = Number.isFinite(value.high) ? Math.round(value.high) : middle;
  return `${middle}% · range ${low}–${high}%`;
}

function pairedDifferenceLabel(value, unit) {
  if (!value?.n || !Number.isFinite(value.median)) return "Not enough comparisons using the same example customers to show a range";
  const signed = (number) => `${number > 0 ? "+" : ""}${Math.round(number)}`;
  const withUnit = (number) => `${signed(number)} ${Math.abs(Math.round(number)) === 1 ? unit : `${unit}s`}`;
  return `${withUnit(value.median)} · observed range ${withUnit(value.low)} to ${withUnit(value.high)}`;
}

function repeatRangeSection(view) {
  const ensemble = view.ensemble;
  if (!ensemble?.count) return null;

  const scenario = ensemble.scenario;
  const isChanged = Boolean(scenario?.interventions?.length);
  const box = section(
    isChanged ? `Results across ${ensemble.count} repeats of this change` : `Results across ${ensemble.count} repeats`,
    `The middle result and smallest-to-largest range across ${ensemble.count} practice runs with the same setup.`,
  );
  const facts = el("dl", "rep-facts");
  for (const [label, metric, format] of [
    ["Using it on the last day", "day30Active", (value) => rangePercent(value)],
    ["Paying on the last day", "day30Paying", (value) => rangeCount(value, view.agents.length)],
  ]) {
    const row = el("div");
    row.append(el("dt", null, label), el("dd", null, format(ensemble.headline?.[metric])));
    facts.append(row);
  }
  box.append(facts);

  if (isChanged) {
    const changes = scenario.interventions.map((item) => {
      const detail = String(item.detail || item.label || "the saved change").replace(/[.!?]+$/, "");
      const startTick = Number.isInteger(item.startTick) ? item.startTick : scenario.forkTick;
      const start = Number.isInteger(startTick) ? ` from day ${startTick + 1}` : "";
      return `${detail}${start}`;
    }).filter(Boolean).join("; ");
    box.append(el("p", "rep-note", `These repeats included ${changes || "the saved change"}.`));
  }
  const paired = ensemble.pairedComparison;
  if (isChanged && paired?.count) {
    box.append(el("h3", null, `Change from the original in ${paired.count} comparisons using the same example customers`));
    box.append(el("p", "rep-note", "Both versions used the same computer-made customer profiles and starting conditions."));
    const differences = el("dl", "rep-facts");
    for (const [label, metric, unit] of [
      ["Still using it on the last day", "day30Active", "percentage point"],
      ["Paying on the last day", "day30Paying", "customer"],
    ]) {
      const row = el("div");
      row.append(el("dt", null, label), el("dd", null, pairedDifferenceLabel(paired.metrics?.[metric], unit)));
      differences.append(row);
    }
    box.append(differences);
    box.append(el("p", "rep-caveat", `This shows the smallest and largest change across ${paired.count} comparisons. Both versions started with the same computer-made customer examples. These model results are not proof about real customers or the market.`));
  } else if (isChanged) {
    box.append(el("p", "rep-caveat", "These repeat runs include only the changed version. The original was not run with those same example customers, so this report cannot compare the two."));
  }
  // A paired difference has its own model-only disclaimer above; otherwise
  // explain what the absolute repeat range does and does not represent.
  if (!isChanged || !paired?.count) {
    box.append(el("p", "rep-caveat", "This range shows variation between computer runs. It is not a range for real customers or the market."));
  }
  return box;
}

function resultsByGroupSection(view, tick) {
  const groups = view.segments.length ? view.segments : [{ id: "all", name: "All customers" }];
  const repeatedDay = view.ensemble?.cohortTicks?.find((entry) => entry.tick === tick);
  const box = section(
    "Results by customer group",
    `What happened by day ${tick + 1} in each customer group. These customer groups are computer-made examples, not a survey. Repeating the same setup shows how much results can vary for each group.`,
  );
  const grid = el("div", "rep-cohort-grid");
  for (const group of groups) {
    const members = view.agents.filter((agent) => group.id === "all" || agent.segmentId === group.id);
    const counts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
    for (const agent of members) counts[stageAt(agent, tick)] += 1;
    const using = counts.active + counts.paying;
    const card = el("article", "rep-cohort");
    card.append(el("h3", null, group.name));
    card.append(el("p", null, `${members.length} computer-made profiles`));
    card.append(el("p", null, `Day ${tick + 1}: ${using} of ${members.length} still using (${Math.round(using / Math.max(1, members.length) * 100)}%); ${counts.paying} of ${members.length} paying.`));
    const repeated = repeatedDay?.cohorts?.find((entry) => entry.id === group.id);
    if (repeated && view.ensemble?.count) {
      const fmt = (range, action) => {
        const low = Math.floor(range.low);
        const high = Math.ceil(range.high);
        if (low === 0 && high === 0) return `no one ${action} in any repeat run`;
        if (low === high) return `${low} of ${members.length} ${action} in all ${view.ensemble.count} repeat runs`;
        return `${low}–${high} of ${members.length} ${action}`;
      };
      card.append(el("p", null, `Across ${view.ensemble.count} repeat runs: ${fmt(repeated.stillUsing, "still using it")}; ${fmt(repeated.paying, "paying")}.`));
    } else if (view.ensemble?.count) {
      card.append(el("p", null, "Group ranges are unavailable for these saved repeats."));
    } else {
      card.append(el("p", null, "No repeat runs yet, so this run cannot show how much the group result changes."));
    }
    grid.append(card);
  }
  box.append(grid);
  return box;
}

function finiteMetric(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function branchComparisonSection(view, comparison) {
  if (!view.branch) return null;

  const changeName = view.branch.label || "The selected change";
  const startDay = Number.isInteger(view.branch.forkTick) ? view.branch.forkTick + 1 : null;
  const box = section("How the change compared with the original");
  box.className += " rep-compare";
  box.append(el("p", "rep-note", `${changeName}${startDay ? ` · starts on day ${startDay}` : ""}`));

  if (!comparison?.metrics?.length) {
    box.append(el("p", "rep-caveat", "The original run could not be loaded, so this report cannot show a side-by-side comparison. Reload the report to try again."));
    return box;
  }

  const metrics = new Map(comparison.metrics.map((row) => [row.metric, row]));
  const definitions = [
    { key: "day30Active", title: "Still using it on day 30", unit: "percentage points", format: (value) => `${Math.round(value)}%` },
    { key: "day30Paying", title: "Paying on day 30", unit: "example customers", format: (value) => String(Math.round(value)) },
  ];
  const grid = el("div", "rep-compare-grid");
  let shown = 0;
  for (const definition of definitions) {
    const metric = metrics.get(definition.key);
    const baseline = finiteMetric(metric?.baseline);
    const variant = finiteMetric(metric?.variant);
    if (baseline === null || variant === null) continue;
    const card = el("div", "rep-compare-metric");
    card.append(el("h3", null, definition.title));
    const values = el("p", "rep-compare-values");
    values.append(
      el("span", null, `Original ${definition.format(baseline)}`),
      el("span", "rep-compare-arrow", "→"),
      el("span", null, `Changed ${definition.format(variant)}`),
    );
    const measuredDelta = finiteMetric(metric.delta);
    const delta = measuredDelta === null ? variant - baseline : measuredDelta;
    const deltaLabel = delta === 0 ? "No change" : `${delta > 0 ? "+" : ""}${Math.round(delta)} ${definition.unit}`;
    card.append(values, el("p", "rep-compare-delta", deltaLabel));
    grid.append(card);
    shown += 1;
  }
  if (!shown) {
    box.append(el("p", "rep-caveat", "The original run loaded, but it does not contain comparable day 30 results."));
    return box;
  }
  box.append(grid);
  box.append(el("p", "rep-caveat", view.ensemble?.pairedComparison?.count
    ? "This card shows one pair of computer-made runs. The repeat section below compares both versions across the same profiles and starting conditions. Check the difference with real customers before treating it as a product effect."
    : "This is one pair of computer-made runs. It shows what happened under the changed assumption in this run; it does not prove a real feature effect. Repeat both versions and check them with real customers before treating the difference as reliable."));
  return box;
}

function render(view, tick, extra = {}) {
  const root = $("#reportRoot");
  if (!root) throw new Error("The report page has no root element.");
  document.title = `${view.startupName} — CrucibleFish report`;
  root.textContent = "";
  root.setAttribute("aria-busy", "false");
  if (reportAvailability(view)) {
    showUnavailableReport(view);
    return;
  }

  const counts = stageCountsAt(view, tick);
  const active = counts.active + counts.paying;
  const total = view.agents.length;
  const lastTick = Math.max(0, (view.ticks?.completed || view.series.length || 1) - 1);
  const day = tick + 1;
  const findings = extra.findings || view.findings || [];
  const triage = extra.triage || null;

  // Header. Only what a reader needs to place the run; the rest is provenance.
  const head = el("header", "rep-head");
  const exampleLabel = view.demoKind === "illustrative" ? "Illustrative example" : "Worked example";
  head.append(el("p", "rep-kicker", view.fixture ? exampleLabel : view.legacy ? "Older run" : view.demo ? "Sample run" : "Saved run"));
  head.append(el("h1", null, view.startupName));
  head.append(el("p", "rep-pitch", view.brief.oneLinePitch || "No pitch recorded."));
  head.append(el("p", "rep-caveat rep-caveat-inline", "These are example customers created by a computer. This is not customer research, a sales forecast, or a measure of the market."));
  const facts = el("dl", "rep-facts");
  for (const [label, value] of [
    ["Your focus", decisionFocusLabel(view.brief.decisionFocus)],
    ["First customer", view.brief.targetCustomer],
    ["First useful task", view.brief.firstUsefulTask],
    ["What customers do today", view.brief.currentWorkaround],
    ["Where", view.brief.targetGeography],
    ["Buyer or approver", view.brief.buyerRole],
    ["How the business makes money", view.brief.businessModel],
    ["Price", view.brief.proposedPricing],
    ["Days in this run", view.ticks?.planned],
    ["Results through day", `${day} of ${lastTick + 1}`],
  ]) {
    if (!value && value !== 0) continue;
    const row = el("div");
    row.append(el("dt", null, label), el("dd", null, String(value)));
    facts.append(row);
  }
  head.append(facts);
  root.append(head);
  const degradedNotice = degradedPolicyNotice(extra.degradedEvents);
  if (degradedNotice) root.append(degradedNotice);

  if (extra.triageError) root.append(recommendationUnavailable());
  else root.append(decisionSection(triage?.decision || DEFAULT_DECISION, {
    direction: triage?.direction,
    decisionRule: view.brief?.realWorldTestRule || "",
    example: Boolean(view.fixture),
  }));

  const aiReview = decisionReviewSection(extra.decisionReview || view.decisionReview, {
    available: Boolean(extra.decisionsAvailable) && !view.demo && !view.fixture,
    runReview: extra.runDecisionReview,
    example: Boolean(view.demo || view.fixture),
  });
  if (aiReview) root.append(aiReview);

  const branchComparison = branchComparisonSection(view, extra.comparison);
  if (branchComparison) root.append(branchComparison);

  // The paragraph a reader can quote without having read the rest.
  const summary = section("Summary");
  summary.append(el("p", "rep-lead", summaryParagraph(view, tick, findings)));
  const sampleNotes = [];
  if (!view.brief.firstUsefulTask) sampleNotes.push("No first task was entered, so the suggested customer test stays general rather than checking a specific result.");
  if (view.assumptionOnly) sampleNotes.push("Customer groups are general examples. Your research and public information do not change them yet.");
  if (!view.customerData && view.sampling?.disclosure) sampleNotes.push(view.sampling.disclosure);
  if (sampleNotes.length) summary.append(el("p", "rep-caveat", sampleNotes.join(" ")));
  if (view.customerData) summary.append(el("p", "rep-caveat", customerDataDisclosure(view.customerData)));
  // Which rates were measured and which were assumed, said on the first page,
  // because it is the difference between a finding and a guess with a number.
  const reference = view.referenceClass;
  if (reference) {
    const measured = reference.measured || [];
    const measuredText = measured.map((key) => RATE_COPY[key] || key).join(", ");
    summary.append(el("p", "rep-note", measured.length
      ? `Your numbers replaced the starting estimates for ${measuredText}. Other starting numbers are still estimates.`
      : view.customerData
        ? "Your file shaped the starting customer mix. Later customer choices are simulated."
        : "Starting numbers are estimates. Your data did not replace any of them."));
  }
  root.append(summary);

  // Keep the headline counts with the summary so the printed report does not
  // strand its only numeric recap on a mostly empty final page.
  const numbers = section("The run at a glance", `Results through day ${day}. One run shows one possible outcome; repeat runs show how much results can vary.`);
  numbers.className += " rep-run-glance";
  const figures = el("div", "rep-figures");
  figures.append(
    keyFigure("still using", active, `${Math.round((active / Math.max(1, total)) * 100)}% of ${total}, including paying customers`),
    keyFigure("paying", counts.paying, "customers"),
    keyFigure("left for good", counts.churned, "customers"),
  );
  const peak = view.series.reduce((best, entry) => (entry.activeShare > (best?.activeShare ?? -1) ? entry : best), null);
  if (peak) figures.append(keyFigure("best day", peak.tick + 1, `${Math.round(peak.activeShare * 100)}% still using it, including paying customers`));
  numbers.append(figures);
  root.append(numbers);

  // A listed plan gets a per-feature review below. The four category cards
  // repeat those same actions, so keep the summary cards for runs without a plan.
  const founderActions = triage?.hasPivot ? null : founderActionsSection(triage);
  if (founderActions) root.append(founderActions);

  root.append(customerJourneysSection(extra.customerJourneys || [], tick));

  const triageBox = triageSection(triage);
  if (triageBox) root.append(triageBox);

  root.append(findingsSection(findings));
  root.append(publicResearchSection(view.publicResearch));

  const repeats = repeatRangeSection(view);
  if (repeats) root.append(repeats);

  // Limits after the substance, and before the tables.
  const limits = section("What this is, and what it is not");
  limits.className += " rep-limits";
  limits.append(el("p", "rep-note", "These are example customers created by a computer; they are not people we interviewed or observed. The results are not a sales forecast or verified market data. Use them to plan what to check with real customers."));
  const caveat = view.summary?.cleanliness;
  if (caveat && caveat.consistent === false) {
    limits.append(el("p", "rep-caveat", caveat.note || "This run contains returns to activity with no recorded cause."));
  }
  if (view.fixture) {
    limits.append(el("p", "rep-caveat", "This worked example uses simple rules. Its customer responses and reasons are generated for the example."));
  }
  if (view.legacy) {
    limits.append(el("p", "rep-caveat", "This older run has three saved checkpoints instead of a day-by-day history, so some timeline and comparison features are unavailable."));
  }
  root.append(limits);

  root.append(resultsByGroupSection(view, tick));

  // Stage table.
  const stages = section("Detailed customer status", `The full status counts for each group on day ${day}.`);
  stages.className += " rep-detail-table";
  const rows = (view.segments.length ? view.segments : [{ id: "all", name: "All customers" }]).map((segment) => {
    const members = view.agents.filter((agent) => segment.id === "all" || agent.segmentId === segment.id);
    const stageCounts = Object.fromEntries(STAGES.map((stage) => [stage, 0]));
    for (const agent of members) stageCounts[stageAt(agent, tick)] += 1;
    return [segment.name, members.length, ...STAGES.map((stage) => stageCounts[stage]), stageCounts.active + stageCounts.paying];
  });
  stages.append(table(
    "Computer-made profiles by group and status",
    ["Group", "Profiles", ...STAGES.map((stage) => stage === "active" ? "Using, not paying" : STAGE_LABELS[stage]), "Still using, including paying"],
    rows,
    ["All", total, ...STAGES.map((stage) => counts[stage]), active],
  ));
  stages.append(el("p", "rep-note", "Status shows whether each computer-made profile has heard of the idea, tried it, uses or pays for it, stopped for now, or left for good. This is generated behavior, not survey feedback."));
  root.append(stages);

  // Appendix: the day-by-day numbers, out of the way of the explanation and PDF summary.
  const appendix = section("Daily totals", "Day-by-day numbers for anyone who wants to check the details.");
  appendix.className += " rep-appendix";
  appendix.append(table(
    "Customer status each day",
    ["Day", "Still using, including paying", "Paying", "Stopped for now", "Left for good", "Patterns"],
    view.series.map((entry) => {
      const dayCounts = stageCountsAt(view, entry.tick);
      const dayFindings = findings.filter((finding) => finding.tick === entry.tick);
      const dayPatterns = [...new Set(dayFindings.map((finding) => KIND_TABLE_WORD[finding.kind] || "Pattern"))];
      return [`Day ${entry.tick + 1}`, dayCounts.active + dayCounts.paying, dayCounts.paying, dayCounts.lapsed, dayCounts.churned, dayPatterns.length ? dayPatterns.join(", ") : "—"];
    }),
  ));
  root.append(appendix);

  // Legacy extras.
  if (view.threads?.length) {
    const threads = section("Earlier discussion notes", "These notes were collected before the customer run. They are background, not observed customer behavior.");
    const list = el("ul", "rep-list");
    for (const thread of view.threads) {
      const item = el("li");
      item.append(el("strong", null, thread.postTitleOrHook || thread.threadId));
      item.append(el("span", null, ` — round ${thread.round}, ${thread.authorName}, ${thread.sentiment}`));
      if (thread.postBody) item.append(el("p", null, thread.postBody));
      list.append(item);
    }
    threads.append(list);
    root.append(threads);
  }

  if (view.critique?.executiveDiagnosis) {
    const critique = section("AI feedback", "Generated by AI. Check each claim with its original source.");
    critique.append(el("p", "rep-note", view.critique.executiveDiagnosis));
    if (view.critique.recommendedGodsEyePivotSummary) {
      critique.append(el("p", "rep-caveat", `Suggested change, not tested: ${view.critique.recommendedGodsEyePivotSummary}`));
    }
    root.append(critique);
  }

  const provenance = el("footer", "rep-foot");
  provenance.append(el("p", null, "This report was made on this computer from the saved run. No AI request was used to write it."));
  root.append(provenance);

  const print = $("#printReportBtn");
  if (print) print.disabled = false;
}

async function boot() {
  const root = $("#reportRoot");
  const print = $("#printReportBtn");
  if (print) print.addEventListener("click", () => window.print());
  if (!root) return;
  if (!runId) {
    root.setAttribute("aria-busy", "false");
    root.textContent = "";
    root.append(el("p", "rep-note", "No run selected. Open a run in the studio and choose Report."));
    return;
  }
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/view`);
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "That run could not be read.");
    const view = await response.json();
    if (reportAvailability(view)) {
      showUnavailableReport(view);
      return;
    }
    let degradedEvents = [];
    try {
      const log = await fetch("/api/runs/" + encodeURIComponent(runId) + "/log?limit=1000&type=policy.degraded");
      if (log.ok) degradedEvents = (await log.json()).events || [];
    } catch { /* The saved report remains useful without this optional warning. */ }
    let triage = null;
    let triageError = false;
    try {
      const answer = await fetch(`/api/runs/${encodeURIComponent(runId)}/triage`);
      if (!answer.ok) throw new Error("The recommendation could not be loaded.");
      triage = await answer.json();
    } catch {
      triageError = true;
    }
    let comparison = null;
    if (view.branch?.parentRunId) {
      try {
        const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/compare`);
        if (response.ok) comparison = await response.json();
      } catch { /* The rest of the report remains available if the original cannot be loaded. */ }
    }
    const tick = reportTick(view.series.length, params.get("tick"));
    const customerPaths = selectCustomerPaths(view, tick);
    const customerJourneys = await Promise.all(customerPaths.map(async (path) => {
      try {
        const url = `/api/runs/${encodeURIComponent(runId)}/log?actor=${encodeURIComponent(path.agent.id)}&limit=500`;
        const response = await fetch(url);
        if (!response.ok) return path;
        const data = await response.json();
        return { ...path, events: data.events || [] };
      } catch {
        return path;
      }
    }));
    let decisionsAvailable = false;
    try {
      const config = await fetch("/api/config");
      if (config.ok) decisionsAvailable = Boolean((await config.json()).hasDecisionsKey);
    } catch { /* The report still works if optional provider settings are unavailable. */ }
    const runDecisionReview = async () => {
      const answer = await fetch(`/api/runs/${encodeURIComponent(runId)}/decision-review`, { method: "POST" });
      const body = await answer.json().catch(() => ({}));
      if (!answer.ok) throw new Error(body.error || "The AI check could not be completed. The simulation verdict is unchanged.");
      return body.review;
    };
    render(view, tick, { triage, triageError, degradedEvents, customerJourneys, comparison, decisionsAvailable, runDecisionReview });
  } catch (error) {
    root.setAttribute("aria-busy", "false");
    root.textContent = "";
    root.append(el("p", "rep-caveat", error.message));
  }
}

// Only boot in a browser; the renderer itself is importable for tests.
if (typeof document !== "undefined" && typeof location !== "undefined") boot();

export { render, table, keyFigure };
