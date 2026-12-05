import { ArrowLeft, Check, Loader2, Printer, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DriverImpact } from '@/components/driver-impact'
import { AdoptionChart } from '@/components/charts/adoption-chart'
import { DEPTH_LABEL } from '@/engine/drivers'
import { nextSteps } from '@/engine/next-steps'
import { plan } from '@/engine/advice'
import { PlanBody } from '@/components/plan-card'
import { describeSuggestion } from '@/engine/evidence'
import type { Brief, Citation, DecisionsAudit, EnsembleResult, MarketEvidence, OutcomeRecord } from '@/engine/types'

const AUDIT_LABEL: Record<DecisionsAudit['checks'][number]['id'], string> = {
  recommendation_fit: 'Recommendation fit.',
  input_coverage: 'Input coverage.',
  next_step_clarity: 'Next-step clarity.',
  overclaim_guard: 'Overclaim guard.',
}
import { pct, signedPct, signedPts } from '@/lib/utils'

const MODE_LABEL = { rule: 'Baseline', ai: 'AI-assisted', customer_data: 'Customer-data grounded' } as const

export function ReportView({
  brief,
  result,
  outcome,
  onBack,
  onLogOutcome,
  citations = [],
  evidence,
  audit,
  auditAvailable,
  auditBusy,
  auditError,
  onAudit,
}: {
  brief: Brief
  result: EnsembleResult
  outcome?: OutcomeRecord
  onBack: () => void
  onLogOutcome: () => void
  citations?: Citation[]
  evidence?: MarketEvidence
  audit?: DecisionsAudit
  auditAvailable?: boolean
  auditBusy?: boolean
  auditError?: string
  onAudit?: () => void
}) {
  const steps = nextSteps(brief, result)
  const p = plan(brief, result)
  const c = result.config
  const usedFacts = evidence?.facts.filter((f) => f.status === 'accepted' && f.suggestion) ?? []
  return (
    <div className="h-full overflow-y-auto bg-tv-panel print:bg-white">
      <div className="no-print sticky top-0 z-10 flex h-12 items-center gap-2 border-b border-tv-border bg-white px-2 sm:px-4">
        <Button variant="ghost" size="sm" onClick={onBack} className="text-tv-ink-2" aria-label="Back to workbench">
          <ArrowLeft /> <span className="hidden sm:inline">Workbench</span>
        </Button>
        <span className="min-w-0 truncate text-[13px] font-semibold text-tv-ink">Decision report · {brief.ideaName || 'Untitled idea'}</span>
        <div className="ml-auto flex shrink-0 gap-2">
          <Button variant="outline" size="sm" className="border-tv-border shadow-none" onClick={() => window.print()} aria-label="Export PDF">
            <Printer /> <span className="hidden sm:inline">Export PDF</span>
          </Button>
          <Button size="sm" className="bg-tv-blue hover:bg-tv-blue-hover" onClick={onLogOutcome}>
            <span className="sm:hidden">Log outcome</span>
            <span className="hidden sm:inline">Log real outcome</span>
          </Button>
        </div>
      </div>

      <article className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-4 p-3 sm:p-6 print:max-w-none print:p-0">
        <header className="rounded-md border border-tv-blue bg-white p-4 sm:p-5">
          <p className="text-[12px] text-tv-ink-3">
            {brief.ideaName} · {brief.targetUsers} · {brief.region?.trim() || 'Global'}
          </p>
          <h1 className="mt-1 text-[22px] font-semibold tracking-[-0.02em] text-tv-ink text-balance">
            <span className="text-tv-blue">{result.verdict.action}</span>: {p.headline}
          </h1>
          <p className="mt-2 max-w-[70ch] text-[13px] leading-relaxed text-tv-ink-2">{p.meaning}</p>
          <dl className="num mt-4 flex flex-wrap gap-x-6 gap-y-1 text-[12px] text-tv-ink-2">
            <Metric k="P50 active D30" v={pct(result.final.p50)} />
            <Metric k="P10–P90" v={`${pct(result.final.p10)} – ${pct(result.final.p90)}`} />
            {result.baseline && (
              <Metric k="Baseline (no AI)" v={`${pct(result.baseline.p50)} · AI ${signedPts(result.final.p50 - result.baseline.p50)}`} />
            )}
            <Metric k="Mode" v={MODE_LABEL[c.mode]} />
            <Metric k="Depth" v={`${c.depth} (${DEPTH_LABEL[c.depth]})`} />
            <Metric k="Seeds × profiles" v={`${c.seeds} × ${c.profiles}`} />
            {result.branch && <Metric k={`Branch D${result.branch.fromDay}`} v={signedPct(result.branch.delta)} />}
          </dl>
        </header>

        <section className="rounded-md border border-tv-border bg-white p-4">
          <PlanBody plan={p} />
        </section>

        <section className="rounded-md border border-tv-border bg-white">
          <h2 className="border-b border-tv-border px-4 py-2.5 text-[13px] font-semibold text-tv-ink">More tests to try</h2>
          <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-[12px] print:min-w-0">
            <thead className="text-[11px] text-tv-ink-3">
              <tr className="border-b border-tv-border">
                <th className="px-4 py-2 font-medium">Test</th>
                <th className="px-4 py-2 font-medium">Signal to watch</th>
                <th className="px-4 py-2 font-medium">Go threshold</th>
              </tr>
            </thead>
            <tbody>
              {/* The first suggested test is covered by the plan above, with its own go / stop rules. */}
              {steps.slice(1).map((s) => (
                <tr key={s.test} className="border-b border-tv-border last:border-0 align-top">
                  <td className="max-w-[44ch] px-4 py-2.5 text-tv-ink">{s.test}</td>
                  <td className="px-4 py-2.5 text-tv-ink-2">{s.signal}</td>
                  <td className="num px-4 py-2.5 text-tv-ink">{s.threshold}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </section>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] print:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section className="rounded-md border border-tv-border bg-white">
            <h2 className="border-b border-tv-border px-4 py-2.5 text-[13px] font-semibold text-tv-ink">30-day simulated adoption</h2>
            <div className="h-64 p-2">
              <AdoptionChart result={result} window={30} showBands showBranch />
            </div>
          </section>
          <section className="flex flex-col rounded-md border border-tv-border bg-white">
            <h2 className="border-b border-tv-border px-4 py-2.5 text-[13px] font-semibold text-tv-ink">Causal driver notes ({result.drivers.length})</h2>
            <div className="h-64">
              <DriverImpact drivers={result.drivers} onSensitivity={() => {}} onReset={() => {}} disabled />
            </div>
          </section>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 print:grid-cols-2">
          <section className="rounded-md border border-tv-border bg-white p-4">
            <h2 className="text-[13px] font-semibold text-tv-ink">Evidence & limitations</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-[12px] leading-relaxed text-tv-ink-2">
              <li>These are seeded scenarios from model rules, not observed purchases. They do not show real willingness to pay or market size.</li>
              <li>Driver contributions come from neutralising one driver at a time. Interactions between drivers are not separated.</li>
              <li>{c.hasPriors ? 'Starting states come from your grouped customer counts (groups under 5 rolled up). Individual customers were not replayed.' : 'No customer data was used. Starting states are generic assumptions.'}</li>
              <li>
                {c.mode === 'ai'
                  ? 'AI-assisted: a model proposed bounded (±1 log-odds) segment adjustments. The simulation itself stayed deterministic.'
                  : 'Free rules: no model calls were made.'}
              </li>
              <li>
                {evidence?.facts.length
                  ? `Market evidence: ${evidence.facts.length} quoted fact${evidence.facts.length === 1 ? '' : 's'} found on the web; ${usedFacts.length} ${usedFacts.length === 1 ? 'was' : 'were'} used to change inputs${usedFacts.length ? ' (listed below)' : ''}. Unused facts did not affect the numbers.`
                  : 'No market evidence was used. All inputs are your own.'}
              </li>
              <li>
                {citations.length
                  ? `${citations.length} public citation${citations.length === 1 ? '' : 's'} were collected as background. They describe the market, not demand for this idea, and do not change the numbers.`
                  : 'No public citations were collected for this run.'}
              </li>
            </ul>
            {citations.length > 0 && (
              <ol className="mt-3 grid gap-1 border-t border-tv-border pt-2 text-[11px]">
                {citations.map((ct, i) => (
                  <li key={ct.url} className="grid grid-cols-[1.5rem_1fr] gap-1">
                    <span className="num text-tv-ink-3">[{i + 1}]</span>
                    <span>
                      <a href={ct.url} target="_blank" rel="noopener noreferrer nofollow" className="text-tv-blue hover:underline">
                        {ct.title}
                      </a>
                      <span className="text-tv-ink-3"> · retrieved {new Date(ct.retrievedAt).toLocaleDateString()}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {usedFacts.length > 0 && (
              <div className="mt-3 border-t border-tv-border pt-2">
                <h3 className="text-[12px] font-semibold text-tv-ink">Inputs changed by market evidence</h3>
                <ul className="mt-1 grid gap-1.5 text-[11px]">
                  {usedFacts.map((f) => (
                    <li key={f.id}>
                      <span className="font-medium text-tv-ink">{describeSuggestion(f.suggestion!)}</span>
                      <span className="text-tv-ink-2"> · “{f.quote}” · </span>
                      <a href={f.url} target="_blank" rel="noopener noreferrer nofollow" className="text-tv-blue hover:underline">
                        {f.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <section className="rounded-md border border-tv-border bg-white p-4">
            <h2 className="text-[13px] font-semibold text-tv-ink">Real outcome & calibration</h2>
            {outcome ? (
              <dl className="num mt-2 grid grid-cols-3 gap-3 text-[12px]">
                <Metric k="Observed" v={pct(outcome.converted / outcome.exposed)} />
                <Metric k="Predicted" v={pct(outcome.predicted)} />
                <Metric k="In band" v={outcome.covered ? 'Yes' : 'No'} />
                <Metric k="Brier" v={outcome.brier.toFixed(3)} />
                <Metric k="Log loss" v={outcome.logLoss.toFixed(3)} />
                <Metric k="Window" v={`${outcome.windowDays}d`} />
              </dl>
            ) : (
              <p className="mt-2 text-[12px] text-tv-ink-2">No outcome logged. Run the first test above, then log what happened to score this prediction.</p>
            )}
          </section>
        </div>

        <section className="rounded-md border border-tv-border bg-white p-4">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-semibold text-tv-ink">Decisions audit</h2>
            <span className="text-[11px] text-tv-ink-3">Second-model check of this report. It does not change the recommendation.</span>
            <Button
              variant="outline"
              size="sm"
              className="no-print ml-auto h-7 border-tv-border text-[12px] shadow-none"
              disabled={!auditAvailable || auditBusy}
              title={auditAvailable ? 'Runs 1 model call server-side' : 'Set OPENAI_API_KEY on the server to enable'}
              onClick={onAudit}
            >
              {auditBusy ? <Loader2 className="animate-spin" /> : <ShieldCheck />} {audit ? 'Re-run audit' : 'Run audit'}
            </Button>
          </div>
          {audit ? (
            <ul className="mt-3 grid gap-2 md:grid-cols-2 print:grid-cols-2">
              {audit.checks.map((ch) => (
                <li key={ch.id} className="flex gap-2 text-[12px]">
                  <span
                    className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-full text-white ${ch.pass ? 'bg-tv-up' : 'bg-tv-down'}`}
                    role="img"
                    aria-label={ch.pass ? 'Pass' : 'Flag'}
                  >
                    {ch.pass ? <Check className="size-3" /> : <X className="size-3" />}
                  </span>
                  <span>
                    <span className="font-semibold text-tv-ink">{AUDIT_LABEL[ch.id]}</span>{' '}
                    <span className="text-tv-ink-2">{ch.note}</span>
                  </span>
                </li>
              ))}
              <li className="num text-[11px] text-tv-ink-3 md:col-span-2">
                {audit.model} · {new Date(audit.checkedAt).toLocaleString()}
              </li>
            </ul>
          ) : (
            <p className="mt-2 text-[12px] text-tv-ink-2">
              {auditAvailable ? 'Not run yet.' : 'Unavailable: no AI key is configured on the server.'} {auditError && <span className="text-tv-down">{auditError}</span>}
            </p>
          )}
        </section>
      </article>
    </div>
  )
}

function Metric({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="font-sans text-[11px] text-tv-ink-3">{k}</dt>
      <dd className="font-semibold text-tv-ink">{v}</dd>
    </div>
  )
}
