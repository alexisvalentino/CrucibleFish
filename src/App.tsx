import { lazy, Suspense, useMemo, useState } from 'react'
import {
  Check,
  ChevronDown,
  Crosshair,
  FileDown,
  GitBranch,
  Loader2,
  Maximize,
  Network,
  Plus,
  Ruler,
  TrendingUp,
} from 'lucide-react'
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
import { SidePanel } from '@/components/side-panel'
import { Logo } from '@/components/logo'
import { DEPTH_LABEL, defaultSensitivity } from '@/engine/drivers'
import { BASE_SEED, DEFAULT_MARKET } from '@/engine/market'
import type { RunConfig } from '@/engine/types'
import { useWorkbench } from '@/hooks/use-workbench'
import { cn, pct, signedPct } from '@/lib/utils'

export default function App() {
  const wb = useWorkbench()
  const { s } = wb
  const [view, setView] = useState<'workbench' | 'report'>('workbench')
  const [tab, setTab] = useState('idea')
  const [window, setWindow] = useState(30)
  const [showBands, setShowBands] = useState(true)
  const [showBranch, setShowBranch] = useState(true)
  const [branchOpen, setBranchOpen] = useState(false)
  const [outcomeOpen, setOutcomeOpen] = useState(false)
  const [ideasOpen, setIdeasOpen] = useState(false)
  const [leftPane, setLeftPane] = useState<'flow' | 'states'>('flow')
  const [rightPane, setRightPane] = useState<'bars' | 'dag'>('bars')
  const [tool, setTool] = useState<ChartTool>('crosshair')
  const [zoom, setZoom] = useState<[number, number]>()
  const [forkDay, setForkDay] = useState<number>()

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

  const openOutcome = async () => {
    if (!s.activeRunId) await wb.save()
    setOutcomeOpen(true)
  }

  const ticker = (name: string) => (name.trim() || 'UNTITLED').toUpperCase().replace(/\s+/g, '')

  if (view === 'report' && r) {
    return (
      <TooltipProvider delayDuration={300}>
        <Suspense fallback={<div className="grid h-full place-items-center text-[12px] text-tv-ink-3">Loading report…</div>}>
        <ReportView
          brief={s.brief}
          result={r}
          outcome={active?.outcome}
          onBack={() => setView('workbench')}
          onLogOutcome={openOutcome}
          citations={s.citations}
          evidence={s.evidence}
          audit={s.audit}
          auditAvailable={!!s.apiStatus?.ai}
          auditBusy={s.busy === 'audit'}
          auditError={s.apiError}
          onAudit={() => void wb.runAudit()}
        />
        {outcomeOpen && (
          <OutcomeDialog open={outcomeOpen} onOpenChange={setOutcomeOpen} result={r} savedRuns={s.savedRuns} onLog={wb.logOutcome} />
        )}
        </Suspense>
      </TooltipProvider>
    )
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="grid h-full min-h-[640px] grid-rows-[48px_1fr] bg-white text-tv-ink">
        {/* ------------------------------------------------------------ Top bar */}
        <header className="flex items-center gap-1 border-b border-tv-border px-2">
          <Logo />
          <Divider />
          <div className="relative">
            <button
              type="button"
              onClick={() => setIdeasOpen((o) => !o)}
              className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-2 text-[13px] font-semibold hover:bg-tv-panel"
              aria-expanded={ideasOpen}
            >
              <span className="num">{ticker(s.brief.ideaName)}</span>
              <span className="text-tv-ink-3">•</span>
              <span className="text-[12px] font-medium text-tv-ink-2">{s.shock ? 'BRANCH' : '30D COHORT'}</span>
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
                  wb.newIdea()
                  setTab('idea')
                  setIdeasOpen(false)
                }}
                onClose={() => setIdeasOpen(false)}
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              wb.newIdea()
              setTab('idea')
            }}
            className="flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 text-[12px] text-tv-ink-2 hover:bg-tv-panel hover:text-tv-ink"
          >
            <Plus className="size-3.5" /> New idea
          </button>
          <Divider />
          {[7, 14, 30].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => {
                setWindow(w)
                setZoom(undefined)
              }}
              aria-pressed={window === w}
              className={cn(
                'num h-7 shrink-0 rounded px-2 text-[12px] font-medium',
                window === w ? 'bg-tv-blue-tint text-tv-blue' : 'text-tv-ink-2 hover:bg-tv-panel',
              )}
            >
              {w}D
            </button>
          ))}
          <Divider />
          <ToggleChip on={showBands} onClick={() => setShowBands((v) => !v)}>
            Spline + Bands
          </ToggleChip>
          <ToggleChip on={tab === 'watch'} onClick={() => setTab('watch')}>
            Causal Overlay
          </ToggleChip>
          <ToggleChip on={showBranch && !!s.shock} onClick={() => (s.shock ? setShowBranch((v) => !v) : setBranchOpen(true))}>
            Compare Branch
          </ToggleChip>

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden whitespace-nowrap rounded border border-tv-border px-2 py-1 text-[11px] text-tv-ink-2 min-[1600px]:inline">
              Research workbench • <span className="num">{s.profiles}</span> profiles × <span className="num">30D</span> • Scenario test only
            </span>
            <Button
              variant="outline"
              size="sm"
              className="h-8 border-tv-border text-[12px] shadow-none"
              disabled={!r}
              onClick={() => setView('report')}
            >
              <FileDown /> Export PDF
            </Button>
            <Button size="sm" className="h-8 bg-tv-blue text-[12px] hover:bg-tv-blue-hover" disabled={!r} onClick={openOutcome}>
              {s.activeRunId ? 'Log outcome' : 'Publish / Log outcome'}
            </Button>
          </div>
        </header>

        <div className="grid min-h-0 grid-cols-[48px_minmax(0,1fr)_minmax(340px,32%)]">
          {/* ------------------------------------------------------- Tool rail */}
          <nav aria-label="Chart tools" className="flex flex-col items-center gap-1 border-r border-tv-border py-2">
            <Tool icon={Crosshair} label="Crosshair inspect · drag to zoom" active={tool === 'crosshair'} onClick={() => setTool('crosshair')} />
            <Tool icon={TrendingUp} label="Trendline / regression fit" active={tool === 'trend'} onClick={() => setTool('trend')} />
            <Tool icon={GitBranch} label="Day-N shock fork · click a day" active={tool === 'fork'} onClick={() => setTool('fork')} />
            <Tool
              icon={Network}
              label="Causal driver graph"
              active={rightPane === 'dag'}
              onClick={() => setRightPane((p) => (p === 'dag' ? 'bars' : 'dag'))}
            />
            <Tool icon={Ruler} label="Ruler · click two days to measure Δ" active={tool === 'ruler'} onClick={() => setTool('ruler')} />
            <div className="my-1 h-px w-6 bg-tv-border" />
            <Tool
              icon={Maximize}
              label="Reset zoom"
              onClick={() => {
                setZoom(undefined)
                setTool('crosshair')
              }}
            />
          </nav>

          {/* ------------------------------------------------------- Center */}
          <main className="grid min-h-0 grid-rows-[auto_minmax(0,6fr)_minmax(0,4fr)]">
            <Readout wb={wb} />
            <section aria-label="Adoption chart" className="relative min-h-0 border-b border-tv-border">
              <div className="pointer-events-none absolute left-3 top-2 z-10 flex items-center gap-3 text-[11px] text-tv-ink-2">
                <span className="font-semibold text-tv-ink">Active share (using + paying)</span>
                <Legend color="bg-tv-blue" label="P50" />
                {showBands && <Legend color="bg-tv-blue/20" label="P10–P90" box />}
                {s.shock && showBranch && <Legend color="border-tv-indigo" label={`Branch D${s.shock.fromDay}`} dashed />}
              </div>
              {r ? (
                <div className={cn('h-full pt-6 transition-opacity', s.running && 'opacity-60')}>
                  <AdoptionChart
                    key={`${tool}-${window}`}
                    result={r}
                    window={window}
                    showBands={showBands}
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
            <div className="grid min-h-0 grid-cols-2">
              <section aria-label="Cohort flow" className="flex min-h-0 flex-col border-r border-tv-border">
                <PaneTitle
                  title={leftPane === 'flow' ? 'Cohort transition volume & net flow' : 'Cohort state flow'}
                  meta={leftPane === 'flow' ? 'mean per day · 5D MA' : 'share of profiles'}
                  views={[
                    { id: 'flow', label: 'Net flow' },
                    { id: 'states', label: 'States' },
                  ]}
                  view={leftPane}
                  onView={(v) => setLeftPane(v as 'flow' | 'states')}
                />
                <div className="min-h-0 flex-1 px-1 pb-1">
                  {r && (leftPane === 'flow' ? <FlowHistogram result={r} window={window} /> : <StateFlow result={r} window={window} />)}
                </div>
              </section>
              <section aria-label="Driver impact" className="flex min-h-0 flex-col">
                <PaneTitle
                  title={rightPane === 'bars' ? `Causal driver impact (${s.depth} drivers)` : `Causal driver graph (${s.depth} drivers)`}
                  meta={DEPTH_LABEL[s.depth]}
                  views={[
                    { id: 'bars', label: 'Waterfall' },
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
                      />
                    ))}
                </div>
              </section>
            </div>
          </main>

          {/* ------------------------------------------------------- Right panel */}
          <aside className="min-h-0 border-l border-tv-border bg-tv-panel">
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
            onApply={(shock) => {
              setForkDay(undefined)
              setShowBranch(true)
              wb.run({ shock })
            }}
          />
        )}
        {outcomeOpen && (
          <OutcomeDialog open={outcomeOpen} onOpenChange={setOutcomeOpen} result={r} savedRuns={s.savedRuns} onLog={wb.logOutcome} />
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
  const brier = active?.outcome?.brier
  return (
    <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-1 border-b border-tv-border px-3 py-1.5 text-[12px]">
      {r ? (
        <>
          <span className="rounded-full border border-tv-blue bg-tv-ink px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white">
            ACTION: {r.verdict.action}
          </span>
          <Kv k="P50 active" v={pct(r.final.p50)} extra={signedPct(r.final.p50 - r.final.day7)} extraTitle="Change since day 7" up={r.final.p50 >= r.final.day7} />
          <Kv k="P10–P90" v={`${pct(r.final.p10)} – ${pct(r.final.p90)}`} />
          <Kv k="Drivers" v={`${r.config.depth} (${DEPTH_LABEL[r.config.depth]})`} />
          <Kv k="Seeds" v={String(r.config.seeds)} />
          {r.branch && <Kv k={`Branch D${r.branch.fromDay}`} v={signedPct(r.branch.delta)} up={r.branch.delta >= 0} color />}
          <Kv k="Brier" v={brier !== undefined ? brier.toFixed(3) : 'Pending'} />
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

function Kv({ k, v, extra, extraTitle, up, color }: { k: string; v: string; extra?: string; extraTitle?: string; up?: boolean; color?: boolean }) {
  return (
    <span className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-tv-ink-3">{k}</span>
      <span className={cn('num font-semibold', color ? (up ? 'text-tv-up' : 'text-tv-down') : 'text-tv-ink')}>{v}</span>
      {extra && (
        <span title={extraTitle} className={cn('num text-[11px]', up ? 'text-tv-up' : 'text-tv-down')}>
          ({extra})
        </span>
      )}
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
    <div className="flex h-7 shrink-0 items-center gap-2 px-3 text-[11px]">
      <span className="truncate font-semibold text-tv-ink">{title}</span>
      {meta && <span className="shrink-0 text-tv-ink-3">{meta}</span>}
      {views && (
        <span className="ml-auto flex shrink-0 gap-0.5" role="group" aria-label={`${title} view`}>
          {views.map((v) => (
            <button
              key={v.id}
              type="button"
              aria-pressed={view === v.id}
              onClick={() => onView?.(v.id)}
              className={cn('rounded px-1.5 py-0.5 font-medium', view === v.id ? 'bg-tv-blue-tint text-tv-blue' : 'text-tv-ink-3 hover:text-tv-ink')}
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

function ToggleChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn('h-7 shrink-0 whitespace-nowrap rounded px-2 text-[12px] font-medium', on ? 'text-tv-blue' : 'text-tv-ink-2 hover:bg-tv-panel hover:text-tv-ink')}
    >
      {children}
    </button>
  )
}

function Tool({ icon: Icon, label, active, onClick }: { icon: typeof Crosshair; label: string; active?: boolean; onClick?: () => void }) {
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
      <TooltipContent side="right">{label}</TooltipContent>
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
