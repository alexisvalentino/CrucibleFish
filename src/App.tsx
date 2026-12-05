import { Suspense, useEffect, useMemo, useState } from 'react'
import { lazy } from 'react'
import { Check, ChevronDown, Crosshair, FileDown, GitBranch, Loader2, Maximize, Network, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { AdoptionChart, type ChartTool } from '@/components/charts/adoption-chart'
import { FlowHistogram } from '@/components/charts/flow-histogram'
import { StateFlow } from '@/components/charts/state-flow'
import { DriverDag } from '@/components/charts/driver-dag'
import { DriverImpact } from '@/components/driver-impact'
const ReportView = lazy(() => import('@/components/report-view').then((m) => ({ default: m.ReportView })))
const BranchDialog = lazy(() => import('@/components/branch-dialog').then((m) => ({ default: m.BranchDialog })))
const OutcomeDialog = lazy(() => import('@/components/outcome-dialog').then((m) => ({ default: m.OutcomeDialog })))
const CommandPalette = lazy(() => import('@/components/command-palette').then((m) => ({ default: m.CommandPalette })))
import { SidePanel } from '@/components/side-panel'
import { Logo } from '@/components/logo'
import { DEPTH_LABEL, defaultSensitivity } from '@/engine/drivers'
import { BASE_SEED, DEFAULT_MARKET } from '@/engine/market'
import type { RunConfig, SeedRange } from '@/engine/types'
import { useWorkbench } from '@/hooks/use-workbench'
import { signalOf } from '@/engine/simulate'
import { outcomesOf } from '@/engine/calibration'
import { correctionLabel } from '@/engine/correction'
import { cn, pct, signedPts } from '@/lib/utils'

export default function App() {
  const wb = useWorkbench()
  const { s } = wb
  const [view, setView] = useState<'workbench' | 'report'>('workbench')
  const [tab, setTab] = useState('idea')
  const [window, setWindow] = useState(30)
  const [showBranch, setShowBranch] = useState(true)
  const [branchOpen, setBranchOpen] = useState(false)
  const [outcomeOpen, setOutcomeOpen] = useState(false)
  const [ideasOpen, setIdeasOpen] = useState(false)
  const [leftPane, setLeftPane] = useState<'flow' | 'states'>('flow')
  const [rightPane, setRightPane] = useState<'bars' | 'dag'>('bars')
  const [tool, setTool] = useState<ChartTool>('crosshair')
  const [paletteOpen, setPaletteOpen] = useState(false)
  // Ctrl+K / Cmd+K opens the command palette.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
      }
    }
    globalThis.addEventListener('keydown', onKey)
    return () => globalThis.removeEventListener('keydown', onKey)
  }, [])
  const [zoom, setZoom] = useState<[number, number]>()
  const [forkDay, setForkDay] = useState<number>()
  /** Below 1024px only one of results or the side panel shows at a time. */
  const [pane, setPane] = useState<'results' | 'panel'>('results')

  const r = s.result
  const active = s.savedRuns.find((x) => x.id === s.activeRunId)

  const baseConfig: RunConfig = useMemo(
    () => ({
      mode: s.mode,
      depth: s.depth,
      seeds: s.seeds,
      profiles: s.profiles,
      days: 30,
      baseSeed: BASE_SEED,
      market: s.brief.market ?? DEFAULT_MARKET,
      sensitivity: s.sensitivity,
      priors: s.mode === 'customer_data' ? s.grounding?.priors : undefined,
    }),
    [s.mode, s.depth, s.seeds, s.profiles, s.brief, s.sensitivity, s.grounding],
  )

  /** Start a new idea. An unpublished result would be lost, so ask first. */
  const startNewIdea = () => {
    if (r && !s.activeRunId && !globalThis.confirm('Start a new idea? The current result is not published and will be cleared.')) return false
    wb.newIdea()
    setTab('idea')
    return true
  }

  // Escape closes the saved-runs menu and returns focus to its button.
  useEffect(() => {
    if (!ideasOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setIdeasOpen(false)
      document.getElementById('ideas-trigger')?.focus()
    }
    globalThis.addEventListener('keydown', onKey)
    return () => globalThis.removeEventListener('keydown', onKey)
  }, [ideasOpen])

  const openOutcome = async () => {
    if (!s.activeRunId) await wb.save()
    setOutcomeOpen(true)
  }

  const ticker = (name: string) => (name.trim() || 'UNTITLED').toUpperCase().replace(/\s+/g, '')

  // Chart view controls: in the header on wide screens, above the chart on narrower ones.
  const viewControls = (
    <>
      {[7, 14, 30].map((w) => (
        <button
          key={w}
          type="button"
          onClick={() => {
            setWindow(w)
            setZoom(undefined)
          }}
          aria-pressed={window === w}
          className={cn('num h-7 min-w-8 shrink-0 rounded px-2 text-[12px] font-medium', window === w ? 'bg-tv-blue-tint text-tv-blue' : 'text-tv-ink-2 hover:bg-tv-panel')}
        >
          {w}D
        </button>
      ))}
      <Divider />
      {s.shock ? (
        <>
          <ToggleChip on={showBranch} onClick={() => setShowBranch((v) => !v)} title={showBranch ? 'Hide the branch line' : 'Show the branch line'}>
            Compare Branch
          </ToggleChip>
          <button
            type="button"
            onClick={() => setBranchOpen(true)}
            className="h-7 shrink-0 rounded px-1.5 text-[12px] text-tv-ink-3 hover:bg-tv-panel hover:text-tv-ink"
            title="Edit or remove the branch"
          >
            Edit
          </button>
        </>
      ) : (
        <button
          type="button"
          disabled={!r}
          onClick={() => setBranchOpen(true)}
          title={r ? 'Test one change from a chosen day' : 'Run a simulation first'}
          className="h-7 shrink-0 whitespace-nowrap rounded px-2 text-[12px] font-medium text-tv-ink-2 hover:bg-tv-panel hover:text-tv-ink disabled:pointer-events-none disabled:opacity-40"
        >
          Create branch
        </button>
      )}
    </>
  )

  const tools = (side: 'right' | 'bottom') => (
    <>
      <Tool side={side} icon={Crosshair} label="Crosshair inspect · drag to zoom" active={tool === 'crosshair'} onClick={() => setTool('crosshair')} />
      <Tool side={side} icon={GitBranch} label="Branch from a day · click a day" active={tool === 'fork'} onClick={() => setTool('fork')} />
      <Tool side={side} icon={Network} label="Causal driver graph" active={rightPane === 'dag'} onClick={() => setRightPane((p) => (p === 'dag' ? 'bars' : 'dag'))} />
      <div className={side === 'right' ? 'my-1 h-px w-6 bg-tv-border' : 'mx-0.5 h-5 w-px bg-tv-border'} />
      <Tool
        side={side}
        icon={Maximize}
        label="Reset zoom"
        onClick={() => setZoom(undefined)}
      />
    </>
  )

  if (view === 'report' && r) {
    return (
      <TooltipProvider delayDuration={300}>
        <Suspense fallback={<div className="grid h-full place-items-center text-[12px] text-tv-ink-3">Loading report…</div>}>
        <ReportView
          brief={s.brief}
          result={r}
          outcomes={active ? outcomesOf(active) : []}
          passRule={active?.passRule}
          onBack={() => setView('workbench')}
          onLogOutcome={openOutcome}
          onSeeDay={(d) => {
            setView('workbench')
            setPane('results')
            setWindow(30)
            setZoom([Math.max(0, d - 4), Math.min(30, d + 4)])
          }}
          evidence={s.evidence}
        />
        {outcomeOpen && (
          <OutcomeDialog open={outcomeOpen} onOpenChange={setOutcomeOpen} wb={wb} />
        )}
        </Suspense>
      </TooltipProvider>
    )
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="grid h-full grid-rows-[48px_auto_minmax(0,1fr)] bg-white text-tv-ink lg:min-h-[600px] lg:grid-rows-[48px_minmax(0,1fr)]">
        {/* ------------------------------------------------------------ Top bar */}
        <header className="flex min-w-0 items-center gap-1 border-b border-tv-border px-2">
          <Logo />
          <Divider />
          <div className="relative">
            <button
              type="button"
              id="ideas-trigger"
              onClick={() => setIdeasOpen((o) => !o)}
              className="flex h-8 min-w-0 items-center gap-1.5 whitespace-nowrap rounded px-2 text-[13px] font-semibold hover:bg-tv-panel"
              aria-expanded={ideasOpen}
              aria-label={`Saved runs for ${s.brief.ideaName || 'untitled idea'}`}
            >
              <span className="num max-w-[9rem] truncate sm:max-w-[14rem]">{ticker(s.brief.ideaName)}</span>
              <span className="hidden text-tv-ink-3 sm:inline">•</span>
              <span className="hidden text-[12px] font-medium text-tv-ink-2 sm:inline">{s.shock ? 'BRANCH' : '30D COHORT'}</span>
              <ChevronDown className="size-3.5 text-tv-ink-3" />
            </button>
            {ideasOpen && (
              <IdeaMenu
                runs={s.savedRuns}
                activeId={s.activeRunId}
                onPick={(run) => {
                  wb.load(run)
                  setIdeasOpen(false)
                }}
                onNew={() => {
                  if (startNewIdea()) setIdeasOpen(false)
                }}
                onClose={() => setIdeasOpen(false)}
              />
            )}
          </div>
          <button
            type="button"
            onClick={startNewIdea}
            aria-label="New idea"
            className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-[12px] text-tv-ink-2 hover:bg-tv-panel hover:text-tv-ink"
          >
            <Plus className="size-3.5" /> <span className="hidden md:inline">New idea</span>
          </button>
          <div className="hidden items-center gap-1 xl:flex">
            <Divider />
            {viewControls}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span className="hidden whitespace-nowrap rounded border border-tv-border px-2 py-1 text-[11px] text-tv-ink-2 min-[1600px]:inline">
              Research workbench • Scenario test only • <kbd className="num">Ctrl K</kbd> commands
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8 border-tv-border text-[12px] shadow-none"
              disabled={!r}
              onClick={() => setView('report')}
              aria-label="Export PDF"
              title="Open the printable report"
            >
              <FileDown /> <span className="hidden md:inline">Export PDF</span>
            </Button>
            <Button
              size="sm"
              className="h-8 bg-tv-blue text-[12px] hover:bg-tv-blue-hover"
              disabled={!r}
              onClick={openOutcome}
              aria-label={s.activeRunId ? 'Log outcome' : 'Publish / Log outcome'}
            >
              {s.activeRunId ? 'Log outcome' : <><span className="md:hidden">Publish</span><span className="hidden md:inline">Publish / Log outcome</span></>}
            </Button>
          </div>
        </header>

        {/* ------------------------------------------- Pane switch, under 1024px */}
        <div role="tablist" aria-label="Workbench view" className="flex border-b border-tv-border bg-white lg:hidden">
          {(
            [
              ['results', 'Results'],
              ['panel', 'Idea, data & guide'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={pane === id}
              onClick={() => setPane(id)}
              className={cn(
                'flex h-10 flex-1 items-center justify-center gap-1.5 border-b-2 text-[13px] font-medium',
                pane === id ? 'border-tv-blue text-tv-ink' : 'border-transparent text-tv-ink-3',
              )}
            >
              {label}
              {id === 'results' && r && (
                <span className="num rounded-sm bg-tv-blue-tint px-1.5 text-[11px] text-tv-blue">
                  {r.verdict.action} · {pct(r.final.p50)}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[48px_minmax(0,1fr)_minmax(320px,36%)] xl:grid-cols-[48px_minmax(0,1fr)_minmax(340px,32%)]">
          {/* ------------------------------------------------------- Tool rail */}
          <nav aria-label="Chart tools" className="hidden flex-col items-center gap-1 border-r border-tv-border py-2 lg:flex">
            {tools('right')}
          </nav>

          {/* ------------------------------------------------------- Center */}
          <main
            className={cn(
              // Hidden elements take no grid track, so xl (no toolbar row) needs one row fewer.
              'min-h-0 flex-col overflow-y-auto [&>*]:shrink-0 lg:grid lg:[&>*]:shrink lg:grid-rows-[auto_auto_minmax(0,6fr)_minmax(0,4fr)] lg:overflow-visible xl:grid-rows-[auto_minmax(0,6fr)_minmax(0,4fr)]',
              pane === 'results' ? 'flex' : 'hidden',
            )}
          >
            <Readout wb={wb} />
            {/* Chart controls move here from the header below 1280px; tools join them below 1024px. */}
            <div role="toolbar" aria-label="Chart view" className="flex flex-wrap items-center gap-1 border-b border-tv-border px-2 py-1 xl:hidden">
              {viewControls}
              <div className="ml-auto flex items-center gap-0.5 lg:hidden">{tools('bottom')}</div>
            </div>
            <section aria-label="Adoption chart" className="relative h-[min(52vh,440px)] min-h-[260px] shrink-0 border-b border-tv-border lg:h-auto lg:min-h-0">
              <div className="pointer-events-none absolute left-3 top-2 z-10 flex flex-wrap items-center gap-x-3 text-[11px] text-tv-ink-2">
                <span className="font-semibold text-tv-ink">Active share (using + paying)</span>
                <Legend color="bg-tv-blue" label="P50" />
                <Legend color="bg-tv-blue/20" label="P10–P90" box />
                {s.shock && showBranch && <Legend color="border-tv-indigo" label={`Branch D${s.shock.fromDay}`} dashed />}
              </div>
              {r ? (
                <div className={cn('h-full pt-6 transition-opacity', s.running && 'opacity-60')}>
                  <AdoptionChart
                    key={`${tool}-${window}`}
                    result={r}
                    window={window}
                    showBands
                    showBranch={showBranch}
                    tool={tool}
                    zoom={zoom}
                    onZoom={setZoom}
                    onForkDay={(d) => {
                      setForkDay(d)
                      setBranchOpen(true)
                      setTool('crosshair')
                    }}
                  />
                </div>
              ) : (
                <EmptyChart running={s.running} />
              )}
            </section>
            <div className="grid shrink-0 grid-cols-1 md:grid-cols-2 lg:min-h-0">
              <section aria-label="Cohort flow" className="flex h-[300px] min-h-0 flex-col border-b border-tv-border md:border-r md:border-b-0 lg:h-auto">
                <PaneTitle
                  title={leftPane === 'flow' ? 'New active vs stopped per day' : 'Where profiles are each day'}
                  meta={leftPane === 'flow' ? 'mean per day · 5D MA' : 'share of profiles'}
                  views={[
                    { id: 'flow', label: 'Net flow' },
                    { id: 'states', label: 'States' },
                  ]}
                  view={leftPane}
                  onView={(v) => setLeftPane(v as 'flow' | 'states')}
                />
                <div className="min-h-0 flex-1 px-1 pb-1">
                  {r && (leftPane === 'flow' ? <FlowHistogram result={r} window={window} zoom={zoom} /> : <StateFlow result={r} window={window} zoom={zoom} />)}
                </div>
              </section>
              <section aria-label="Driver impact" className="flex h-[420px] min-h-0 flex-col lg:h-auto">
                <PaneTitle
                  title={rightPane === 'bars' ? `Driver impact (${s.depth})` : `Driver graph (${s.depth})`}
                  meta={DEPTH_LABEL[s.depth]}
                  views={[
                    { id: 'bars', label: 'Impact' },
                    { id: 'dag', label: 'Graph' },
                  ]}
                  view={rightPane}
                  onView={(v) => setRightPane(v as 'bars' | 'dag')}
                />
                <div className="min-h-0 flex-1">
                  {r &&
                    (rightPane === 'bars' ? (
                      <DriverImpact
                        drivers={r.drivers.map((d) => ({ ...d, sensitivity: s.sensitivity[d.id] ?? 1 }))}
                        onSensitivity={wb.setSensitivity}
                        onReset={() => wb.run({ sensitivity: defaultSensitivity() })}
                      />
                    ) : (
                      <DriverDag
                        drivers={r.drivers.map((d) => ({ ...d, sensitivity: s.sensitivity[d.id] ?? 1 }))}
                        hasChange={!!s.brief.proposedChange?.trim() || !!s.shock}
                        onSensitivity={wb.setSensitivity}
                        onReset={() => wb.run({ sensitivity: defaultSensitivity() })}
                      />
                    ))}
                </div>
              </section>
            </div>
          </main>

          {/* ------------------------------------------------------- Right panel */}
          <aside className={cn('min-h-0 border-tv-border bg-tv-panel lg:block lg:border-l', pane === 'panel' ? 'block' : 'hidden')}>
            <SidePanel wb={wb} tab={tab} onTab={setTab} />
          </aside>
        </div>
      </div>

      <Suspense fallback={null}>
        {branchOpen && (
          <BranchDialog
            open={branchOpen}
            onOpenChange={(o) => {
              setBranchOpen(o)
              if (!o) setForkDay(undefined)
            }}
            baseConfig={baseConfig}
            initial={forkDay ? { ...(s.shock ?? { id: 'competitor_price_cut', label: '', adjust: {} }), fromDay: forkDay } : s.shock}
            hasBranch={!!s.shock}
            onApply={(shock) => {
              setForkDay(undefined)
              setShowBranch(true)
              wb.run({ shock })
            }}
          />
        )}
        {outcomeOpen && <OutcomeDialog open={outcomeOpen} onOpenChange={setOutcomeOpen} wb={wb} />}
        {paletteOpen && (
          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            commands={[
              { id: 'run', label: 'Run simulation', hint: 'Re-run with the current inputs', run: () => wb.run() },
              { id: 'new', label: 'New idea', run: () => void startNewIdea() },
              { id: 'branch', label: 'Create branch', hint: 'Test one change from a day', disabled: r ? undefined : 'Run first', run: () => setBranchOpen(true) },
              { id: 'prices', label: 'Check 7 prices', run: () => (wb.checkPrices(), setTab('idea'), setPane('panel')) },
              { id: 'evidence', label: 'Find market evidence', disabled: s.apiStatus?.firecrawl && s.apiStatus.ai ? undefined : 'Needs server keys', run: () => void wb.fetchEvidence(false) },
              { id: 'ai', label: 'Refresh AI review', disabled: s.apiStatus?.ai ? undefined : 'Needs OPENAI_API_KEY', run: () => void wb.fetchAiReview(4) },
              { id: 'graph', label: 'Show causal driver graph', hint: 'Offer → drivers → awareness, trial, activation, paid, retention', disabled: r ? undefined : 'Run first', run: () => (setRightPane('dag'), setPane('results')) },
      { id: 'assumptions', label: 'Show assumptions', hint: 'Every number and where it comes from', run: () => (setTab('assumptions'), setPane('panel')) },
              { id: 'publish', label: s.activeRunId ? 'Log outcome' : 'Publish / Log outcome', disabled: r ? undefined : 'Run first', run: () => void openOutcome() },
              { id: 'report', label: 'Open report / Export PDF', disabled: r ? undefined : 'Run first', run: () => setView('report') },
              { id: 'guide', label: 'Ask Run Guide', run: () => (setTab('guide'), setPane('panel')) },
              { id: 'watch', label: 'Open watchlist', run: () => (setTab('watch'), setPane('panel')) },
              ...[7, 14, 30].map((w) => ({ id: `w${w}`, label: `Show ${w} days`, run: () => (setWindow(w), setZoom(undefined)) })),
            ]}
          />
        )}
      </Suspense>
    </TooltipProvider>
  )
}

/* -------------------------------------------------------------------------- */

function Readout({ wb }: { wb: ReturnType<typeof useWorkbench> }) {
  const { s } = wb
  const r = s.result
  const active = s.savedRuns.find((x) => x.id === s.activeRunId)
  const scored = active ? outcomesOf(active).filter((o) => (o.quality ?? 'measured') === 'measured') : []
  const brier = scored.length ? scored.reduce((a, o) => a + o.brier, 0) / scored.length : undefined
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-b border-tv-border px-3 py-1.5 text-[12px]">
      {r ? (
        <>
          <span className="cursor-help rounded-full border border-tv-blue bg-tv-ink px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white" title={r.verdict.reason}>
            ACTION: {r.verdict.action}
          </span>
          <Kv k="P50 active" v={pct(r.final.p50)} extra={`${signedPts(r.final.p50 - r.final.day7)} since D7`} extraTitle="Median share of profiles using or paying on day 30, across seeds. The bracket is the change since day 7, in percentage points." up={r.final.p50 >= r.final.day7} />
          <Kv k="P10–P90" v={`${pct(r.final.p10)} – ${pct(r.final.p90)}`} extraTitle="80% of seeds end inside this range. It shows run-to-run variation, not whether the hand-set rates are right." />
          {r.baseline && (
            <Kv
              k="Baseline"
              v={pct(r.baseline.p50)}
              extra={`AI ${signedPts(r.final.p50 - r.baseline.p50)}`}
              extraTitle={`Same setup without the AI review: ${pct(r.baseline.p50)}, ${r.baseline.action}. ${pairText(r.baseline.pairs, 'The AI review')}`}
              up={r.final.p50 >= r.baseline.p50}
              tag={r.baseline.pairs ? signalTag(r.baseline.pairs) : undefined}
            />
          )}
          {r.branch && (
            <Kv
              k={`Branch D${r.branch.fromDay}`}
              v={signedPts(r.branch.delta)}
              up={r.branch.delta >= 0}
              color
              extraTitle={pairText(r.branch.pairs, 'The change')}
              tag={r.branch.pairs ? signalTag(r.branch.pairs) : undefined}
            />
          )}
          {r.config.correction && <Kv k="Corrected" v={correctionLabel(r.config.correction)} extraTitle={`Fitted from ${r.config.correction.tests} of your measured tests. The trial-to-use rate was moved so the day-14 prediction changes by about this factor.`} />}
          <Kv k="Brier" v={brier !== undefined ? brier.toFixed(3) : 'Pending'} extraTitle={scored.length ? `Mean over ${scored.length} measured test${scored.length === 1 ? '' : 's'}` : 'Log a real outcome to score this prediction'} />
        </>
      ) : (
        <span className="text-tv-ink-3">No run yet</span>
      )}
      {s.running && (
        <span className="ml-auto flex items-center gap-1.5 text-[11px] text-tv-blue">
          <Loader2 className="size-3 animate-spin" />
          <span className="num">{Math.round(s.progress * 100)}%</span>
        </span>
      )}
    </div>
  )
}

/** Plain words for a same-seed comparison, used in tooltips. */
function pairText(p: SeedRange | undefined, what: string) {
  if (!p) return ''
  const sig = signalOf(p)
  const range = `Per seed: ${signedPts(p.min)} to ${signedPts(p.max)} across ${p.n} seeds.`
  if (sig === 'noise') return `${range} ${what} is within run-to-run noise, so treat it as no real change.`
  if (sig === 'mixed') return `${range} Seeds disagree on direction, so the effect is not reliable.`
  return `${range} Every seed moved the same way.`
}
function signalTag(p: SeedRange) {
  const sig = signalOf(p)
  return sig === 'consistent' ? undefined : sig === 'noise' ? 'no real change' : 'mixed'
}

function Kv({ k, v, extra, extraTitle, up, color, tag }: { k: string; v: string; extra?: string; extraTitle?: string; up?: boolean; color?: boolean; tag?: string }) {
  return (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap" title={extraTitle}>
      <span className="text-tv-ink-3">{k}</span>
      <span className={cn('num font-semibold', tag ? 'text-tv-ink-2' : color ? (up ? 'text-tv-up' : 'text-tv-down') : 'text-tv-ink')}>{v}</span>
      {extra && <span className={cn('num text-[11px]', tag ? 'text-tv-ink-3' : up ? 'text-tv-up' : 'text-tv-down')}>({extra})</span>}
      {tag && <span className="rounded-sm bg-tv-panel px-1 text-[10px] text-tv-ink-3">{tag}</span>}
    </span>
  )
}

function PaneTitle({
  title,
  meta,
  views,
  view,
  onView,
}: {
  title: string
  meta?: string
  views?: Array<{ id: string; label: string }>
  view?: string
  onView?: (v: string) => void
}) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 px-3 text-[11px] lg:h-7">
      <span className="truncate font-semibold text-tv-ink">{title}</span>
      {meta && <span className="hidden shrink-0 text-tv-ink-3 2xl:inline">{meta}</span>}
      {views && (
        <span className="ml-auto flex shrink-0 gap-0.5" role="group" aria-label={`${title} view`}>
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => onView?.(v.id)}
              className={cn('rounded px-1.5 py-1 font-medium', view === v.id ? 'bg-tv-blue-tint text-tv-blue' : 'text-tv-ink-3 hover:text-tv-ink')}
            >
              {v.label}
            </button>
          ))}
        </span>
      )}
    </div>
  )
}

function Legend({ color, label, box, dashed }: { color: string; label: string; box?: boolean; dashed?: boolean }) {
  return (
    <span className="flex items-center gap-1">
      {dashed ? (
        <span className={cn('w-4 border-t-2 border-dashed', color)} />
      ) : (
        <span className={cn(box ? 'h-2.5 w-3 rounded-[1px]' : 'h-0.5 w-4', color)} />
      )}
      {label}
    </span>
  )
}

function Divider() {
  return <span className="mx-1 h-5 w-px shrink-0 bg-tv-border" />
}

function ToggleChip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={on}
      onClick={onClick}
      className={cn('h-7 shrink-0 whitespace-nowrap rounded px-2 text-[12px] font-medium', on ? 'text-tv-blue' : 'text-tv-ink-2 hover:bg-tv-panel hover:text-tv-ink')}
    >
      {children}
    </button>
  )
}

function Tool({ icon: Icon, label, active, onClick, side = 'right' }: { icon: typeof Crosshair; label: string; active?: boolean; onClick?: () => void; side?: 'right' | 'bottom' }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={active}
          onClick={onClick}
          className={cn(
            'grid size-9 place-items-center rounded transition-colors',
            active ? 'bg-tv-blue-tint text-tv-blue' : 'text-tv-ink-2 hover:bg-tv-panel hover:text-tv-ink',
          )}
        >
          <Icon className="size-[18px]" strokeWidth={1.6} />
        </button>
      </TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  )
}

function EmptyChart({ running }: { running: boolean }) {
  return (
    <div className="grid h-full place-items-center text-[12px] text-tv-ink-3">
      {running ? (
        <span className="flex items-center gap-2 text-tv-blue">
          <Loader2 className="size-4 animate-spin" /> Simulating…
        </span>
      ) : (
        <span className="max-w-[36ch] text-center">Fill in the brief on the right and run a simulation to see the 30-day adoption range.</span>
      )}
    </div>
  )
}

function IdeaMenu({
  runs,
  activeId,
  onPick,
  onNew,
  onClose,
}: {
  runs: ReturnType<typeof useWorkbench>['s']['savedRuns']
  activeId?: string
  onPick: (r: ReturnType<typeof useWorkbench>['s']['savedRuns'][number]) => void
  onNew: () => void
  onClose: () => void
}) {
  return (
    <>
      <button type="button" aria-label="Close menu" className="fixed inset-0 z-20 cursor-default" onClick={onClose} />
      <div className="absolute left-0 top-9 z-30 w-80 rounded-md border border-tv-border bg-white py-1 shadow-[0_8px_24px_rgba(19,23,34,0.12)]">
        <div className="px-3 py-1.5 text-[11px] font-medium text-tv-ink-3">Saved runs</div>
        {runs.length === 0 && <div className="px-3 pb-2 text-[12px] text-tv-ink-3">No saved runs yet. Use Publish to save one.</div>}
        <ul className="max-h-72 overflow-y-auto">
          {runs.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-tv-panel"
              >
                <span className="num w-28 truncate text-[12px] font-semibold">{(r.brief.ideaName || 'Untitled').toUpperCase()}</span>
                <span className="flex-1 truncate text-[11px] text-tv-ink-3">
                  {r.result.verdict.action} · {new Date(r.createdAt).toLocaleDateString()}
                </span>
                <span className="num text-[12px] text-tv-blue">{pct(r.result.final.p50)}</span>
                {r.id === activeId && <Check className="size-3.5 text-tv-blue" />}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={onNew} className="flex w-full items-center gap-1.5 border-t border-tv-border px-3 py-2 text-[12px] text-tv-blue hover:bg-tv-panel">
          <Plus className="size-3.5" /> New idea
        </button>
      </div>
    </>
  )
}
