// One founder journey through the whole app with the newer inputs: a Singapore marketplace priced as a
// commission in SGD, every "More detail" answer set, the price check, market evidence, ONE Run press, then
// every output: charts, readout, customers, assumptions, Run Guide, publish, log outcome and the report.
// AI and web calls are routed to fixed replies so the run is repeatable and spends no credit.
// Usage: node e2e/journey.mjs   (dev server must be running on :4740)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const URL_ = process.env.E2E_URL ?? 'http://localhost:4740'
const OUT = '.shots/e2e'
mkdirSync(OUT, { recursive: true })
const exe =
  process.env.CHROME_PATH ??
  ['chromium-1255', 'chromium-1234'].map((d) => join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', d, 'chrome-win64', 'chrome.exe')).find(existsSync)

const IDEA = {
  ideaName: 'FixFinder',
  targetUsers: 'HDB homeowners in Singapore who need a vetted handyman within a day',
  coreOffer: 'A marketplace of background-checked handymen with fixed prices and same-day booking',
  currentWorkaround: 'Asking in Facebook and WhatsApp groups, then waiting for quotes',
  region: 'Singapore',
}
const SEGMENTS = ['Core Urban', 'Power User', 'Budget', 'Late Majority']
const ADJUST = { aware: 0, try: 0.3, adopt: 0, dropTrial: 0, pay: 0, lapse: 0, churn: -0.2, leave: 0, winback: 0 }
const EVIDENCE = {
  searchedAt: '2026-12-06T04:00:00.000Z',
  queries: ['q1', 'q2', 'q3'],
  readPages: false,
  dropped: 0,
  facts: [
    { id: 'F1', kind: 'price', claim: 'A typical handyman job costs about $60.', quote: 'average job costs $60', url: 'https://example.com/a', title: 'Price guide', stance: 'supports', suggestion: { target: 'currentSpend', value: 60, note: 'What people pay today.' }, status: 'pending' },
    { id: 'F2', kind: 'competitor', claim: 'Several booking apps already exist.', quote: 'several booking apps', url: 'https://example.com/b', title: 'Market note', stance: 'contradicts', status: 'pending' },
  ],
}

const results = []
const errors = []
const calls = { ai: 0, evidence: 0, guide: 0, aiBodies: [] }
async function step(name, fn) {
  try {
    const note = await fn()
    results.push(true)
    console.log(`PASS  ${name}${note ? `  (${note})` : ''}`)
  } catch (e) {
    results.push(false)
    console.log(`FAIL  ${name}  ${String(e?.message ?? e).split('\n')[0]}`)
    await page.screenshot({ path: `${OUT}/journey-fail-${results.length}.png` }).catch(() => {})
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m)
}

const browser = await chromium.launch({ executablePath: exe, headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
page.on('console', (m) => m.type() === 'error' && !/429/.test(m.text()) && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
await page.route('**/api/status', (r) => r.fulfill({ json: { ai: true, firecrawl: true, tokenRequired: false, aiCallCap: 100, guideCap: 20 } }))
await page.route('**/api/ai-assist', (r) => {
  calls.ai++
  calls.aiBodies.push(r.request().postDataJSON())
  r.fulfill({ json: { segmentAdjust: Object.fromEntries(SEGMENTS.map((s) => [s, ADJUST])), rationale: Object.fromEntries(SEGMENTS.map((s) => [s, `${s}: vetted pros answer a real trust gap.`])), calls: 4, cap: 100 } })
})
await page.route('**/api/evidence', (r) => {
  calls.evidence++
  r.fulfill({ json: EVIDENCE })
})
let guideContext
await page.route('**/api/guide', (r) => {
  calls.guide++
  guideContext = r.request().postDataJSON()?.context
  r.fulfill({ json: { answer: 'Trust drives most of the result.', inScope: true, refs: [], unmatched: [], used: 1, cap: 20 } })
})

let auditContext
await page.route('**/api/audit', (r) => {
  calls.audit = (calls.audit ?? 0) + 1
  auditContext = r.request().postDataJSON()?.context
  r.fulfill({
    json: {
      findings: [
        { point: 'Few simulated customers pay.', detail: 'Most still using it on day 30 are not paying yet.' },
        { point: 'Trust is the biggest blocker.', detail: 'Trust Gap holds it back more than anything else.' },
      ],
      caveats: [{ point: 'The backtest has few paid consumer cases.', detail: 'Only 4 of its cases charge money.' }],
      doNext: ['Publish this run before the first call.', 'Ask 10 parents what would make them trust a stranger at home.'],
      summary: 'The run lands in the middle: trust is the biggest drag.',
      blindSpots: [{ area: 'legal', risk: 'Check that in-home providers need no licence.', why: 'The simulation has no input for licences.' }],
      checkFirst: ['Do providers need a licence in Singapore?'],
      suggestions: [{ action: 'Add a job guarantee to the booking page', why: 'Trust Gap is the biggest drag in this run.', kind: 'fix', refs: [{ kind: 'driver', value: 'Trust Gap' }], unmatched: [] }],
      take: 'Worth a 14-day test once the licence question is answered.',
      dropped: 1,
      unmatched: [],
    },
  })
})
let summaryBody
await page.route('**/api/summary', (r) => {
  calls.summary = (calls.summary ?? 0) + 1
  summaryBody = r.request().postDataJSON()
  r.fulfill({ json: { headline: 'Your first real test landed between the marks.', happened: '5 of 40 people converted.', next: ['Fix trust and test again.'], caveat: 'One test can still be luck.', unmatched: [] } })
})
const main = () => page.locator('main').first()
const p50 = async () => (await main().innerText()).match(/P50 active\s+([\d.]+%)/)?.[1]
const idle = () => page.getByRole('button', { name: 'Run', exact: true }).waitFor({ timeout: 30_000 })
const field = (label) => page.getByLabel(label, { exact: true })
const commit = async (label, v) => {
  await field(label).fill(String(v))
  await field(label).blur()
}

await page.goto(URL_)
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.getByText(/^Next step: /).first().waitFor({ timeout: 30_000 })

await step('Opens in AI-Assisted with no AI calls spent', async () => {
  const mode = await page.getByRole('radiogroup', { name: 'Run mode' }).getByRole('radio', { checked: true }).innerText()
  assert(mode === 'AI-Assisted', `mode ${mode}`)
  assert(calls.ai === 0, `${calls.ai} AI calls on load`)
  return 'baseline sample on screen'
})

await step('New idea clears the brief and marks required fields', async () => {
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'New idea' }).first().click()
  await page.locator('#ideaName').waitFor()
  assert((await page.locator('#ideaName').inputValue()) === '', 'brief not cleared')
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  const msgs = await page.locator('[id$="-error"]').allInnerTexts()
  assert(msgs.length === 4, `expected 4 required messages, got ${msgs.length}`)
  assert(calls.ai === 0, 'Run with empty fields called the AI')
  return msgs.join(' / ')
})

await step('Fill the brief', async () => {
  for (const [k, v] of Object.entries(IDEA)) await page.locator(`#${k}`).fill(v)
  assert((await page.locator('[id$="-error"]').count()) === 0, 'required messages still shown')
  // Removed from the form: it never changed the numbers.
  assert((await page.locator('#proposedChange').count()) === 0, 'Change to test is still on the form')
  // Display only, so it sits with the idea description, not under Market inputs.
  await page.locator('summary', { hasText: 'Sells or advertises alcohol' }).click()
  await page.getByRole('checkbox', { name: 'Alcohol' }).check()
  const inStep1 = await page.locator('details, section, fieldset').filter({ has: page.getByLabel('Launch region') }).filter({ has: page.getByRole('checkbox', { name: 'Alcohol' }) }).count()
  assert(inStep1 > 0, 'regulated products not next to launch region')
})

await step('Market inputs: SME buyer, commission in SGD, weekly', async () => {
  await page.getByRole('radiogroup', { name: 'Who pays' }).getByRole('radio', { name: /Small business|SMB/i }).click().catch(async () => {
    await page.getByRole('radiogroup', { name: 'Who pays' }).getByRole('radio').nth(1).click()
  })
  await page.getByLabel('How you charge').selectOption('commission')
  await page.getByLabel('Currency').selectOption('SGD')
  await commit('Fee %', 12)
  await commit('Order value (SGD)', 80)
  await commit('Orders / month', 1)
  await page.getByRole('radiogroup', { name: 'Who pays the fee' }).getByRole('radio', { name: 'Provider pays fee' }).click()
  await page.getByRole('radiogroup', { name: 'How often the problem comes up' }).getByRole('radio').first().click()
  const summary = await page.getByTestId('price-summary').innerText()
  assert(/12% of each S\$80/.test(summary), `price summary: ${summary}`)
  return summary
})

await step('More detail: every answer set, providers included', async () => {
  await page.locator('summary', { hasText: 'More detail' }).click()
  for (const label of ['How painful the problem is', "Effort to switch from what they use now", "How you'll reach the first users"]) {
    await page.getByRole('radiogroup', { name: label }).getByRole('radio').nth(1).click()
  }
  const trust = page.getByRole('group', { name: /trust/i }).getByRole('checkbox')
  if (await trust.count()) await trust.first().check()
  else await page.getByRole('checkbox').filter({ hasText: /home|money/i }).first().check().catch(() => {})
  const provider = page.getByRole('button', { name: /provider side/i })
  if (await provider.count()) await provider.first().click()
  else await page.getByRole('checkbox', { name: /provider|supply/i }).first().check()
  await commit('Providers needed', 30)
  await commit('Signed up at start', 10)
  // "Not sure" gave the same result as no answer, so it is no longer offered.
  const reach = await page.getByRole('radiogroup', { name: "How you'll reach the first users" }).getByRole('radio').allInnerTexts()
  assert(!reach.includes('Not sure') && reach.length === 4, `reach options: ${reach.join(', ')}`)
  const set = await page.locator('summary', { hasText: 'More detail' }).innerText()
  assert(/\d set/.test(set), `More detail count missing: ${set}`)
  return set.replace(/\s+/g, ' ')
})

let chosenFee
await step('Check 7 prices sweeps the fee and Set price applies one', async () => {
  await page.getByRole('button', { name: 'Check 7 prices' }).click()
  const table = page.getByRole('table', { name: 'Price check' })
  await table.waitFor({ timeout: 10_000 })
  const head = await table.locator('thead').innerText()
  assert(/Fee %/.test(head), `price check header: ${head}`)
  const rows = await table.locator('tbody tr').count()
  assert(rows >= 7, `${rows} rows`)
  const body = await table.innerText()
  assert(/S\$/.test(body), 'revenue not in SGD')
  const set = table.getByRole('button', { name: /^Set my price to / }).first()
  chosenFee = (await set.getAttribute('aria-label')).replace('Set my price to ', '')
  await set.click()
  assert((await field('Fee %').inputValue()) === chosenFee.replace('%', ''), `fee field ${await field('Fee %').inputValue()} vs ${chosenFee}`)
  return `${rows} rows, set fee to ${chosenFee}`
})

await step('Find market evidence and use one fact', async () => {
  await page.locator('details[aria-label="Check the market"]').evaluateAll((ds) => ds.forEach((d) => { d.open = true }))
  await page.getByRole('button', { name: 'Find market evidence' }).click()
  const panel = page.getByRole('region', { name: 'Market evidence' })
  await panel.getByText('A typical handyman job costs about $60.').waitFor({ timeout: 10_000 })
  await panel.getByRole('button', { name: /^Use/ }).first().click()
  const spend = await page.getByLabel(/They pay today \/ month \(SGD/).inputValue()
  assert(Number(spend) > 60, `spend not converted to SGD: ${spend}`)
  return `what they pay today set to S$${spend} (from $60)`
})

let resultP50
await step('One Run press does the AI review and the run', async () => {
  const before = calls.ai
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await idle()
  await page.waitForTimeout(400)
  assert(calls.ai - before === 1, `${calls.ai - before} AI review requests`)
  const body = calls.aiBodies.at(-1)
  assert(body.brief.market.pricing?.model === 'commission' && body.brief.market.currency === 'SGD', 'AI review did not get the pricing')
  assert(body.facts?.length === 1, `facts sent: ${body.facts?.length}`)
  const status = await page.locator('form [role=status]').last().innerText()
  assert(/match these inputs/.test(status), `status: ${status}`)
  resultP50 = await p50()
  const strip = await main().innerText()
  assert(/Baseline\s+[\d.]+%/.test(strip) && /AI [+−-][\d.]+ pts/.test(strip), 'baseline and AI effect missing from readout')
  return `P50 ${resultP50}, baseline ${strip.match(/Baseline\s+([\d.]+%)/)?.[1]} ${strip.match(/\(AI [^)]+\)/)?.[0]}`
})

await step('Charts render with data', async () => {
  const chart = page.getByRole('region', { name: 'Adoption chart' })
  // The P10-P90 band and the P50 line.
  assert((await chart.locator('svg path').count()) >= 2, 'adoption chart empty')
  assert((await page.getByRole('region', { name: 'Cohort flow' }).locator('svg rect, svg path').count()) > 5, 'flow chart empty')
  const drivers = await page.getByRole('region', { name: 'Driver impact' }).innerText()
  assert(/Trust|Workaround|Price/.test(drivers), 'driver list empty')
  await page.getByRole('region', { name: 'Driver impact' }).getByRole('button', { name: 'Graph' }).click()
  assert((await page.getByRole('region', { name: 'Driver impact' }).locator('svg').count()) > 0, 'driver graph empty')
  await page.getByRole('region', { name: 'Driver impact' }).getByRole('button', { name: 'Impact' }).click()
})

await step('Customers shows every customer group', async () => {
  await page.getByRole('tab', { name: 'Customers' }).click()
  const text = await page.locator('#side-panel').innerText()
  for (const s of SEGMENTS) assert(text.includes(s), `${s} missing`)
})

await step('Assumptions show the pricing, currency, detail answers and the evidence fact', async () => {
  await page.getByRole('tab', { name: 'Assumptions' }).click()
  await page.locator('summary', { hasText: 'Every number the simulation uses' }).click()
  const text = await page.locator('#side-panel').innerText()
  const want = [/Commission/, /SGD: 1 SGD = \$0\.\d+/, /your input/i, /AI/]
  for (const w of want) assert(w.test(text), `assumptions missing ${w}`)
  assert(/Provider|provider/.test(text), 'provider side missing')
  return 'pricing, rate, provider side, AI rows present'
})

await step('Run Guide gets the readable price in SGD', async () => {
  await page.getByRole('tab', { name: 'Run Guide' }).click()
  await page.getByRole('radiogroup', { name: 'Run Guide section' }).getByRole('radio', { name: /^Plan/ }).locator('visible=true').first().click()
  const plan = await page.locator('#side-panel').innerText()
  assert(/S\$/.test(plan), 'plan does not quote the SGD price')
  await page.getByRole('radiogroup', { name: 'Run Guide section' }).getByRole('radio', { name: /^Ask/ }).locator('visible=true').first().click()
  const box = page.getByRole('textbox', { name: 'Ask Run Guide' })
  await box.fill('What holds this back most?')
  await box.press('Enter')
  await page.getByText('Trust drives most of the result.').waitFor({ timeout: 10_000 })
  assert(/Commission: 1?\d% of each S\$80 order/.test(guideContext?.brief?.price ?? ''), `guide price: ${guideContext?.brief?.price}`)
  return guideContext.brief.price
})

await step('AI audit: one call on request, every section, advice only', async () => {
  const before = await p50()
  assert(!calls.audit, 'audit fetched without asking')
  await page.getByRole('radiogroup', { name: 'Run Guide section' }).getByRole('radio', { name: /^Audit/ }).locator('visible=true').first().click()
  await page.getByRole('button', { name: 'Get a second opinion' }).click()
  const card = page.getByRole('region', { name: 'AI audit' })
  await card.getByText('Few simulated customers pay.').waitFor({ timeout: 10_000 })
  // Where each action comes from is under Details; open it to check the citations.
  await card.locator('details').evaluateAll((ds) => ds.forEach((d) => (d.open = true)))
  const text = await card.innerText()
  for (const w of [
    /The bottom line/,
    /What the run tells you/,
    /Few simulated customers pay\./,
    /Reasons to trust it less/,
    /What I’d do/,
    /Publish this run before the first call/,
    /Risks the simulation can’t see/,
    /Check that in-home providers need no licence/,
    /not checked against the law/,
    /Changes to the idea worth trying/,
    /Questions to answer before spending money/,
    /from this run: Trust Gap/,
    /1 more action was dropped/,
  ])
    assert(w.test(text), `audit missing ${w}`)
  assert(auditContext?.checks?.day30 && auditContext?.checks?.backtest, 'audit context lacks the rules’ checks')
  assert(calls.audit === 1, `audit calls ${calls.audit}`)
  assert(/S\$/.test(auditContext?.brief?.price ?? ''), 'audit context lacks the SGD price')
  assert(auditContext?.brief?.regulated?.[0] === 'Alcohol', `regulated not sent: ${JSON.stringify(auditContext?.brief?.regulated)}`)
  assert(auditContext?.result?.aiReviewRationale, 'AI review rationale not sent')
  assert((await p50()) === before, 'audit changed the result')
  return 'every section shown, result unchanged'
})
await step('Publish, then log an outcome with a price survey in SGD', async () => {
  await page.getByRole('button', { name: 'Start test', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start test', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('button', { name: 'Log result', exact: true }).waitFor({ timeout: 5000 })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const dlg = page.getByRole('dialog')
  const price = await dlg.locator('#price').inputValue()
  assert(/S\$80/.test(price), `price not prefilled: ${price}`)
  await dlg.getByText('Change details (who, offer, price)').click()
  await dlg.locator('#cohort').fill('Tampines HDB owners')
  await dlg.locator('#offer').fill('First job with guarantee')
  await dlg.locator('#windowDays').fill('14')
  await dlg.locator('#exposed').fill('40')
  await dlg.locator('#converted').fill('5')
  await dlg.getByText('Price survey (optional)').click()
  await dlg.getByLabel('Price survey answers').fill(['40 60 90 120', '50 70 100 140', '30 55 85 110', '45 65 95 130', '40 60 90 125'].join('\n'))
  await dlg.getByText(/Acceptable range S\$\d/).waitFor({ timeout: 3000 })
  await dlg.getByRole('button', { name: 'Save result' }).click()
  // Logged straight after publishing, so the app asks to confirm the day-14 window first.
  await dlg.getByRole('button', { name: 'Save anyway' }).click()
  const note = await dlg.getByText(/^Saved\. 5 of 40\. That (reaches|is between|is below)/).innerText()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]'))
  assert(saved[0].outcomes[0].priceSurvey.currency === 'SGD', 'survey currency not saved')
  assert(saved[0].brief.market.pricing.model === 'commission', 'pricing not saved with run')
  await dlg.getByRole('button', { name: 'Close', exact: true }).locator('visible=true').last().click()
  return note
})

await step('Report shows the price, evidence, outcome and SGD survey', async () => {
  await page.getByRole('button', { name: 'Export PDF' }).click()
  await page.getByText(/Decision report · FixFinder/).waitFor({ timeout: 10_000 })
  const body = await page.locator('article').innerText()
  for (const w of [/S\$80/, /Singapore/, /Commission/, /5\/40 · day 14/, /price survey S\$\d+/, /Assumptions behind these numbers/, /Market evidence: 2 quoted facts/, /AI-assisted/, /AI second opinion/, /Add a job guarantee/, /Regulated: Alcohol/, /What happened, in numbers/, /Your real results\n5 of 40 people after 14 days/, /What to do now/, /Your next step/i, /This week and next/, /How far to trust it/, /For the technical reader/, /Test started \d{4}-\d{2}-\d{2} · run_/, /What each driver adds/, /(The reasons to switch outweigh|What holds people back outweighs)/, /not what they said they would do/]) assert(w.test(body), `report missing ${w}`)
  assert(/FixFinder decision report \d{4}-\d{2}-\d{2}/.test(await page.title()), `PDF file name: ${await page.title()}`)
  // The AI summary is written from the rule-based lines only, on request.
  const before = calls.summary ?? 0
  await page.getByRole('button', { name: 'Write it up with AI' }).click()
  await page.getByTestId('ai-summary').waitFor({ timeout: 10_000 })
  assert((calls.summary ?? 0) - before === 1, 'summary not one call')
  assert(summaryBody.happened.length > 0 && summaryBody.next.length > 0 && !('daily' in summaryBody), 'summary sent more than the rule-based lines')
  assert(/5 of 40 people/.test(summaryBody.evidence.join(' ')), 'summary facts missing the logged result')
  assert(/Written by AI from this report’s own lines/.test(await page.getByTestId('ai-summary').innerText()), 'AI summary not labelled')
  await page.screenshot({ path: `${OUT}/journey-report.png`, fullPage: true })
  await page.getByRole('button', { name: 'Workbench' }).click()
  await page.getByText(/^Next step: /).first().waitFor()
})

await step('Reload keeps the run, pricing and result', async () => {
  await page.reload()
  await page.getByText(/^Next step: /).first().waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: /^Saved runs for / }).click()
  await page.getByRole('button', { name: /FIXFINDER/ }).last().click()
  assert((await page.getByLabel('Currency').inputValue()) === 'SGD', 'currency lost')
  assert((await page.getByLabel('How you charge').inputValue()) === 'commission', 'pricing model lost')
  assert((await p50()) === resultP50, `P50 ${await p50()} vs ${resultP50}`)
})

console.log(`\n${results.filter(Boolean).length}/${results.length} journey steps passed · AI requests ${calls.ai}, evidence ${calls.evidence}, guide ${calls.guide} · console errors ${errors.length}`)
if (errors.length) console.log(errors.slice(0, 5).join('\n'))
await browser.close()
process.exit(results.every(Boolean) && !errors.length ? 0 : 1)
