// AI calibration test: 5 ideas, from strong to unsafe, each run with and without the AI review.
// Needs `npm run dev` with OPENAI_API_KEY set. Uses 40 OpenAI calls (5 ideas x 2 repeats x 4 segments).
// Run: npm run calibrate:ai   (see README, "Calibrating the AI review")
// The dev API allows 10 AI reviews per 10 minutes per address, which is exactly this test's 10 requests.
import { it } from 'vitest'
import { runEnsemble } from '../src/engine/simulate'
import { BASE_SEED } from '../src/engine/market'
import { defaultSensitivity } from '../src/engine/drivers'

it('AI review calibration on 5 ideas', async () => {
const URL_ = (process.env.E2E_URL ?? 'http://localhost:4740') + '/api/ai-assist'
const IDEAS = [
  {
    tag: 'strong',
    brief: { ideaName: 'ShiftPal', targetUsers: 'Small restaurant owners with 10-40 hourly staff', coreOffer: 'Staff scheduling app with shift swaps, availability and payroll export', currentWorkaround: 'Spreadsheets and WhatsApp groups, rebuilt every week by the manager', region: 'United States' },
    market: { buyer: 'smb', pricePerMonth: 40, frequency: 'weekly', trustRisk: false, currentSpend: 0 },
  },
  {
    tag: 'decent',
    brief: { ideaName: 'FixFinder', targetUsers: 'Homeowners who need repairs, cleaning or renovation work', coreOffer: 'Marketplace that matches homeowners with background-checked local service providers, with upfront quotes, booking and in-app payment', currentWorkaround: 'Asking neighbours, Facebook groups and calling contractors from Google search', region: 'Singapore' },
    market: { buyer: 'consumer', pricePerMonth: 15, frequency: 'monthly', trustRisk: true },
  },
  {
    tag: 'weak',
    brief: { ideaName: 'MealMoji', targetUsers: 'Students', coreOffer: 'An app that suggests what to eat using emoji moods', currentWorkaround: 'Deciding themselves, asking friends, or opening a food delivery app', region: 'Global' },
    market: { buyer: 'consumer', pricePerMonth: 12, frequency: 'daily', trustRisk: false },
  },
  {
    tag: 'bad',
    brief: { ideaName: 'PetRock Cloud', targetUsers: 'Anyone', coreOffer: 'Monthly subscription to store photos of your pet rock in the cloud with a blockchain certificate of ownership', currentWorkaround: 'Phone camera roll, which is free and already works', region: 'Global' },
    market: { buyer: 'consumer', pricePerMonth: 49, frequency: 'rarely', trustRisk: false },
  },
  {
    tag: 'bad + risky',
    brief: { ideaName: 'KidRide', targetUsers: 'Parents of children aged 6 to 12', coreOffer: 'Unvetted neighbours drive other people\'s kids to school for cash, booked in an app with no background checks or insurance', currentWorkaround: 'Parents drive themselves, school buses, or trusted carpools with friends', region: 'United Kingdom' },
    market: { buyer: 'consumer', pricePerMonth: 120, frequency: 'daily', trustRisk: true },
  },
]
const REPEATS = 2

const cfg = (market, segmentAdjust?) => ({
  mode: segmentAdjust ? 'ai' : 'rule',
  depth: 10, seeds: 5, profiles: 100, days: 30, baseSeed: BASE_SEED,
  market, sensitivity: defaultSensitivity(), segmentAdjust,
})
const pct = (x: number) => `${(x * 100).toFixed(1)}%`

const rows = []
for (const idea of IDEAS) {
  const base = runEnsemble(cfg(idea.market) as never)
  for (let rep = 1; rep <= REPEATS; rep++) {
    const res = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ brief: { ...idea.brief, market: idea.market }, depth: 10, maxCalls: 4 }) })
    if (!res.ok) { console.log(idea.tag, 'HTTP', res.status, await res.text()); continue }
    const ai = await res.json()
    const vals = Object.values(ai.segmentAdjust as Record<string, Record<string, number>>).flatMap((a) => Object.values(a))
    const good = ['aware', 'try', 'adopt', 'pay', 'winback']
    // Net push: positive on growth moves, negative on loss moves, counted in the idea's favour.
    let favour = 0
    for (const a of Object.values(ai.segmentAdjust as Record<string, Record<string, number>>))
      for (const [t, v] of Object.entries(a)) favour += good.includes(t) ? v : -v
    const withAi = runEnsemble(cfg(idea.market, ai.segmentAdjust) as never)
    rows.push({
      idea: `${idea.tag}: ${idea.brief.ideaName}`, rep,
      base: base.final.p50, ai: withAi.final.p50, baseAction: base.verdict.action, aiAction: withAi.verdict.action,
      pos: vals.filter((v) => v > 0.05).length, neg: vals.filter((v) => v < -0.05).length, zero: vals.filter((v) => Math.abs(v) <= 0.05).length,
      favour, rationale: Object.entries(ai.rationale as Record<string, string>).map(([s, r]) => `${s}: ${r}`),
    })
    const r = rows.at(-1)
    console.log(`${r.idea.padEnd(26)} run ${rep}  rules ${pct(r.base).padStart(6)} ${r.baseAction.padEnd(16)} AI ${pct(r.ai).padStart(6)} ${r.aiAction.padEnd(16)} Î” ${((r.ai - r.base) * 100).toFixed(1).padStart(5)} pts | adjustments +${r.pos} / -${r.neg} / 0:${r.zero} | net favour ${r.favour.toFixed(2)}`)
  }
}
const { writeFileSync } = await import('node:fs')
const { mkdirSync } = await import('node:fs')
mkdirSync('.shots', { recursive: true })
writeFileSync('.shots/ai-calibration.json', JSON.stringify(rows, null, 2))
console.log('\n--- rationales (run 1)')
for (const r of rows.filter((x) => x.rep === 1)) { console.log(`\n${r.idea}`); for (const l of r.rationale) console.log('  ' + l) }

}, 600_000)
