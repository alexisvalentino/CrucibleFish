import { useCallback, useEffect, useRef, useState } from 'react'
import { defaultSensitivity } from '@/engine/drivers'
import type { ReduceReport } from '@/engine/privacy'
import type { Brief, Citation, DecisionsAudit, SegmentAdjust, DepthTier, EnsembleResult, MarketEvidence, OutcomeRecord, RunConfig, RunMode, SavedRun, Shock } from '@/engine/types'
import { acceptFact, rejectFact, resetFact, type EvidenceInputs } from '@/engine/evidence'
import type { WorkerRequest, WorkerResponse } from '@/engine/worker'
import { BASE_SEED, DEFAULT_MARKET, type MarketInputs } from '@/engine/market'
import { candidatePrices, priceSweep, type PriceRow } from '@/engine/pricing'
import { nextSteps } from '@/engine/next-steps'
import { isLocalQuestion, runContext } from '@/engine/run-context'
import { askRunGuide } from '@/engine/run-guide'
import { api, type ApiStatus } from '@/lib/api'
import { newRunId, runStore } from '@/lib/run-store'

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
  result?: EnsembleResult
  running: boolean
  progress: number
  error?: string
  savedRuns: SavedRun[]
  activeRunId?: string
  citations: Citation[]
  /** Quoted market facts from the web. They change inputs only when the founder accepts one. */
  evidence?: MarketEvidence
  aiReview?: { segmentAdjust: SegmentAdjust; rationale: Record<string, string>; calls: number }
  audit?: DecisionsAudit
  apiStatus?: ApiStatus & { offline?: boolean }
  busy?: Busy
  apiError?: string
  /** Run Guide chat for the current idea. Kept in memory only. */
  guideThread: GuideTurn[]
  /** AI Run Guide questions used for the current idea. */
  guideUsed: number
  /** Last price check, with the market inputs it was run for. */
  priceCheck?: { rows: PriceRow[]; market: MarketInputs }
}

export interface GuideTurn {
  q: string
  a: string
  /** 'ai' = model answer, 'local' = exact lookup from run data, 'error' = not answered. */
  source: 'ai' | 'local' | 'error'
  /** Results changed after this answer, so it may describe an earlier run. */
  stale?: boolean
}

type Busy = 'ai' | 'research' | 'evidence' | 'audit' | 'guide'

/** The simulation config for the current workbench state. */
function configFrom(cur: WorkbenchState): RunConfig {
  return {
    // AI mode without fetched adjustments falls back to rules until "Fetch AI review" runs.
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
  }
}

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
    citations: [],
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
      outcome: cur.savedRuns.find((r) => r.id === cur.activeRunId)?.outcome,
      audit: cur.savedRuns.find((r) => r.id === cur.activeRunId)?.audit,
      citations: cur.citations,
      evidence: cur.evidence,
    }
    await runStore.save(rec)
    const savedRuns = await runStore.list()
    setS((p) => ({ ...p, savedRuns, activeRunId: rec.id }))
    return rec
  }, [])

  const load = useCallback(
    (r: SavedRun) => {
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
        result: r.result,
        citations: r.citations ?? [],
        evidence: r.evidence,
        audit: r.audit,
        activeRunId: r.id,
        guideThread: [],
        guideUsed: 0,
      }))
    },
    [],
  )

  const newIdea = useCallback(() => {
    reqId.current++
    setS((p) => ({
      ...p,
      brief: { ideaName: '', targetUsers: '', coreOffer: '', currentWorkaround: '' },
      sensitivity: defaultSensitivity(),
      shock: undefined,
      grounding: undefined,
      citations: [],
      evidence: undefined,
      mode: 'rule',
      result: undefined,
      activeRunId: undefined,
      running: false,
      aiReview: undefined,
      audit: undefined,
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

  const refreshStatus = useCallback(async () => {
    try {
      const apiStatus = await api.status()
      setS((p) => ({ ...p, apiStatus }))
    } catch {
      setS((p) => ({ ...p, apiStatus: { ai: false, firecrawl: false, tokenRequired: false, aiCallCap: 100, guideCap: 0, offline: true } }))
    }
  }, [])
  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  const fetchAiReview = useCallback(
    (maxCalls = 4) =>
      withBusy('ai', async () => {
        const cur = stateRef.current
        const out = await api.aiAssist(cur.brief, cur.depth, maxCalls, cur.citations)
        const aiReview = { segmentAdjust: out.segmentAdjust, rationale: out.rationale, calls: out.calls }
        run({ mode: 'ai', aiReview, profiles: Math.min(cur.profiles, 100) })
      }),
    [run],
  )

  const fetchCitations = useCallback(
    () =>
      withBusy('research', async () => {
        const out = await api.research(stateRef.current.brief, 8)
        setS((p) => ({ ...p, citations: out.citations }))
        run({ citations: out.citations })
      }),
    [run],
  )

  const fetchEvidence = useCallback(
    (readPages: boolean) =>
      withBusy('evidence', async () => {
        const evidence = await api.evidence(stateRef.current.brief, readPages)
        // New facts start as pending, so the current result stays valid until one is accepted.
        setS((p) => ({ ...p, evidence }))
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

  const runAudit = useCallback(
    () =>
      withBusy('audit', async () => {
        const cur = stateRef.current
        const r = cur.result
        if (!r) return
        const result = await api.audit({
          brief: cur.brief,
          verdict: r.verdict,
          final: { p10: r.final.p10, p50: r.final.p50, p90: r.final.p90 },
          drivers: r.drivers.map((d) => ({ label: d.label, impact: d.impact })),
          nextSteps: nextSteps(cur.brief, r),
          hasPriors: r.config.hasPriors,
          citationCount: cur.citations.length,
        })
        setS((p) => ({ ...p, audit: result }))
        if (cur.activeRunId) {
          const rec = cur.savedRuns.find((x) => x.id === cur.activeRunId)
          if (rec) {
            await runStore.save({ ...rec, audit: result })
            const savedRuns = await runStore.list()
            setS((p) => ({ ...p, savedRuns }))
          }
        }
      }),
    [],
  )

  const logOutcome = useCallback(
    async (outcome: OutcomeRecord) => {
      const cur = stateRef.current
      // Score the published record as it was saved. Only publish now if nothing is published yet.
      const rec = cur.savedRuns.find((r) => r.id === cur.activeRunId) ?? (await save())
      if (!rec) return
      await runStore.save({ ...rec, outcome })
      const savedRuns = await runStore.list()
      setS((p) => ({ ...p, savedRuns }))
    },
    [save],
  )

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
      const outcome = cur.savedRuns.find((x) => x.id === cur.activeRunId)?.outcome
      const history = cur.guideThread.filter((t) => t.source === 'ai' && !t.stale).map(({ q, a }) => ({ q, a }))
      const out = await api.guide(q, history, cur.guideUsed, runContext(cur.brief, r, cur.citations, outcome, cur.evidence))
      setS((p) => ({ ...p, guideUsed: out.used, guideThread: [...p.guideThread, { q, a: out.answer, source: 'ai' as const }].slice(-GUIDE_THREAD_MAX) }))
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      // Count a refused question as used up, so the counter matches what the server enforces.
      if (/used all/.test(msg)) setS((p) => ({ ...p, guideUsed: cap }))
      add({ q, a: `Not answered: ${msg}`, source: 'error' })
    } finally {
      setS((p) => ({ ...p, busy: undefined }))
    }
  }, [])

  return { s, set, run, setSensitivity, save, load, newIdea, logOutcome, fetchAiReview, fetchCitations, fetchEvidence, decideFact, runAudit, refreshStatus, askGuide, checkPrices }
}

export type Workbench = ReturnType<typeof useWorkbench>
