import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { INTAKE_QUESTIONS, intakeQuestionsForBrief } from "../lib/intake.mjs";

const h = React.createElement;
const EMPTY_BRIEF = {
  startupName: "", oneLinePitch: "", targetCustomer: "", currentWorkaround: "",
  buyerRole: "", proposedPricing: "", currentPlan: "", firstUsefulTask: "",
  realWorldTestRule: "", decisionQuestion: "", decisionFocus: "idea",
  targetGeography: "", websiteUrl: "", businessModel: "",
};
const STEPS = ["Idea", "Evidence", "Report", "Track record"];

function jsonRequest(url, method = "GET", body) {
  return fetch(url, {
    method,
    headers: body ? { "content-type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  }).then(async (response) => {
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Request failed (${response.status}).`);
    return payload;
  });
}

function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `US$${number.toFixed(number < 0.1 ? 4 : 2)}` : "Unavailable";
}

function formatPct(value) {
  return Number.isFinite(Number(value)) ? `${Math.round(Number(value) * 100)}%` : "Not available";
}

function categorize(item) {
  const text = `${item.title || ""} ${item.text || item.quote || ""}`.toLowerCase();
  if (/\$|₱|php|sgd|myr|idr|thb|price|cost|subscription|per month|per year/.test(text)) return "Price";
  if (/alternative|instead|use .*today|competitor|spreadsheet|workaround|switch/.test(text)) return "Alternatives";
  if (/trend|search interest|pageviews|attention|popular/.test(text)) return "Trends";
  return "Customer problems";
}

function sourceDate(item) {
  const date = item.publishedAt || item.date;
  if (!date) return "Publication date unknown";
  const parsed = Date.parse(date);
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleDateString() : String(date);
}

function sourceLabel(item) {
  return item.reliability || item.tier || item.sourceType || item.source || "Community source";
}

const EVIDENCE_SOURCE_LABELS = Object.freeze({
  wikimedia: "Wikipedia trends",
  "itunes-search": "App Store search",
  hackernews: "Hacker News",
  firecrawl: "Firecrawl wider-web search",
});

function useV2Data() {
  const [config, setConfig] = useState(null);
  const [runs, setRuns] = useState([]);
  const [track, setTrack] = useState(null);
  const [quality, setQuality] = useState(null);
  const [loadError, setLoadError] = useState("");
  const reload = async () => {
    const results = await Promise.allSettled([
      jsonRequest("/api/v2/config"), jsonRequest("/api/v2/runs"),
      jsonRequest("/api/v2/track-record"), jsonRequest("/api/v2/quality"),
    ]);
    if (results[0].status === "fulfilled") setConfig(results[0].value);
    if (results[1].status === "fulfilled") setRuns(results[1].value.runs || []);
    if (results[2].status === "fulfilled") setTrack(results[2].value);
    if (results[3].status === "fulfilled") setQuality(results[3].value);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) setLoadError(failed.reason.message);
    else setLoadError("");
  };
  useEffect(() => { reload(); }, []);
  return { config, runs, track, quality, loadError, reload };
}

function App() {
  const { config, runs, track, quality, loadError, reload } = useV2Data();
  const [view, setView] = useState("idea");
  const [brief, setBrief] = useState(EMPTY_BRIEF);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [taskAnswer, setTaskAnswer] = useState("");
  const [featureAnswer, setFeatureAnswer] = useState("");
  const [passAnswer, setPassAnswer] = useState("");
  const [chat, setChat] = useState([{ role: "assistant", text: "Let’s get the idea clear before looking for evidence." }]);
  const [unknowns, setUnknowns] = useState([]);
  const [includeWiderSearch, setIncludeWiderSearch] = useState(false);
  const [budgetRunId, setBudgetRunId] = useState("");
  const [intakeDone, setIntakeDone] = useState(false);
  const [editingKey, setEditingKey] = useState("");
  const [evidencePlan, setEvidencePlan] = useState(null);
  const [evidenceSearched, setEvidenceSearched] = useState(false);
  const [evidenceSources, setEvidenceSources] = useState([]);
  const [items, setItems] = useState([]);
  const [series, setSeries] = useState([]);
  const [review, setReview] = useState(null);
  const [overrideEvidence, setOverrideEvidence] = useState(false);
  const [runId, setRunId] = useState("");
  const [simulation, setSimulation] = useState(null);
  const [original, setOriginal] = useState(null);
  const [versions, setVersions] = useState([]);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [manualEvidenceOpen, setManualEvidenceOpen] = useState(false);
  const [manualUrl, setManualUrl] = useState("");
  const [manualQuote, setManualQuote] = useState("");
  const [manualBusy, setManualBusy] = useState(false);
  const [verifyingEvidenceId, setVerifyingEvidenceId] = useState("");
  const [followup, setFollowup] = useState("");
  const [answerCard, setAnswerCard] = useState(null);
  const [whatIfKind, setWhatIfKind] = useState("price");
  const [whatIfValue, setWhatIfValue] = useState("");
  const [featureAction, setFeatureAction] = useState("add");
  const [featureTarget, setFeatureTarget] = useState("");
  const [realFormOpen, setRealFormOpen] = useState(false);
  const [realResultStatus, setRealResultStatus] = useState("");
  const [realForm, setRealForm] = useState({ testType: "landing-page", sampleSize: "", startDate: "", endDate: "", source: "", exposed: "", signups: "", payments: "", interviews: "", positiveInterviews: "", actualPrice: "", currency: "PHP" });
  const [demo, setDemo] = useState(null);
  const [demoLoading, setDemoLoading] = useState(false);

  const intakeQuestions = useMemo(() => intakeQuestionsForBrief(brief), [brief.oneLinePitch, brief.targetCustomer, brief.businessModel]);
  const currentQuestion = intakeQuestions[questionIndex];
  const chosenPreset = config?.presets?.find((row) => row.preset === "quick");
  const waitingForReview = progress?.status === "awaiting-review" && Boolean(review);
  const selectedItems = items.filter((item) => item.removed !== true && item.included !== false && item.quoteEligible !== false);

  const setBriefField = (key, value) => setBrief((current) => ({ ...current, [key]: value }));

  const submitIntakeAnswer = (event) => {
    event?.preventDefault?.();
    if (!currentQuestion) return;
    if (currentQuestion.key === "currentPlan") {
      const features = featureAnswer.split(/\r?\n|;|•/).map((row) => row.replace(/^\s*(?:[-*+]|\d+[.)])\s*/, "").trim()).filter((row) => row.length >= 3);
      if (!taskAnswer.trim()) return setError("Add the first useful customer task.");
      if (!features.length) return setError("Add at least one feature customers can use today.");
      if (features.length > 5 || features.some((row) => row.length > 200)) return setError("Add up to five features, each 200 characters or fewer.");
      const text = `First useful task: ${taskAnswer.trim()}\nFeatures: ${features.join("; ")}`;
      setBriefField("firstUsefulTask", taskAnswer.trim());
      setBriefField("currentPlan", features.join("\n"));
      const nextQuestions = intakeQuestionsForBrief({
        ...brief, firstUsefulTask: taskAnswer.trim(), currentPlan: features.join("\n"),
      });
      const nextIndex = questionIndex + 1;
      if (nextIndex >= nextQuestions.length) setIntakeDone(true);
      else setQuestionIndex(nextIndex);
      setChat((rows) => [...rows, { role: "user", text }]);
      setTaskAnswer(""); setFeatureAnswer("");
    } else if (currentQuestion.decision) {
      setBriefField("decisionQuestion", answer.trim());
      setBriefField("realWorldTestRule", passAnswer.trim());
      setChat((rows) => [...rows,
        { role: "user", text: `${answer.trim() || "Decision still open"}${passAnswer.trim() ? `\nPass rule: ${passAnswer.trim()}` : "\nPass rule: still unknown"}` },
        { role: "assistant", text: "Thanks. Your answers stay editable. Next, we’ll collect public information and let you review it before the simulator reacts." },
      ]);
      setUnknowns((rows) => [...new Set([...rows, ...(!answer.trim() ? ["decisionQuestion"] : []), ...(!passAnswer.trim() ? ["realWorldTestRule"] : [])])]);
      setAnswer(""); setPassAnswer(""); setIntakeDone(true); setError("");
      return;
    } else {
      const value = answer.trim();
      const optional = currentQuestion.optional;
      if (!value && !optional) return setError(`Please answer: ${currentQuestion.label.toLowerCase()}.`);
      if (currentQuestion.key === "startupName" && value.length > 100) return setError("Keep the idea name under 100 characters.");
      if (currentQuestion.key === "oneLinePitch" && value.length < 20) return setError("Give the idea at least 20 characters so it is clear enough to test.");
      if (currentQuestion.key === "targetCustomer" && value.length < 3) return setError("Describe the audience in a few words.");
      setBriefField(currentQuestion.key, value);
      setUnknowns((rows) => value ? rows.filter((key) => key !== currentQuestion.key) : [...new Set([...rows, currentQuestion.key])]);
      const nextBrief = { ...brief, [currentQuestion.key]: value };
      const nextQuestions = intakeQuestionsForBrief(nextBrief);
      const next = questionIndex + 1;
      setChat((rows) => [...rows,
        { role: "user", text: value || "I don’t know yet" },
      ]);
      setAnswer("");
      if (next >= nextQuestions.length) setIntakeDone(true);
      else setQuestionIndex(next);
    }
    setError("");
  };

  const markUnknown = () => {
    if (!currentQuestion?.optional) return;
    const key = currentQuestion.key;
    setBriefField(key, "");
    setUnknowns((rows) => [...new Set([...rows, key])]);
    const nextBrief = { ...brief, [key]: "" };
    const nextQuestions = intakeQuestionsForBrief(nextBrief);
    const next = questionIndex + 1;
    setChat((rows) => [...rows, { role: "user", text: "I don’t know yet" }]);
    setAnswer("");
    if (next >= nextQuestions.length) setIntakeDone(true); else setQuestionIndex(next);
    setError("");
  };

  const editField = (key, value) => {
    setBriefField(key, value);
    setUnknowns((rows) => value.trim() ? rows.filter((row) => row !== key) : [...new Set([...rows, key])]);
  };

  const prepareEvidence = async () => {
    setError(""); setBusy(true); setReview(null);
    try {
      const response = await jsonRequest("/api/signals/plan", "POST", { brief });
      setEvidencePlan(response.plan || null);
      setEvidenceSearched(false);
      setEvidenceSources([]);
      setItems([]); setSeries([]); setOverrideEvidence(false);
      setView("evidence");
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };

  const collectEvidence = async () => {
    const search = String(evidencePlan?.search || "").trim();
    if (!search) return setError("Add a search phrase before collecting public evidence.");
    setError(""); setBusy(true); setEvidenceSearched(false); setEvidenceSources([]); setReview(null);
    try {
      const scope = budgetRunId || `research-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
      setBudgetRunId(scope);
      const response = await jsonRequest("/api/v2/evidence", "POST", { brief, plan: { search }, includeWiderSearch, budgetRunId: scope });
      setEvidencePlan(response.plan || evidencePlan);
      setEvidenceSources(response.sources || []);
      setEvidenceSearched(true);
      if (response.budgetRunId) setBudgetRunId(response.budgetRunId);
      const rows = (response.items || []).map((item, index) => ({ ...item, id: item.id || `source-${index + 1}`, included: item.quoteEligible !== false, originalText: item.text || item.quote || "" }));
      setItems(rows); setSeries(response.series || []); setReview(null);
      if (!rows.some((item) => item.quoteEligible !== false)) {
        setError(includeWiderSearch
          ? `No pages with usable customer quotes were found for “${search}”. Broaden the phrase or add a public source quote.`
          : `No pages with usable customer quotes were found for “${search}”. Only the enabled free sources ran; ${config?.hasFirecrawlKey ? "enable Firecrawl below or " : ""}add a public source quote.`);
      }
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };

  const addManualEvidence = async (event) => {
    event.preventDefault();
    if (manualBusy) return;
    try {
      const parsed = new URL(manualUrl.trim());
      if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) throw new Error("Use a public http or https link without a login.");
      if (manualQuote.trim().length < 20) throw new Error("Add an exact quote of at least 20 characters.");
      if (manualQuote.trim().length > 400) throw new Error("Keep the quote to 400 characters or fewer.");
      setManualBusy(true); setError("");
      const checked = await jsonRequest("/api/v2/evidence/verify-quote", "POST", { sourceUrl: parsed.toString(), quote: manualQuote.trim() });
      const item = {
        id: `founder-${Date.now()}`, sourceUrl: checked.sourceUrl, sourceType: "founder_supplied",
        reliability: "Matched to the public page", retrievedAt: checked.retrievedAt,
        publishedAt: null, title: "Founder supplied quote", text: checked.quote, originalText: checked.quote,
        quoteEligible: true, quoteVerified: true, verificationId: checked.verificationId, included: true,
      };
      setItems((rows) => [item, ...rows]); setManualUrl(""); setManualQuote(""); setManualEvidenceOpen(false); setError("");
    } catch (cause) { setError(cause.message || "Check that link and quote."); }
    finally { setManualBusy(false); }
  };

  const updateEvidence = async (id, updates) => {
    const current = items.find((item) => item.id === id);
    if (!current) return;
    if (updates.editing === true) {
      setItems((rows) => rows.map((item) => item.id === id ? { ...item, editing: true, included: false, quoteEligible: true, verificationId: "", sourceType: "founder_edited", reliability: "Edited · needs a page recheck" } : item));
      setError("");
      return;
    }
    if (updates.editing === false) {
      setVerifyingEvidenceId(id); setError("");
      try {
        const checked = await jsonRequest("/api/v2/evidence/verify-quote", "POST", { sourceUrl: current.sourceUrl || current.url, quote: current.text || current.quote || "" });
        setItems((rows) => rows.map((item) => item.id === id ? {
          ...item, sourceUrl: checked.sourceUrl, text: checked.quote, originalText: checked.quote,
          sourceType: "founder_supplied", reliability: "Matched to the public page", retrievedAt: checked.retrievedAt,
          quoteEligible: true, quoteVerified: true, verificationId: checked.verificationId, included: true, editing: false,
        } : item));
      } catch (cause) { setError(cause.message || "That quote could not be checked. Correct it or remove this source."); }
      finally { setVerifyingEvidenceId(""); }
      return;
    }
    setItems((rows) => rows.map((item) => item.id === id ? { ...item, ...updates } : item));
  };

  const pollRun = async (id) => {
    setBusy(true); setError(""); setRunId(id);
    for (let attempt = 0; attempt < 360; attempt += 1) {
      try {
        const status = await jsonRequest(`/api/v2/runs/${encodeURIComponent(id)}/status`);
        setProgress(status);
        if (status.status === "awaiting-review" && status.review) {
          setReview(status.review);
          setView("evidence");
          setBusy(false);
          return;
        }
        if (status.status === "complete") {
          const viewData = await jsonRequest(`/api/v2/runs/${encodeURIComponent(id)}`);
          const completed = viewData.simulation;
          setSimulation(completed);
          if (!completed.parentRunId) setOriginal(completed);
          else if (original?.id) setOriginal(original);
          setVersions(viewData.versions || []);
          setReview(null); setProgress(status); setView("report"); await reload(); setBusy(false); return;
        }
        if (["error", "cancelled", "interrupted"].includes(status.status)) {
          setError(status.error || (status.status === "cancelled" ? "This run was cancelled. Its partial output is not shown as a report." : "This run did not finish. No report was opened."));
          setReview(null); setProgress(status); setBusy(false); return;
        }
      } catch (cause) { setError(cause.message); }
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    setError("The run is still working. Check its status again in a moment."); setBusy(false);
  };

  const startSimulation = async (retryOf = "") => {
    setBusy(true); setError(""); setReview(null); setProgress({ status: "starting", phases: {} }); setView("progress");
    try {
      const previousRun = retryOf || (["error", "cancelled"].includes(progress?.status) ? runId : "");
      const payload = { brief, evidence: selectedItems.map(({ included, originalText, ...item }) => item), series, preset: "quick", ...(budgetRunId ? { budgetRunId } : {}), ...(previousRun ? { retryOf: previousRun } : {}) };
      const response = await jsonRequest("/api/v2/runs", "POST", payload);
      setRunId(response.id); await pollRun(response.id);
    } catch (cause) { setError(cause.message); setBusy(false); setView("evidence"); }
  };

  const continueReviewedRun = async () => {
    if (!runId || !review) return;
    setBusy(true); setError(""); setView("progress");
    try {
      await jsonRequest(`/api/v2/runs/${encodeURIComponent(runId)}/continue`, "POST", {
        override: overrideEvidence,
        segments: (review.segments || []).map((segment) => ({ id: segment.id, name: segment.editName || segment.name })),
      });
      await pollRun(runId);
    } catch (cause) { setError(cause.message); setView("evidence"); setBusy(false); }
  };

  const cancelRun = async (returnToEvidence = false) => {
    if (!runId) return;
    setError("");
    try {
      await jsonRequest(`/api/v2/runs/${encodeURIComponent(runId)}/cancel`, "POST", {});
      setBusy(true);
      const deadline = Date.now() + 10_000;
      let status;
      while (Date.now() < deadline) {
        status = await jsonRequest(`/api/v2/runs/${encodeURIComponent(runId)}/status`);
        if (["cancelled", "error"].includes(status.status)) break;
        await new Promise((resolve) => setTimeout(resolve, 150));
      }
      setProgress(status); setBusy(false);
      if (returnToEvidence) setView("evidence");
      else setView("progress");
    } catch (cause) { setError(cause.message); setBusy(false); }
  };

  const openSavedRun = async (id) => {
    setBusy(true); setError("");
    try {
      const data = await jsonRequest(`/api/v2/runs/${encodeURIComponent(id)}`);
      if (!data.simulation || data.simulation.status !== "complete") throw new Error("This saved run has no finished report.");
      setSimulation(data.simulation); setRunId(id); setVersions(data.versions || []);
      if (data.simulation.parentRunId) {
        const parent = await jsonRequest(`/api/v2/runs/${encodeURIComponent(data.simulation.parentRunId)}`);
        setOriginal(parent.simulation);
      } else setOriginal(data.simulation);
      setView("report"); setAnswerCard(null); setFollowup(""); setError("");
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };

  const askFollowup = async (event) => {
    event.preventDefault();
    if (!simulation || !followup.trim()) return;
    setBusy(true); setError("");
    try {
      const result = await jsonRequest(`/api/v2/runs/${encodeURIComponent(simulation.id)}/analyst`, "POST", { question: followup.trim() });
      setAnswerCard({ question: followup.trim(), ...result }); setFollowup("");
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };

  const askSavedPersona = async (personaId) => {
    const persona = simulation?.personas?.find((row) => row.id === personaId);
    if (!simulation || !persona) return;
    const question = `Interview ${persona.label || persona.id} (${persona.id}): what would make you try or reject this offer?`;
    setBusy(true); setError("");
    try {
      const result = await jsonRequest(`/api/v2/runs/${encodeURIComponent(simulation.id)}/analyst`, "POST", { question });
      setAnswerCard({ question, ...result });
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };

  const startWhatIf = async (event) => {
    event.preventDefault();
    if (!simulation || !whatIfValue.trim()) return;
    const change = whatIfKind === "feature"
      ? { kind: "feature", action: featureAction, target: featureTarget, value: whatIfValue.trim() }
      : { kind: whatIfKind, value: whatIfValue.trim() };
    setBusy(true); setError(""); setView("progress"); setProgress({ status: "starting", phases: { reactions: "pending" } });
    try {
      const response = await jsonRequest(`/api/v2/runs/${encodeURIComponent(simulation.id)}/what-if`, "POST", { change });
      setWhatIfValue(""); await pollRun(response.id);
    } catch (cause) { setError(cause.message); setView("report"); setBusy(false); }
  };

  const submitRealResult = async (event) => {
    event.preventDefault();
    if (!original) return;
    setBusy(true); setError(""); setRealResultStatus("");
    try {
      const payload = Object.fromEntries(Object.entries(realForm).map(([key, value]) => [key, value === "" ? undefined : ["sampleSize", "exposed", "signups", "payments", "interviews", "positiveInterviews"].includes(key) ? Number(value) : key === "actualPrice" ? Number(value) : value]));
      const result = await jsonRequest(`/api/v2/runs/${encodeURIComponent(original.id)}/results`, "POST", payload);
      setRealResultStatus(`Saved and scored against the original prediction. A new version was created; calibration: ${result.calibration.status.replaceAll("-", " ")}.`);
      setRealFormOpen(false); await reload(); await openSavedRun(result.updatedRunId);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  };

  const openDemo = async () => {
    setDemoLoading(true); setError(""); setView("demo");
    try { setDemo(await jsonRequest("/api/v2/demo")); }
    catch (cause) { setError(cause.message); }
    finally { setDemoLoading(false); }
  };

  const startNew = () => {
    setBrief(EMPTY_BRIEF); setQuestionIndex(0); setAnswer(""); setTaskAnswer(""); setFeatureAnswer(""); setPassAnswer("");
    setChat([{ role: "assistant", text: "Let’s get the idea clear before looking for evidence." }]);
    setUnknowns([]); setIncludeWiderSearch(false); setBudgetRunId(""); setIntakeDone(false); setEvidencePlan(null); setEvidenceSearched(false); setEvidenceSources([]); setItems([]); setReview(null); setSimulation(null); setOriginal(null); setRunId(""); setError(""); setView("idea");
  };

  const goTo = (name) => {
    if (name === "report" && !simulation) return setView("idea");
    setView(name);
    setError("");
  };

  const activeSimulation = simulation;

  return <div className="cf-frame">
    <header className="cf-topbar">
      <a className="cf-brand" href="/" aria-label="CrucibleFish home"><span className="cf-mark">C</span><span>CrucibleFish</span></a>
      <div className="cf-top-context"><span>Evidence-led idea testing</span>{simulation && <strong>{simulation.input.startupName}{simulation.version > 1 ? ` · v${simulation.version}` : ""}</strong>}</div>
      <div className="cf-top-actions">
        <span className={`cf-provider ${config?.providerReady ? "ready" : "missing"}`}><i aria-hidden="true" />{config?.providerReady ? "Provider ready" : "Demo mode"}</span>
        <button type="button" className="cf-button cf-button-quiet" onClick={openDemo}>View demo</button>
      </div>
    </header>
    <div className="cf-mobile-nav" aria-label="Main sections">
      {STEPS.map((step, index) => <button type="button" key={step} aria-current={view === ["idea", "evidence", "report", "track"][index] ? "step" : undefined} onClick={() => goTo(["idea", "evidence", "report", "track"][index])}>{step}</button>)}
    </div>
    {runs.some((row) => row.status === "complete") && <div className="cf-mobile-saved-runs">
      <label><span>Saved report</span><select aria-label="Open a saved report" value={simulation?.id || ""} onChange={(event) => event.target.value && openSavedRun(event.target.value)}>
        <option value="">Choose a saved report</option>
        {runs.filter((row) => row.status === "complete").slice(0, 8).map((row) => <option key={row.id} value={row.id}>{row.startupName || "Untitled idea"} · {row.verdict || "Completed"}</option>)}
      </select></label>
    </div>}
    <div className="cf-shell">
      <aside className="cf-rail" aria-label="Workspace">
        <div className="cf-rail-label">Workspace</div>
        {STEPS.map((step, index) => {
          const key = ["idea", "evidence", "report", "track"][index];
          return <button type="button" key={key} className={`cf-rail-link ${view === key ? "active" : ""}`} onClick={() => goTo(key)} aria-current={view === key ? "page" : undefined}>
            <span className="cf-step-no">0{index + 1}</span><span>{step}</span>
            {key === "report" && simulation && <span className="cf-rail-count">v{simulation.version || 1}</span>}
          </button>;
        })}
        <div className="cf-rail-divider" />
        <div className="cf-rail-label">Saved runs</div>
        <button type="button" className="cf-rail-new" onClick={startNew}>＋ New idea</button>
        <div className="cf-run-list">
          {runs.slice(0, 8).map((row) => <button type="button" key={row.id} className={`cf-run-row ${simulation?.id === row.id ? "selected" : ""}`} onClick={() => openSavedRun(row.id)}>
            <strong>{row.startupName || "Untitled idea"}</strong><span>{row.versionLabel || row.verdict || row.status}</span>
          </button>)}
          {!runs.length && <p className="cf-run-empty">Your finished reports will appear here.</p>}
        </div>
        <a className="cf-legacy-link" href="/studio">Open the legacy simulator</a>
        <p className="cf-rail-foot">Synthetic reactions are hypotheses. Check them with real people.</p>
      </aside>

      <main className="cf-main" id="main" tabIndex="-1">
        {loadError && <div className="cf-alert" role="alert">{loadError}</div>}
        {error && <div className="cf-alert" role="alert"><span>{error}</span><button type="button" aria-label="Dismiss message" onClick={() => setError("")}>×</button></div>}
        {view === "idea" && <IntakeView
          brief={brief} question={currentQuestion} questionIndex={questionIndex} chat={chat} answer={answer} setAnswer={setAnswer}
          taskAnswer={taskAnswer} setTaskAnswer={setTaskAnswer} featureAnswer={featureAnswer} setFeatureAnswer={setFeatureAnswer}
          passAnswer={passAnswer} setPassAnswer={setPassAnswer} submit={submitIntakeAnswer} markUnknown={markUnknown}
          intakeDone={intakeDone} questionCount={intakeQuestions.length} unknowns={unknowns} setBriefField={setBriefField} editingKey={editingKey} setEditingKey={setEditingKey}
          onEdit={editField} startEvidence={prepareEvidence} busy={busy} config={config}
          includeWiderSearch={includeWiderSearch} setIncludeWiderSearch={setIncludeWiderSearch}
        />}
        {view === "evidence" && <EvidenceView
          brief={brief} items={items} updateEvidence={updateEvidence} addManualEvidence={addManualEvidence}
          manualEvidenceOpen={manualEvidenceOpen} setManualEvidenceOpen={setManualEvidenceOpen}
          manualUrl={manualUrl} setManualUrl={setManualUrl} manualQuote={manualQuote} setManualQuote={setManualQuote}
          manualBusy={manualBusy} verifyingEvidenceId={verifyingEvidenceId}
          evidencePlan={evidencePlan} setEvidencePlan={setEvidencePlan} evidenceSearched={evidenceSearched} evidenceSources={evidenceSources} includeWiderSearch={includeWiderSearch} setIncludeWiderSearch={setIncludeWiderSearch}
          collectEvidence={collectEvidence} busy={busy} config={config} estimate={chosenPreset} selectedCount={selectedItems.length}
          review={review} overrideEvidence={overrideEvidence} setOverrideEvidence={setOverrideEvidence} setReview={setReview}
          continueReviewedRun={continueReviewedRun} startSimulation={startSimulation} cancelRun={cancelRun}
          runId={runId} progress={progress} series={series}
        />}
        {view === "progress" && <ProgressView progress={progress} error={error} busy={busy} cancel={() => cancelRun(false)} retry={() => startSimulation(runId)} editEvidence={() => cancelRun(true)} />}
        {view === "report" && activeSimulation && <ReportView
          simulation={activeSimulation} original={original} versions={versions} quality={quality} track={track}
          answerCard={answerCard} followup={followup} setFollowup={setFollowup} ask={askFollowup} onInterviewPersona={askSavedPersona} busy={busy}
          onWhatIf={startWhatIf} whatIfKind={whatIfKind} setWhatIfKind={setWhatIfKind} whatIfValue={whatIfValue} setWhatIfValue={setWhatIfValue}
          featureAction={featureAction} setFeatureAction={setFeatureAction} featureTarget={featureTarget} setFeatureTarget={setFeatureTarget}
          realFormOpen={realFormOpen} setRealFormOpen={setRealFormOpen} realForm={realForm} setRealForm={setRealForm}
          submitRealResult={submitRealResult} realResultStatus={realResultStatus} openSavedRun={openSavedRun}
        />}
        {view === "track" && <TrackView track={track} openRun={openSavedRun} />}
        {view === "demo" && <DemoView demo={demo} loading={demoLoading} startNew={startNew} />}
      </main>
    </div>
  </div>;
}

function IntakeView(props) {
  const { brief, question, questionIndex, questionCount, chat, answer, setAnswer, taskAnswer, setTaskAnswer, featureAnswer, setFeatureAnswer,
    passAnswer, setPassAnswer, submit, markUnknown, intakeDone, unknowns, editingKey, setEditingKey, onEdit, startEvidence, busy,
    config, includeWiderSearch, setIncludeWiderSearch } = props;
  const maxChars = question?.features ? 2000 : question?.decision ? 500 : question?.key === "oneLinePitch" ? 800 : 300;
  const chatEndRef = useRef(null);
  const questionText = question?.adaptive
    ? (/business|clinic|team|company|office|marketplace|seller|creator|school/i.test(`${brief.targetCustomer} ${brief.oneLinePitch}`) ? "Who approves payment?" : "Is the buyer different from the user?")
    : question?.question;
  useEffect(() => {
    if (chatEndRef.current) chatEndRef.current.parentElement.scrollTop = chatEndRef.current.parentElement.scrollHeight;
  }, [chat, questionIndex, intakeDone]);
  return <section className="cf-page cf-intake" aria-labelledby="intake-title">
    <div className="cf-eyebrow"><span>01</span> IDEA INTAKE <span className="cf-eyebrow-line" /></div>
    <div className="cf-page-title-row"><div><h1 id="intake-title">Let’s work through the idea.</h1><p>Answer in your own words. I’ll ask a few short questions, keep the conversation here, and leave earlier answers editable.</p></div><span className="cf-question-count">{Math.min(questionIndex + 1, questionCount)} / {questionCount}</span></div>
    <div className="cf-intake-grid">
      <section className="cf-chat-panel" aria-label="Idea intake conversation">
        <div className="cf-chat-head"><span className="cf-live-dot" /> Idea chat <span className="cf-small-label">{question ? `Question ${Math.min(questionIndex + 1, questionCount)} of ${questionCount}` : "Ready to review"}</span></div>
        <div className="cf-chat-log" role="log" aria-label="Idea intake messages" aria-live="polite" aria-relevant="additions text">
          {chat.map((row, index) => <div className={`cf-message ${row.role}`} key={`${row.role}-${index}`}>
            {row.role === "assistant" && <div className="cf-avatar" aria-hidden="true">C</div>}
            <div className="cf-message-body"><span>{row.role === "assistant" ? "CrucibleFish" : "You"}</span><p>{row.text}</p></div>
          </div>)}
          {!intakeDone && question && <div className="cf-message assistant cf-active-prompt" key={`prompt-${question.key}`}>
            <div className="cf-avatar" aria-hidden="true">C</div><div className="cf-message-body"><span>CrucibleFish</span><p>{questionText}</p>{question.hint && <small>{question.hint}</small>}</div>
          </div>}
          <div ref={chatEndRef} aria-hidden="true" />
        </div>
        {!intakeDone && question && <form className="cf-answer-form" onSubmit={submit}>
          {question.features ? <>
            <label className="cf-field"><span>First useful customer task</span><input value={taskAnswer} onChange={(event) => setTaskAnswer(event.target.value)} placeholder="Complete one booking without calling" maxLength={240} /></label>
            <label className="cf-field"><span>Features in the first version</span><textarea value={featureAnswer} onChange={(event) => setFeatureAnswer(event.target.value)} rows={3} maxLength={2000} placeholder={'One feature per line\nSearch nearby providers\nBook and pay in the app'} /></label>
          </> : question.decision ? <>
            <label className="cf-field"><span>Decision</span><input value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={maxChars} placeholder="Whether to build the first version or test the price" /></label>
            <label className="cf-field"><span>What result would count as a pass? <em>Optional</em></span><input value={passAnswer} onChange={(event) => setPassAnswer(event.target.value)} maxLength={1000} placeholder="Leave blank if you have not set a threshold yet" /></label>
          </> : <label className="cf-field"><span>{question.label}</span>{question.key === "oneLinePitch" ? <textarea value={answer} onChange={(event) => setAnswer(event.target.value)} rows={3} maxLength={maxChars} placeholder={question.hint} /> : <input autoComplete="off" value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={maxChars} placeholder={question.hint} />}</label>}
          <div className="cf-answer-actions">{question.optional && <button type="button" className="cf-text-button" onClick={markUnknown}>I don’t know yet</button>}<button type="submit" className="cf-button cf-button-primary">{question.decision ? "Finish intake" : "Send"}<span aria-hidden="true">→</span></button></div>
        </form>}
        {intakeDone && config?.hasFirecrawlKey && <label className="cf-credit-opt-in"><input type="checkbox" checked={includeWiderSearch} onChange={(event) => setIncludeWiderSearch(event.target.checked)} /><span><strong>Include wider-web search with Firecrawl</strong><small>Optional. Up to {config.firecrawlSearchCredits} credits for a new search; caps are {config.budgetLimits.firecrawlRunCredits}/run, {config.budgetLimits.firecrawlDayCredits}/day, and {config.budgetLimits.firecrawlMonthCredits}/month. Cached results use no new credits.</small></span></label>}
        {intakeDone && <div className="cf-finish-intake"><div><span className="cf-checkmark">✓</span><strong>Intake is ready to review</strong><p>Unknown fields stay unknown. You’ll check the idea-based search phrase before any sources are fetched.</p></div><button type="button" className="cf-button cf-button-primary" onClick={startEvidence} disabled={busy}>{busy ? "Preparing search phrase…" : "Review evidence search"}<span aria-hidden="true">→</span></button></div>}
      </section>
      <aside className="cf-summary-card" aria-label="Editable idea summary">
        <div className="cf-summary-head"><div><span className="cf-small-label">LIVE SUMMARY</span><h2>What I understand</h2></div><span className="cf-summary-count">{Object.values(brief).filter((value) => typeof value === "string" && value.trim()).length} saved</span></div>
        <div className="cf-summary-list">
          {["startupName", "oneLinePitch", "targetCustomer", "currentWorkaround", "buyerRole", "proposedPricing", "firstUsefulTask", "currentPlan", "decisionQuestion", "realWorldTestRule"].map((key) => {
            const labels = { startupName: "Idea", oneLinePitch: "Offer", targetCustomer: "For", currentWorkaround: "Today", buyerRole: "Buyer", proposedPricing: "Price", firstUsefulTask: "First task", currentPlan: "Current features", decisionQuestion: "Decision", realWorldTestRule: "Pass rule" };
            const value = brief[key] || "Unknown";
            const editing = editingKey === key;
            return <div className={`cf-summary-row ${!brief[key] ? "unknown" : ""}`} key={key}>
              <span>{labels[key]}</span>
              {editing ? <div className="cf-inline-edit"><textarea rows={key === "currentPlan" || key === "oneLinePitch" ? 3 : 2} value={brief[key] || ""} onChange={(event) => onEdit(key, event.target.value)} placeholder="Still unknown" /><button type="button" onClick={() => setEditingKey("")}>Done</button></div> : <><strong>{value}</strong><button type="button" className="cf-edit-link" aria-label={`Edit ${labels[key]}`} onClick={() => setEditingKey(key)}>Edit</button></>}
            </div>;
          })}
        </div>
        <details className="cf-optional-details"><summary>Optional context</summary>
          <label className="cf-field"><span>Starting geography</span><input value={brief.targetGeography} onChange={(event) => onEdit("targetGeography", event.target.value)} placeholder="City, country, or region" /></label>
          <label className="cf-field"><span>Landing page URL</span><input type="url" value={brief.websiteUrl} onChange={(event) => onEdit("websiteUrl", event.target.value)} placeholder="https://example.com" /><small>The link is saved with the run. Paste the relevant offer copy above; the page itself is not currently analyzed.</small></label>
          <label className="cf-field"><span>Business model</span><input value={brief.businessModel} onChange={(event) => onEdit("businessModel", event.target.value)} placeholder="Subscription, transaction fee, etc." /></label>
        </details>
        <div className="cf-summary-note"><span className="cf-note-icon">i</span><p>Blank fields are shown as unknown. The simulator will not fill them with market assumptions.</p></div>
        {unknowns.length > 0 && <div className="cf-unknown-list"><span>STILL UNKNOWN</span><p>{unknowns.map((key) => (INTAKE_QUESTIONS.find((row) => row.key === key)?.label || key)).join(" · ")}</p></div>}
      </aside>
    </div>
  </section>;
}

function EvidenceView(props) {
  const { brief, items, series = [], updateEvidence, addManualEvidence, manualEvidenceOpen, setManualEvidenceOpen, manualUrl, setManualUrl, manualQuote, setManualQuote,
    evidencePlan, setEvidencePlan, evidenceSearched, evidenceSources = [], includeWiderSearch, setIncludeWiderSearch, collectEvidence, busy, config, estimate, selectedCount, review, overrideEvidence, setOverrideEvidence, setReview, continueReviewedRun, startSimulation, cancelRun, runId, manualBusy, verifyingEvidenceId } = props;
  const reviewed = Boolean(review);
  const visibleItems = items.filter((item) => item.removed !== true);
  const rawGroups = ["Customer problems", "Alternatives", "Price", "Trends"];
  const displayed = reviewed ? (review.findings || []).map((finding, index) => {
    const evidence = (review.evidence || []).find((item) => item.id === finding.evidenceId) || {};
    return { ...finding, id: finding.id || `${finding.evidenceId}-${index}`, title: finding.kind, sourceUrl: finding.sourceUrl || evidence.sourceUrl, publishedAt: evidence.publishedAt, reliability: evidence.reliability || "community" };
  }) : visibleItems;
  const coverage = review?.coverage;
  const statusLabel = coverage?.status || (selectedCount >= 8 ? "candidate" : selectedCount >= 3 ? "thin" : "insufficient");
  const meter = statusLabel === "enough" ? 100 : statusLabel === "thin" ? 55 : Math.min(35, selectedCount * 4);
  const runEnabled = Boolean(config?.providerReady && estimate && estimate.estimatedCostUsd !== null && estimate.estimatedCostUsd <= config.budgetLimits.runUsd);
  const updateReviewSegment = (id, value) => setReview((current) => ({
    ...current,
    segments: (current?.segments || []).map((segment) => segment.id === id ? { ...segment, editName: value } : segment),
  }));
  return <section className="cf-page cf-evidence" aria-labelledby="evidence-title">
    <div className="cf-eyebrow"><span>02</span> EVIDENCE REVIEW <span className="cf-eyebrow-line" /></div>
    <div className="cf-page-title-row"><div><h1 id="evidence-title">Evidence for this idea.</h1><p>Check the search phrase and idea context, then review the source quotes. Anything removed here will not be used by the simulator.</p></div></div>
    <div className="cf-brief-strip"><span>{brief.startupName}</span><i>·</i><span>{brief.targetCustomer}</span><i>·</i><span>{brief.proposedPricing || "Price unknown"}</span></div>
    {!reviewed && <section className="cf-search-plan" aria-labelledby="search-plan-title">
      <div className="cf-block-heading"><div><span className="cf-small-label">IDEA-BASED SOURCE PLAN</span><h2 id="search-plan-title">Check the search phrase</h2></div><span>Nothing searches until you click below</span></div>
      <p className="cf-search-plan-intro">The draft starts from the problem and customer, with relevant current features and workarounds as context. Edit it if it misses what you want to investigate.</p>
      <label className="cf-field"><span>Search phrase</span><input type="search" maxLength={120} value={evidencePlan?.search || ""} disabled={busy} onChange={(event) => setEvidencePlan((current) => current ? { ...current, search: event.target.value } : current)} placeholder="Describe the customer problem or need" /></label>
      <div className="cf-search-context">
        <p><strong>Customer</strong><span>{brief.targetCustomer || "Not provided"}</span></p>
        <p><strong>Geography</strong><span>{brief.targetGeography || "Not specified"}</span></p>
        <p><strong>Current workaround</strong><span>{brief.currentWorkaround || "Not provided; alternative searches will be broad"}</span></p>
      </div>
      {config?.hasFirecrawlKey && <label className="cf-credit-opt-in cf-search-opt-in"><input type="checkbox" checked={includeWiderSearch} disabled={busy} onChange={(event) => setIncludeWiderSearch(event.target.checked)} /><span><strong>Include wider-web search with Firecrawl</strong><small>Searches broader public pages that may contain customer wording. Uses up to {config.firecrawlSearchCredits} credits for a new search, within the {config.budgetLimits.firecrawlRunCredits}/run, {config.budgetLimits.firecrawlDayCredits}/day, and {config.budgetLimits.firecrawlMonthCredits}/month caps. Cached results use no new credits.</small></span></label>}
      <div className="cf-search-plan-footer"><p>{config?.hasFirecrawlKey ? "The search phrase goes to the enabled free sources. If selected, Firecrawl also searches using the customer, geography, and workaround above." : "The search phrase goes to the free public sources configured for this idea. No wider-web provider is currently configured."}</p><button type="button" className="cf-button cf-button-primary" onClick={collectEvidence} disabled={busy || !String(evidencePlan?.search || "").trim()}>{busy ? includeWiderSearch ? "Searching sources + Firecrawl…" : "Searching free sources…" : evidenceSearched ? includeWiderSearch ? "Search again with Firecrawl" : "Search free sources again" : includeWiderSearch ? "Search free sources + Firecrawl" : "Search free sources"}<span aria-hidden="true">→</span></button></div>
    </section>}
    {reviewed ? <>
      <div className={`cf-coverage-card ${coverage?.status || "insufficient"}`}>
        <div className="cf-coverage-head"><div><span className="cf-small-label">SOURCE COVERAGE</span><h2>{coverage?.status === "enough" ? "Enough to proceed" : coverage?.status === "thin" ? "Thin evidence" : "Insufficient evidence"}</h2></div><span className="cf-coverage-stat">{coverage?.items || 0} items · {coverage?.sources || 0} sources · {coverage?.quotes || 0} exact quotes</span></div>
        <div className="cf-meter"><span style={{ width: `${meter}%` }} /></div>
        <p>{coverage?.status === "enough" ? "Coverage meets the current evidence threshold. Check the grouped segments below before the simulator continues." : coverage?.status === "thin" ? "Evidence is limited. You can continue with this warning or cancel and add sources." : "The source and quote threshold is not met. Add evidence and retry, or record an explicit override to continue to a Not enough signal result."}</p>
        {coverage?.note && <small>{coverage.note}</small>}
        {coverage?.status === "insufficient" && <label className="cf-override"><input type="checkbox" checked={overrideEvidence} onChange={(event) => setOverrideEvidence(event.target.checked)} /><span>I understand the evidence is insufficient. Record my override and continue.</span></label>}
      </div>
      <section className="cf-review-block"><div className="cf-block-heading"><div><span className="cf-small-label">CHECK THE SOURCES</span><h2>Quoted findings</h2></div><span>{displayed.length} supported findings</span></div>
        {displayed.length ? <div className="cf-finding-grid">{displayed.map((finding) => <article className="cf-finding-card" key={finding.id}>
          <div className="cf-finding-meta"><span className="cf-kind">{finding.kind}</span><span>{sourceDate(finding)}</span></div>
          <strong>{finding.value}</strong>
          <blockquote>“{finding.quote}”</blockquote>
          <a href={finding.sourceUrl} target="_blank" rel="noreferrer">Open source ↗</a>
          <small>{finding.reliability} · finding kept only when its quote matched the source text</small>
        </article>)}</div> : <div className="cf-empty-box"><strong>No source-backed findings were extracted.</strong><p>Do not treat the model’s reaction as market evidence. Add a quote or cancel this run.</p></div>}
      </section>
      <section className="cf-review-block"><div className="cf-block-heading"><div><span className="cf-small-label">EVIDENCE-DERIVED</span><h2>Customer need groups</h2></div><span>Share is the source sample, not market prevalence</span></div>
        {review.segments?.length ? <div className="cf-segment-grid">{review.segments.map((segment) => <article className="cf-segment-card" key={segment.id}>
          <span className="cf-small-label">{Math.round((segment.share || 0) * 100)}% OF PAIN QUOTES</span>
          <label className="cf-field"><span>Group name</span><input value={segment.editName ?? segment.name} maxLength={120} onChange={(event) => updateReviewSegment(segment.id, event.target.value)} /></label>
          {(segment.pains || []).slice(0, 2).map((pain) => <blockquote key={pain.evidenceId}>“{pain.quote}”<a href={pain.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a></blockquote>)}
          <small>Based on {segment.evidenceIds?.length || 0} source items. This is not a representative market share.</small>
        </article>)}</div> : <div className="cf-empty-box"><strong>The evidence did not support three distinct groups.</strong><p>Continuing will not create personas or a positive verdict from an empty segment set.</p></div>}
      </section>
      <div className="cf-review-actions"><button type="button" className="cf-button cf-button-quiet" onClick={() => cancelRun(true)} disabled={busy}>Cancel and edit sources</button><button type="button" className="cf-button cf-button-primary" onClick={continueReviewedRun} disabled={busy || (coverage?.status === "insufficient" && !overrideEvidence)}>Approve evidence & continue <span aria-hidden="true">→</span></button></div>
      <p className="cf-cost-caption">The checked segments and their quotes will be saved with this run. Your approval is recorded before personas are generated.</p>
    </> : <>
      {evidenceSearched && <div className={`cf-coverage-card ${statusLabel}`}>
        <div className="cf-coverage-head"><div><span className="cf-small-label">PUBLIC SOURCE CHECK</span><h2>{selectedCount} quote sources selected</h2></div><span className="cf-coverage-stat">{new Set(visibleItems.filter((item) => item.included !== false && item.quoteEligible !== false).map((item) => { try { return new URL(item.sourceUrl || item.url).hostname; } catch { return ""; } }).filter(Boolean)).size} domains</span></div>
        <div className="cf-meter"><span style={{ width: `${meter}%` }} /></div>
        <p>{selectedCount >= 8 ? "A starting set is ready. The model still has to extract exact quotes and measure field coverage before reactions." : "Source evidence is sparse so far. You can add links with exact quotes; the final coverage gate appears after extraction."}</p>
      </div>}
      {evidenceSearched && <section className="cf-review-block cf-source-status" aria-labelledby="source-status-title">
        <div className="cf-block-heading"><div><span className="cf-small-label">CONNECTOR ACTIVITY</span><h2 id="source-status-title">Which sources ran?</h2></div><span>{evidenceSources.length} connectors</span></div>
        <div className="cf-source-status-list">{evidenceSources.map((source) => <article className="cf-source-status-row" key={source.id}>
          <strong>{EVIDENCE_SOURCE_LABELS[source.id] || source.id}</strong>
          <span className={source.ok ? "complete" : "failed"}>{source.ok ? `${source.fetched || 0} results` : "Search failed"}</span>
          <small>{source.note || (source.ok ? `${source.skipped || 0} entries skipped.` : "The connector could not complete the search.")}</small>
        </article>)}
          {!evidenceSources.some((source) => source.id === "firecrawl") && <article className="cf-source-status-row">
            <strong>Firecrawl wider-web search</strong><span>Not run</span>
            <small>{config?.hasFirecrawlKey ? "The optional Firecrawl search was not selected during intake." : "Firecrawl is not configured in the running app."}</small>
          </article>}
        </div>
      </section>}
      {series.length > 0 && <section className="cf-review-block cf-trend-review" aria-labelledby="trend-review-title">
        <div className="cf-block-heading"><div><span className="cf-small-label">TOPIC ATTENTION</span><h2 id="trend-review-title">Search interest over time</h2></div><span>{series.length} public series</span></div>
        <p className="cf-cost-caption">These page views measure attention to a topic, not demand for this product. Monthly source values are shown as reported.</p>
        <div className="cf-trend-grid">{series.map((row) => {
          const points = Array.isArray(row.points) ? row.points : [];
          const shownPoints = points.slice(-6);
          return <article className="cf-finding-card cf-trend-card" key={row.id || row.label}>
            <div className="cf-finding-meta"><span className="cf-kind">{row.source || "public source"}</span><span>{points[0]?.at || "date unavailable"}{points.length > 1 ? ` – ${points.at(-1)?.at || ""}` : ""}</span></div>
            <strong>{row.label || "Topic attention"}</strong>
            {shownPoints.length > 0 ? <ul aria-label={`${row.label || "Topic attention"} monthly values`}>{shownPoints.map((point) => <li key={point.at}><span>{point.at}</span><strong>{Number(point.value).toLocaleString()}</strong></li>)}</ul> : <p>No dated observations were available.</p>}
            {row.url && <a href={row.url} target="_blank" rel="noreferrer">Open source ↗</a>}
            <small>Reliability: source-reported attention metric; not a product demand estimate.</small>
          </article>;
        })}</div>
      </section>}
      {visibleItems.length ? rawGroups.map((group) => {
        const rows = visibleItems.filter((item) => categorize(item) === group);
        if (!rows.length) return null;
        return <section className="cf-evidence-group" key={group}>
          <div className="cf-group-title"><h2>{group}</h2><span>{rows.filter((row) => row.included !== false).length} / {rows.length} included</span></div>
          <div className="cf-evidence-list">{rows.map((item) => <article className={`cf-evidence-card ${item.included === false ? "excluded" : ""}`} key={item.id}>
            <label className="cf-evidence-check"><input type="checkbox" checked={item.quoteEligible !== false && item.included !== false} disabled={item.quoteEligible === false || Boolean(verifyingEvidenceId)} onChange={(event) => updateEvidence(item.id, { included: event.target.checked })} /><span className="sr-only">Include this source</span></label>
            <div className="cf-evidence-content"><div className="cf-finding-meta"><span className="cf-kind">{sourceLabel(item)}</span><span>{sourceDate(item)}</span></div>
              {item.quoteEligible === false ? <p className="cf-cost-caption">{item.text || item.quote || item.snippet || item.description || "No listing details available."}</p> : item.editing ? <textarea rows={3} value={item.text || item.quote || ""} onChange={(event) => updateEvidence(item.id, { text: event.target.value })} /> : <blockquote>“{item.text || item.quote || item.snippet || item.description || "No quote text available."}”</blockquote>}
              <a href={item.sourceUrl || item.url} target="_blank" rel="noreferrer">{item.title || item.sourceUrl || item.url || "Open source"} ↗</a>
              {item.quoteEligible === false && <small>This is a platform listing fact, not customer wording. It is excluded from objection analysis.</small>}
              <div className="cf-evidence-controls"><span>Reliability: {sourceLabel(item)}</span>{item.quoteEligible === false && <button type="button" className="cf-edit-link" onClick={() => updateEvidence(item.id, { editing: true })}>Add a page quote</button>}{item.quoteEligible !== false && <button type="button" className="cf-edit-link" disabled={Boolean(verifyingEvidenceId)} onClick={() => updateEvidence(item.id, { editing: !item.editing })}>{verifyingEvidenceId === item.id ? "Checking page…" : item.editing ? "Check this quote" : "Correct quote"}</button>}<button type="button" className="cf-edit-link remove" onClick={() => updateEvidence(item.id, { removed: true, included: false })}>Remove</button></div>
            </div>
          </article>)}</div>
        </section>;
      }) : <div className="cf-empty-box"><strong>{evidenceSearched ? "No matching pages found yet." : "Ready to search this idea."}</strong><p>{evidenceSearched ? "Edit the phrase above and search again, or add a public source link with an exact quote. Dates and source links are never guessed." : "Review the search phrase above, then search public sources. You can add an exact source quote at any time."}</p></div>}
      <details className="cf-manual-source" open={manualEvidenceOpen} onToggle={(event) => setManualEvidenceOpen(event.currentTarget.open)}>
        <summary>Add a source quote</summary>
        <form onSubmit={addManualEvidence}>
          <label className="cf-field"><span>Public source URL</span><input type="url" required disabled={manualBusy} value={manualUrl} onChange={(event) => setManualUrl(event.target.value)} placeholder="https://..." /></label>
          <label className="cf-field"><span>Exact quote from that page</span><textarea required minLength={20} maxLength={400} rows={3} disabled={manualBusy} value={manualQuote} onChange={(event) => setManualQuote(event.target.value)} placeholder="Copy an exact passage from the public page. The app checks it against the linked page." /></label>
          <p>The app fetches this public page and checks the quote before adding it. Personal contact details are removed. Do not paste private messages or customer rows.</p>
          <button type="submit" className="cf-button cf-button-quiet" disabled={manualBusy}>{manualBusy ? "Checking public page…" : "Check and add quote"}</button>
        </form>
      </details>
      <div className="cf-run-launch-card"><div><span className="cf-small-label">QUICK SIMULATION · {estimate?.estimatedCalls || 0} ESTIMATED MODEL CALLS</span><h2>Reactions run after you approve the evidence.</h2><p>Estimated {money(estimate?.estimatedCostUsd)} · hard run cap {money(config?.budgetLimits?.runUsd)} · daily cap {money(config?.budgetLimits?.dayUsd)}. Final cost is shown in the report.</p></div>
        {!config?.providerReady ? <div className="cf-key-missing"><strong>Live provider is not configured in this server.</strong><span>Set the OpenAI key in the app process environment, then restart the server. The offline demo still works.</span></div> : <button type="button" className="cf-button cf-button-primary" onClick={() => startSimulation("")} disabled={!runEnabled || busy}>Run simulation <span aria-hidden="true">→</span></button>}
      </div>
      <p className="cf-sources-note">The preview uses free public connectors. Search results can be current or undated; every extracted claim still needs its exact quote. A historical cutoff is applied only during backtests.</p>
    </>}
  </section>;
}

function ProgressView({ progress, error, busy, cancel, retry, editEvidence }) {
  const labels = [
    ["evidence", "Collecting reviewed sources"], ["extraction", "Extracting source-backed findings"],
    ["review", "Founder evidence checkpoint"], ["personas", "Building evidence-based personas"],
    ["reactions", "Collecting structured reactions"], ["verdict", "Applying the verdict rules"],
  ];
  return <section className="cf-page cf-progress-page" aria-labelledby="progress-title">
    <div className="cf-eyebrow"><span>03</span> SIMULATION PROGRESS <span className="cf-eyebrow-line" /></div>
    <div className="cf-progress-card">
      <div className="cf-progress-symbol" aria-hidden="true">{error ? "!" : "↻"}</div>
      <span className="cf-small-label">{error ? "RUN DID NOT FINISH" : "ONE RECORDED RUN"}</span>
      <h1 id="progress-title">{error ? "No report was opened." : progress?.status === "awaiting-review" ? "Evidence is ready for your review." : "Working through the offer."}</h1>
      <p>{error || (progress?.status === "awaiting-review" ? "Review the exact quotes and source-derived groups before any simulated customer reactions start." : "The run is saved by stage. You can cancel at any time; an incomplete run never appears as a report.")}</p>
      <ol className="cf-stage-list" aria-label="Simulation stages">
        {labels.map(([key, label]) => {
          const status = progress?.phases?.[key] || "pending";
          return <li key={key} className={`cf-stage ${status}`}><span className="cf-stage-icon">{status === "complete" || status === "skipped" ? "✓" : status === "running" || status === "awaiting-review" ? "·" : ""}</span><span>{label}</span><small>{status === "awaiting-review" ? "Waiting for you" : status.replaceAll("-", " ")}</small></li>;
        })}
      </ol>
      {error ? <div className="cf-progress-actions"><button type="button" className="cf-button cf-button-quiet" onClick={editEvidence} disabled={busy}>Return to evidence</button><button type="button" className="cf-button cf-button-primary" onClick={retry} disabled={busy}>Retry within the run cap</button></div> : <div className="cf-progress-actions"><button type="button" className="cf-button cf-button-quiet" onClick={cancel} disabled={!busy}>Cancel run</button></div>}
      <p className="cf-progress-foot">Provider calls are mocked in automated tests. This screen makes live calls only after you choose Run simulation and approve the estimate.</p>
    </div>
  </section>;
}

function ReportView(props) {
  const { simulation, original, versions, quality, track, answerCard, followup, setFollowup, ask, busy,
    onInterviewPersona,
    onWhatIf, whatIfKind, setWhatIfKind, whatIfValue, setWhatIfValue, featureAction, setFeatureAction,
    featureTarget, setFeatureTarget, realFormOpen, setRealFormOpen, realForm, setRealForm, submitRealResult, realResultStatus, openSavedRun } = props;
  const aggregate = simulation.aggregates?.[0] || {};
  const [interviewPersonaId, setInterviewPersonaId] = useState(simulation.personas?.[0]?.id || "");
  useEffect(() => setInterviewPersonaId(simulation.personas?.[0]?.id || ""), [simulation.id]);
  const coverage = simulation.coverage || {};
  const isVersion = Boolean(simulation.parentRunId);
  const range = aggregate.priceRange;
  const objectionRows = aggregate.topObjections || [];
  const reactionReplicate = simulation.reactions?.find((replicate) => replicate.reactions?.length) || null;
  const personaById = new Map((simulation.personas || []).map((persona) => [persona.id, persona]));
  const customerRows = (reactionReplicate?.reactions || []).slice(0, 6).map((reaction) => ({
    reaction,
    persona: personaById.get(reaction.personaId),
    segment: simulation.segments?.find((item) => item.id === reaction.segmentId),
  })).filter((row) => row.persona);
  const updateReal = (key, value) => setRealForm((current) => ({ ...current, [key]: value }));
  const priceRangeLabel = (row) => row?.priceRange ? `${row.priceRange.currency || ""} ${row.priceRange.lower}–${row.priceRange.upper} ${row.priceRange.cadence || ""}` : "No stable range";
  const availableFeatures = String(simulation.input.currentPlan || "").split(/\r?\n|;|•/).map((row) => row.trim()).filter(Boolean);
  return <section className="cf-report-view" aria-labelledby="report-title">
    <div className="report-toolbar cf-report-toolbar"><a href="#report-title" className="return-link">Decision report</a><p>{simulation.input.startupName} · version {simulation.version || 1} · saved {simulation.createdAt ? new Date(simulation.createdAt).toLocaleDateString() : ""}</p><button type="button" className="print-button" onClick={() => window.print()}>Save as PDF</button></div>
    <article className="report-shell cf-report-shell">
      <header className="rep-head">
        <p className="rep-kicker">CRUCIBLEFISH · {simulation.versionLabel || `VERSION ${simulation.version || 1}`}</p>
        <h1 id="report-title">{simulation.input.startupName}</h1>
        <p className="rep-pitch">{simulation.input.oneLinePitch}</p>
        <dl className="rep-facts">
          <div><dt>For</dt><dd>{simulation.input.targetCustomer}</dd></div>
          <div><dt>Price</dt><dd>{simulation.input.proposedPricing || "Unknown"}</dd></div>
          <div><dt>Evidence</dt><dd>{coverage.items || 0} quoted source items · {coverage.sources || 0} domains</dd></div>
          <div><dt>Run cost</dt><dd>{money(simulation.budget?.costUsd)} of {money(simulation.budget?.costCapUsd || 2)} cap</dd></div>
          <div><dt>Firecrawl</dt><dd>{simulation.budget?.firecrawlCredits || 0} of {simulation.budget?.limits?.firecrawlRunCredits || 10} run credits</dd></div>
        </dl>
      </header>

      <section className={`cf-verdict-block verdict-${verdictSlug(simulation.verdict?.label)}`}>
        <div><span className="cf-small-label">RULE-BASED VERDICT</span><h2>{simulation.verdict?.label || "Not enough signal"}</h2><p>{simulation.verdict?.reason || "No supported result was produced."}</p></div>
        <div className="cf-verdict-metrics"><span>Try intent<strong>{formatPct(aggregate.behaviorAdjustedTryIntent)}</strong></span><span>Price fit<strong>{formatPct(aggregate.priceFit)}</strong></span><span>Coverage<strong>{coverage.status || "insufficient"}</strong></span></div>
        <p className="cf-what-changes"><strong>What could change this:</strong> {simulation.verdict?.wording?.whatWouldChange || simulation.verdict?.reason || "More source evidence or a real customer test."}</p>
      </section>
      {simulation.evidenceOverride?.recorded && <p className="rep-caveat">Evidence override recorded: this run continued despite insufficient source coverage. The verdict remains “Not enough signal.”</p>}

      <section className="rep-section cf-test-plan" aria-labelledby="next-test-title">
        <div className="cf-block-heading"><div><span className="cf-small-label">YOUR NEXT REAL-WORLD STEP</span><h2 id="next-test-title">Test this with real people</h2></div><span>Draft from your intake</span></div>
        <p className="cf-test-kicker">Use this draft to resolve: <strong>{simulation.input.decisionQuestion || "Set one decision to resolve before testing."}</strong> It comes from your intake, not from simulated customer reactions. Review it before you use it.</p>
        <div className="cf-test-copy"><span>OFFER TO SHOW</span><h3>{simulation.testPlan?.landingPageHeadline || simulation.input.oneLinePitch}</h3><p>{simulation.testPlan?.landingPageCopy || simulation.input.oneLinePitch}</p></div>
        <div className="cf-test-grid"><div><span>PRICE TEST</span><p>{simulation.testPlan?.priceTest || simulation.input.proposedPricing || "Price not set."}</p></div><div><span>WHAT TO RECORD</span><p>Use one time window. Keep exposure, task completion, sign-ups, payments, and interview notes as separate counts.</p></div><div><span>PASS RULE</span><p>{simulation.testPlan?.passRule || simulation.input.realWorldTestRule || "Unknown. Set a measurable threshold before collecting results."}</p></div></div>
        <h3>Interview prompts</h3>
        {simulation.testPlan?.interviewScript?.length ? <ol>{simulation.testPlan.interviewScript.map((line, index) => <li key={index}>{line}</li>)}</ol> : <p className="rep-note">No interview prompts were saved. Add a customer task and audience in the intake to draft them.</p>}
        <p className="rep-caveat">{simulation.testPlan?.prototypeDisclosure || "Label prototypes clearly and do not imply a product exists when it does not."}</p>
      </section>

      <section className="rep-section cf-customer-simulation" aria-labelledby="customer-simulation-title">
        <div className="cf-block-heading"><div><span className="cf-small-label">SYNTHETIC CUSTOMER REACTIONS{reactionReplicate ? ` · SEED ${reactionReplicate.seed}` : ""}</span><h2 id="customer-simulation-title">Customer simulation</h2></div>{customerRows.length > 0 && <span>Showing {customerRows.length} of {reactionReplicate.reactions.length} saved reactions</span>}</div>
        <p className="rep-note">These are AI-generated hypotheses from the evidence-backed personas, not interviews, survey answers, or a representative sample. The rule-based verdict uses the saved replicate aggregates; these individual responses help you inspect what went into them.</p>
        {customerRows.length ? <div className="cf-customer-grid">{customerRows.map(({ reaction, persona, segment }) => <article className="cf-customer-card" key={`${reaction.seed}-${reaction.personaId}`}>
          <div className="cf-customer-head"><div><strong>{persona.label || persona.id}</strong><span>{segment?.name || reaction.segmentId}</span></div><span className={`cf-reaction-pill cf-reaction-${reaction.wouldTry || "maybe"}`}>Would try: {reaction.wouldTry || "not stated"}</span></div>
          <dl className="cf-customer-facts">
            <div><dt>Current workaround</dt><dd>{persona.currentWorkaround || "Not stated"}</dd></div>
            <div><dt>What they understood</dt><dd>{reaction.comprehension || "Not recorded"}</dd></div>
            <div><dt>Switch trigger</dt><dd>{reaction.switchTrigger || "Not stated"}</dd></div>
            <div><dt>Would pay at the offer</dt><dd>{reaction.wouldPay ? "Yes" : "No"} · stated likelihood {formatPct(reaction.payPurchaseProbability)}</dd></div>
          </dl>
          {reaction.objectionEvidence?.length > 0 && <blockquote className="cf-customer-quote">“{reaction.objectionEvidence[0].quote}”<a href={reaction.objectionEvidence[0].sourceUrl} target="_blank" rel="noreferrer">Source ↗</a></blockquote>}
          <small>Persona details are synthetic and linked to {persona.evidenceIds?.length || 0} source item{persona.evidenceIds?.length === 1 ? "" : "s"}.</small>
        </article>)}</div> : <div className="cf-empty-report"><strong>No synthetic customer reactions were generated.</strong><p>This run had {coverage.items || 0} quoted source items across {coverage.sources || 0} domains, below the evidence gate. It saved the rule-based “Not enough signal” report, but stopped before generating personas or reactions. Add relevant evidence with exact, fetchable customer language and run again; the override saves a report but does not bypass the simulation evidence gate.</p></div>}
      </section>

      <section className="rep-section">
        <h2>Objections with source quotes</h2><p className="rep-note">Each objection below is copied from a checked source quote. The reaction count is synthetic; unsupported summaries are omitted.{coverage.excludedWithoutQuotes ? ` ${coverage.excludedWithoutQuotes} listing${coverage.excludedWithoutQuotes === 1 ? " was" : "s were"} kept as context but excluded because no source passage was fetched.` : ""}</p>
        {objectionRows.length ? <div className="cf-objection-list">{objectionRows.slice(0, 5).map((row, index) => <article className="cf-objection" key={`${row.text}-${index}`}>
          <div className="cf-objection-rank">0{index + 1}</div><div><h3>{row.text}</h3><span className="cf-grounding">{row.count} synthetic reactions · {row.evidence?.length || 0} linked source items</span>
            {(row.evidence || []).slice(0, 2).map((citation) => <blockquote key={citation.evidenceId}>“{citation.quote}”<a href={citation.sourceUrl} target="_blank" rel="noreferrer">Source ↗</a></blockquote>)}
          </div>
        </article>)}</div> : <div className="cf-empty-report">No source-backed objections were produced for this run.</div>}
      </section>

      <section className="rep-section">
        <h2>Interest by evidence group</h2><p className="rep-note">Groups are based on this source sample. Their shares are not population estimates.</p>
        {aggregate.segments?.length ? <div className="rep-cohort-grid">{aggregate.segments.map((row, index) => {
          const segment = simulation.segments?.find((item) => item.id === row.segmentId);
          return <article className="rep-cohort cf-interest" key={row.segmentId}>
            <div className="cf-interest-head"><h3>{segment?.name || row.segmentId}</h3><span>{formatPct(row.segmentShare)}</span></div>
            <div className="cf-bar"><span style={{ width: `${Math.max(0, Math.min(100, (row.behaviorAdjustedTryIntent || 0) * 100))}%` }} /></div>
            <p><strong>{formatPct(row.behaviorAdjustedTryIntent)}</strong> behavior-adjusted simulated try intent</p>
            <p>Sample: {row.reactionCount || 0} persona reactions · price range {priceRangeLabel(row)}</p>
            <p>Grounding: {(segment?.evidenceIds || []).length} evidence items from this source set.</p>
          </article>;
        })}</div> : <div className="cf-empty-report">There were no complete evidence groups, so no segment interest is shown.</div>}
      </section>

      <section className="rep-section cf-report-two-col">
        <div><h2>Indicative price range</h2>{range ? <div className="cf-price-range"><strong>{range.currency} {range.lower}–{range.upper}</strong><span>{range.cadence || "period not set"}</span><p>{range.method}</p></div> : <p className="rep-note">No stable stated price range was available. That is not a zero-price recommendation.</p>}</div>
        <div><h2>Feature priority</h2>{aggregate.features?.length ? <ol className="cf-feature-rank">{aggregate.features.slice(0, 5).map((row) => <li key={row.feature}><span>{row.feature}</span><strong>{row.recommendation || "review"}</strong></li>)}</ol> : <p className="rep-note">No feature ranking was produced. Add at least two concrete current features to compare.</p>}</div>
      </section>

      {isVersion && original && <section className="rep-section cf-version-compare">
        <div className="cf-block-heading"><div><span className="cf-small-label">SIDE BY SIDE</span><h2>What changed from the original</h2></div><span>{simulation.versionLabel || "New version"}</span></div>
        <div className="cf-compare-grid"><CompareColumn label={`Original · v${original.version || 1}`} run={original} /><CompareColumn label={simulation.versionLabel || `Changed · v${simulation.version}`} run={simulation} /></div>
        {simulation.whatIf && <p className={`cf-compare-note ${simulation.comparison?.noRealChange ? "quiet" : ""}`}>{simulation.comparison?.note || "New version; compare these synthetic results with a real test."}</p>}
      </section>}

      <section className="rep-section cf-followup">
        <div className="cf-block-heading"><div><span className="cf-small-label">FIXED REPORT · SAVED-RUN RETRIEVAL</span><h2>Ask about this result</h2></div><span>Follow-up does not regenerate the report</span></div>
        {answerCard && <article className="cf-answer-card"><span className="cf-small-label">YOU ASKED</span><p className="cf-answer-question">{answerCard.question}</p><p>{answerCard.text}</p>
          {answerCard.suggestWhatIf && <button type="button" className="cf-button cf-button-quiet" onClick={() => document.getElementById("what-if-title")?.scrollIntoView({ behavior: "smooth" })}>Create a what-if version ↓</button>}
          {answerCard.sources?.map((source) => <a className="cf-answer-citation" key={source.evidenceId} href={source.sourceUrl} target="_blank" rel="noreferrer">{source.evidenceId}: “{source.quote}” ↗</a>)}
          {answerCard.citations?.personas?.length > 0 && <small>Synthetic persona records: {answerCard.citations.personas.join(", ")}. These are not interviewees.</small>}
        </article>}
        <form className="cf-followup-form" onSubmit={ask}><label className="cf-field"><span>Ask about the saved evidence, price range, segments, or objections</span><textarea rows={2} value={followup} onChange={(event) => setFollowup(event.target.value)} maxLength={800} placeholder="Why did this group object? What source quote supports that?" /></label><button type="submit" className="cf-button cf-button-primary" disabled={busy || !followup.trim()}>Ask from this run <span aria-hidden="true">→</span></button></form>
        {simulation.personas?.length > 0 && <details className="cf-persona-interview">
          <summary>Interview a synthetic persona</summary>
          <p>This retrieves the persona’s saved reaction. It creates no new interview or provider call.</p>
          <div className="cf-persona-interview-row"><label className="cf-field"><span>Saved persona</span><select value={interviewPersonaId} onChange={(event) => setInterviewPersonaId(event.target.value)}>{simulation.personas.map((persona) => <option key={persona.id} value={persona.id}>{persona.label || persona.id}</option>)}</select></label><button type="button" className="cf-button cf-button-quiet" onClick={() => onInterviewPersona(interviewPersonaId)} disabled={busy || !interviewPersonaId}>Show saved response</button></div>
        </details>}
        <p className="cf-sources-note">Answers use only saved report fields. Unsupported questions are returned as unknown; changes to inputs need a new version.</p>
      </section>

      <section className="rep-section cf-what-if-section" aria-labelledby="what-if-title">
        <div className="cf-block-heading"><div><span className="cf-small-label">VERSIONED WHAT-IF</span><h2 id="what-if-title">Change one input</h2></div><span>Evidence and personas are reused</span></div>
        <form className="cf-what-if-form" onSubmit={onWhatIf}>
          <label className="cf-field"><span>Input to change</span><select value={whatIfKind} onChange={(event) => setWhatIfKind(event.target.value)}><option value="price">Price</option><option value="audience">Audience</option><option value="feature">Feature</option><option value="positioning">Positioning</option></select></label>
          {whatIfKind === "feature" && <label className="cf-field"><span>Action</span><select value={featureAction} onChange={(event) => setFeatureAction(event.target.value)}><option value="add">Add one feature</option><option value="remove">Remove one feature</option><option value="replace">Replace one feature</option></select></label>}
          {whatIfKind === "feature" && ["remove", "replace"].includes(featureAction) && <label className="cf-field"><span>Existing feature</span><select value={featureTarget} onChange={(event) => setFeatureTarget(event.target.value)}><option value="">Choose a current feature</option>{availableFeatures.map((feature) => <option key={feature}>{feature}</option>)}</select></label>}
          <label className="cf-field"><span>{whatIfKind === "price" ? "New price" : whatIfKind === "audience" ? "New audience" : whatIfKind === "positioning" ? "New positioning" : featureAction === "remove" ? "Confirm the feature name" : "Feature name"}</span><input value={whatIfValue} onChange={(event) => setWhatIfValue(event.target.value)} maxLength={800} required placeholder={whatIfKind === "price" ? "PHP 199 per month" : "Describe one change"} /></label>
          <button type="submit" className="cf-button cf-button-quiet" disabled={busy || !whatIfValue.trim()}>Run side-by-side version</button>
        </form>
        <p className="rep-note">A price or offer change reruns persona reactions from the saved evidence. Earlier reports stay unchanged. Differences smaller than the recorded stability threshold are labelled “no real change.”</p>
        {versions.length > 0 && <div className="cf-version-list"><span>VERSION HISTORY</span>{versions.map((version) => <button key={version.id} type="button" onClick={() => openSavedRun(version.id)}>{version.label} <small>{version.status}</small></button>)}</div>}
      </section>

      <section className="rep-section cf-real-results">
        <div className="cf-block-heading"><div><span className="cf-small-label">VALIDATION LOOP</span><h2>Log real results</h2></div><span>The original prediction stays frozen</span></div>
        {realResultStatus && <div className="cf-success-note" role="status">{realResultStatus}</div>}
        <p className="rep-note">Enter aggregate counts only. Do not upload customer names, messages, or row-level data. Results are scored against v1 and stored separately.</p>
        {!realFormOpen ? <button type="button" className="cf-button cf-button-quiet" onClick={() => setRealFormOpen(true)}>＋ Add a real test result</button> : <form className="cf-real-form" onSubmit={submitRealResult}>
          <label className="cf-field"><span>Test type</span><select value={realForm.testType} onChange={(event) => updateReal("testType", event.target.value)}><option value="landing-page">Landing page</option><option value="fake-door">Fake door</option><option value="interview">Interview</option><option value="beta">Beta test</option><option value="other">Other</option></select></label>
          <label className="cf-field"><span>Sample size</span><input type="number" min="1" max="1000000" required value={realForm.sampleSize} onChange={(event) => updateReal("sampleSize", event.target.value)} /></label>
          <label className="cf-field"><span>Start date</span><input type="date" required value={realForm.startDate} onChange={(event) => updateReal("startDate", event.target.value)} /></label>
          <label className="cf-field"><span>End date</span><input type="date" required value={realForm.endDate} onChange={(event) => updateReal("endDate", event.target.value)} /></label>
          <label className="cf-field cf-wide"><span>Source link or record label</span><input required value={realForm.source} onChange={(event) => updateReal("source", event.target.value)} placeholder="Experiment dashboard, test 1" /></label>
          <div className="cf-field cf-wide"><span>Observed counts</span><div className="cf-count-grid">
            <label>People exposed<input type="number" min="0" value={realForm.exposed} onChange={(event) => updateReal("exposed", event.target.value)} /></label>
            <label>Sign-ups<input type="number" min="0" value={realForm.signups} onChange={(event) => updateReal("signups", event.target.value)} /></label>
            <label>Payments<input type="number" min="0" value={realForm.payments} onChange={(event) => updateReal("payments", event.target.value)} /></label>
            <label>Interviews<input type="number" min="0" value={realForm.interviews} onChange={(event) => updateReal("interviews", event.target.value)} /></label>
            <label>Positive interviews<input type="number" min="0" value={realForm.positiveInterviews} onChange={(event) => updateReal("positiveInterviews", event.target.value)} /></label>
          </div></div>
          <label className="cf-field"><span>Actual price tested</span><input type="number" min="0.01" step="0.01" value={realForm.actualPrice} onChange={(event) => updateReal("actualPrice", event.target.value)} placeholder="Optional" /></label>
          <label className="cf-field"><span>Currency</span><select value={realForm.currency} onChange={(event) => updateReal("currency", event.target.value)}>{["PHP", "USD", "SGD", "MYR", "IDR", "THB", "VND"].map((currency) => <option key={currency}>{currency}</option>)}</select></label>
          <div className="cf-real-actions"><button type="button" className="cf-button cf-button-quiet" onClick={() => setRealFormOpen(false)}>Cancel</button><button type="submit" className="cf-button cf-button-primary" disabled={busy}>Score and create updated version</button></div>
        </form>}
        {simulation.limits?.realDataCalibration && <p className="cf-calibration-note">Calibration: {simulation.limits.realDataCalibration.note}</p>}
      </section>

      <section className="rep-section cf-limits">
        <h2>Grounding and limits</h2>
        <p className="rep-note">Evidence coverage: {coverage.status || "insufficient"}; {coverage.items || 0} items across {coverage.sources || 0} sources. Persona reactions are synthetic hypotheses, not interviews or a representative survey. Segment shares refer to the evidence sample, not market prevalence.</p>
        {simulation.budget && <p className="rep-note">Provider usage: {simulation.budget.calls || 0} calls · {simulation.budget.totalTokens || 0} tokens · {money(simulation.budget.costUsd)} actual cost. Model IDs: {Object.values(simulation.modelIds || {}).filter(Boolean).join(", ") || "not recorded"}.</p>}
        {simulation.evidenceOverride?.recorded && <p className="rep-caveat">The founder recorded an override after the evidence coverage check reported insufficient coverage.</p>}
      </section>
      <BacktestNote quality={quality} />
      <footer className="cf-report-footer">CrucibleFish keeps this report fixed. Follow-up questions retrieve saved evidence; changed inputs and real results create new versions.</footer>
    </article>
  </section>;
}

function verdictSlug(value) {
  return String(value || "not-enough-signal").toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
}

function CompareColumn({ label, run }) {
  const aggregate = run.aggregates?.[0] || {};
  return <article className="cf-compare-column"><span className="cf-small-label">{label}</span><strong className={`cf-compare-verdict verdict-text-${verdictSlug(run.verdict?.label)}`}>{run.verdict?.label || "Not enough signal"}</strong><dl><div><dt>Try intent</dt><dd>{formatPct(aggregate.behaviorAdjustedTryIntent)}</dd></div><div><dt>Price range</dt><dd>{aggregate.priceRange ? `${aggregate.priceRange.currency} ${aggregate.priceRange.lower}–${aggregate.priceRange.upper}` : "Unavailable"}</dd></div><div><dt>Top objection</dt><dd>{aggregate.topObjections?.[0]?.text || "None source-backed"}</dd></div></dl></article>;
}

function BacktestNote({ quality }) {
  if (!quality?.direction) return null;
  const direction = quality.direction;
  return <section className="rep-section cf-backtest-note">
    <span className="cf-small-label">HISTORICAL BACKTEST · {direction.total} CASES</span>
    <h2>{Math.round((direction.accuracy || 0) * 100)}% direction accuracy · {direction.beatsBaseline ? "above" : "tied with or below"} the baseline</h2>
    <p>{direction.hits}/{direction.total} cases matched; baseline {direction.baselineAccuracy === null ? "not available" : `${Math.round(direction.baselineAccuracy * 100)}%`}. Price proxy coverage: {quality.priceCompatibility?.scored || 0}/{quality.priceCompatibility?.eligible || 0} scored. {quality.limit}</p>
    <p>This is a ten-case development backtest, not evidence that future predictions are accurate. The recorded next step is to improve dated historical-source coverage.</p>
  </section>;
}

function TrackView({ track, openRun }) {
  return <section className="cf-page cf-track" aria-labelledby="track-title">
    <div className="cf-eyebrow"><span>04</span> TRACK RECORD <span className="cf-eyebrow-line" /></div>
    <div className="cf-page-title-row"><div><h1 id="track-title">Predictions against real tests.</h1><p>Every logged outcome is scored against the original saved prediction. Updated versions never replace it.</p></div></div>
    <div className="cf-track-metrics"><div><span>Saved predictions</span><strong>{track?.summary?.predictions ?? 0}</strong></div><div><span>Real tests logged</span><strong>{track?.summary?.loggedTests ?? 0}</strong></div><div><span>Direction hit rate</span><strong>{track?.summary?.directionHitRate === null || track?.summary?.directionHitRate === undefined ? "—" : formatPct(track.summary.directionHitRate)}</strong><small>Across {track?.summary?.scoredTests || 0} scored tests</small></div></div>
    {!track?.runs?.length ? <div className="cf-empty-box"><strong>No completed predictions yet.</strong><p>Run an idea first. When a real test finishes, log aggregate outcomes from its report.</p></div> : <div className="cf-track-list">{track.runs.map((row) => <article className="cf-track-row" key={row.id}>
      <div className="cf-track-main"><span className="cf-small-label">{row.createdAt ? new Date(row.createdAt).toLocaleDateString() : "Saved"}</span><h2>{row.startupName}</h2><span className="cf-kind">{row.verdict}</span></div>
      <div className="cf-track-outcomes">{row.outcomes?.length ? row.outcomes.map((outcome) => <div key={outcome.id}><strong>{outcome.score?.directionHit === null ? "Direction not scored" : outcome.score?.directionHit ? "Direction hit" : "Direction missed"}</strong><span>{outcome.score?.observedRate === null ? "No conversion denominator" : `Observed ${formatPct(outcome.score.observedRate)}`}</span><span>Price range: {outcome.score?.priceRangeHit === null ? "not scored" : outcome.score.priceRangeHit ? "hit" : "miss"}</span></div>) : <span className="cf-muted">No real outcome logged</span>}</div>
      <button type="button" className="cf-button cf-button-quiet" onClick={() => openRun(row.id)}>Open prediction</button>
    </article>)}</div>}
    <p className="cf-tracker-limit">The direction rubric uses app thresholds (40% simulated intent, 20% observed conversion). It is not a validated market benchmark. Market-wide adjustment requires at least five usable real tests.</p>
  </section>;
}

function DemoView({ demo, loading, startNew }) {
  return <section className="cf-page cf-demo" aria-labelledby="demo-title">
    <div className="cf-eyebrow"><span>DEMO</span> MOCKED PROVIDER FLOW <span className="cf-eyebrow-line" /></div>
    <div className="cf-page-title-row"><div><h1 id="demo-title">See how different offers move the result.</h1><p>This offline demo uses synthetic evidence and a deterministic mock model. It makes no network or paid calls.</p></div><button type="button" className="cf-button cf-button-quiet" onClick={startNew}>Try your own idea</button></div>
    {loading ? <div className="cf-loading-card" role="status">Running offline mock cases…</div> : demo?.cases?.length ? <>
      <div className="cf-demo-badge">{demo.mode} · paid calls {demo.paidCalls} · network calls {demo.networkCalls}</div>
      <div className="cf-demo-grid">{demo.cases.map((row) => <article className="cf-demo-card" key={row.name}>
        <span className="cf-small-label">{row.coverage} coverage · {row.evidenceItems} items</span><h2>{row.name}</h2><strong>{row.verdict}</strong><p>{row.reason}</p>
        <dl><div><dt>Try intent</dt><dd>{formatPct(row.behaviorAdjustedTryIntent)}</dd></div><div><dt>Price fit</dt><dd>{formatPct(row.priceFit)}</dd></div></dl>
        {row.customerSample?.length > 0 && <details className="cf-demo-reactions"><summary>Inspect {row.customerSample.length} mock customer reactions</summary>
          <p className="cf-demo-reactions-note">These are deterministic mock responses from synthetic personas, not customer research.</p>
          <div className="cf-demo-reaction-list">{row.customerSample.map((customer, index) => <article key={`${row.name}-${customer.label}-${index}`}>
            <div><strong>{customer.label}</strong><span>{customer.segment}</span></div>
            <p><b>Current workaround:</b> {customer.currentWorkaround || "Not stated"}</p>
            <p><b>Understood:</b> {customer.comprehension || "Not recorded"}</p>
            <p><b>Try:</b> {customer.initialWouldTry} → {customer.wouldTry} · <b>Pay:</b> {customer.wouldPay ? "yes" : "no"}</p>
            <p><b>Switch trigger:</b> {customer.switchTrigger || "Not stated"}</p>
          </article>)}</div>
        </details>}
      </article>)}</div>
      <p className="cf-demo-disclaimer">{demo.disclaimer}</p>
    </> : <div className="cf-empty-box">The offline demo could not load. {demo?.error || ""}</div>}
  </section>;
}

createRoot(document.getElementById("root")).render(<App />);
