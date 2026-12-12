// Regression checks for the control-by-control audit: wiring, outputs and small UI fixes.
// Usage: node e2e/controls.mjs   (dev server must be running on :4740; no paid calls are made)
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

const URL_ = process.env.E2E_URL ?? 'http://localhost:4740'
const OUT = '.shots/e2e'
mkdirSync(OUT, { recursive: true })

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const base = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
  for (const dir of ['chromium-1255', 'chromium-1234']) {
    const p = join(base, dir, 'chrome-win64', 'chrome.exe')
    if (existsSync(p)) return p
  }
  return undefined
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
    await page.screenshot({ path: `${OUT}/controls-fail-${results.length}.png` }).catch(() => {})
  }
}
const assert = (c, m) => {
  if (!c) throw new Error(m)
}

const browser = await chromium.launch({ executablePath: chromePath(), headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await ctx.newPage()
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
await page.route('**/api/status', (r) => r.fulfill({ json: { ai: false, firecrawl: false, tokenRequired: false, aiCallCap: 100, guideCap: 20 } }))

const run = page.getByRole('button', { name: /^Run$/ })
const idle = () => run.waitFor({ state: 'visible', timeout: 30_000 })
const readout = () => page.locator('main').first().innerText()
const chart = page.getByRole('region', { name: 'Adoption chart' })
const ticks = async (region) => (await page.getByRole('region', { name: region }).locator('text.recharts-cartesian-axis-tick-value').allTextContents()).map((t) => t.trim())
const yLabels = async () => (await ticks('Adoption chart')).filter((t) => t.endsWith('%'))
const xLabels = async (region) => (await ticks(region)).filter((t) => /^D\d\d$/.test(t))

await page.goto(URL_)
await run.click()
await idle()
await page.getByText(/^Next step: /).first().waitFor()

await step('Y axis fits the data at 7D instead of a fixed 0–50%', async () => {
  const at30 = await yLabels()
  await page.getByRole('button', { name: '7D', exact: true }).first().click()
  const at7 = await yLabels()
  const top = (xs) => Math.max(...xs.map((x) => parseFloat(x)))
  assert(at7.length >= 2 && top(at7) < 50 && top(at7) <= top(at30), `7D axis tops at ${top(at7)}% (30D ${top(at30)}%)`)
  return `30D top ${top(at30)}%, 7D top ${top(at7)}%`
})

await step('Day ticks include the last day and match across charts', async () => {
  const a = await xLabels('Adoption chart')
  const f = await xLabels('Cohort flow')
  assert(a.at(-1) === 'D07' && f.at(-1) === 'D07', `last ticks ${a.at(-1)} / ${f.at(-1)}`)
  await page.getByRole('button', { name: '30D', exact: true }).first().click()
  return `${a.join(' ')} | ${f.join(' ')}`
})

await step('End-value tag never shares a row with a Y-axis label', async () => {
  const tag = await chart.locator('g rect[height="18"]').first().boundingBox()
  const ys = await chart.locator('text.recharts-cartesian-axis-tick-value').filter({ hasText: /%$/ }).all()
  assert(tag && ys.length >= 2, 'no tag or axis labels found')
  for (const t of ys) {
    const b = await t.boundingBox()
    if (b && tag) assert(!(b.y < tag.y + tag.height && b.y + b.height > tag.y), `label "${await t.textContent()}" overlaps the tag at y=${Math.round(tag.y)}`)
  }
  return `${ys.length} labels clear of the tag`
})

await step('Create branch is gone from the top bar and the command palette', async () => {
  assert((await page.getByRole('button', { name: 'Create branch' }).count()) === 0, 'Create branch button still shown')
  await page.keyboard.press('Control+K')
  const dlg = page.getByRole('dialog')
  await dlg.waitFor()
  assert(!/Create branch/.test(await dlg.innerText()), 'Create branch still in the palette')
  await page.keyboard.press('Escape')
  await dlg.waitFor({ state: 'detached' })
  return 'removed'
})

await step('Escape closes the saved-runs menu', async () => {
  await page.getByRole('button', { name: /^Saved runs for/ }).click()
  await page.getByText('Saved runs', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await page.getByText('Saved runs', { exact: true }).waitFor({ state: 'detached', timeout: 3000 })
})

await step('Driver graph has its own sensitivity reset', async () => {
  await page.getByRole('group', { name: /^Driver .* view$/ }).getByRole('button', { name: 'Graph' }).click()
  const before = await readout()
  const node = page.getByRole('img', { name: 'Causal driver graph' }).getByRole('button').first()
  await node.click()
  const slider = page.getByRole('slider').last()
  await slider.focus()
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight')
  await idle()
  const p50 = (t) => t.match(/P50 active\s+[\d.]+%/)?.[0]
  await page.getByRole('button', { name: 'Reset all sensitivities' }).click()
  // Sensitivity runs are debounced; wait until the readout settles back.
  const t0 = Date.now()
  while (p50(await readout()) !== p50(before) && Date.now() - t0 < 15_000) await page.waitForTimeout(250)
  assert(p50(await readout()) === p50(before), `P50 not restored after reset: ${p50(await readout())} vs ${p50(before)}`)
  assert((await page.getByRole('button', { name: 'Reset all sensitivities' }).count()) === 0, 'reset still shown')
  await page.getByRole('group', { name: /^Driver .* view$/ }).getByRole('button', { name: 'Impact', exact: true }).click()
})

await step('Changed inputs show a "run again" notice until re-run', async () => {
  await page.getByRole('radio', { name: 'Enterprise' }).or(page.getByRole('button', { name: 'Enterprise', exact: true })).first().click()
  await page.getByText(/You changed inputs/).waitFor({ timeout: 3000 })
  await run.click()
  await idle()
  await page.getByText(/You changed inputs/).waitFor({ state: 'detached', timeout: 5000 })
})

await step('Enter in Seeds runs with the typed value', async () => {
  await page.locator('summary').filter({ hasText: 'Advanced' }).click()
  const seeds = page.getByRole('spinbutton', { name: 'Seeds' })
  await seeds.fill('8')
  await seeds.press('Enter')
  await run.click()
  await idle()
  const summary = await page.locator('details summary').filter({ hasText: 'Advanced' }).innerText()
  assert(/8 seeds/.test(summary), `summary: ${summary}`)
  // Advanced stays open after switching tabs.
  await page.getByRole('tab', { name: 'Customers' }).click()
  await page.getByRole('tab', { name: 'Idea & Data' }).click()
  assert(await page.getByRole('spinbutton', { name: 'Seeds' }).isVisible(), 'Advanced closed after switching tabs')
  return summary.trim()
})

await step('Customers question goes to the Run Guide thread', async () => {
  await page.getByRole('tab', { name: 'Customers' }).click()
  const box = page.getByPlaceholder(/Ask Run Guide/).first()
  await box.fill('day 12')
  await box.press('Enter')
  await page.getByRole('tab', { name: 'Run Guide', selected: true }).waitFor({ timeout: 3000 })
  await page.getByText('day 12', { exact: true }).first().waitFor({ timeout: 3000 })
})

await step('Log outcome: empty converted is refused; estimates are not graded', async () => {
  await page.getByRole('tab', { name: 'Idea & Data' }).click()
  await page.getByRole('button', { name: /^(Start test|Log result)$/ }).first().click()
  const dlg = page.getByRole('dialog')
  await dlg.waitFor()
  if (await dlg.getByRole('button', { name: 'Start test', exact: true }).count()) {
    await dlg.getByRole('button', { name: 'Start test', exact: true }).click()
    await dlg.getByRole('button', { name: 'Log a result now' }).click()
  }
  // The last day is the result; earlier days are daily counts.
  await dlg.getByLabel('1. Which day of the test is this count for?').fill('14')
  await dlg.getByLabel('2. How many people have you offered it to so far?').fill('40')
  await dlg.getByRole('button', { name: 'Save result' }).click()
  await dlg.getByText(/Answer questions 1 to 3/).waitFor({ timeout: 3000 })
  await dlg.locator('#converted').fill('3')
  await dlg.getByRole('radio', { name: "It's a rough guess" }).click()
  await dlg.getByRole('button', { name: 'Save result' }).click()
  await dlg.getByText(/saved as an estimate/).waitFor({ timeout: 3000 })
  const row = await dlg.locator('li').filter({ hasText: '3/40' }).innerText()
  assert(!/\b(GO|FIX|STOP)\b/.test(row), `estimate row graded: ${row}`)
  // A second result draws the results-over-time strip, one column per test.
  await dlg.getByLabel('2. How many people have you offered it to so far?').fill('50')
  await dlg.locator('#converted').fill('6')
  await dlg.getByRole('radio', { name: "It's a rough guess" }).click()
  // The results-over-time strip sits under More.
  await dlg.getByTestId('more').evaluate((d) => (d.open = true))
  await dlg.getByRole('button', { name: 'Save result' }).click()
  await dlg.getByRole('figure', { name: 'Results over time' }).waitFor({ timeout: 3000 })
  const cols = await dlg.getByRole('figure', { name: 'Results over time' }).getByRole('img').count()
  assert(cols === 2, `strip has ${cols} columns`)
  await page.screenshot({ path: '.shots/e2e/results-over-time.png' })
  await dlg.getByRole('button', { name: /^Remove result/ }).last().click()
  await dlg.getByRole('button', { name: /^Confirm removing/ }).click()
  await dlg.locator('li').filter({ hasText: '6/50' }).waitFor({ state: 'detached', timeout: 3000 })
  // Remove needs a second click.
  await dlg.getByRole('button', { name: /^Remove result/ }).click()
  await dlg.getByRole('button', { name: /^Confirm removing/ }).click()
  await dlg.locator('li').filter({ hasText: '3/40' }).waitFor({ state: 'detached', timeout: 3000 })
  await dlg.getByRole('button', { name: 'Close', exact: true }).locator('visible=true').last().click()
})

await step('Export PDF prints the whole report across pages', async () => {
  await page.getByRole('button', { name: 'Export PDF' }).click()
  await page.getByText(/Decision report/).first().waitFor()
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ format: 'A4', printBackground: true })
  await page.emulateMedia({ media: 'screen' })
  const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length
  assert(pages >= 2, `PDF has ${pages} page`)
  return `${pages} pages`
})

await step('No console errors', async () => assert(errors.length === 0, errors.slice(0, 2).join(' | ')))

await browser.close()
const ok = results.filter(Boolean).length
console.log(`${ok}/${results.length} control checks passed`)
process.exit(ok === results.length ? 0 : 1)
