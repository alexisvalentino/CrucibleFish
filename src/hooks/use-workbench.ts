import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultSensitivity } from '@/engine/drivers'
import type { ReduceReport } from '@/engine/privacy'
import type { Brief, Correction, SegmentAdjust, DepthTier, EnsembleResult, MarketEvidence, OutcomeDecision, OutcomeRecord, RunConfig, RunMode, SavedRun } from '@/engine/types'
import { acceptFact, acceptedFacts, rejectFact, resetFact, type EvidenceInputs } from '@/engine/evidence'
import type { WorkerRequest, WorkerResponse } from '@/engine/worker'
import type { WhatIfChange, WhatIfResult } from '@/engine/whatif'
import type { CombinationCheck } from '@/engine/morris'
import { BASE_SEED, DEFAULT_MARKET, simMarket, withPricing, type MarketInputs } from '@/engine/market'
import { candidatePrices, priceSweep, type PriceRow } from '@/engine/pricing'
import { passRuleFor } from '@/engine/advice'
import { correctionFactor, experimentIdFor, gradeOutcome, outcomesOf, sameExperiment } from '@/engine/calibration'
import { fitCorrection } from '@/engine/correction'
import { isLocalQuestion, runContext } from '@/engine/run-context'
import { askRunGuide } from '@/engine/run-guide'
import { api, type AiSummary, type ApiStatus, type Audit, type GuideAnswer } from '@/lib/api'
import { runSummary } from '@/engine/summary'
import { checkLines } from '@/engine/checks'
import { backupOf, keepStorage, lastBackupAt, markBackedUp, mergeRuns, newExperimentId, newRunId, parseBackup, runStore, unbackedResults } from '@/lib/run-store'

export const SAMPLE_BRIEF: Brief = {
  ideaName: 'FixFinder',
  targetUsers: 'Homeowners who need regular cleaning, plus repairs or renovation work',
  coreOffer: 'Marketplace that matches homeowners with background-checked local service providers, with upfront quotes, booking and in-app payment',
  currentWorkaround: 'Asking neighbours, Facebook groups and calling contractors from Google search',
  region: 'Singapore',
  // Weekly, for the cleaning. At monthly the sample sat on the 10% TRIM line and its action changed
  // with the profile count (TRIM at 100, WAIT BEFORE PIVOT at 400). Weekly gives WAIT BEFORE PIVOT at
  // depth 5, 10 and 15, 5 or 8 seeds, and 100, 200 or 400 profiles.
  market: { buyer: 'consumer', pricePerMonth: 15, frequency: 'weekly', trustRisk: true },
}

/** Must match GUIDE_LIMITS.questionChars on the server. */
export const GUIDE_QUESTION_CHARS = 300
const GUIDE_THREAD_MAX = 40

export interface WorkbenchState {
  brief: Brief
  mode: RunMode
  depth: DepthTier
  seeds: number
  profiles: number
  sensitivity: Record<string, number>
  grounding?: ReduceReport
  /** Applied correction from the founder's logged tests of this idea. */
  correction?: Correction
  result?: EnsembleResult
  running: boolean
  progress: number
  error?: string
  savedRuns: SavedRun[]
  activeRunId?: string
  /** The published run a corrected re-run came from; saved as `parentId` when it is published. */
  parentRunId?: string
  /** Quoted market facts from the web. They change inputs only when the founder accepts one. */
  evidence?: MarketEvidence
  /** `key` records the brief, depth and accepted facts the review was made for (see aiKey). */
  aiReview?: { segmentAdjust: SegmentAdjust; rationale: Record<string, string>; calls: number; key?: string }
  apiStatus?: ApiStatus & { offline?: boolean }
  busy?: Busy
  apiError?: string
  /** Run Guide chat for the current idea. Kept in memory only. */
  guideThread: GuideTurn[]
  /** AI Run Guide questions used for the current idea. */
  guideUsed: number
  /** Last price check, with the market inputs it was run for. */
  /** `profiles` and `seeds` are kept so the panel can say how coarse the numbers are. */
  priceCheck?: { rows: PriceRow[]; market: MarketInputs; profiles: number; seeds: number }
  /** Fields filled from the founder's website, so the form can say where they came from. */
  autofilled?: { url: string; fields: string[]; injectionWarning: boolean }
  /** The AI audit for one result. `forRun` ties it to that result, so a new run hides it. */
  audit?: Audit & { forRun: EnsembleResult }
  /** The AI summary for one result and its logged outcomes. key ties it to both, so a new run or result hides it. */
  aiSummary?: AiSummary & { forRun: EnsembleResult; key: string }
  /** The last what-if for the shown result. `forRun` ties it to that result, so a new run hides it. */
  whatIf?: WhatIfResult & { forRun: EnsembleResult }
  whatIfRunning?: boolean
  /** The combination check for the shown result. orRun ties it to that result, so a new run hides it. */
  combination?: CombinationCheck & { forRun: EnsembleResult }
  combinationRunning?: boolean
  /** Customer the Customers tab should open, e.g. after clicking a flipped customer. */
  focusProfile?: string
}

export interface GuideTurn {
  q: string
  a: string
  /** 'ai' = model answer, 'local' = exact lookup from run data, 'error' = not answered. */
  source: 'ai' | 'local' | 'error'
  /** AI answers: the run data cited, checked on the server. */
  refs?: GuideAnswer['refs']
  /** AI answers: numbers not found in this run's data. */
  unmatched?: string[]
  /** Results changed after this answer, so it may describe an earlier run. */
  stale?: boolean
}

type Busy = 'ai' | 'evidence' | 'notes' | 'guide' | 'autofill' | 'audit' | 'summary'

/**
 * Web search and interview notes share one fact list. Fetching one kind replaces only that kind,
 * keeping the other kind's facts and their accepted or ignored status.
 */
export function mergeEvidence(prev: MarketEvidence | undefined, next: MarketEvidence, kind: 'web' | 'notes'): MarketEvidence {
  const keep = (prev?.facts ?? []).filter((f) => (f.origin ?? 'web') !== kind)
  const fresh = next.facts.map((f) => ({ ...f, origin: kind }))
  if (kind === 'notes') return { ...(prev ?? { ...next, facts: [] }), facts: [...keep, ...fresh], notesReadAt: next.searchedAt, notesDropped: next.dropped }
  return { ...next, facts: [...fresh, ...keep], notesReadAt: prev?.notesReadAt, notesDropped: prev?.notesDropped }
}

/** The simulation config for the current workbench state. */
function configFrom(cur: WorkbenchState): RunConfig {
  return {
    // AI mode without fetched adjustments falls back to rules until the AI review runs.
    segmentAdjust: cur.mode === 'ai' ? cur.aiReview?.segmentAdjust : undefined,
    mode: cur.mode,
    depth: cur.depth,
    seeds: cur.seeds,
    profiles: cur.profiles,
    days: 30,
    // Fixed seed: wording and the idea name never change results, only the inputs that model the market.
    baseSeed: BASE_SEED,
    sensitivity: cur.sensitivity,
    priors: cur.mode === 'customer_data' ? cur.grounding?.priors : undefined,
    market: simMarket(cur.brief.market ?? DEFAULT_MARKET),
    correction: cur.correction,
  }
}

/** What the AI review depends on. A review made for another key is out of date. */
function aiKey(cur: WorkbenchState): string {
  const b = cur.brief
  const facts = acceptedFacts(cur.evidence).map((f) => f.id)
  return JSON.stringify([b.targetUsers, b.coreOffer, b.currentWorkaround, b.region ?? '', cur.depth, facts])
}

/** Whether pressing Run in the current mode needs a new AI review first. */
const needsAiReview = (cur: WorkbenchState) => cur.mode === 'ai' && (!cur.aiReview || cur.aiReview.key !== aiKey(cur))

/** AI-Assisted runs use at most this many profiles. */
export const AI_MAX_PROFILES = 100

export function useWorkbench() {
  const [s, setS] = useState<WorkbenchState>({
    brief: SAMPLE_BRIEF,
    // AI-Assisted by default. The opening sample run below is still the local baseline, so loading the
    // page spends no model calls; the first Run press fetches the AI review.
    mode: 'ai',
    depth: 10,
    seeds: 5,
    profiles: 100,
    sensitivity: defaultSensitivity(),
    running: false,
    progress: 0,
    savedRuns: [],
    guideThread: [],
    guideUsed: 0,
  })
  const workerRef = useRef<Worker | null>(null)
  /** True once the founder picks a mode, so the AI fallback never overrides their choice. */
  const modeChosen = useRef(false)
  const reqId = useRef(0)
  /** Side jobs (what-if, combination check) count down from -1; each keeps its latest id so a reply to an older request is dropped. */
  const sideId = useRef(0)
  const whatIfId = useRef(0)
  const combinationId = useRef(0)
  const stateRef = useRef(s)
  stateRef.current = s

  useEffect(() => {
    const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = w
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data
      // What-ifs use negative ids, so they never collide with a run's progress or result.
      if (m.id < 0) {
        if (m.id === combinationId.current) {
          if (m.type === 'combination') setS((p) => (p.result ? { ...p, combinationRunning: false, combination: { ...m.result, forRun: p.result } } : { ...p, combinationRunning: false }))
          else if (m.type === 'error') setS((p) => ({ ...p, combinationRunning: false, apiError: m.message }))
          return
        }
        if (m.id !== whatIfId.current) return
        if (m.type === 'whatif') setS((p) => (p.result ? { ...p, whatIfRunning: false, whatIf: { ...m.result, forRun: p.result } } : { ...p, whatIfRunning: false }))
        else if (m.type === 'error') setS((p) => ({ ...p, whatIfRunning: false, apiError: m.message }))
        return
      }
      if (m.id !== reqId.current) return // stale response from a superseded run
      if (m.type === 'progress') setS((p) => ({ ...p, progress: m.done / m.total }))
      else if (m.type === 'done')
        setS((p) => ({
          ...p,
          result: m.result,
          running: false,
          progress: 1,
          error: undefined,
          // A new result is a new, unpublished prediction. Detach it from the saved run so
          // publishing or logging an outcome can never overwrite what was published earlier.
          activeRunId: undefined,
          // Earlier answers described the previous result; mark them so nobody misreads them.
          guideThread: p.guideThread.map((t) => ({ ...t, stale: true })),
        }))
      else if (m.type === 'error') setS((p) => ({ ...p, running: false, error: m.message }))
    }
    // A crash inside the worker (not a thrown run error) would otherwise leave Run stuck on "Running".
    w.onerror = (e) => {
      e.preventDefault()
      setS((p) => ({ ...p, running: false, error: 'The simulation stopped unexpectedly. Your inputs are kept; press Run to try again.' }))
    }
    void runStore.list().then((savedRuns) => setS((p) => ({ ...p, savedRuns })))
    return () => w.terminate()
  }, [])

  const set = useCallback(<K extends keyof WorkbenchState>(k: K, v: WorkbenchState[K]) => {
    if (k === 'mode') modeChosen.current = true
    setS((p) => ({ ...p, [k]: v }))
  }, [])

  /** `over` is saved to state; `configOnly` changes only this run's config, e.g. the free opening baseline. */
  const run = useCallback((over: Partial<WorkbenchState> = {}, configOnly: Partial<WorkbenchState> = {}) => {
    const cur = { ...stateRef.current, ...over }
    if (!workerRef.current) return
    const config = configFrom({ ...cur, ...configOnly })
    const id = ++reqId.current
    setS((p) => ({ ...p, ...over, running: true, progress: 0, error: undefined }))
    workerRef.current.postMessage({ id, config } satisfies WorkerRequest)
  }, [])

  /**
   * Price check: re-runs the current setup at several monthly prices and compares
   * paying customers and simulated revenue. Base runs only (no driver attribution), so it takes well under a second.
   */
  const checkPrices = useCallback(() => {
    const cur = stateRef.current
    const m = simMarket(cur.brief.market ?? DEFAULT_MARKET)
    const config = configFrom(cur)
    const rows = priceSweep(config, candidatePrices(m))
    setS((p) => ({ ...p, priceCheck: { rows, market: m, profiles: config.profiles, seeds: config.seeds } }))
    return rows
  }, [])

  // Initial run so the workbench opens on real output. It uses the free local baseline even though
  // the mode is AI-Assisted, so the panel says "Run" gets the AI review rather than spending calls on load.
  useEffect(() => {
    const t = setTimeout(() => run({}, { mode: stateRef.current.mode === 'ai' ? 'rule' : stateRef.current.mode }), 0)
    return () => clearTimeout(t)
  }, [run])

  /** Slider changes recompute locally; no API calls involved. */
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const setSensitivity = useCallback(
    (id: string, v: number) => {
      const sensitivity = { ...stateRef.current.sensitivity, [id]: v }
      setS((p) => ({ ...p, sensitivity }))
      clearTimeout(debounce.current)
      debounce.current = setTimeout(() => run({ sensitivity }), 120)
    },
    [run],
  )
  /** Put every driver back to its default and run once. Cancels a slider run that is still waiting. */
  const resetSensitivity = useCallback(() => {
    clearTimeout(debounce.current)
    run({ sensitivity: defaultSensitivity() })
  }, [run])

  const refreshRuns = async () => {
    const savedRuns = await runStore.list()
    setS((p) => ({ ...p, savedRuns }))
    return savedRuns
  }

  /** Publish the current result. The pass rule is frozen here so it cannot move after a test. */
  const save = useCallback(async () => {
    const cur = stateRef.current
    if (!cur.result) return
    const prev = cur.savedRuns.find((r) => r.id === cur.activeRunId)
    // A published run keeps the brief it was published with, including its experiment ID.
    const brief = prev?.brief ?? { ...cur.brief, experimentId: experimentIdFor(cur.brief, cur.savedRuns, newExperimentId) }
    const rec: SavedRun = {
      id: cur.activeRunId ?? newRunId(),
      // Keep the original publish time so "predicted before testing" stays true.
      createdAt: prev?.createdAt ?? new Date().toISOString(),
      brief,
      result: cur.result,
      outcomes: prev ? outcomesOf(prev) : [],
      passRule: prev?.passRule ?? passRuleFor(cur.brief, cur.result),
      parentId: prev?.parentId ?? (cur.result.config.correction ? cur.parentRunId : undefined),
      evidence: cur.evidence,
    }
    await runStore.save(rec)
    void keepStorage()
    const savedRuns = await runStore.list()
    // Later runs of this idea, renamed or not, stay in the same experiment.
    setS((p) => ({ ...p, savedRuns, activeRunId: rec.id, brief: { ...p.brief, experimentId: brief.experimentId } }))
    return rec
  }, [])

  const load = useCallback((r: SavedRun) => {
    const c = r.result.config
    setS((p) => ({
      ...p,
      brief: r.brief,
      mode: c.mode,
      depth: c.depth,
      seeds: c.seeds,
      profiles: c.profiles,
      sensitivity: c.sensitivity,
      correction: c.correction,
      result: r.result,
      evidence: r.evidence,
      activeRunId: r.id,
      guideThread: [],
      guideUsed: 0,
    }))
  }, [])

  const newIdea = useCallback(() => {
    reqId.current++
    setS((p) => ({
      ...p,
      brief: { ideaName: '', targetUsers: '', coreOffer: '', currentWorkaround: '' },
      sensitivity: defaultSensitivity(),
      correction: undefined,
      grounding: undefined,
      evidence: undefined,
      // AI review is the default whenever the server has a key; the baseline is shown next to it.
      mode: p.apiStatus?.ai ? 'ai' : 'rule',
      result: undefined,
      activeRunId: undefined,
      parentRunId: undefined,
      running: false,
      aiReview: undefined,
      autofilled: undefined,
      guideThread: [],
      guideUsed: 0,
    }))
  }, [])
  /** Empty-state shortcut: fill in the sample brief and run it with the free rules-only baseline. The selected mode is kept. */
  const loadExample = useCallback(() => {
    const over: Partial<WorkbenchState> = {
      brief: SAMPLE_BRIEF,
      sensitivity: defaultSensitivity(),
      correction: undefined,
      grounding: undefined,
      evidence: undefined,
      activeRunId: undefined,
      parentRunId: undefined,
      aiReview: undefined,
      autofilled: undefined,
      guideThread: [],
      guideUsed: 0,
    }
    const mode = stateRef.current.mode === 'ai' ? 'rule' : stateRef.current.mode
    run(over, { mode: mode === 'customer_data' ? 'rule' : mode })
  }, [run])
  /* ------------------------------------------------------------- server calls */

  const withBusy = async <T,>(key: Busy, fn: () => Promise<T>) => {
    setS((p) => ({ ...p, busy: key, apiError: undefined }))
    try {
      return await fn()
    } catch (e) {
      setS((p) => ({ ...p, apiError: e instanceof Error ? e.message : String(e) }))
    } finally {
      setS((p) => ({ ...p, busy: undefined }))
    }
  }

  /**
   * `auto` is the review started on page load. If the founder picks another mode while it is
   * in flight, the review is kept for later but does not switch the mode back.
   */
  const fetchAiReview = useCallback(
    (maxCalls = 4, auto = false) =>
      withBusy('ai', async () => {
        const cur = stateRef.current
        const facts = acceptedFacts(cur.evidence).map((f) => ({ claim: f.claim, quote: f.quote }))
        const out = await api.aiAssist(cur.brief, cur.depth, maxCalls, facts)
        const aiReview = { segmentAdjust: out.segmentAdjust, rationale: out.rationale, calls: out.calls, key: aiKey(cur) }
        if (auto && stateRef.current.mode !== 'ai') return setS((p) => ({ ...p, aiReview }))
        // AI-Assisted runs are capped at 100 profiles; the panel says so next to the field.
        run({ mode: 'ai', aiReview, profiles: Math.min(stateRef.current.profiles, AI_MAX_PROFILES) })
      }),
    [run],
  )

  /**
   * AI-Assisted is the default mode. When the server has no AI key or can't be reached, the mode
   * falls back to Baseline so Run still works; it never overrides a mode the founder picked.
   */
  const refreshStatus = useCallback(async () => {
    const fallback = (apiStatus: WorkbenchState['apiStatus']) =>
      setS((p) => ({ ...p, apiStatus, mode: !apiStatus?.ai && p.mode === 'ai' && !modeChosen.current ? 'rule' : p.mode }))
    try {
      const apiStatus = await api.status()
      fallback(apiStatus)
      return apiStatus
    } catch {
      fallback({ ai: false, firecrawl: false, tokenRequired: false, aiCallCap: 100, guideCap: 0, offline: true })
    }
  }, [])
  useEffect(() => {
    // The sample opens on the local baseline run only. No AI review is fetched until the founder
    // presses Run, so opening the page never starts a second run or spends model calls.
    void refreshStatus()
  }, [refreshStatus])

  /**
   * The one Run button: fetches an AI review only when the mode needs one and the current review
   * is missing or was made for different inputs, then runs once.
   */
  const runAll = useCallback(() => {
    const cur = stateRef.current
    if (cur.running || cur.busy) return
    if (needsAiReview(cur)) return void fetchAiReview(4)
    run({ activeRunId: undefined })
  }, [run, fetchAiReview])

  /** Recovery when the AI review fails: switch to the free baseline and run it once. */
  const runBaseline = useCallback(() => {
    if (stateRef.current.running || stateRef.current.busy) return
    modeChosen.current = true
    run({ mode: 'rule', activeRunId: undefined, apiError: undefined })
  }, [run])

  const fetchEvidence = useCallback(
    (readPages: boolean) =>
      withBusy('evidence', async () => {
        const evidence = await api.evidence(stateRef.current.brief, readPages)
        // New facts start as pending, so the current result stays valid until one is accepted.
        // A new search replaces the web facts and keeps the ones from interview notes.
        setS((p) => ({ ...p, evidence: mergeEvidence(p.evidence, evidence, 'web') }))
      }),
    [],
  )
  /** Facts from the founder's own interview notes, checked the same way. Replaces earlier note facts only. */
  const fetchNoteEvidence = useCallback(
    (notes: string) =>
      withBusy('notes', async () => {
        const evidence = await api.noteEvidence(stateRef.current.brief, notes)
        setS((p) => ({ ...p, evidence: mergeEvidence(p.evidence, evidence, 'notes') }))
      }),
    [],
  )

  /** Fill empty brief fields from the founder's own page. Fields already typed are never replaced. */
  const autofill = useCallback(
    (url: string) =>
      withBusy('autofill', async () => {
        const out = await api.autofill(url)
        const cur = stateRef.current
        const b = { ...cur.brief, websiteUrl: out.url }
        const filled: string[] = []
        for (const [k, v] of Object.entries(out.fields) as Array<[keyof typeof out.fields, string | undefined]>) {
          if (v && !String(b[k] ?? '').trim()) {
            b[k] = v
            filled.push(k)
          }
        }
        const m = { ...(b.market ?? DEFAULT_MARKET) }
        if (out.market.buyer && !cur.brief.market) {
          m.buyer = out.market.buyer
          filled.push('buyer')
        }
        // Only fill a price the founder hasn't set. The site's price is read as a USD monthly subscription.
        const untouched = !cur.brief.market || (!cur.brief.market.pricing && cur.brief.market.pricePerMonth === DEFAULT_MARKET.pricePerMonth)
        if (out.market.pricePerMonth && out.market.pricePerMonth > 0 && untouched) {
          Object.assign(m, withPricing({ ...m, currency: 'USD' }, { model: 'subscription', amount: out.market.pricePerMonth, period: 'month' }))
          filled.push('pricePerMonth')
        }
        b.market = m
        setS((p) => ({ ...p, brief: b, autofilled: { url: out.url, fields: filled, injectionWarning: out.injectionWarning } }))
      }),
    [],
  )

  /**
   * Accept, reject or reset one fact. This only changes the inputs; nothing runs until the
   * founder presses Run, so several facts can be used and then run once.
   */
  const decideFact = useCallback((id: string, action: 'accept' | 'reject' | 'reset') => {
    const cur = stateRef.current
    if (!cur.evidence) return
    const inp: EvidenceInputs = { market: cur.brief.market ?? DEFAULT_MARKET, sensitivity: cur.sensitivity }
    const fn = action === 'accept' ? acceptFact : action === 'reject' ? rejectFact : resetFact
    const out = fn(cur.evidence, id, inp)
    setS((p) => ({ ...p, evidence: out.evidence, brief: { ...p.brief, market: out.inputs.market }, sensitivity: out.inputs.sensitivity }))
  }, [])

  /** Add one real result. Earlier results stay; each is graded against the frozen pass rule. */
  const logOutcome = useCallback(
    async (outcome: OutcomeRecord) => {
      const cur = stateRef.current
      // Score the published record as it was saved. Only publish now if nothing is published yet.
      const rec = cur.savedRuns.find((r) => r.id === cur.activeRunId) ?? (await save())
      if (!rec) return
      const rule = rec.passRule ?? passRuleFor(rec.brief, rec.result)
      const graded: OutcomeRecord = { ...outcome, grade: gradeOutcome(rule, outcome.converted, outcome.exposed) }
      // One daily count per day: a new count for the same day replaces the earlier one.
      const kept = outcomesOf(rec).filter((o) => !(graded.progress && o.progress && o.windowDays === graded.windowDays))
      await runStore.save({ ...rec, passRule: rule, outcomes: [...kept, graded], outcome: undefined })
      await refreshRuns()
    },
    [save],
  )

  /** Record or clear what the founder decided after one logged result. The result itself never changes. */
  const setDecision = useCallback(async (runId: string, loggedAt: string, decision: OutcomeDecision | undefined) => {
    const rec = stateRef.current.savedRuns.find((r) => r.id === runId)
    if (!rec) return
    await runStore.save({ ...rec, outcomes: outcomesOf(rec).map((o) => (o.loggedAt === loggedAt ? { ...o, decision } : o)), outcome: undefined })
    await refreshRuns()
  }, [])

  /** Remove one logged result, for example one entered by mistake. */
  const removeOutcome = useCallback(async (runId: string, loggedAt: string) => {
    const rec = stateRef.current.savedRuns.find((r) => r.id === runId)
    if (!rec) return
    await runStore.save({ ...rec, outcomes: outcomesOf(rec).filter((o) => o.loggedAt !== loggedAt), outcome: undefined })
    await refreshRuns()
  }, [])

  /**
   * Re-run with a correction fitted from this idea's measured tests. The published prediction
   * is not changed; the corrected result is a new, unpublished run that remembers its parent.
   */
  const applyCorrection = useCallback(() => {
    const cur = stateRef.current
    const f = correctionFactor(cur.savedRuns, cur.brief)
    if (!f) return
    const correction = fitCorrection({ ...configFrom(cur), correction: undefined }, f.factor, f.tests)
    // Remember the run being corrected (the published one, or the newest run of this experiment).
    const parent = cur.activeRunId ?? cur.savedRuns.filter((r) => sameExperiment(r, cur.brief) && !r.result.config.correction).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.id
    setS((p) => ({ ...p, parentRunId: parent }))
    run({ correction })
  }, [run])

  const [backedUpAt, setBackedUpAt] = useState(lastBackupAt)
  const exportBackup = useCallback(() => {
    const text = backupOf(stateRef.current.savedRuns)
    const at = new Date().toISOString()
    markBackedUp(at)
    setBackedUpAt(at)
    return text
  }, [])
  const unbacked = unbackedResults(s.savedRuns, backedUpAt)
  const importBackup = useCallback(async (text: string) => {
    const incoming = parseBackup(text)
    const { runs, added, updated } = mergeRuns(stateRef.current.savedRuns, incoming)
    await runStore.replaceAll(runs)
    void keepStorage()
    await refreshRuns()
    return { added, updated }
  }, [])


  /**
   * Run Guide: profile questions and everything when AI is unavailable are answered locally
   * from run data. Other questions make one capped model call with a compact run summary.
   */
  const askGuide = useCallback(async (question: string) => {
    const cur = stateRef.current
    const r = cur.result
    const q = question.trim().slice(0, GUIDE_QUESTION_CHARS)
    if (!r || !q || cur.busy === 'guide') return
    const add = (t: GuideTurn) => setS((p) => ({ ...p, guideThread: [...p.guideThread, t].slice(-GUIDE_THREAD_MAX) }))
    const cap = cur.apiStatus?.guideCap ?? 20
    if (isLocalQuestion(q) || !cur.apiStatus?.ai || cur.guideUsed >= cap) {
      const prefix = !isLocalQuestion(q) && cur.apiStatus?.ai && cur.guideUsed >= cap ? `AI question limit reached (${cap} for this idea), so this is the basic answer. ` : ''
      add({ q, a: prefix + askRunGuide(q, r), source: 'local' })
      return
    }
    setS((p) => ({ ...p, busy: 'guide', apiError: undefined }))
    try {
      const rec = cur.savedRuns.find((x) => x.id === cur.activeRunId)
      const history = cur.guideThread.filter((t) => t.source === 'ai' && !t.stale).map(({ q, a }) => ({ q, a }))
      const out = await api.guide(q, history, cur.guideUsed, runContext(cur.brief, r, rec ? outcomesOf(rec) : [], cur.evidence))
      setS((p) => ({ ...p, guideUsed: out.used, guideThread: [...p.guideThread, { q, a: out.answer, source: 'ai' as const, refs: out.refs, unmatched: out.unmatched }].slice(-GUIDE_THREAD_MAX) }))
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      // Count a refused question as used up, so the counter matches what the server enforces.
      if (/used all/.test(msg)) setS((p) => ({ ...p, guideUsed: cap }))
      add({ q, a: `Not answered: ${msg}`, source: 'error' })
    } finally {
      setS((p) => ({ ...p, busy: undefined }))
    }
  }, [])

  /**
   * Seed-paired what-if: the shown run's seeds with one change switched on after `fromDay`. Runs in
   * the worker and never replaces the result; a full run with the change is a separate step.
   */
  const runWhatIf = useCallback((change: WhatIfChange, fromDay: number) => {
    const cur = stateRef.current
    if (!cur.result || !workerRef.current || cur.running) return
    const id = (whatIfId.current = --sideId.current)
    setS((p) => ({ ...p, whatIfRunning: true, apiError: undefined }))
    workerRef.current.postMessage({ id, config: configFrom(cur), whatIf: { change, fromDay, profiles: cur.result.profiles } } satisfies WorkerRequest)
  }, [])
  const clearWhatIf = useCallback(() => setS((p) => ({ ...p, whatIf: undefined })), [])
  /** Morris screening of the shown run's hand-set rates, in the worker. Never changes the run. */
  const runCombination = useCallback(() => {
    const cur = stateRef.current
    if (!cur.result || !workerRef.current || cur.running) return
    const id = (combinationId.current = --sideId.current)
    setS((p) => ({ ...p, combinationRunning: true, apiError: undefined }))
    workerRef.current.postMessage({ id, config: configFrom(cur), combination: { drivers: cur.result.drivers } } satisfies WorkerRequest)
  }, [])
  /** Run the what-if's inputs in full, as a new unpublished run the founder can publish and compare. */
  const runWithWhatIf = useCallback(() => {
    const cur = stateRef.current
    const w = cur.whatIf
    if (!w || cur.running || cur.busy) return
    run({ brief: { ...cur.brief, market: w.market }, activeRunId: undefined, whatIf: undefined })
  }, [run])
  const focusProfile = useCallback((id: string | undefined) => setS((p) => ({ ...p, focusProfile: id })), [])

  /** One AI call that writes up this run: summary, blind spots, checks, next actions. Advice only; the simulation is unchanged. */
  const fetchAudit = useCallback(async () => {
    const cur = stateRef.current
    const r = cur.result
    if (!r || cur.busy || !cur.apiStatus?.ai) return
    setS((p) => ({ ...p, busy: 'audit', apiError: undefined }))
    try {
      const rec = cur.savedRuns.find((x) => x.id === cur.activeRunId)
      const out = await api.audit(runContext(cur.brief, r, rec ? outcomesOf(rec) : [], cur.evidence, cur.aiReview?.rationale))
      setS((p) => ({ ...p, audit: { ...out, forRun: r } }))
    } catch (e) {
      setS((p) => ({ ...p, apiError: e instanceof Error ? e.message : String(e) }))
    } finally {
      setS((p) => ({ ...p, busy: undefined }))
    }
  }, [])
  /**
   * One AI call that rewrites the report summary in fewer words. It is sent only the rule-based
   * summary's lines, so it can't add anything the rules didn't find.
   */
  const fetchSummary = useCallback(async () => {
    const cur = stateRef.current
    const r = cur.result
    if (!r || cur.busy || !cur.apiStatus?.ai) return
    const rec = cur.savedRuns.find((x) => x.id === cur.activeRunId)
    const facts = runSummary(cur.brief, r, { outcomes: rec ? outcomesOf(rec) : [], passRule: rec?.passRule, runs: cur.savedRuns, runId: rec?.id })
    const key = summaryKey(facts)
    setS((p) => ({ ...p, busy: 'summary', apiError: undefined }))
    try {
      // The rules' checks go with the lines, so the write-up can say what the result hangs on and how far to trust it.
      const checks = checkLines(cur.brief, r).map((l) => l.slice(0, 400))
      const out = await api.summary({ idea: cur.brief.ideaName, region: cur.brief.region, users: cur.brief.targetUsers.slice(0, 400), offer: cur.brief.coreOffer.slice(0, 800), ...facts, checks })
      setS((p) => ({ ...p, aiSummary: { ...out, forRun: r, key } }))
    } catch (e) {
      setS((p) => ({ ...p, apiError: e instanceof Error ? e.message : String(e) }))
    } finally {
      setS((p) => ({ ...p, busy: undefined }))
    }
  }, [])
  // True when the inputs no longer match the shown result, so the panel can say "run to update".
  const inputsChanged = useMemo(() => {
    if (!s.result || s.running) return false
    const next = configFrom(s)
    const was = s.result.config
    const key = (c: Partial<RunConfig> & { hasPriors?: boolean }, priors: boolean) =>
      JSON.stringify([c.mode === 'ai' ? 'ai' : c.mode, c.depth, c.seeds, c.profiles, c.market, c.sensitivity, priors])
    // In AI mode, a review made for an older brief also makes the result out of date.
    return key(next, !!next.priors) !== key(was, !!was.hasPriors) || (s.mode === 'ai' && !!s.aiReview && s.aiReview.key !== aiKey(s))
  }, [s])
  // Same check without the run mode: a what-if reruns the shown result's own config, so a Baseline
  // result shown while AI-Assisted is selected (the page opens that way) is still a valid start.
  const marketChanged = useMemo(() => {
    if (!s.result || s.running) return false
    const next = configFrom(s)
    const was = s.result.config
    const key = (c: Partial<RunConfig>) => JSON.stringify([c.depth, c.seeds, c.profiles, c.market, c.sensitivity])
    return key(next) !== key(was) || !!next.priors !== !!was.hasPriors
  }, [s])
  const aiReviewNeeded = needsAiReview(s)

  return {
    s, inputsChanged, marketChanged, aiReviewNeeded, runAll, runBaseline, set, run, setSensitivity, resetSensitivity, save, load, newIdea, loadExample, logOutcome, removeOutcome, setDecision, applyCorrection,
    exportBackup, unbacked, importBackup, fetchAiReview, fetchEvidence, fetchNoteEvidence, autofill, decideFact, refreshStatus, askGuide, fetchAudit, fetchSummary, checkPrices,
    runWhatIf, clearWhatIf, runWithWhatIf, runCombination, focusProfile,
  }
}

export type Workbench = ReturnType<typeof useWorkbench>

/** Ties an AI summary to the facts it was written from: a new outcome or decision makes it stale. */
export const summaryKey = (f: { happened: string[]; evidence: string[]; next: string[]; trust: string }) => JSON.stringify(f)
