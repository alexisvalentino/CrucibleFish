// Live end-to-end run of two subscription ideas through Baseline, AI-Assisted and Customer Data, with real OpenAI calls.
// SprintDeck (agile team platform, global, $20/month): all three modes, AI audit, publish, a 14-day outcome and the report.
// PawPlan (pet wellness plan, Australia, A$29/month): all three modes, AI audit, the CSV template and a CSV upload, no outcome.
// The customer files are synthetic exports with extra columns (names, emails, phones, notes) to show what the privacy filter removes.
// AI answers vary run to run. Results go to e2e/results/live-run.json and screenshots to .shots/live/.
// Usage: npm run dev (with OPENAI_API_KEY), then npm run e2e:live. About 2 minutes and 14 OpenAI calls.
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const URL_ = 'http://localhost:4740'
const OUT = '.shots/live'
mkdirSync(OUT, { recursive: true })
const exe = ['chromium-1255', 'chromium-1234'].map((d) => join(process.env.LOCALAPPDATA ?? '', 'ms-playwright', d, 'chrome-win64', 'chrome.exe')).find(existsSync)

const log = []
const say = (...a) => {
  const s = a.join(' ')
  log.push(s)
  console.log(s)
}
const browser = await chromium.launch({ executablePath: exe, headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))
page.on('dialog', (d) => d.accept())

const main = () => page.locator('main').first()
const readout = async () => {
  const t = await main().innerText()
  const action = (await page.getByText(/^Next step: /).first().innerText()).replace('Next step: ', '')
  return {
    action,
    p50: t.match(/P50 active\s+([\d.]+%)/)?.[1],
    range: t.match(/P10–P90\s+([\d.]+% – [\d.]+%)/)?.[1],
    baseline: t.match(/Baseline\s+([\d.]+%)\s*\(AI ([+−-][\d.]+ pts)\)/)?.slice(1).join(', AI ') ?? null,
  }
}
const idle = () => page.getByRole('button', { name: 'Run', exact: true }).waitFor({ timeout: 180_000 })
const run = async () => {
  await page.getByRole('tab', { name: 'Idea & Data' }).click()
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.waitForTimeout(500)
  await idle()
  await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {})
  await page.waitForTimeout(600)
}
const mode = (name) => page.getByRole('radiogroup', { name: 'Run mode' }).getByRole('radio', { name }).click()
const commit = async (label, v) => {
  const f = page.getByLabel(label, { exact: true })
  await f.fill(String(v))
  await f.blur()
}
const radio = (group, name) => page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click()
const panelText = () => page.locator('#side-panel').innerText()

async function newIdea(idea) {
  await page.getByRole('tab', { name: 'Idea & Data' }).click()
  await page.getByRole('button', { name: 'New idea' }).first().click()
  await page.locator('#ideaName').waitFor()
  for (const [k, v] of Object.entries(idea)) await page.locator(`#${k}`).fill(v)
}

async function guide(q) {
  await page.getByRole('tab', { name: 'Run Guide' }).click()
  await page.getByRole('radiogroup', { name: 'Run Guide section' }).getByRole('radio', { name: /^Ask/ }).locator('visible=true').first().click()
  const box = page.getByRole('textbox', { name: 'Ask Run Guide' })
  await box.fill(q)
  const res = page.waitForResponse('**/api/guide', { timeout: 60_000 })
  await box.press('Enter')
  const r = await res
  const j = await r.json()
  return r.status() === 200 ? j.answer : `HTTP ${r.status()}: ${j.error}`
}

async function audit(tag) {
  await page.getByRole('tab', { name: 'Run Guide' }).click()
  await page.getByRole('radiogroup', { name: 'Run Guide section' }).getByRole('radio', { name: /^Audit/ }).locator('visible=true').first().click()
  const btn = page.getByRole('button', { name: /^(Get a second opinion|Ask again)$/ })
  const res = page.waitForResponse('**/api/audit', { timeout: 120_000 })
  await btn.click()
  const r = await res
  const j = await r.json()
  if (r.status() !== 200) return say(`  audit HTTP ${r.status()}: ${j.error}`)
  const card = page.getByRole('region', { name: 'AI audit' })
  await card.getByText('The bottom line').waitFor({ timeout: 10_000 })
  await card.screenshot({ path: `${OUT}/${tag}-audit.png` })
  say('  AUDIT summary:', j.summary)
  for (const b of j.blindSpots) say(`  AUDIT risk [${b.area}]:`, b.risk)
  for (const q of j.checkFirst) say('  AUDIT check:', q)
  for (const x of j.suggestions) say(`  AUDIT action [${x.kind}]:`, x.action, `(from: ${x.refs.map((r) => r.value).join(', ')})`)
  say('  AUDIT take:', j.take, `| dropped ${j.dropped}, unmatched ${JSON.stringify([...j.unmatched, ...j.suggestions.flatMap((s) => s.unmatched)])}`)
}

async function plan() {
  await page.getByRole('tab', { name: 'Run Guide' }).click()
  await page.getByRole('radiogroup', { name: 'Run Guide section' }).getByRole('radio', { name: /^Plan/ }).locator('visible=true').first().click()
  const t = await panelText()
  const step = t.match(/This week and next[^\n]*\n[\s\S]*?(?=\n\n|On day)/)?.[0]?.split('\n').slice(0, 3).join(' | ')
  const go = t.match(/Go\.\s*([^\n]+)/)?.[1]
  const stop = t.match(/Stop\.\s*([^\n]+)/)?.[1]
  return { step, go, stop }
}

async function upload(rows, name) {
  await page.getByRole('tab', { name: 'Idea & Data' }).click()
  const adv = page.locator('details', { has: page.locator('summary', { hasText: 'Advanced' }) })
  await adv.evaluate((d) => { d.open = true })
  const card = () => page.locator('section').filter({ has: page.getByText('Customer data', { exact: true }) }).last()
  // Remove any earlier file so the template link shows again.
  const remove = page.getByRole('button', { name: 'Remove customer data' })
  if (await remove.count()) await remove.click()
  // 1. Download the template, as a founder would.
  const dl = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download the CSV template' }).click()
  const d = await dl
  const tpl = `${OUT}/${d.suggestedFilename()}`
  await d.saveAs(tpl)
  const tplText = readFileSync(tpl, 'utf8')
  say(`  TEMPLATE downloaded: ${d.suggestedFilename()}, header "${tplText.split('\n')[0]}", ${tplText.trim().split('\n').length - 1} example rows`)
  // 2. Upload the template unedited: it should be refused.
  await page.locator('input[type=file]').setInputFiles(tpl)
  await page.waitForTimeout(400)
  say('  TEMPLATE uploaded as-is:', (await card().innerText()).match(/Expected[^\n]*|Only[^\n]*/)?.[0] ?? 'no error shown')
  // 3. The founder's own export, in the template's columns plus extra ones, as CSV.
  const header = Object.keys(rows[0])
  const csv = [header.join(','), ...rows.map((r) => header.map((k) => (Array.isArray(r[k]) ? `"${r[k].join(';')}"` : r[k])).join(','))].join('\n')
  writeFileSync(`${OUT}/${name}.csv`, csv)
  await page.locator('input[type=file]').setInputFiles(`${OUT}/${name}.csv`)
  await page.getByText(/PII stripped/).waitFor({ timeout: 5000 })
  say(`  CSV upload (${rows.length} rows):`, (await card().innerText()).replace(/\s+/g, ' ').replace(/status\*.*$/, '').slice(0, 260))
  await card().screenshot({ path: `${OUT}/${name}-upload.png` })
}

async function threeModes(tag, rows, fileName, afterAi) {
  const results = {}
  // Baseline
  await mode('Baseline')
  await run()
  results.baseline = await readout()
  say(`  BASELINE: ${JSON.stringify(results.baseline)}`)
  await page.screenshot({ path: `${OUT}/${tag}-1-baseline.png` })
  // AI-Assisted
  await mode('AI-Assisted')
  const aiRes = page.waitForResponse('**/api/ai-assist', { timeout: 180_000 })
  const t0 = Date.now()
  await run()
  const ar = await aiRes.catch(() => null)
  const aj = ar ? await ar.json() : {}
  results.ai = await readout()
  say(`  AI-ASSISTED (${((Date.now() - t0) / 1000).toFixed(0)} s, ${aj.calls ?? '?'} calls): ${JSON.stringify(results.ai)}`)
  for (const [seg, why] of Object.entries(aj.rationale ?? {})) say(`    review ${seg}: ${why}`)
  await page.screenshot({ path: `${OUT}/${tag}-2-ai.png` })
  const p = await plan()
  say(`  PLAN: ${p.step}`)
  say(`  PASS RULE: Go ${p.go} | Stop ${p.stop}`)
  say('  RUN GUIDE Q: What is the single biggest risk in this run?')
  say('  RUN GUIDE A:', (await guide('What is the single biggest risk in this run?')).replace(/\s+/g, ' '))
  await audit(tag)
  if (afterAi) await afterAi()
  // Customer Data
  await upload(rows, fileName)
  await run()
  results.customer = await readout()
  say(`  CUSTOMER DATA: ${JSON.stringify(results.customer)}`)
  await page.screenshot({ path: `${OUT}/${tag}-3-customer.png` })
  return results
}

await page.goto(URL_)
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.getByText(/^Next step: /).first().waitFor({ timeout: 60_000 })
await idle()

/* ============================================================ Idea 1: SprintDeck */
say('\n=== IDEA 1: SprintDeck (agile team management, global, $20/month subscription)')
await newIdea({
  ideaName: 'SprintDeck',
  targetUsers: 'Engineering managers and scrum masters at software teams of 5 to 50 people',
  coreOffer: 'An agile team management platform: sprint boards, backlog grooming, standup check-ins, burndown and velocity reports, and Slack and GitHub sync, on a per-team monthly subscription',
  currentWorkaround: 'Jira, Trello or Linear plus spreadsheets for velocity, and standups run over Slack threads',
})
await radio('Who pays', 'Small biz')
await page.getByLabel('How you charge').selectOption('subscription')
await page.getByLabel('Currency').selectOption('USD')
await commit('Price (USD)', 20)
await radio('How often the problem comes up', 'Daily')
await page.locator('details', { has: page.locator('summary', { hasText: 'More detail' }) }).evaluate((d) => { d.open = true })
await radio('How painful the problem is', 'Real')
await radio('Effort to switch from what they use now', 'Hard')
await radio("How you'll reach the first users", 'Communities')
await page.getByRole('checkbox', { name: 'Personal data' }).check()
say('  price summary:', (await page.getByTestId('price-summary').innerText()).replace(/\s+/g, ' '))
const agileRows = Array.from({ length: 120 }, (_, i) => ({
  name: `Team lead ${i}`,
  email: `lead${i}@example.com`,
  status: ['heard', 'heard', 'trying', 'using', 'using', 'paying', 'paying', 'stopped', 'left', 'unaware'][i % 10],
  region: ['US', 'EU', 'APAC'][i % 3],
  activeDaysLast30: (i * 11) % 31,
  featuresUsed: i % 4 === 0 ? ['board', 'standup', 'burndown'] : i % 4 === 1 ? ['board'] : ['board', 'standup'],
  plan: i % 5 ? 'starter' : 'team',
}))
const r1 = await threeModes('idea1', agileRows, 'sprintdeck-customers', async () => {
  // Publish the AI-Assisted run and log a 14-day outcome against it.
  await page.getByRole('tab', { name: 'Idea & Data' }).click()
  await page.getByRole('button', { name: 'Start test', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Start test', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click()
  await page.getByRole('button', { name: 'Log result', exact: true }).waitFor({ timeout: 10_000 })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const dlg = page.getByRole('dialog')
  const rule = (await dlg.innerText()).match(/Your marks:[^\n]*/)?.[0]
  say('  PUBLISHED. Dialog:', rule, '| price prefilled:', await dlg.locator('#price').inputValue())
  await dlg.getByText('Change details (who, offer, price)').click()
  await dlg.locator('#cohort').fill('Scrum masters from 3 agile Slack communities')
  await dlg.locator('#offer').fill('14-day free trial, then $20/month per team')
  await dlg.locator('#windowDays').fill('14')
  await dlg.locator('#exposed').fill('40')
  await dlg.locator('#converted').fill('5')
  await dlg.getByText('Price survey (optional)').click()
  await dlg.getByLabel('Price survey answers').fill(['8 15 25 40', '10 20 30 50', '5 12 20 35', '10 18 28 45', '12 20 35 60', '6 14 22 30'].join('\n'))
  const range = await dlg.getByText(/Acceptable range \$\d/).innerText().catch(() => 'no range shown')
  say('  PRICE SURVEY:', range)
  await dlg.getByRole('button', { name: 'Save result' }).click()
  // Logged straight after publishing, so the app asks to confirm the day-14 window first.
  await dlg.getByRole('button', { name: 'Save anyway' }).click()
  const note = await dlg.getByText(/^Saved\. /).innerText()
  say('  LOGGED 5 of 40 at day 14 ->', note.replace(/\s+/g, ' '))
  await dlg.screenshot({ path: `${OUT}/idea1-outcome.png` })
  await dlg.getByRole('button', { name: 'Close', exact: true }).locator('visible=true').last().click()
  await dlg.waitFor({ state: 'detached', timeout: 5000 })
  const t = await main().innerText()
  say('  SCORE STRIP:', (t.match(/[^\n]*\n?[^\n]*Brier[\s\S]{0,120}/)?.[0] ?? 'none').replace(/\s+/g, ' '))
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]'))
  const o = saved.at(-1)?.outcomes?.[0] ?? saved[0]?.outcomes?.[0]
  say(`  SAVED OUTCOME: predicted ${(o.predicted * 100).toFixed(1)}% vs observed ${((o.converted / o.exposed) * 100).toFixed(1)}% (${o.converted}/${o.exposed} at day ${o.windowDays}), grade ${o.grade}, brier ${o.brier?.toFixed?.(3)}`)
  // Report
  await page.getByRole('button', { name: 'Export PDF' }).click()
  await page.getByText(/Decision report · SprintDeck/).waitFor({ timeout: 10_000 })
  const body = await page.locator('article').innerText()
  const has = (re) => (re.test(body) ? 'yes' : 'NO')
  say(`  REPORT: AI audit ${has(/AI second opinion/)}, outcome ${has(/5\/40 · day 14/)}, price survey ${has(/price survey \$\d/)}, pass rule ${has(/Pass marks saved when the test started/)}, assumptions ${has(/Assumptions behind these numbers/)}, AI-assisted ${has(/AI-assisted/i)}`)
  await page.screenshot({ path: `${OUT}/idea1-report.png`, fullPage: true })
  await page.getByRole('button', { name: 'Workbench' }).click()
  await page.getByText(/^Next step: /).first().waitFor()
})

/* ============================================================ Idea 2: PawPlan */
say('\n=== IDEA 2: PawPlan (pet wellness subscription, Australia, A$29/month), no logging')
await newIdea({
  ideaName: 'PawPlan',
  targetUsers: 'Dog and cat owners in Sydney and Melbourne aged 25 to 45 who visit the vet at least twice a year',
  coreOffer: 'A monthly pet wellness plan: unlimited video vet calls, yearly vaccinations and a check-up at partner clinics, and 10% off food and flea treatments',
  currentWorkaround: 'Paying per vet visit, pet insurance that excludes routine care, and Googling symptoms',
  region: 'Australia',
})
await radio('Who pays', 'Consumer')
await page.getByLabel('How you charge').selectOption('subscription')
await page.getByLabel('Currency').selectOption('AUD')
await commit('Price (AUD)', 29)
await radio('How often the problem comes up', 'Monthly')
await page.locator('details', { has: page.locator('summary', { hasText: 'More detail' }) }).evaluate((d) => { d.open = true })
await radio('How painful the problem is', 'Real')
await radio('Effort to switch from what they use now', 'Easy')
await radio("How you'll reach the first users", 'Paid ads')
await page.getByRole('checkbox', { name: 'Health' }).check()
// The regulated list starts closed; open it as a founder would.
await page.locator('summary', { hasText: 'Sells or advertises alcohol' }).click()
await page.getByRole('checkbox', { name: 'Medicine or supplements' }).check()
say('  price summary:', (await page.getByTestId('price-summary').innerText()).replace(/\s+/g, ' '))
const petRows = Array.from({ length: 80 }, (_, i) => ({
  customer_id: `C-${1000 + i}`,
  phone: `+61 4${String(10000000 + i * 37).slice(0, 8)}`,
  status: ['heard', 'trying', 'trying', 'using', 'paying', 'paying', 'stopped', 'left'][i % 8],
  ageBand: ['25-34', '35-44'][i % 2],
  region: ['NSW', 'VIC'][i % 2],
  activeDaysLast30: (i * 5) % 31,
  featuresUsed: i % 3 ? ['video_call'] : ['video_call', 'vaccination', 'discount'],
  petType: i % 2 ? 'dog' : 'cat',
  notes: 'Asked about flea treatment',
}))
const r2 = await threeModes('idea2', petRows, 'pawplan-customers')

const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]'))
say(`\nSaved runs: ${saved.map((s) => `${s.brief.ideaName} (${s.outcomes?.length ?? 0} outcomes)`).join(', ')}`)
const real = errors.filter((e) => !/favicon|DevTools/.test(e))
say(`Console errors: ${real.length}${real.length ? ' -> ' + real.slice(0, 4).join(' | ') : ''}`)
mkdirSync('e2e/results', { recursive: true })
writeFileSync('e2e/results/live-run.json', JSON.stringify({ ranAt: new Date().toISOString(), r1, r2, consoleErrors: real.length, log }, null, 2) + '\n')
await browser.close()
