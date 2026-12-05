import { nextSteps } from './next-steps'
import { plan } from './advice'
import { DEFAULT_MARKET } from './market'
import { describeSuggestion } from './evidence'
import type { Brief, Citation, EnsembleResult, MarketEvidence, OutcomeRecord } from './types'

const r1 = (v: number) => Math.round(v * 1000) / 10 // share -> percent with 1 decimal
const n1 = (v: number) => Math.round(v * 10) / 10

/**
 * Compact, model-readable summary of one run for the Run Guide chat.
 * Kept small on purpose (about 4–7k characters) because it is sent with every question.
 * Per-profile logs are left out; profile questions are answered locally instead.
 */
export function runContext(brief: Brief, r: EnsembleResult, citations: Citation[] = [], outcome?: OutcomeRecord, evidence?: MarketEvidence) {
  const c = r.config
  const finalStates: Record<string, number> = {}
  for (const p of r.profiles) finalStates[p.final] = (finalStates[p.final] ?? 0) + 1
  return {
    note: 'All percentages are shares of simulated profiles. Fictional customers following model rules, not real demand.',
    brief: {
      ideaName: brief.ideaName,
      targetUsers: brief.targetUsers,
      coreOffer: brief.coreOffer,
      currentWorkaround: brief.currentWorkaround,
      launchRegion: brief.region?.trim() || 'Global',
      proposedChange: brief.proposedChange || undefined,
      marketInputs: brief.market ?? DEFAULT_MARKET,
    },
    settings: { mode: c.mode, depth: c.depth, seeds: c.seeds, profiles: c.profiles, days: c.days, customerDataUsed: c.hasPriors },
    result: {
      day30ActivePct: { p10: r1(r.final.p10), p50: r1(r.final.p50), p90: r1(r.final.p90) },
      day7ActiveP50Pct: r1(r.final.day7),
      endSlopePtsPerDay: n1(r.final.slope * 100),
      recommendation: r.verdict.action,
      reason: r.verdict.reason,
      // AI-Assisted runs: the same setup without the AI review, so answers can say how much of the result the AI adds.
      baselineWithoutAi: r.baseline
        ? { p50Pct: r1(r.baseline.p50), p10Pct: r1(r.baseline.p10), p90Pct: r1(r.baseline.p90), recommendation: r.baseline.action, aiAddsPts: n1((r.final.p50 - r.baseline.p50) * 100) }
        : undefined,
    },
    daily: r.series.map((d) => ({
      day: d.day,
      p10: r1(d.p10),
      p50: r1(d.p50),
      p90: r1(d.p90),
      reachedConvP50: r1(d.reached?.p50 ?? d.p50),
      newActive: n1(d.conversions),
      stopped: n1(d.churn),
    })),
    dailyColumns: 'p10/p50/p90 = active share %, reachedConvP50 = active among reached %, newActive/stopped = mean profiles per day',
    drivers: r.drivers.map((d) => ({ driver: d.label, contributionPts: n1(d.impact * 100), sensitivity: d.sensitivity })),
    driverNote: 'contributionPts = change in day-30 P50 when that driver is switched off. Positive helps adoption.',
    segments: r.cohorts.map((s) => ({ segment: s.segment, profilesPerSeed: s.profiles, activePct: r1(s.activeShare), vsAllPts: n1(s.delta * 100) })),
    inspectedSeed: {
      finalStates,
      wordOfMouthMoves: r.events.filter((e) => e.kind === 'positive').length,
      frictionStops: r.events.filter((e) => e.kind === 'friction').length,
      profileIds: r.profiles.length ? `P-001 to P-${String(r.profiles.length).padStart(3, '0')}` : 'none',
    },
    markers: r.markers,
    branch: r.branch ? { ...r.branch, finalP50Pct: r1(r.branch.finalP50), deltaPts: n1(r.branch.delta * 100) } : undefined,
    nextSteps: nextSteps(brief, r),
    plainPlan: (() => {
      const p = plan(brief, r)
      return { headline: p.headline, firstTest: `${p.test.days} days, ${p.test.people} people`, goAtOrAbove: p.test.goAt, stopBelow: p.test.stopBelow, priceNote: p.priceNote }
    })(),
    citations: citations.slice(0, 8).map((x) => ({ title: x.title.slice(0, 120), snippet: x.snippet.slice(0, 160) })),
    marketEvidence: evidence?.facts.length
      ? {
          note: 'Quoted facts from public web pages. Only accepted ones changed the inputs above.',
          facts: evidence.facts.slice(0, 8).map((f) => ({
            claim: f.claim.slice(0, 160),
            status: f.status,
            change: f.suggestion ? describeSuggestion(f.suggestion) : undefined,
          })),
        }
      : undefined,
    outcome: outcome
      ? { exposed: outcome.exposed, converted: outcome.converted, windowDays: outcome.windowDays, predictedPct: r1(outcome.predicted), brier: outcome.brier, insideBand: outcome.covered }
      : undefined,
  }
}

/** Questions answered locally and exactly, with no model call. */
export const isLocalQuestion = (q: string) => /\bp-?\d{1,3}\b/i.test(q)
