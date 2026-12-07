// Regenerates the README screenshots in docs/ from the HomeSwarm example run.
// Usage: node e2e/screenshots.mjs   (dev server must be running on :4740)
// AI and web calls are mocked, so the images are the same on every run.
import { chromium } from 'playwright-core'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const URL_ = process.env.E2E_URL ?? 'http://localhost:4740'
const exe =
  process.env.CHROME_PATH ??
  ['chromium-1255', 'chromium-1234'].map((d) => join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', d, 'chrome-win64', 'chrome.exe')).find(existsSync)

const IDEA = {
  ideaName: 'HomeSwarm',
  targetUsers: 'Busy dual-income households in San Francisco apartments and houses who outsource cleaning and small chores',
  coreOffer: 'Book home-service robots like booking a ride: a self-driving van brings a swarm of robots from a nearby depot to clean, do laundry and handle small fixes, all managed in one booking portal on a monthly subscription',
  currentWorkaround: 'Hiring house cleaners and handymen through Handy, TaskRabbit, Thumbtack or word of mouth',
  region: 'San Francisco, California, USA',
}
const fact = (id, kind, claim, quote, suggestion) => ({ id, kind, claim, quote, url: `https://example.com/${id}`, title: `Source ${id}`, suggestion, status: 'pending' })
const EVIDENCE = {
  searchedAt: '2026-12-05T04:00:00.000Z',
  queries: ['q1', 'q2', 'q3'],
  readPages: false,
  dropped: 0,
  facts: [
    fact('F1', 'price', 'Home cleaning in San Francisco runs about $250 to $350 a month for weekly visits.', 'weekly cleaning averages $300 a month', { target: 'currentSpend', value: 300, note: 'What people pay today.' }),
    fact('F2', 'complaint', 'People complain that cleaners cancel or vary in quality.', 'cancelled twice this month', { target: 'sensitivity', driver: 'workaround_gap', value: 1.2, note: 'The workaround is unreliable.' }),
    fact('F3', 'competitor', 'Many cleaning marketplaces already serve the city.', 'dozens of local services', { target: 'sensitivity', driver: 'competitor_pressure', value: 1.3, note: 'Lots of competition.' }),
  ],
}

// A real gpt-6-luna audit of this exact HomeSwarm run, saved once so the screenshot shows real output.
// Regenerate it if the example run changes.
const AUDIT = JSON.parse(readFileSync(new URL('./fixtures/homeswarm-audit.json', import.meta.url), 'utf8'))

const browser = await chromium.launch({ executablePath: exe, headless: true })
const errors = []
async function open(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, ...opts })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.route('**/api/status', (r) => r.fulfill({ json: { ai: true, firecrawl: true, tokenRequired: false, aiCallCap: 100, guideCap: 20 } }))
  await page.route('**/api/evidence', (r) => r.fulfill({ json: EVIDENCE }))
  // An AI review with no adjustments: the page opens AI-assisted, then the shots switch to Baseline.
  await page.route('**/api/audit', (r) => r.fulfill({ json: AUDIT }))
  await page.route('**/api/ai-assist', (r) => r.fulfill({ json: { segmentAdjust: {}, rationale: {}, calls: 4, cap: 100 } }))
  await page.goto(URL_)
  await page.getByText(/^ACTION: /).first().waitFor({ timeout: 30_000 })
  await page.waitForTimeout(800)
  return page
}
const run = (page) => page.getByRole('button', { name: /^Run$/ })
async function runSim(page) {
  await run(page).click()
  await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {})
  await run(page).waitFor({ timeout: 30_000 })
  await page.waitForTimeout(400)
}
async function setup(page) {
  await page.getByRole('radiogroup', { name: 'Run mode' }).getByRole('radio', { name: 'Baseline' }).click()
  for (const [id, v] of Object.entries(IDEA)) await page.locator(`#${id}`).fill(v)
  await page.getByRole('radiogroup', { name: 'Who pays' }).getByRole('radio', { name: 'Consumer' }).click()
  await page.getByRole('radiogroup', { name: 'How often the problem comes up' }).getByRole('radio', { name: 'Weekly' }).click()
  const price = page.getByLabel('Price (USD)', { exact: true })
  await price.fill('300')
  await price.blur()
  await page.locator('details', { has: page.locator('summary', { hasText: 'More detail' }) }).evaluate((d) => { d.open = true })
  const spend = page.getByLabel('They pay today / month (USD, optional)')
  await spend.fill('300')
  await spend.blur()
  const trust = page.getByRole('checkbox', { name: 'Home access' })
  if (!(await trust.isChecked())) await trust.check()
  await runSim(page)
}
const shot = async (page, name, opts) => {
  await page.waitForTimeout(300)
  await page.screenshot({ path: `docs/${name}.png`, ...opts })
  console.log(`docs/${name}.png`)
}
const scrollPanelTo = (page, locator) => locator.locator('visible=true').first().evaluate((el) => el.scrollIntoView({ block: 'start' }))

// Desktop
const page = await open({ width: 1440, height: 1000 })
await setup(page)
await scrollPanelTo(page, page.getByText('Market inputs', { exact: true }))
await shot(page, 'workbench')

// Price check
await page.getByRole('button', { name: /Check 7 prices|Re-check prices/ }).click()
await page.getByRole('table', { name: 'Price check' }).waitFor()
await scrollPanelTo(page, page.getByText('Not sure on price?'))
await shot(page, 'price-check')

// States + driver graph
await page.getByRole('group', { name: /^(New active|Where profiles) .* view$/ }).getByRole('button', { name: 'States' }).click()
await page.getByRole('group', { name: /^Driver .* view$/ }).getByRole('button', { name: 'Graph' }).click()
await page.getByRole('img', { name: 'Causal driver graph' }).waitFor()
await scrollPanelTo(page, page.locator('#ideaName'))
await shot(page, 'views')
await page.getByRole('group', { name: /^(New active|Where profiles) .* view$/ }).getByRole('button', { name: 'Net flow' }).click()
await page.getByRole('group', { name: /^Driver .* view$/ }).getByRole('button', { name: 'Impact', exact: true }).click()

// Market evidence: one fact used, the others pending. Captured as the panel alone.
await page.getByRole('button', { name: 'Find market evidence' }).click()
const ev = page.getByRole('region', { name: 'Market evidence' })
await ev.getByText('Source F1').waitFor()
await page.getByRole('button', { name: /^Use: Raise Workaround Gap/ }).click()
await scrollPanelTo(page, ev)
await shot(page, 'market-evidence', { clip: await ev.boundingBox().then((b) => ({ x: b.x - 8, y: b.y - 8, width: b.width + 16, height: b.height + 16 })) })

// Plan. Undo the fact first so the numbers match the README example.
await ev.getByRole('button', { name: /Undo/ }).first().click()
await runSim(page)
await page.waitForTimeout(800)
await page.getByRole('tab', { name: 'Run Guide' }).click()
await scrollPanelTo(page, page.getByText(/^Your next step/).first())
await shot(page, 'plan')

// AI audit, captured as the card alone.
await page.getByRole('button', { name: 'Audit this run' }).click()
const audit = page.getByRole('region', { name: 'AI audit' })
await audit.getByText('Overall').waitFor()
await scrollPanelTo(page, audit)
await shot(page, 'audit', { clip: await audit.boundingBox().then((b) => ({ x: b.x - 8, y: Math.max(0, b.y - 8), width: b.width + 16, height: Math.min(b.height + 16, 1000 - Math.max(0, b.y - 8)) })) })

// The action help opened from the summary strip. The height cap is lifted for the shot so all three
// parts (the actions, Reading the numbers and the note) fit in one image; in the app it scrolls.
await page.getByRole('button', { name: 'What the actions mean' }).first().click()
const help = page.getByRole('dialog', { name: 'What the actions mean' })
await help.waitFor()
await help.evaluate((el) => { el.style.maxHeight = 'none' })
await shot(page, 'action-help', { clip: await help.boundingBox().then((b) => ({ x: b.x - 12, y: b.y - 44, width: b.width + 24, height: b.height + 56 })) })
await page.keyboard.press('Escape')

// Report
await page.getByRole('button', { name: 'Export PDF' }).click()
await page.getByText(/Decision report/).first().waitFor()
await shot(page, 'report')

// Charts-only layout, chosen from the layout switch in the top bar. Switched back afterwards.
await page.getByRole('button', { name: 'Workbench' }).click().catch(() => {})
await page.getByText(/^ACTION: /).first().waitFor()
await page.getByRole('radio', { name: 'Charts only' }).click()
await shot(page, 'layout-charts')
await page.getByRole('radio', { name: 'Charts and panel' }).click()

// Pricing models: a Singapore marketplace charging a commission in SGD. Captured as the Market inputs box alone.
const pricing = await open({ width: 1440, height: 1000 })
await pricing.getByLabel('How you charge').selectOption('commission')
await pricing.getByLabel('Currency').selectOption('SGD')
for (const [label, v] of [['Fee %', '15'], ['Order value (SGD)', '80'], ['Orders / month', '2']]) {
  await pricing.getByLabel(label, { exact: true }).fill(v)
  await pricing.getByLabel(label, { exact: true }).blur()
}
await pricing.getByRole('button', { name: 'Check 7 prices' }).click()
await pricing.getByRole('table', { name: 'Price check' }).waitFor()
const box = pricing.locator('section', { has: pricing.getByText('Market inputs', { exact: true }) }).first()
await scrollPanelTo(pricing, box)
await shot(pricing, 'pricing-models', { clip: await box.boundingBox().then((b) => ({ x: b.x - 8, y: Math.max(0, b.y - 8), width: b.width + 16, height: Math.min(b.height + 16, 1000 - Math.max(0, b.y - 8)) })) })

// Phone
const phone = await open({ width: 393, height: 852 }, { hasTouch: true, isMobile: true })
await phone.getByRole('tab', { name: /Idea, data & guide/ }).click()
await setup(phone)
await phone.getByRole('tab', { name: /^Results/ }).click()
await shot(phone, 'mobile-results')
await phone.getByRole('tab', { name: /Idea, data & guide/ }).click()
await scrollPanelTo(phone, phone.getByText('Market inputs', { exact: true }))
await shot(phone, 'mobile-panel')

await browser.close()
if (errors.length) {
  console.log('page errors:', errors.slice(0, 3).join(' | '))
  process.exit(1)
}
