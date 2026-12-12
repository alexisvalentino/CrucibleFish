// Browser test for Market evidence with a fixed /api/evidence response, so results are repeatable.
// Usage: node e2e/evidence.mjs   (dev server must be running on :4740)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const URL_ = process.env.E2E_URL ?? 'http://localhost:4740'
const OUT = '.shots/e2e'
mkdirSync(OUT, { recursive: true })
const exe =
  process.env.CHROME_PATH ??
  ['chromium-1255', 'chromium-1234'].map((d) => join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', d, 'chrome-win64', 'chrome.exe')).find(existsSync)

const fact = (id, kind, claim, quote, suggestion) => ({ id, kind, claim, quote, url: `https://example.com/${id}`, title: `Source ${id}`, suggestion, status: 'pending' })
const EVIDENCE = {
  searchedAt: '2026-12-05T04:00:00.000Z',
  queries: ['q1', 'q2', 'q3'],
  readPages: false,
  dropped: 1,
  facts: [
    fact('F1', 'price', 'Handyman plans cost about $45 a month.', 'cost $45 per month on average', { target: 'currentSpend', value: 45, note: 'What people pay today.' }),
    fact('F2', 'competitor', 'Many strong alternatives exist.', 'dozens of well-funded rivals', { target: 'sensitivity', driver: 'competitor_pressure', value: 1.4, note: 'Lots of competition.' }),
    fact('F3', 'demand', 'The market is growing.', 'expected to grow 8% a year', undefined),
  ],
}

const results = []
const errors = []
async function step(name, fn) {
  try {
    const note = await fn()
    results.push(true)
    console.log(`PASS  ${name}${note ? `  (${note})` : ''}`)
  } catch (e) {
    results.push(false)
    console.log(`FAIL  ${name}  ${String(e?.message ?? e).split('\n')[0]}`)
    await page.screenshot({ path: `${OUT}/evidence-fail-${results.length}.png` }).catch(() => {})
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m)
}

const browser = await chromium.launch({ executablePath: exe, headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
let evidenceCalls = 0
await page.route('**/api/status', (r) => r.fulfill({ json: { ai: true, firecrawl: true, tokenRequired: false, aiCallCap: 100, guideCap: 20 } }))
// The page opens AI-assisted when a key is reported; a review with no adjustments keeps the numbers equal to the baseline.
await page.route('**/api/ai-assist', (r) => r.fulfill({ json: { segmentAdjust: {}, rationale: {}, calls: 4, cap: 100 } }))
await page.route('**/api/evidence', async (r) => {
  evidenceCalls++
  const body = r.request().postDataJSON()
  if (!body?.brief?.coreOffer) return r.fulfill({ status: 400, json: { error: 'no brief' } })
  await new Promise((res) => setTimeout(res, 300))
  return r.fulfill({ json: { ...EVIDENCE, readPages: !!body.readPages } })
})

const p50 = async () => (await page.locator('main').first().innerText()).match(/P50 active\s+([\d.]+%)/)?.[1]
const idle = () => page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {})
const spend = () => page.getByLabel('They pay today / month (USD, optional)')
const openDetail = () => page.locator('details', { has: page.locator('summary', { hasText: 'More detail' }) }).evaluate((d) => { d.open = true })
const panel = () => page.getByRole('region', { name: 'Market evidence' })

await page.goto(URL_)
await page.getByText(/^Next step: /).first().waitFor({ timeout: 30_000 })
await page.evaluate(() => localStorage.clear())
let base

await step('Find market evidence shows quoted facts and changes nothing yet', async () => {
  await idle()
  base = await p50()
  await page.locator('details[aria-label="Check the market"]').evaluateAll((ds) => ds.forEach((d) => { d.open = true }))
  await page.getByRole('checkbox', { name: /Read full pages/ }).check()
  await page.getByRole('button', { name: 'Find market evidence' }).click()
  await page.getByText('Handyman plans cost about $45 a month.').waitFor({ timeout: 10_000 })
  const text = await panel().innerText()
  assert(/“cost \$45 per month on average”/.test(text), 'quote not shown')
  assert(/0 of 3 used/.test(text), 'counter wrong')
  assert(/Background only/.test(text), 'fact without suggestion not labelled')
  await openDetail()
  assert((await spend().inputValue()) === '', 'input changed before accepting')
  assert((await p50()) === base, 'result changed before accepting')
  return `P50 ${base}, ${evidenceCalls} call`
})

await step('Use sets the visible input; Run updates the result', async () => {
  await page.getByRole('button', { name: 'Use: Set "what they pay today" to $45/month' }).click()
  assert((await p50()) === base, 'Use started a run')
  await page.getByRole('button', { name: /^Run$/ }).click()
  await idle()
  await openDetail()
  assert((await spend().inputValue()) === '45', `spend is ${await spend().inputValue()}`)
  assert(/1 of 3 used/.test(await panel().innerText()), 'counter not updated')
  assert(/compared with \$45\/month \(what they pay today\)/.test(await page.getByTestId('price-summary').innerText()), 'price reference not updated')
  return `P50 ${base} -> ${await p50()}`
})

await step('Driver suggestion moves the slider value', async () => {
  await page.getByRole('button', { name: 'Use: Raise Competitor Pressure to 1.4×' }).click()
  await page.getByRole('button', { name: /^Run$/ }).click()
  await idle()
  assert(/2 of 3 used/.test(await panel().innerText()), 'counter not updated')
  return `P50 now ${await p50()}`
})

await step('Undo restores the founder values and the original result', async () => {
  await page.getByRole('button', { name: 'Undo: Raise Competitor Pressure to 1.4×' }).click()
  await idle()
  await page.getByRole('button', { name: 'Undo: Set "what they pay today" to $45/month' }).click()
  await page.getByRole('button', { name: /^Run$/ }).click()
  await idle()
  await openDetail()
  assert((await spend().inputValue()) === '', 'spend not restored')
  assert((await p50()) === base, `P50 ${await p50()} != ${base}`)
  assert(/0 of 3 used/.test(await panel().innerText()), 'counter not reset')
})

await step('Ignore marks a fact without changing inputs', async () => {
  await page.getByRole('button', { name: 'Ignore' }).first().click()
  assert(/Ignored/.test(await panel().innerText()), 'not marked ignored')
  await openDetail()
  assert((await spend().inputValue()) === '', 'input changed')
  await page.getByRole('button', { name: 'Undo ignore' }).click()
})

await step('Published run keeps the evidence and the report lists the change', async () => {
  await page.getByRole('button', { name: 'Use: Set "what they pay today" to $45/month' }).click()
  await page.getByRole('button', { name: /^Run$/ }).click()
  await idle()
  await page.getByRole('button', { name: 'Start test', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start test', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('button', { name: 'Log result', exact: true }).waitFor({ timeout: 5000 })
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]'))
  assert(saved[0]?.evidence?.facts?.find((f) => f.id === 'F1')?.status === 'accepted', 'evidence not saved with run')
  await page.getByRole('button', { name: 'Export PDF' }).click()
  const body = await page.locator('article').innerText()
  assert(/3 quoted facts found on the web, \d+ for the idea and \d+ against it\. 1 was used to change inputs/.test(body), 'report summary missing')
  assert(/Inputs changed by market evidence/.test(body) && /Set "what they pay today" to \$45\/month/.test(body), 'report change list missing')
  await page.screenshot({ path: `${OUT}/evidence-report.png`, fullPage: true })
  await page.getByRole('button', { name: 'Workbench' }).click()
  await page.getByText(/^Next step: /).first().waitFor()
})

await step('Screenshot of the panel', async () => {
  await panel().scrollIntoViewIfNeeded()
  await panel().screenshot({ path: `${OUT}/evidence-panel.png` })
})

await step('No console errors', async () => {
  assert(errors.length === 0, errors.join(' | ').slice(0, 300))
})

await browser.close()
const ok = results.filter(Boolean).length
console.log(`\n${ok}/${results.length} evidence flows passed`)
process.exit(ok === results.length ? 0 : 1)
