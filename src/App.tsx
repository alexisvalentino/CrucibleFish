import { actionName } from '@/engine/actions'
import { Suspense, useEffect, useRef, useState } from 'react'
import { lazy } from 'react'
import { ArrowLeftRight, ChartLine, Check, ChevronDown, Columns2, Crosshair, Download, FileDown, Loader2, Maximize, Network, PanelRight, Play, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { AdoptionChart } from '@/components/charts/adoption-chart'
import { FlowHistogram } from '@/components/charts/flow-histogram'
import { StateFlow } from '@/components/charts/state-flow'
import { DriverDag } from '@/components/charts/driver-dag'
import { DriverImpact } from '@/components/driver-impact'
const ReportView = lazy(() => import('@/components/report-view').then((m) => ({ default: m.ReportView })))
const OutcomeDialog = lazy(() => import('@/components/outcome-dialog').then((m) => ({ default: m.OutcomeDialog })))
const StartTestDialog = lazy(() => import('@/components/start-test-dialog').then((m) => ({ default: m.StartTestDialog })))
const CompareDialog = lazy(() => import('@/components/compare-dialog').then((m) => ({ default: m.CompareDialog })))
const CommandPalette = lazy(() => import('@/components/command-palette').then((m) => ({ default: m.CommandPalette })))
import { SidePanel, type GuideView } from '@/components/side-panel'
import { ActionHelp } from '@/components/action-help'
import { InfoTip } from '@/components/ui/info-tip'
import { Splitter } from '@/components/splitter'
import { CHARTS_MIN, PANEL_MIN, useLayout, type LayoutMode } from '@/hooks/use-layout'
import { Logo } from '@/components/logo'
import { EmptyFrame } from '@/components/charts/empty-frame'
import { DEPTH_LABEL, driversForDepth } from '@/engine/drivers'
import type { DepthTier } from '@/engine/types'
import type { SeedRange } from '@/engine/types'
import { summaryKey, useWorkbench } from '@/hooks/use-workbench'
import { signalOf } from '@/engine/simulate'
import { outcomesOf } from '@/engine/calibration'
import { runSummary } from '@/engine/summary'
import { correctionLabel } from '@/engine/correction'
import { headlineEvidence, rangeText } from '@/engine/assumptions'
import { EvidenceTag } from '@/components/evidence-tag'
import { backupFileName, cn, download, pct, signedPts } from '@/lib/utils'

export default function App() {
  const wb = useWorkbench()
  const { s } = wb
  const [view, setView] = useState<'workbench' | 'report'>('workbench')
  const [tab, setTab] = useState('idea')
  const [guideView, setGuideView] = useState<GuideView>('plan')
  const [window, setWindow] = useState(30)
  const [outcomeOpen, setOutcomeOpen] = useState(false)
  const [startOpen, setStartOpen] = useState(false)
  const [ideasOpen, setIdeasOpen] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [leftPane, setLeftPane] = useState<'flow' | 'states'>('flow')
  const [rightPane, setRightPane] = useState<'bars' | 'dag'>('bars')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const layoutRef = useRef<(m: LayoutMode) => void>(() => {})
  // Ctrl+K / Cmd+K opens the command palette. Ctrl+Alt+1/2/3 switch the layout.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPaletteOpen((o) => !o)
      }
      const m = ({ Digit1: 'split', Digit2: 'charts', Digit3: 'panel' } as const)[e.code as 'Digit1']
      if ((e.ctrlKey || e.metaKey) && e.altKey && m) {
        e.preventDefault()
        layoutRef.current(m)
      }
    }
    globalThis.addEventListener('keydown', onKey)
    return () => globalThis.removeEventListener('keydown', onKey)
  }, [])
  const [zoom, setZoom] = useState<[number, number]>()
  /** Below 1024px only one of results or the side panel shows at a time. */
  const [pane, setPane] = useState<'results' | 'panel'>('results')
  /** From 1024px: charts and panel side by side, charts only or panel only, with draggable sizes. */
  const lay = useLayout()
  const { mode: layoutMode, panelWidth, topShare } = lay.layout
  const gridRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  /** Show the side panel: on narrow screens switch tab; on wide screens leave charts-only mode. */
  const showPanel = () => {
    setPane('panel')
    if (layoutMode === 'charts') lay.setMode('split')
  }
  const showResults = () => {
    setPane('results')
    if (layoutMode === 'panel') lay.setMode('split')
  }
  const clampPanel = (w: number) => {
    const total = gridRef.current?.clientWidth ?? globalThis.innerWidth
    return Math.round(Math.min(total - 48 - CHARTS_MIN, Math.max(PANEL_MIN, w)))
  }
  layoutRef.current = (m) => {
    lay.setMode(m)
    if (m !== 'split') setPane(m === 'charts' ? 'results' : 'panel')
  }
  const currentPanelWidth = () => document.getElementById('side-panel')?.getBoundingClientRect().width ?? PANEL_MIN

  const r = s.result
  // The what-if belongs to one result; a new run hides it.
  const whatIf = s.whatIf && s.whatIf.forRun === r ? s.whatIf : undefined
  const active = s.savedRuns.find((x) => x.id === s.activeRunId)
  /** No result and nothing running: the charts show empty frames. */
  const empty = !r && !s.running


  /** Start a new idea. An unpublished result would be lost, so ask first. */
  const startNewIdea = () => {
    if (r && !s.activeRunId && !globalThis.confirm('Start a new idea? The current result is not saved (Start test saves it) and will be cleared.')) return false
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

  /** Before the run is saved, start the test (which freezes the prediction and marks); after, log a result. */
  const openOutcome = () => (s.activeRunId ? setOutcomeOpen(true) : setStartOpen(true))
  const testLabel = s.activeRunId ? 'Log result' : 'Start test'
  const startDialog = startOpen && (
    <StartTestDialog
      open={startOpen}
      onOpenChange={setStartOpen}
      wb={wb}
      onLogNow={() => {
        setStartOpen(false)
        setOutcomeOpen(true)
      }}
    />
  )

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
    </>
  )

  const tools = (side: 'right' | 'bottom') => (
    <>
      <Tool side={side} icon={Crosshair} label="Crosshair inspect · drag to zoom" active />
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
          logLabel={testLabel}
          onSeeDay={(d) => {
            setView('workbench')
            showResults()
            setWindow(30)
            setZoom([Math.max(0, d - 4), Math.min(30, d + 4)])
          }}
          evidence={s.evidence}
          audit={s.audit?.forRun === r ? s.audit : undefined}
          run={active}
          runs={s.savedRuns}
          summary={{
            ai: s.aiSummary?.forRun === r && s.aiSummary.key === summaryKey(runSummary(s.brief, r, { outcomes: active ? outcomesOf(active) : [], passRule: active?.passRule, runs: s.savedRuns, runId: active?.id })) ? s.aiSummary : undefined,
            aiOn: !!s.apiStatus?.ai,
            busy: s.busy === 'summary',
            onAsk: wb.fetchSummary,
          }}
        />
        {outcomeOpen && (
          <OutcomeDialog open={outcomeOpen} onOpenChange={setOutcomeOpen} wb={wb} />
        )}
        {startDialog}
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
              <span className="hidden text-[12px] font-medium text-tv-ink-2 sm:inline">30D COHORT</span>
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
                onCompare={() => {
                  setIdeasOpen(false)
                  setCompareOpen(true)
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
          <div className={cn('hidden items-center gap-1', layoutMode !== 'panel' && 'xl:flex')}>
            <Divider />
            {viewControls}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-2">
            <LayoutSwitch mode={layoutMode} onMode={lay.setMode} />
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
            {wb.unbacked > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="h-8 border-[#E0B060] bg-[#FFF6E5] text-[12px] text-[#8A5300] shadow-none hover:bg-[#FFEFD0]"
                onClick={() => download(backupFileName(), wb.exportBackup(), 'application/json')}
                aria-label={`Back up ${wb.unbacked} result${wb.unbacked === 1 ? '' : 's'} not yet backed up`}
                title="Your logged results live only in this browser. Download a backup file so clearing browser data can't delete them."
              >
                <Download /> <span className="hidden md:inline">Back up {wb.unbacked} result{wb.unbacked === 1 ? '' : 's'}</span>
              </Button>
            )}
            <Button
              size="sm"
              className="h-8 bg-tv-blue text-[12px] hover:bg-tv-blue-hover"
              disabled={!r}
              onClick={openOutcome}
              title={s.activeRunId ? 'Enter what happened in your real test' : 'Save this prediction and its pass marks, then run the real test'}
            >
              {testLabel}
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
                  {actionName(r.verdict.action)} · {pct(r.final.p50)}
                </span>
              )}
            </button>
          ))}
        </div>

        <div
          ref={gridRef}
          data-layout={layoutMode}
          className={cn(
            'relative grid min-h-0 grid-cols-[minmax(0,1fr)]',
            // Wide screens: the panel width is a CSS variable the splitter sets; charts-only and panel-only drop a column.
            layoutMode === 'split' && 'lg:grid-cols-[48px_minmax(0,1fr)_var(--panel-w)]',
            layoutMode === 'charts' && 'lg:grid-cols-[48px_minmax(0,1fr)]',
            layoutMode === 'panel' && 'lg:grid-cols-[minmax(0,1fr)]',
          )}
          // A saved width is re-limited here, so a width saved on a big screen can't squeeze the charts on a small one.
          style={{ '--panel-w': `clamp(${PANEL_MIN}px, ${panelWidth ? `${panelWidth}px` : '32%'}, max(${PANEL_MIN}px, calc(100% - ${48 + CHARTS_MIN}px)))` } as React.CSSProperties}
        >
          {/* ------------------------------------------------------- Tool rail */}
          <nav aria-label="Chart tools" className={cn('hidden flex-col items-center gap-1 border-r border-tv-border py-2', layoutMode !== 'panel' && 'lg:flex')}>
            {tools('right')}
          </nav>

          {/* ------------------------------------------------------- Center */}
          <main
            ref={mainRef}
            className={cn(
              // Hidden elements take no grid track, so xl (no toolbar row) needs one row fewer.
              'relative min-h-0 flex-col overflow-y-auto [&>*]:shrink-0 lg:[&>*]:shrink lg:grid-rows-[auto_auto_minmax(0,var(--top))_minmax(0,var(--bottom))] lg:overflow-visible xl:grid-rows-[auto_minmax(0,var(--top))_minmax(0,var(--bottom))]',
              pane === 'results' ? 'flex' : 'hidden',
              layoutMode === 'panel' ? 'lg:hidden' : 'lg:grid',
            )}
            style={{ '--top': `${topShare}fr`, '--bottom': `${1 - topShare}fr` } as React.CSSProperties}
          >
            {r || s.running ? (
              <Readout wb={wb} />
            ) : (
              <ExampleBar
                onUse={wb.loadExample}
                onWrite={() => {
                  setTab('idea')
                  showPanel()
                  // The field mounts after the tab or pane switch.
                  setTimeout(() => document.getElementById('ideaName')?.focus(), 0)
                }}
              />
            )}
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
                {whatIf && <Legend color="border-tv-indigo" label={`What if: ${whatIf.label}`} dashed />}
              </div>
              {r ? (
                <div className={cn('h-full pt-6 transition-opacity', s.running && 'opacity-60')}>
                  <AdoptionChart
                    key={window}
                    result={r}
                    window={window}
                    showBands
                    zoom={zoom}
                    onZoom={setZoom}
                    whatIf={whatIf}
                  />
                </div>
              ) : empty ? (
                <div className="h-full pt-6">
                  <EmptyFrame window={window} yTicks={[0, 0.05, 0.1, 0.15]} yLabel={(v) => `${Math.round(v * 100)}%`} />
                </div>
              ) : (
                <EmptyChart />
              )}
              {/* Drag to share height between the adoption chart and the two charts below. */}
              <Splitter
                orientation="horizontal"
                className="bottom-0"
                label="Resize adoption chart"
                value={topShare * 100}
                onDrag={(y) => {
                  const box = mainRef.current?.getBoundingClientRect()
                  const chart = mainRef.current?.querySelector('[aria-label="Adoption chart"]')?.getBoundingClientRect()
                  if (!box || !chart) return
                  // The share of the space below the readout and toolbar.
                  lay.setTopShare((y - chart.top) / (box.bottom - chart.top))
                }}
                onStep={(d) => lay.setTopShare(topShare + d * 0.025)}
                onReset={() => lay.setTopShare(undefined)}
              />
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
                  {r ? (
                    leftPane === 'flow' ? <FlowHistogram result={r} window={window} zoom={zoom} /> : <StateFlow result={r} window={window} zoom={zoom} />
                  ) : (
                    empty && <EmptyFrame window={window} from={leftPane === 'flow' ? 1 : 0} />
                  )}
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
                  info={
                    rightPane === 'bars' ? (
                      <>
                        <p>Each number is how many points of day-30 active share a driver accounts for, found by turning that driver off on its own.</p>
                        <p className="mt-1.5">Because each is tested on its own, the effects overlap and don't add up to P50.</p>
                        <p className="mt-1.5">The sliders re-run the simulation with a driver weakened (0×) or doubled (2×).</p>
                      </>
                    ) : (
                      <>
                        <p>Click a driver to adjust its sensitivity.</p>
                        <p className="mt-1.5">Numbers are points of day-30 active share. Thicker lines mean a stronger effect. Blue helps adoption, red hurts it.</p>
                      </>
                    )
                  }
                />
                <div className="min-h-0 flex-1">
                  {empty && <EmptyDrivers depth={s.depth} />}
                  {r &&
                    (rightPane === 'bars' ? (
                      <DriverImpact
                        drivers={r.drivers.map((d) => ({ ...d, sensitivity: s.sensitivity[d.id] ?? 1 }))}
                        onSensitivity={wb.setSensitivity}
                        onReset={wb.resetSensitivity}
                      />
                    ) : (
                      <DriverDag
                        drivers={r.drivers.map((d) => ({ ...d, sensitivity: s.sensitivity[d.id] ?? 1 }))}
                        onSensitivity={wb.setSensitivity}
                        onReset={wb.resetSensitivity}
                      />
                    ))}
                </div>
              </section>
            </div>
          </main>

          {/* ------------------------------------------------------- Right panel */}
          <aside
            id="side-panel"
            aria-label="Idea, data and guide"
            className={cn(
              'relative min-h-0 border-tv-border bg-tv-panel',
              pane === 'panel' ? 'block' : 'hidden',
              layoutMode === 'charts' ? 'lg:hidden' : 'lg:block',
              layoutMode === 'split' && 'lg:border-l',
            )}
          >
            {layoutMode === 'split' && (
              <Splitter
                orientation="vertical"
                className="left-0"
                label="Resize side panel"
                value={((panelWidth ?? currentPanelWidth()) / (gridRef.current?.clientWidth || 1)) * 100}
                // Dragging left widens the panel: its width is the distance from the pointer to the right edge.
                onDrag={(x) => lay.setPanelWidth(clampPanel((gridRef.current?.getBoundingClientRect().right ?? globalThis.innerWidth) - x))}
                onStep={(d) => lay.setPanelWidth(clampPanel(currentPanelWidth() - d * 24))}
                onReset={() => lay.setPanelWidth(undefined)}
              />
            )}
            <SidePanel wb={wb} tab={tab} onTab={setTab} guideView={guideView} onGuideView={setGuideView} />
          </aside>
        </div>
      </div>

      <Suspense fallback={null}>
        {outcomeOpen && <OutcomeDialog open={outcomeOpen} onOpenChange={setOutcomeOpen} wb={wb} />}
        {startDialog}
        {compareOpen && <CompareDialog open={compareOpen} onOpenChange={setCompareOpen} runs={s.savedRuns} activeId={s.activeRunId} />}
        {paletteOpen && (
          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            commands={[
              { id: 'run', label: 'Run simulation', hint: 'Run once with the current inputs', run: () => wb.runAll() },
              { id: 'new', label: 'New idea', run: () => void startNewIdea() },
              { id: 'prices', label: 'Check 7 prices', run: () => (wb.checkPrices(), setTab('idea'), showPanel()) },
              { id: 'evidence', label: 'Find market evidence', disabled: s.apiStatus?.firecrawl && s.apiStatus.ai ? undefined : 'Needs server keys', run: () => (void wb.fetchEvidence(false), setTab('idea'), showPanel()) },
              { id: 'graph', label: 'Show causal driver graph', hint: 'Offer → drivers → awareness, trial, activation, paid, retention', disabled: r ? undefined : 'Run first', run: () => (setRightPane('dag'), showResults()) },
      { id: 'assumptions', label: 'Show assumptions', hint: 'Every number and where it comes from', run: () => (setTab('assumptions'), showPanel()) },
              { id: 'publish', label: testLabel, hint: s.activeRunId ? 'Enter what happened in your real test' : 'Save the prediction and pass marks before testing', disabled: r ? undefined : 'Run first', run: openOutcome },
              { id: 'compare', label: 'Compare runs', hint: 'Two saved runs side by side', disabled: s.savedRuns.length >= 2 ? undefined : 'Start a test on two runs first', run: () => setCompareOpen(true) },
        { id: 'report', label: 'Open report / Export PDF', disabled: r ? undefined : 'Run first', run: () => setView('report') },
              { id: 'guide', label: 'Ask Run Guide', run: () => (setTab('guide'), setGuideView('ask'), showPanel()) },
              { id: 'watch', label: 'Open customers', hint: 'Each simulated customer, their moves and contacts', run: () => (setTab('watch'), showPanel()) },
              {
                id: 'talk',
                label: 'Talk to a customer',
                hint: 'Opens a customer who changed state; ask them about their 30 days',
                disabled: r ? undefined : 'Run first',
                run: () => {
                  const p = r?.profiles.find((x) => x.log.length > 1) ?? r?.profiles[0]
                  if (p) wb.focusProfile(p.id)
                  setTab('watch')
                  showPanel()
                },
              },
              {
                id: 'whatif',
                label: 'What if from day…',
                hint: 'Change price or channel partway through, on the same seeds',
                disabled: !r ? 'Run first' : !r.config.market ? 'This run has no market inputs' : undefined,
                run: () => {
                  setTab('guide')
                  setGuideView('try')
                  showPanel()
                  requestAnimationFrame(() => {
                    const el = document.getElementById('what-if')
                    // It sits under Details in "Make it a go"; open that first.
                    const fold = el?.closest('details')
                    if (fold) fold.open = true
                    el?.scrollIntoView({ block: 'nearest' })
                  })
                },
              },
              ...[7, 14, 30].map((w) => ({ id: `w${w}`, label: `Show ${w} days`, run: () => (setWindow(w), setZoom(undefined)) })),
              { id: 'layout-split', label: 'Layout: charts and panel', hint: 'Ctrl+Alt+1', run: () => lay.setMode('split') },
              { id: 'layout-charts', label: 'Layout: charts only', hint: 'Ctrl+Alt+2', run: () => (lay.setMode('charts'), setPane('results')) },
              { id: 'layout-panel', label: 'Layout: panel only', hint: 'Ctrl+Alt+3', run: () => (lay.setMode('panel'), setPane('panel')) },
              { id: 'layout-reset', label: 'Reset layout and sizes', run: () => lay.reset() },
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
  // Below 1024px the strip took five rows before the chart. The action, P50 and range stay; the rest
  // sits behind one button. Wide screens show everything.
  const [more, setMore] = useState(false)
  const extraCount = r ? 1 + (r.assumptionRange ? 1 : 0) + (r.baseline ? 1 : 0) + (r.config.correction ? 1 : 0) : 0
  const extra = cn(!more && 'max-lg:hidden')
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-b border-tv-border px-3 py-1.5 text-[12px]">
      {r ? (
        <>
          <span className="cursor-help rounded-full border border-tv-blue bg-tv-ink px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white" title={r.verdict.reason}>
            Next step: {actionName(r.verdict.action)}
          </span>
          <ActionHelp current={r.verdict.action} className="-ml-3" />
          <EvidenceTag e={headlineEvidence(r.config)} className="-ml-2" />
          <Kv k="P50 active" v={pct(r.final.p50)} extra={`${signedPts(r.final.p50 - r.final.day7)} since D7`} extraTitle="Median share of profiles using or paying on day 30, across seeds. The bracket is the change since day 7, in percentage points." up={r.final.p50 >= r.final.day7} />
          <Kv k="P10–P90" v={`${pct(r.final.p10)} – ${pct(r.final.p90)}`} extraTitle="80% of seeds end inside this range. It shows run-to-run variation, not whether the hand-set rates are right." />
          {r.assumptionRange && (
            <Kv
              className={extra}
              k="If rates are off"
              v={`${pct(r.assumptionRange.p10)} – ${pct(r.assumptionRange.p90)}`}
              extra={`${actionName(r.verdict.action)} in ${r.assumptionRange.actions[r.verdict.action] ?? 0}/${r.assumptionRange.draws}`}
              extraTitle={rangeText(r)}
              tag="assumptions"
            />
          )}
          {r.baseline && (
            <Kv
              className={extra}
              k="Baseline"
              v={pct(r.baseline.p50)}
              extra={`AI ${signedPts(r.final.p50 - r.baseline.p50)}`}
              extraTitle={`Same setup without the AI review: ${pct(r.baseline.p50)}, ${actionName(r.baseline.action)}. ${pairText(r.baseline.pairs, 'The AI review')}`}
              up={r.final.p50 >= r.baseline.p50}
              tag={r.baseline.pairs ? signalTag(r.baseline.pairs) : undefined}
            />
          )}
          {r.config.correction && <Kv className={extra} k="Corrected" v={correctionLabel(r.config.correction)} extraTitle={`Fitted from ${r.config.correction.tests} of your measured tests. The trial-to-use rate was moved so the day-14 prediction changes by about this factor.`} />}
          <Kv className={extra} k="Brier" v={brier !== undefined ? brier.toFixed(3) : 'Pending'} extraTitle={scored.length ? `Mean over ${scored.length} measured test${scored.length === 1 ? '' : 's'}` : 'Log a real outcome to score this prediction'} />
          <button
            type="button"
            onClick={() => setMore((m) => !m)}
            aria-expanded={more}
            className="min-h-6 rounded px-1.5 text-[11px] font-medium text-tv-blue hover:bg-tv-panel lg:hidden"
          >
            {more ? 'Fewer numbers' : `${extraCount} more number${extraCount === 1 ? '' : 's'}`}
          </button>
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

function Kv({ k, v, extra, extraTitle, up, color, tag, className }: { k: string; v: string; extra?: string; extraTitle?: string; up?: boolean; color?: boolean; tag?: string; className?: string }) {
  return (
    <span className={cn('flex items-baseline gap-1.5 whitespace-nowrap', className)} title={extraTitle}>
      <span className="text-tv-ink-3">{k}</span>
      <span className={cn('num font-semibold', tag ? 'text-tv-ink-2' : color ? (up ? 'text-tv-up' : 'text-tv-down') : 'text-tv-ink')}>{v}</span>
      {extra && <span className={cn('num text-[11px]', tag ? 'text-tv-ink-3' : up ? 'text-tv-up' : 'text-tv-down')}>({extra})</span>}
      {tag && <span className="rounded-sm bg-tv-panel px-1 text-[11px] text-tv-ink-3">{tag}</span>}
    </span>
  )
}

function PaneTitle({
  title,
  meta,
  views,
  view,
  onView,
  info,
}: {
  title: string
  meta?: string
  views?: Array<{ id: string; label: string }>
  view?: string
  onView?: (v: string) => void
  /** A note shown from an "i" next to the title, instead of taking room in the pane. */
  info?: React.ReactNode
}) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-2 px-3 text-[11px] lg:h-7">
      <span className="truncate font-semibold text-tv-ink">{title}</span>
      {info && (
        <InfoTip label={`About ${title}`} align="start" className="-mx-1.5">
          {info}
        </InfoTip>
      )}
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

/** Wide-screen layout: charts and panel, charts only, or panel only. Narrow screens use the tabs instead. */
function LayoutSwitch({ mode, onMode }: { mode: LayoutMode; onMode: (m: LayoutMode) => void }) {
  const opts = [
    { id: 'split', label: 'Charts and panel', key: '1', Icon: Columns2 },
    { id: 'charts', label: 'Charts only', key: '2', Icon: ChartLine },
    { id: 'panel', label: 'Panel only', key: '3', Icon: PanelRight },
  ] as const
  return (
    <div role="radiogroup" aria-label="Layout" className="hidden items-center rounded-md bg-[#F0F3FA] p-0.5 lg:flex">
      {opts.map(({ id, label, key, Icon }) => (
        <Tooltip key={id}>
          <TooltipTrigger asChild>
            <button
              type="button"
              role="radio"
              aria-checked={mode === id}
              aria-label={label}
              onClick={() => onMode(id)}
              className={cn(
                'grid size-7 place-items-center rounded-[5px] transition-colors',
                mode === id ? 'bg-white text-tv-blue shadow-[0_1px_2px_rgba(19,23,34,0.12)]' : 'text-tv-ink-2 hover:text-tv-ink',
              )}
            >
              <Icon className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>
            {label} <kbd className="num ml-1 opacity-70">Ctrl Alt {key}</kbd>
          </TooltipContent>
        </Tooltip>
      ))}
    </div>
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

function EmptyChart() {
  return (
    <div className="grid h-full place-items-center text-[12px]">
      <span className="flex items-center gap-2 text-tv-blue">
        <Loader2 className="size-4 animate-spin" /> Simulating…
      </span>
    </div>
  )
}

/** Driver pane before the first run: the drivers this depth will test, with no values yet. */
function EmptyDrivers({ depth }: { depth: DepthTier }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid grid-cols-[minmax(0,9.5rem)_1fr_3.5rem] items-center gap-x-3 border-b border-tv-border px-3 py-1 text-[11px] font-medium text-tv-ink-3">
        <span>Driver</span>
        <span className="text-center">Effect</span>
        <span className="text-right">pts</span>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto">
        {driversForDepth(depth).map((d) => (
          <li key={d.id} className="grid grid-cols-[minmax(0,9.5rem)_1fr_3.5rem] items-center gap-x-3 px-3 py-[5px]">
            <span className="truncate text-[12px] text-tv-ink-3">{d.label}</span>
            <span className="relative h-3">
              <span className="absolute inset-y-0 left-1/2 w-px bg-tv-border" />
            </span>
            <span className="num text-right text-[12px] text-tv-neutral">–</span>
          </li>
        ))}
      </ul>
      <p className="shrink-0 border-t border-tv-border px-3 py-1 text-[11px] text-tv-ink-3">Effects appear after a run.</p>
    </div>
  )
}

/** Replaces the readout while there is no result: says so and offers the two ways forward. */
function ExampleBar({ onUse, onWrite }: { onUse: () => void; onWrite: () => void }) {
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-tv-border px-3 py-1.5 text-[12px]">
      <span className="min-w-[min(100%,16rem)] flex-1 text-tv-ink-2">
        <span className="font-semibold text-tv-ink">No run yet.</span> Describe your idea, or try the FixFinder sample to see what a result looks like.
      </span>
      <div className="flex shrink-0 gap-1.5">
        <Button type="button" variant="outline" onClick={onUse} className="h-7 border-tv-border px-2.5 text-[12px] shadow-none">
          <Play className="fill-current" /> Try the example
        </Button>
        <Button type="button" onClick={onWrite} className="h-7 bg-tv-blue px-2.5 text-[12px] font-semibold hover:bg-tv-blue-hover">
          Start my own
        </Button>
      </div>
    </div>
  )
}

function IdeaMenu({
  runs,
  activeId,
  onPick,
  onNew,
  onCompare,
  onClose,
}: {
  runs: ReturnType<typeof useWorkbench>['s']['savedRuns']
  activeId?: string
  onPick: (r: ReturnType<typeof useWorkbench>['s']['savedRuns'][number]) => void
  onNew: () => void
  onCompare: () => void
  onClose: () => void
}) {
  return (
    <>
      <button type="button" aria-label="Close menu" className="fixed inset-0 z-20 cursor-default" onClick={onClose} />
      <div className="absolute left-0 top-9 z-30 w-80 rounded-md border border-tv-border bg-white py-1 shadow-[0_8px_24px_rgba(19,23,34,0.12)]">
        <div className="px-3 py-1.5 text-[11px] font-medium text-tv-ink-3">Saved runs</div>
        {runs.length === 0 && <div className="px-3 pb-2 text-[12px] text-tv-ink-3">No saved runs yet. Click Start test to save one.</div>}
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
                  {actionName(r.result.verdict.action)} · {new Date(r.createdAt).toLocaleDateString()}
                </span>
                <span className="num text-[12px] text-tv-blue">{pct(r.result.final.p50)}</span>
                {r.id === activeId && <Check className="size-3.5 text-tv-blue" />}
              </button>
            </li>
          ))}
        </ul>
        {runs.length >= 2 && (
          <button type="button" onClick={onCompare} className="flex w-full items-center gap-1.5 border-t border-tv-border px-3 py-2 text-[12px] text-tv-blue hover:bg-tv-panel">
            <ArrowLeftRight className="size-3.5" /> Compare runs
          </button>
        )}
        <button type="button" onClick={onNew} className="flex w-full items-center gap-1.5 border-t border-tv-border px-3 py-2 text-[12px] text-tv-blue hover:bg-tv-panel">
          <Plus className="size-3.5" /> New idea
        </button>
      </div>
    </>
  )
}
