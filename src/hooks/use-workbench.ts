import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { defaultSensitivity } from '@/engine/drivers'
import type { ReduceReport } from '@/engine/privacy'
import type { Brief, Correction, SegmentAdjust, DepthTier, EnsembleResult, MarketEvidence, OutcomeRecord, RunConfig, RunMode, SavedRun, Shock } from '@/engine/types'
import { acceptFact, acceptedFacts, rejectFact, resetFact, type EvidenceInputs } from '@/engine/evidence'
import type { WorkerRequest, WorkerResponse } from '@/engine/worker'
import { BASE_SEED, DEFAULT_MARKET, type MarketInputs } from '@/engine/market'
import { candidatePrices, priceSweep, type PriceRow } from '@/engine/pricing'
import { passRuleFor } from '@/engine/advice'
import { correctionFactor, gradeOutcome, outcomesOf } from '@/engine/calibration'
import { fitCorrection } from '@/engine/correction'
import { isLocalQuestion, runContext } from '@/engine/run-context'
import { askRunGuide } from '@/engine/run-guide'
import { api, type ApiStatus, type GuideAnswer } from '@/lib/api'
import { backupOf, mergeRuns, newRunId, parseBackup, runStore } from '@/lib/run-store'

export const SAMPLE_BRIEF: Brief = {
  ideaName: 'FixFinder',
  targetUsers: 'Homeowners who need repairs, cleaning or renovation work',
  coreOffer: 'Marketplace that matches homeowners with background-checked local service providers, with upfront quotes, booking and in-app payment',
  currentWorkaround: 'Asking neighbours, Facebook groups and calling contractors from Google search',
  proposedChange: '',
  region: 'Singapore',
  market: { buyer: 'consumer', pricePerMonth: 15, frequency: 'monthly', trustRisk: true },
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
  shock?: Shock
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
  aiReview?: { segmentAdjust: SegmentAdjust; rationale: Record<string, string>; calls: number }
  apiStatus?: ApiStatus & { offline?: boolean }
  busy?: Busy
  apiError?: string
  /** Run Guide chat for the current idea. Kept in memory only. */
  guideThread: GuideTurn[]
  /** AI Run Guide questions used for the current idea. */
  guideUsed: number
  /** Last price check, with the market inputs it was run for. */
  priceCheck?: { rows: PriceRow[]; market: MarketInputs }
  /** Fields filled from the founder's website, so the form can say where they came from. */
  autofilled?: { url: string; fields: string[]; injectionWarning: boolean }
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

type Busy = 'ai' | 'evidence' | 'guide' | 'autofill'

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
    shock: cur.shock,
    market: cur.brief.market ?? DEFAULT_MARKET,
    correction: cur.correction,
  }
}

/** AI-Assisted runs use at most this many profiles. */
export const AI_MAX_PROFILES = 100

export function useWorkbench() {
  const [s, setS] = useState<WorkbenchState>({
    brief: SAMPLE_BRIEF,
    mode: 'rule',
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
  const reqId = useRef(0)
  const stateRef = useRef(s)
  stateRef.current = s

  useEffect(() => {
    const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = w
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const m = e.data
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
      else setS((p) => ({ ...p, running: false, error: m.message }))
    }
    void runStore.list().then((savedRuns) => setS((p) => ({ ...p, savedRuns })))
    return () => w.terminate()
  }, [])

  const set = useCallback(<K extends keyof WorkbenchState>(k: K, v: WorkbenchState[K]) => setS((p) => ({ ...p, [k]: v })), [])

  const run = useCallback((over: Partial<WorkbenchState> = {}) => {
    const cur = { ...stateRef.current, ...over }
    if (!workerRef.current) return
    const config = configFrom(cur)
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
    const m = cur.brief.market ?? DEFAULT_MARKET
    const rows = priceSweep(configFrom(cur), candidatePrices(m))
    setS((p) => ({ ...p, priceCheck: { rows, market: m } }))
    return rows
  }, [])

  // Initial run so the workbench opens on real output.
  useEffect(() => {
    const t = setTimeout(() => run(), 0)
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
    const rec: SavedRun = {
      id: cur.activeRunId ?? newRunId(),
      // Keep the original publish time so "predicted before testing" stays true.
      createdAt: prev?.createdAt ?? new Date().toISOString(),
      brief: cur.brief,
      result: cur.result,
      outcomes: prev ? outcomesOf(prev) : [],
      passRule: prev?.passRule ?? passRuleFor(cur.brief, cur.result),
      parentId: prev?.parentId ?? (cur.result.config.correction ? cur.parentRunId : undefined),
      evidence: cur.evidence,
    }
    await runStore.save(rec)
    const savedRuns = await runStore.list()
    setS((p) => ({ ...p, savedRuns, activeRunId: rec.id }))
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
      shock: c.shock,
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
      shock: undefined,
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
        const aiReview = { segmentAdjust: out.segmentAdjust, rationale: out.rationale, calls: out.calls }
        if (auto && stateRef.current.mode !== 'ai') return setS((p) => ({ ...p, aiReview }))
        // AI-Assisted runs are capped at 100 profiles; the panel says so next to the field.
        run({ mode: 'ai', aiReview, profiles: Math.min(stateRef.current.profiles, AI_MAX_PROFILES) })
      }),
    [run],
  )

  const refreshStatus = useCallback(async () => {
    try {
      const apiStatus = await api.status()
      setS((p) => ({ ...p, apiStatus }))
      return apiStatus
    } catch {
      setS((p) => ({ ...p, apiStatus: { ai: false, firecrawl: false, tokenRequired: false, aiCallCap: 100, guideCap: 0, offline: true } }))
    }
  }, [])
  useEffect(() => {
    // AI-Assisted is the default when the server has a key: the sample opens with a reviewed run
    // and the rules-only baseline beside it. Without a key, or if the review fails, the baseline stays.
    void refreshStatus().then((st) => {
      const cur = stateRef.current
      if (st?.ai && cur.mode === 'rule' && !cur.activeRunId) {
        setS((p) => ({ ...p, mode: 'ai' }))
        void fetchAiReview(4, true)
      }
    })
  }, [refreshStatus, fetchAiReview])

  const fetchEvidence = useCallback(
    (readPages: boolean) =>
      withBusy('evidence', async () => {
        const evidence = await api.evidence(stateRef.current.brief, readPages)
        // New facts start as pending, so the current result stays valid until one is accepted.
        setS((p) => ({ ...p, evidence }))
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
        if (out.market.pricePerMonth && out.market.pricePerMonth > 0 && (!cur.brief.market || cur.brief.market.pricePerMonth === DEFAULT_MARKET.pricePerMonth)) {
          m.pricePerMonth = out.market.pricePerMonth
          filled.push('pricePerMonth')
        }
        b.market = m
        setS((p) => ({ ...p, brief: b, autofilled: { url: out.url, fields: filled, injectionWarning: out.injectionWarning } }))
      }),
    [],
  )

  /** Accept, reject or reset one fact. Changing an input re-runs the simulation locally. */
  const decideFact = useCallback(
    (id: string, action: 'accept' | 'reject' | 'reset') => {
      const cur = stateRef.current
      if (!cur.evidence) return
      const inp: EvidenceInputs = { market: cur.brief.market ?? DEFAULT_MARKET, sensitivity: cur.sensitivity }
      const fn = action === 'accept' ? acceptFact : action === 'reject' ? rejectFact : resetFact
      const out = fn(cur.evidence, id, inp)
      const changed = out.inputs.market !== inp.market || out.inputs.sensitivity !== inp.sensitivity
      const over = { evidence: out.evidence, brief: { ...cur.brief, market: out.inputs.market }, sensitivity: out.inputs.sensitivity }
      if (changed) run(over)
      else setS((p) => ({ ...p, evidence: out.evidence }))
    },
    [run],
  )

  /** Add one real result. Earlier results stay; each is graded against the frozen pass rule. */
  const logOutcome = useCallback(
    async (outcome: OutcomeRecord) => {
      const cur = stateRef.current
      // Score the published record as it was saved. Only publish now if nothing is published yet.
      const rec = cur.savedRuns.find((r) => r.id === cur.activeRunId) ?? (await save())
      if (!rec) return
      const rule = rec.passRule ?? passRuleFor(rec.brief, rec.result)
      const graded: OutcomeRecord = { ...outcome, grade: gradeOutcome(rule, outcome.converted, outcome.exposed) }
      await runStore.save({ ...rec, passRule: rule, outcomes: [...outcomesOf(rec), graded], outcome: undefined })
      await refreshRuns()
    },
    [save],
  )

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
    const f = correctionFactor(cur.savedRuns, cur.brief.ideaName)
    if (!f) return
    const correction = fitCorrection({ ...configFrom(cur), correction: undefined }, f.factor, f.tests)
    // Remember the run being corrected (the published one, or the newest run of this idea).
    const parent = cur.activeRunId ?? cur.savedRuns.filter((r) => r.brief.ideaName === cur.brief.ideaName && !r.result.config.correction).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]?.id
    setS((p) => ({ ...p, parentRunId: parent }))
    run({ correction })
  }, [run])

  const exportBackup = useCallback(() => backupOf(stateRef.current.savedRuns), [])
  const importBackup = useCallback(async (text: string) => {
    const incoming = parseBackup(text)
    const { runs, added, updated } = mergeRuns(stateRef.current.savedRuns, incoming)
    await runStore.replaceAll(runs)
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

  // True when the inputs no longer match the shown result, so the panel can say "run to update".
  const inputsChanged = useMemo(() => {
    if (!s.result || s.running) return false
    const next = configFrom(s)
    const was = s.result.config
    const key = (c: Partial<RunConfig> & { hasPriors?: boolean }, priors: boolean) =>
      JSON.stringify([c.mode === 'ai' ? 'ai' : c.mode, c.depth, c.seeds, c.profiles, c.market, c.sensitivity, c.shock?.id, c.shock?.fromDay, c.shock?.days, c.shock?.segment, priors])
    return key(next, !!next.priors) !== key(was, !!was.hasPriors)
  }, [s])

  return {
    s, inputsChanged, set, run, setSensitivity, save, load, newIdea, logOutcome, removeOutcome, applyCorrection,
    exportBackup, importBackup, fetchAiReview, fetchEvidence, autofill, decideFact, refreshStatus, askGuide, checkPrices,
  }
}

export type Workbench = ReturnType<typeof useWorkbench>
