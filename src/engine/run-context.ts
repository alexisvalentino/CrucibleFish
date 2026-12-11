import { nextSteps } from './next-steps'
import { ACTION_DO, ACTION_NAME } from './actions'
import { plan } from './advice'
import { DEFAULT_MARKET, PRICING_LABEL, REGULATED_LABEL, currencyOf, fromUsd, isFree, money, monthlyUsd, priceText, pricingOf, referencePrice, referenceSource, type MarketInputs } from './market'

/** "Commission: 15% of each S$80 order ≈ S$12/month per buyer, vs S$80/month (the order spend without your fee)". */
function priceSummary(m: MarketInputs): string {
  const p = pricingOf(m)
  if (isFree(m)) return `${PRICING_LABEL[p.model]}: free, nobody pays`
  const c = currencyOf(m)
  return `${PRICING_LABEL[p.model]}: ${priceText(m)} ≈ ${money(fromUsd(monthlyUsd(m), c), c)}/month per buyer, compared with ${money(fromUsd(referencePrice(m), c), c)}/month (${referenceSource(m)})`
}
import { describeSuggestion } from './evidence'
import { assumptionsFor } from './assumptions'
import { runChecks } from './checks'
import type { Brief, EnsembleResult, MarketEvidence, OutcomeRecord } from './types'

/** Market inputs without the USD `pricePerMonth` summary, unless it is the only price (old runs with no pricing). */
function withoutUsdSummary(m: MarketInputs): Omit<MarketInputs, 'pricePerMonth'> | MarketInputs {
  if (!m.pricing) return m
  const { pricePerMonth: _usd, ...rest } = m
  return rest
}

const r1 = (v: number) => Math.round(v * 1000) / 10 // share -> percent with 1 decimal
const n1 = (v: number) => Math.round(v * 10) / 10

/**
 * Compact, model-readable summary of one run for the Run Guide chat.
 * Kept small on purpose (about 4–7k characters) because it is sent with every question.
 * Per-profile logs are left out; profile questions are answered locally instead.
 */
export function runContext(brief: Brief, r: EnsembleResult, outcomes: OutcomeRecord[] = [], evidence?: MarketEvidence, aiRationale?: Record<string, string>) {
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
      // Without the internal USD summary: the model read it as a second price ("A$29, or 18.85?"). `price` below is the readable one.
      marketInputs: withoutUsdSummary(brief.market ?? DEFAULT_MARKET),
      // Readable price so answers quote it in the founder's model and currency, not the USD summary field.
      price: priceSummary(brief.market ?? DEFAULT_MARKET),
      // Display only: the rules ignore it. Named so the audit can flag legal and platform risks.
      regulated: brief.market?.regulated?.length ? brief.market.regulated.map((k) => REGULATED_LABEL[k]) : undefined,
    },
    settings: { mode: c.mode, depth: c.depth, seeds: c.seeds, profiles: c.profiles, days: c.days, customerDataUsed: c.hasPriors },
    result: {
      day30ActivePct: { p10: r1(r.final.p10), p50: r1(r.final.p50), p90: r1(r.final.p90) },
      day7ActiveP50Pct: r1(r.final.day7),
      endSlopePtsPerDay: n1(r.final.slope * 100),
      // The short name founders see ("Keep going") and what it asks them to do. `reason` is the rule that gave it.
      recommendation: ACTION_NAME[r.verdict.action],
      recommendationMeans: ACTION_DO[r.verdict.action],
      reason: r.verdict.reason,
      // AI-Assisted runs: the same setup without the AI review, so answers can say how much of the result the AI adds.
      baselineWithoutAi: r.baseline
        ? { p50Pct: r1(r.baseline.p50), p10Pct: r1(r.baseline.p10), p90Pct: r1(r.baseline.p90), recommendation: ACTION_NAME[r.baseline.action], aiAddsPts: n1((r.final.p50 - r.baseline.p50) * 100) }
        : undefined,
      // Why the AI review changed each segment, in its own words. Only on AI-Assisted runs.
      aiReviewRationale: r.baseline && aiRationale ? Object.fromEntries(Object.entries(aiRationale).map(([k, v]) => [k, v.slice(0, 300)])) : undefined,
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
    segments: r.cohorts.map((s) => ({ segment: s.segment, profilesPerSeed: s.profiles, activePct: r1(s.activeShare), lowPct: r1(s.low), highPct: r1(s.high), changeSinceDay0Pts: n1(s.delta * 100) })),
    inspectedSeed: {
      finalStates,
      wordOfMouthMoves: r.events.filter((e) => e.kind === 'positive').length,
      frictionStops: r.events.filter((e) => e.kind === 'friction').length,
      profileIds: r.profiles.length ? `P-001 to P-${String(r.profiles.length).padStart(3, '0')}` : 'none',
    },
    markers: r.markers,
    nextSteps: nextSteps(brief, r),
    plainPlan: (() => {
      const p = plan(brief, r)
      return { forces: p.forces?.sentence, yourNextStep: p.headline, fixFirst: p.priority ? `${p.priority.label}: ${p.priority.fix}` : undefined, steps: p.test.steps, firstTest: `${p.test.days} days, ${p.test.people} people`, goAtOrAbove: p.test.goAt, stopBelow: p.test.stopBelow, priceNote: p.priceNote }
    })(),
    marketEvidence: evidence?.facts.length
      ? {
          note: 'Quoted facts from public web pages. Only accepted ones changed the inputs above.',
          facts: evidence.facts.slice(0, 8).map((f) => ({
            claim: f.claim.slice(0, 160),
            stance: f.stance ?? 'neutral',
            status: f.status,
            change: f.suggestion ? describeSuggestion(f.suggestion) : undefined,
          })),
        }
      : undefined,
    outcomes: outcomes.length
      ? outcomes.slice(-6).map((o) => ({ exposed: o.exposed, converted: o.converted, windowDays: o.windowDays, quality: o.quality ?? 'measured', grade: o.grade, predictedPct: r1(o.predicted), brier: o.brier, insideBand: o.covered, statedPriceRange: o.priceSurvey }))
      : undefined,
    // Where each number comes from. Almost all are hand-set assumptions.
    assumptionCounts: (() => {
      const a = assumptionsFor(r.config)
      return { assumption: a.filter((x) => x.source === 'assumption').length, yourInput: a.filter((x) => x.source === 'input').length, ai: a.filter((x) => x.source === 'ai').length, measured: a.filter((x) => x.source === 'measured').length }
    })(),
    correction: r.config.correction,
    checks: runChecks(brief, r),
  }
}

/** Questions answered locally and exactly, with no model call. */
export const isLocalQuestion = (q: string) => /\bp-?\d{1,3}\b/i.test(q)
