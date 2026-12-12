// Browser test of the day-14 loop with made-up results: publish a prediction, log day-14 tests,
// check the grade, "too close to call", the correction, a test at an earlier price, an estimate,
// removing a result, the backup warning, a reload, restoring the backup into an empty browser, and
// the warning for a result logged before 14 days have passed. Every cohort is labelled [TEST DATA].
// The browser clock is set by the test, so "14 days later" takes seconds.
// The idea is PawsMatch (pawsbook.pet), a free pet app with a paid plan, in Metro Manila, priced in PHP.
// Runs in a blank browser profile, so saved runs in your own browser are never touched.
// Usage: node e2e/day14.mjs              (dev server must be running on :4740)
//        DAY14_AI=1 node e2e/day14.mjs   also checks a correction in AI-Assisted mode (4 OpenAI calls)
const NAME = { PROTOTYPE: 'Build small', 'WAIT BEFORE PIVOT': 'Keep going', HOLD: 'Fix first', TRIM: 'Narrow it', 'TEST FIRST': 'Unclear' }
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const URL_ = process.env.E2E_URL ?? 'http://localhost:4740'
const AI = process.env.DAY14_AI === '1'
const OUT = '.shots/day14'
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

const IDEA = {
  ideaName: 'PawsMatch',
  targetUsers: 'Dog and cat owners in Metro Manila who keep vaccine and vet records in photos, Messenger and paper cards',
  coreOffer: "A free pet profile with a digital health card for vaccines, medicines and vet visits, plus local pet events; a paid plan adds reminders and shared records with the vet",
  currentWorkaround: 'Photos in the phone gallery, Messenger threads with the vet and the paper vaccination card',
  region: 'Metro Manila, Philippines',
}
// Made-up economics: a booth at a pet event costs about ₱150 per owner reached; payers stay 6 months.
const COST_PER_PERSON = 150
const PRICE_1 = 149
const PRICE_2 = 199
const TAG = '[TEST DATA]'
// The same shrinkage the app uses (src/engine/calibration.ts), recomputed here to check its number.
const PRIOR = 4
const pooled = (tests) => {
  const obs = tests.reduce((a, t) => a + t.converted, 0)
  const exp = tests.reduce((a, t) => a + t.exposed * t.predicted, 0)
  return Math.min(4, Math.max(0.25, (obs + PRIOR) / (exp + PRIOR)))
}

const results = []
const consoleErrors = []
const facts = {}
async function step(name, fn) {
  const t0 = Date.now()
  try {
    const note = await fn()
    results.push({ name, ok: true, ms: Date.now() - t0, note: note ?? '' })
    console.log(`PASS  ${name}${note ? `  (${note})` : ''}`)
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t0, note: String(e?.message ?? e).split('\n')[0] })
    console.log(`FAIL  ${name}  ${String(e?.message ?? e).split('\n').slice(0, 3).join(' | ')}`)
    await page.screenshot({ path: `${OUT}/fail-${results.length}.png` }).catch(() => {})
    // Close a dialog left open by the failure, so later steps start from the workbench.
    for (let i = 0; i < 2 && (await page.getByRole('dialog').count()); i++) await page.keyboard.press('Escape')
  }
}
const assert = (cond, msg) => {
  if (!cond) throw new Error(msg)
}

const browser = await chromium.launch({ executablePath: chromePath(), headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })
const page = await ctx.newPage()
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
page.on('pageerror', (e) => consoleErrors.push(String(e)))
// Without DAY14_AI, no AI key is reported, so every run is the free local baseline.
if (!AI) await page.route('**/api/status', (r) => r.fulfill({ json: { ai: false, firecrawl: false, tokenRequired: false, aiCallCap: 100, guideCap: 20 } }))
// The test owns the browser clock. The clock keeps ticking, so each result gets its own logged time.
const DAY = 86_400_000
const START = Date.parse('2026-12-01T02:00:00Z')
let clockAt = START
const setClock = async (ms) => {
  clockAt = ms
  await page.clock.setSystemTime(clockAt)
}
/** Move the clock to `days` whole days (plus one minute) after a saved run was published. */
const daysAfter = (run, days) => setClock(Date.parse(run.createdAt) + days * DAY + 60_000)
await setClock(START)

const runs = () => page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]'))
const readout = () => page.locator('main').first().innerText()
const tab = (name) => page.getByRole('tab', { name }).click()
const radio = (group, name) => page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true }).click()
const idle = () => page.getByRole('button', { name: 'Run', exact: true }).waitFor({ timeout: 60_000 })
const runSim = async () => {
  await tab('Idea & Data')
  await page.getByRole('button', { name: 'Run', exact: true }).click()
  await page.waitForTimeout(400)
  await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {})
  await idle()
  await page.waitForTimeout(400)
}
const closeDialog = async () => {
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('button', { name: 'Close', exact: true }).locator('visible=true').last().click()
  await dlg.waitFor({ state: 'detached', timeout: 5000 })
}
/** Start test: the run, its prediction and its pass marks are saved, then the dialog is closed. */
const publish = async () => {
  await page.getByRole('button', { name: 'Start test', exact: true }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('button', { name: 'Start test', exact: true }).click()
  await dlg.getByRole('button', { name: 'Done', exact: true }).click()
  await dlg.waitFor({ state: 'detached', timeout: 5000 })
  await page.getByRole('button', { name: 'Log result', exact: true }).waitFor({ timeout: 5000 })
}
const setPrice = async (v) => {
  const f = page.getByLabel('Paid plan / month (PHP)', { exact: true })
  await f.fill(String(v))
  await f.blur()
}
/** Open Log outcome, fill one day-14 result and save it. Returns the dialog's "Saved." note. */
const logResult = async ({ cohort, exposed, converted, windowDays = 14, estimated = false, keepOpen = false, saveAnyway = false }) => {
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const dlg = page.getByRole('dialog')
  // Who and what are filled in from the idea; the test labels its cohorts so they can be found.
  await dlg.getByText('Change details (who, offer, price)').click()
  await dlg.locator('#cohort').fill(`${TAG} ${cohort}`)
  await dlg.locator('#offer').fill('Free health card at the booth, paid plan offered on day 7')
  await dlg.locator('#windowDays').fill(String(windowDays))
  await dlg.locator('#exposed').fill(String(exposed))
  await dlg.locator('#converted').fill(String(converted))
  if (estimated) await radio('How do you know?', "It's a rough guess")
  await dlg.getByRole('button', { name: /^Save (result|count)$/ }).click()
  if (saveAnyway) await dlg.getByRole('button', { name: 'Save anyway' }).click()
  const note = await dlg.getByText(/^Saved\./).innerText({ timeout: 5000 })
  if (!keepOpen) await closeDialog()
  return note
}
/** Open a saved PawsMatch run from the idea menu; `nth` 0 is the newest. */
const openSaved = async (nth = 0) => {
  await page.getByRole('button', { name: /^Saved runs for / }).click()
  await page.locator('li button', { hasText: 'PAWSMATCH' }).nth(nth).click()
  await page.getByRole('button', { name: 'Log result', exact: true }).waitFor({ timeout: 10_000 })
}
const factorInDialog = async (tests) => {
  const line = await page.getByRole('dialog').getByText(new RegExp(`${tests} real tests? of PawsMatch: real results came out at about`)).innerText({ timeout: 5000 })
  return { shown: Number(line.match(/about ([\d.]+)×/)?.[1]), line }
}

await page.goto(URL_)
await page.evaluate(() => localStorage.clear())
await page.reload()
await page.getByText(/^Next step: /).first().waitFor({ timeout: 60_000 })
await idle()

await step('Enter PawsMatch: consumer, monthly need, freemium at ₱149/month', async () => {
  await tab('Idea & Data')
  await page.getByRole('button', { name: 'New idea' }).first().click()
  await page.locator('#ideaName').waitFor()
  for (const [k, v] of Object.entries(IDEA)) await page.locator(`#${k}`).fill(v)
  await radio('Who pays', 'Consumer')
  await radio('How often the problem comes up', 'Monthly')
  await page.getByLabel('Currency').selectOption('PHP')
  await page.getByLabel('How you charge').selectOption('freemium')
  await setPrice(PRICE_1)
  assert((await page.getByLabel('Paid plan / month (PHP)', { exact: true }).inputValue()) === String(PRICE_1), 'price did not stick')
})

await step('Break-even pass mark from ₱150 per owner reached', async () => {
  await page.locator('details[aria-label="Decide what counts as a pass"]').evaluateAll((ds) => ds.forEach((d) => { d.open = true }))
  // Your own costs sit under "Change the marks or add your costs", below the plain rule.
  await page.getByText('Change the marks or add your costs').locator('visible=true').first().click()
  const cost = page.getByLabel('Cost to reach one person (PHP)')
  await cost.fill(String(COST_PER_PERSON))
  await cost.blur()
  await page.getByText(/These marks come from what covers your cost to reach people/).first().waitFor({ timeout: 5000 })
  // 149 × 6 months = 894 per payer; 150 / 894 = 16.8% of 40 → go at 7, stop below 4.
  const text = await page.getByText(/of people reached must pay to cover the cost/).innerText()
  const go = Number(text.match(/cost: (\d+) of 40/)?.[1])
  assert(go === 7, `expected go at 7 of 40, got ${go}: ${text}`)
  facts.breakEven1 = text.replace(/\s+/g, ' ')
  return facts.breakEven1
})

await step('Run and publish: the prediction and pass rule are frozen', async () => {
  await runSim()
  await publish()
  const [r] = await runs()
  assert(r?.brief.ideaName === 'PawsMatch', 'run not saved')
  assert(r.passRule?.goAt === 7 && r.passRule?.stopBelow === 4, `pass rule not break-even: ${JSON.stringify(r.passRule)}`)
  facts.experimentId = r.brief.experimentId
  facts.pred1 = r.result.series[14].reached.p50
  facts.band1 = [r.result.series[14].reached.p10, r.result.series[14].reached.p90]
  return `${r.brief.experimentId}, day-14 prediction ${(facts.pred1 * 100).toFixed(1)}% (${(facts.band1[0] * 100).toFixed(1)}–${(facts.band1[1] * 100).toFixed(1)}%), go at 7, stop below 4`
})

await step('Form refuses bad numbers', async () => {
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const dlg = page.getByRole('dialog')
  // The details start filled in from the idea and the people from the plan.
  await dlg.getByText('Change details (who, offer, price)').click()
  assert((await dlg.locator('#cohort').inputValue()) === IDEA.targetUsers, 'cohort not filled in from the idea')
  assert((await dlg.locator('#exposed').inputValue()) === '40', 'people not filled in from the plan')
  // Started today, so the form opens on day 1 of the test.
  assert((await dlg.locator('#windowDays').inputValue()) === '1', 'day not taken from the start date')
  await dlg.locator('#cohort').fill(`${TAG} bad input`)
  await dlg.locator('#offer').fill('x')
  const tries = [
    [{ windowDays: '31', exposed: '40', converted: '5' }, /Question 1: the day must be from 1 to 30/],
    [{ windowDays: '14', exposed: '40', converted: '41' }, /Question 3: the count must be a whole number from 0 to 40/],
    [{ windowDays: '14', exposed: '40', converted: '' }, /Answer questions 1 to 3/],
  ]
  for (const [v, msg] of tries) {
    for (const [k, x] of Object.entries(v)) await dlg.locator(`#${k}`).fill(x)
    await dlg.getByRole('button', { name: 'Save result' }).click()
    await dlg.getByText(msg).waitFor({ timeout: 3000 })
  }
  await closeDialog()
  const [r] = await runs()
  assert(!(r.outcomes?.length), `a bad result was saved: ${JSON.stringify(r.outcomes)}`)
  return '3 bad inputs refused, nothing saved'
})

await step('Day 3: a day-14 result is held back until confirmed, and marked if saved anyway', async () => {
  await daysAfter((await runs())[0], 3)
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByText('Change details (who, offer, price)').click()
  await dlg.locator('#cohort').fill(`${TAG} Too early`)
  await dlg.locator('#offer').fill('Free health card at the booth')
  await dlg.locator('#windowDays').fill('14')
  await dlg.locator('#exposed').fill('40')
  await dlg.locator('#converted').fill('9')
  await dlg.getByRole('button', { name: 'Save result' }).click()
  const warn = await dlg.getByRole('alert').innerText({ timeout: 3000 })
  assert(/^You started this test 3 days ago, so a day-14 count/.test(warn), `warning: ${warn}`)
  assert(!(await runs())[0].outcomes?.length, 'first click saved the result')
  // Editing a number cancels the pending confirmation.
  await dlg.locator('#converted').fill('8')
  await dlg.getByRole('button', { name: 'Save result' }).waitFor({ timeout: 3000 })
  assert(!(await dlg.getByRole('alert').count()), 'warning stayed after an edit')
  // An estimate isn't scored, so it saves without the warning.
  await radio('How do you know?', "It's a rough guess")
  await dlg.getByRole('button', { name: 'Save result' }).click()
  await dlg.getByText(/^Saved\. 8 of 40 saved as an estimate/).waitFor({ timeout: 3000 })
  // A measured result saved anyway is graded and keeps the day it was logged on.
  await dlg.locator('#exposed').fill('40')
  await dlg.locator('#converted').fill('9')
  await dlg.getByRole('button', { name: 'Save result' }).click()
  await dlg.getByRole('button', { name: 'Save anyway' }).click()
  const note = await dlg.getByText(/^Saved\. 9 of 40\. /).innerText({ timeout: 3000 })
  const os = (await runs())[0].outcomes
  const early = os.find((o) => o.quality === 'measured')
  const est = os.find((o) => o.quality === 'estimated')
  assert(early?.daysSincePublish === 3 && early.grade, `early result: ${JSON.stringify(early)}`)
  assert(est && est.daysSincePublish === undefined, `estimate marked early: ${JSON.stringify(est)}`)
  await dlg.getByText('logged on day 3', { exact: true }).waitFor({ timeout: 3000 })
  // People who only said they would: saved as an estimate, Measured can't be picked, never scored.
  await radio('How do you know?', 'They said they would')
  await dlg.getByTestId('stated-note').waitFor({ timeout: 3000 })
  await dlg.locator('#exposed').fill('40')
  await dlg.locator('#converted').fill('20')
  await dlg.getByRole('button', { name: 'Save result' }).click()
  const statedNote = await dlg.getByText(/^Saved\. 20 of 40 saved as an estimate/).innerText({ timeout: 3000 })
  assert(/said they would, not people who did/.test(statedNote), statedNote)
  const stated = (await runs())[0].outcomes.find((o) => o.stated)
  // Every result stores a grade; estimates never show it and never enter the ledger.
  assert(stated?.quality === 'estimated', `stated count saved as measured: ${JSON.stringify(stated)}`)
  await dlg.getByText('said they would, not scored', { exact: true }).waitFor({ timeout: 3000 })
  // The next result starts as a real count again.
  assert((await dlg.getByRole('radiogroup', { name: 'How do you know?' }).getByRole('radio', { name: 'I counted what they did' }).getAttribute('aria-checked')) === 'true', 'count type not reset')
  // Remove all three so the later steps start from a clean run.
  for (let i = 0; i < 3; i++) {
    await dlg.getByRole('button', { name: /^Remove result logged / }).first().click()
    await dlg.getByRole('button', { name: /^Confirm removing result logged / }).click()
    await page.waitForTimeout(200)
  }
  await closeDialog()
  assert(!(await runs())[0].outcomes?.length, 'results not removed')
  return `${warn.split(',')[0]}; ${note.split(' From this count')[0]}, saved as logged on day 3; estimate saved without a warning; 'said they would' count kept, not scored`
})

await step('Day 7: check-ins on the frozen day are read, not graded, and a low one never stops the test', async () => {
  const [pub] = await runs()
  assert(JSON.stringify(pub.passRule.checkIns) === '[7]', `check-in days not frozen at publish: ${JSON.stringify(pub.passRule)}`)
  await daysAfter(pub, 7)
  // Far above the go mark on day 7: the test can stop early.
  const high = await logResult({ cohort: 'Day-7 look', exposed: 40, converted: 20, windowDays: 7, keepOpen: true })
  assert(/^Saved\. Day-7 check-in: over 99 in 100 .*treat it as Go\. People can still start or stop before day 14/.test(high), high)
  const dlg = page.getByRole('dialog')
  await dlg.getByText('check-in: can stop, Go', { exact: true }).waitFor({ timeout: 3000 })
  // At the go mark: not clear, keep going. Nothing about a day-7 count is a grade or a decision.
  await dlg.locator('#windowDays').fill('7')
  await dlg.locator('#exposed').fill('40')
  await dlg.locator('#converted').fill('7')
  await dlg.getByRole('button', { name: 'Save count' }).click()
  const mid = await dlg.getByText(/^Saved\. Day-7 check-in: not clear yet/).innerText({ timeout: 3000 })
  await dlg.getByText('check-in: keep going', { exact: true }).waitFor({ timeout: 3000 })
  const os = (await runs())[0].outcomes
  const offeredDecision = await dlg.getByRole('combobox', { name: 'Your decision' }).count()
  const countedAsTest = await dlg.getByText(/No real tests of PawsMatch yet/).count()
  // Remove both before asserting, so a failure here can't leave check-ins behind for later steps.
  for (let i = 0; i < os.length; i++) {
    await dlg.getByRole('button', { name: /^Remove result logged / }).first().click()
    await dlg.getByRole('button', { name: /^Confirm removing result logged / }).click()
    await page.waitForTimeout(200)
  }
  await closeDialog()
  assert(os.length === 2 && os.every((o) => o.checkIn && o.quality === 'measured' && o.daysSincePublish === undefined), `check-ins saved wrong: ${JSON.stringify(os)}`)
  assert(!offeredDecision, 'a check-in was offered a decision')
  assert(countedAsTest === 1, 'a check-in was counted as a measured test')
  assert(!(await runs())[0].outcomes?.length, 'check-ins not removed')
  return `${high.split('. ')[1]}; ${mid.replace(/^Saved\. /, '').split(' (')[0]}`
})
await step('Daily counts: the day comes from the start date, each day is drawn on the chart, none is graded', async () => {
  const [pub] = await runs()
  await daysAfter(pub, 4)
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const dlg = page.getByRole('dialog')
  // Day 4 of the test: the form opens on day 4, as a daily count.
  assert((await dlg.locator('#windowDays').inputValue()) === '4', 'day not taken from the start date')
  await dlg.getByText(/today is day 4\./).waitFor({ timeout: 3000 })
  assert(/A daily count/.test(await dlg.getByTestId('count-kind').innerText()), 'day 4 not shown as a daily count')
  const save = async (day, k) => {
    await dlg.locator('#windowDays').fill(String(day))
    await dlg.locator('#converted').fill(String(k))
    await dlg.getByRole('button', { name: 'Save count' }).click()
    return dlg.getByText(/^Saved\. Day \d+: /).innerText({ timeout: 3000 })
  }
  const d2 = await save(2, 1)
  assert(/^Saved\. Day 2: 1 of 40\. The model expected about \d+ by day 2\. This is a daily count, not a result/.test(d2), d2)
  await save(3, 2)
  await save(4, 4)
  // A second count for day 4 replaces the first.
  await save(4, 3)
  const os = (await runs())[0].outcomes
  assert(os.length === 3 && os.every((o) => o.progress && !o.checkIn && o.quality === 'measured'), `daily counts saved wrong: ${JSON.stringify(os.map((o) => [o.windowDays, o.converted, o.progress]))}`)
  assert(os.find((o) => o.windowDays === 4).converted === 3, 'second day-4 count did not replace the first')
  const chart = dlg.getByRole('figure', { name: 'How the test is going' })
  await chart.waitFor({ timeout: 3000 })
  assert((await chart.locator('circle').count()) === 3, 'chart does not show one dot per day')
  assert(/Day 4: 3 of 40; the model expected about \d+ by then/.test(await chart.innerText()), 'chart caption wrong')
  assert((await dlg.getByTestId('daily').count()) === 3, 'daily counts not labelled in the list')
  assert(!(await dlg.getByRole('combobox', { name: 'Your decision' }).count()), 'a daily count was offered a decision')
  // Under More, the prediction scores still count no real tests.
  assert((await dlg.getByText(/No real tests of PawsMatch yet/).count()) === 1, 'a daily count was counted as a real test')
  const shot = await dlg.boundingBox()
  await page.screenshot({ path: `.shots/day14/daily-counts.png`, clip: shot })
  // The report lists them as one line, not as results.
  await closeDialog()
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Log result', exact: true }).click()
    await dlg.getByRole('button', { name: /^Remove result logged / }).first().click()
    await dlg.getByRole('button', { name: /^Confirm removing result logged / }).click()
    await page.waitForTimeout(200)
    await closeDialog()
  }
  assert(!(await runs())[0].outcomes?.length, 'daily counts not removed')
  return `day 4 from the start date; days 2, 3, 4 saved, day 4 replaced (3 of 40); 3 dots; not graded`
})
await step('Day-14 test 1 on day 14: 12 of 40 still using it → GO, clear, no warning', async () => {
  await daysAfter((await runs())[0], 14)
  const note = await logResult({ cohort: 'Pet expo booth, Pasay', exposed: 40, converted: 12, keepOpen: true })
  assert(/^Saved\. 12 of 40\. That reaches your go mark/.test(note), note)
  assert((await page.getByRole('dialog').getByTestId('result-card').innerText()).startsWith('Go'), 'result card does not lead with Go')
  assert(!/Too close to call/.test(note), `12 vs go at 7 should be clear: ${note}`)
  // A clear GO should read as very likely, and the result row shows the same chance.
  const chance = note.match(/go mark is (?:about (\d+)|over 99) in 100/)
  assert(chance && (chance[1] === undefined || Number(chance[1]) >= 90), `expected a high chance of clearing the go mark: ${note}`)
  await page.getByRole('dialog').getByTestId('go-chance').first().waitFor({ timeout: 3000 })
  await closeDialog()
  const [r] = await runs()
  const o = r.outcomes[0]
  assert(Math.abs(o.predicted - facts.pred1) < 1e-12, `scored against ${o.predicted}, published ${facts.pred1}`)
  assert(o.windowDays === 14 && o.quality === 'measured', 'window or quality wrong')
  assert(o.daysSincePublish === undefined, `on-time result marked early: ${o.daysSincePublish}`)
  return `${note} Brier ${o.brier.toFixed(3)}`
})

await step('Backup warning appears for the new result', async () => {
  await page.getByRole('button', { name: /^Back up 1 result not yet backed up$/ }).waitFor({ timeout: 5000 })
})

await step('Correction after one test matches the formula', async () => {
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const dlg = page.getByRole('dialog')
  const line = await dlg.getByText(/1 real test of PawsMatch: real results came out at about/).innerText({ timeout: 5000 })
  const shown = Number(line.match(/about ([\d.]+)×/)?.[1])
  const want = pooled([{ converted: 12, exposed: 40, predicted: facts.pred1 }])
  assert(Math.abs(shown - want) < 0.006, `dialog ${shown}, formula ${want.toFixed(3)}`)
  facts.factor1 = want
  await dlg.getByRole('button', { name: 'Re-run with this correction' }).click()
  await dlg.waitFor({ state: 'detached', timeout: 5000 })
  await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {})
  await idle()
  const t = await readout()
  const m = t.match(/Corrected\s+× ([\d.]+)(?: \(run moved × ([\d.]+)\))?/)
  assert(m && Math.abs(Number(m[1]) - want) < 0.006, `readout has no matching "Corrected" value: ${t.match(/Corrected[^\n]*/)?.[0]}`)
  const p50 = t.match(/P50 active\s+([\d.]+%)/)?.[1]
  return `× ${want.toFixed(2)} from (12 + 4) ÷ (40 × ${(facts.pred1 * 100).toFixed(1)}% + 4); corrected run P50 ${p50}${m[2] ? `, run moved × ${m[2]}` : ''}`
})

await step('Change the price to ₱199, run and publish under the same experiment', async () => {
  await tab('Idea & Data')
  await setPrice(PRICE_2)
  await runSim()
  await publish()
  const rs = await runs()
  const latest = rs.find((r) => r.brief.market?.pricing?.amount === PRICE_2)
  assert(latest, `no run at ₱${PRICE_2}; prices: ${rs.map((r) => r.brief.market?.pricing?.amount).join(', ')}`)
  assert(latest.brief.experimentId === facts.experimentId, `experiment changed: ${latest.brief.experimentId}`)
  facts.run2 = latest.id
  facts.pred2 = latest.result.series[14].reached.p50
  facts.corr2 = latest.result.config.correction
  facts.rule2 = latest.passRule
  facts.run1 = rs.find((r) => r.brief.market?.pricing?.amount === PRICE_1)?.id
  return `${rs.length} saved runs; ₱${PRICE_2} run predicts ${(facts.pred2 * 100).toFixed(1)}% at day 14, ${facts.corr2 ? `carries correction × ${facts.corr2.factor}` : 'uncorrected'}, pass rule go ${latest.passRule.goAt} / stop ${latest.passRule.stopBelow}`
})

await step('Day-14 test 2 at ₱199, logged 14 days after its publish, one short of the go mark → too close to call', async () => {
  await daysAfter((await runs()).find((r) => r.id === facts.run2), 14)
  const k = facts.rule2.goAt - 1
  const note = await logResult({ cohort: 'Vet clinic flyers, Quezon City', exposed: 40, converted: k, keepOpen: true })
  assert(/Too close to call/.test(note), `expected too close to call: ${note}`)
  facts.k2 = k
  const dlg = page.getByRole('dialog')
  await dlg.getByText('too close to call', { exact: true }).waitFor({ timeout: 3000 })
  await closeDialog()
  return note
})

await step('Both tests count: the ₱149 test is kept after the price change', async () => {
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const dlg = page.getByRole('dialog')
  const line = await dlg.getByText(/2 real tests of PawsMatch: real results came out at about/).innerText({ timeout: 5000 })
  assert(/1 of them was run at other inputs, such as an earlier price/.test(line), `earlier-price test not mentioned: ${line}`)
  const shown = Number(line.match(/about ([\d.]+)×/)?.[1])
  // A test logged against a corrected run is compared with the uncorrected prediction.
  const undo = facts.corr2 ? (facts.corr2.reached ?? facts.corr2.factor) : 1
  const want = pooled([
    { converted: 12, exposed: 40, predicted: facts.pred1 },
    { converted: facts.k2, exposed: 40, predicted: facts.pred2 / undo },
  ])
  assert(Math.abs(shown - want) < 0.006, `dialog ${shown}, formula ${want.toFixed(3)}`)
  facts.factor2 = want
  await closeDialog()
  return `× ${want.toFixed(2)} pooled over both tests${facts.corr2 ? ` (test 2 un-corrected by ÷ ${undo})` : ''}`
})

await step('Compare runs: the corrected ₱199 run against the ₱149 original, numbers match the saved runs', async () => {
  const rs = await runs()
  const a = rs.find((r) => r.id === facts.run1)
  const b = rs.find((r) => r.id === facts.run2)
  assert(a && b, 'runs missing')
  // Opened from the command palette this time.
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Command' }).fill('compare')
  await page.keyboard.press('Enter')
  const dlg = page.getByRole('dialog')
  await dlg.getByText('What changed in the inputs').waitFor({ timeout: 5000 })
  // It opens on the run in view and the run it came from.
  assert((await dlg.getByLabel('Run A').inputValue()) === (b.parentId ?? a.id), `Run A is ${await dlg.getByLabel('Run A').inputValue()}`)
  assert((await dlg.getByLabel('Run B').inputValue()) === b.id, 'Run B is not the run in view')
  const text = await dlg.innerText()
  assert(/Price\s+free tier, paid plan ₱149\/month\s+free tier, paid plan ₱199\/month/.test(text), `price change not listed: ${text.match(/Price[^\n]*\n?[^\n]*/)?.[0]}`)
  if (b.result.config.correction) assert(/Correction\s+none\s+× [\d.]+ from 1 test/.test(text), 'correction not listed as a change')
  assert(!/Idea\s+PawsMatch/.test(text), 'unchanged name listed as a change')
  const p = (v) => `${(v * 100).toFixed(1)}%`
  const row = new RegExp(`Day-30 active \\(P50\\)\\s+${p(a.result.final.p50).replace('.', '\\.')}\\s+${p(b.result.final.p50).replace('.', '\\.')}`)
  assert(row.test(text), `P50 row does not match saved runs (${p(a.result.final.p50)} → ${p(b.result.final.p50)})`)
  for (const g of a.result.cohorts) assert(text.includes(g.segment), `group ${g.segment} missing`)
  const changed = a.result.verdict.action !== b.result.verdict.action
  assert(changed ? text.includes(`→ ${NAME[b.result.verdict.action]}`) : text.includes(`${NAME[a.result.verdict.action]} in both`), 'action line wrong')
  assert(new RegExp(`Real results logged: ${a.outcomes.length} on Run A, ${b.outcomes.length} on Run B`).test(text), 'outcome counts wrong')
  await page.screenshot({ path: `${OUT}/compare.png` })
  // Picking the same run twice asks for two different runs.
  await dlg.getByLabel('Run B').selectOption(a.id)
  await dlg.getByText('Pick two different runs.').waitFor({ timeout: 3000 })
  await page.keyboard.press('Escape')
  await dlg.waitFor({ state: 'detached', timeout: 3000 })
  return `P50 ${p(a.result.final.p50)} → ${p(b.result.final.p50)}, action ${changed ? `${a.result.verdict.action} → ${b.result.verdict.action}` : 'unchanged'}`
})

await step('An estimate is kept but not scored, and can be removed', async () => {
  const before = (await runs()).find((r) => r.id === facts.run2).outcomes.length
  const note = await logResult({ cohort: 'Guess from Facebook group replies', exposed: 40, converted: 20, estimated: true, keepOpen: true })
  assert(/saved as an estimate, so it isn't graded or scored/.test(note), note)
  const dlg = page.getByRole('dialog')
  await dlg.getByText(/1 estimated, not scored/).waitFor({ timeout: 3000 })
  await dlg.getByText(/2 real tests of PawsMatch/).waitFor({ timeout: 3000 })
  // Two clicks remove it: the first arms the button.
  const rm = dlg.getByRole('button', { name: /^Remove result logged / }).last()
  await rm.click()
  await dlg.getByRole('button', { name: /^Confirm removing result logged / }).click()
  await dlg.getByText(/1 estimated, not scored/).waitFor({ state: 'detached', timeout: 3000 })
  await closeDialog()
  const after = (await runs()).find((r) => r.id === facts.run2).outcomes.length
  assert(after === before, `expected ${before} results after removing, found ${after}`)
  return 'not scored, then removed with two clicks'
})

await step('Back up clears the warning, and results survive a reload', async () => {
  const btn = page.getByRole('button', { name: /^Back up 2 results not yet backed up$/ })
  await btn.waitFor({ timeout: 5000 })
  const dl = page.waitForEvent('download')
  await btn.click()
  const file = await dl
  const path = `${OUT}/${file.suggestedFilename()}`
  await file.saveAs(path)
  await btn.waitFor({ state: 'detached', timeout: 5000 })
  await page.reload()
  await page.getByText(/^Next step: /).first().waitFor({ timeout: 30_000 })
  const all = (await runs()).flatMap((r) => r.outcomes ?? [])
  assert(all.length === 2 && all.every((o) => o.cohort.startsWith(TAG)), `after reload: ${all.length} results`)
  assert(!(await page.getByRole('button', { name: /not yet backed up$/ }).count()), 'warning came back after reload')
  facts.backupPath = path
  facts.runsBeforeRestore = await runs()
  return `backup saved as ${path}; 2 results kept after reload`
})

await step('Restore the backup into an empty browser: same runs, results and correction', async () => {
  // A new browser profile stands in for a new laptop: nothing saved.
  const before = facts.runsBeforeRestore
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.getByText(/^Next step: /).first().waitFor({ timeout: 30_000 })
  assert((await runs()).length === 0, 'storage not empty')
  // Restore is in the Start test dialog too, so an empty browser can restore without saving anything first.
  await page.getByRole('button', { name: 'Start test', exact: true }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Restore backup file').setInputFiles(facts.backupPath)
  const note = await dlg.getByText(/^Restored \d+ new runs?/).innerText({ timeout: 5000 })
  assert(new RegExp(`^Restored ${before.length} new runs`).test(note), `${note}; backup had ${before.length}`)
  await closeDialog()
  const after = (await runs()).filter((r) => r.brief.ideaName === 'PawsMatch')
  // Restore rebuilds each record, so key order can change; compare with keys sorted.
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v)
  const key = (rs) => JSON.stringify(sorted(rs.map((r) => ({ id: r.id, createdAt: r.createdAt, passRule: r.passRule, correction: r.result.config.correction, outcomes: r.outcomes })).sort((a, b) => a.id.localeCompare(b.id))))
  if (key(after) !== key(before)) {
    writeFileSync(`${OUT}/restore-diff.json`, JSON.stringify({ before: JSON.parse(key(before)), after: JSON.parse(key(after)) }, null, 2))
    throw new Error(`restored runs differ from the backup (${before.length} before, ${after.length} after; see ${OUT}/restore-diff.json)`)
  }
  // The restored results feed the same correction as before.
  await openSaved(0)
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  const { shown } = await factorInDialog(2)
  assert(Math.abs(shown - facts.factor2) < 0.006, `after restore × ${shown}, before × ${facts.factor2.toFixed(2)}`)
  await closeDialog()
  // Restoring the same file again changes nothing.
  await page.getByRole('button', { name: 'Log result', exact: true }).click()
  await page.getByRole('dialog').getByLabel('Restore backup file').setInputFiles(facts.backupPath)
  const again = await page.getByRole('dialog').getByText(/^Restored /).innerText({ timeout: 5000 })
  assert(/^Restored 0 new runs\.$/.test(again), `second restore: ${again}`)
  await closeDialog()
  return `${note} ${after.length} PawsMatch runs and ${after.flatMap((r) => r.outcomes ?? []).length} results match the backup; correction still × ${shown.toFixed(2)}; restoring again adds nothing`
})

if (AI) {
  await step('AI-Assisted: correction from the same tests moves the AI run (4 OpenAI calls)', async () => {
    // Start from the first ₱149 run, which has no correction (the ₱199 run carries × 2).
    await openSaved(1)
    assert(!(await readout()).match(/Corrected\s+×/), 'opened a corrected run')
    await tab('Idea & Data')
    await radio('Run mode', 'AI-Assisted')
    await page.getByRole('button', { name: 'Run', exact: true }).click()
    await page.getByText(/Uses the AI review you already have \(\d+ calls\)/).waitFor({ timeout: 120_000 })
    await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {})
    await idle()
    await publish()
    const ai = (await runs()).find((r) => r.result.config.mode === 'ai' && !r.result.config.correction)
    assert(ai?.brief.experimentId === facts.experimentId, `AI run not in the same experiment: ${ai?.brief.experimentId}`)
    assert(ai.result.config.segmentAdjust && Object.keys(ai.result.config.segmentAdjust).length > 0, 'AI run has no AI adjustments')
    facts.predAi = ai.result.series[14].reached.p50
    // The AI run has no results yet, but the idea's 2 measured tests already give a correction.
    await page.getByRole('button', { name: 'Log result', exact: true }).click()
    const { shown } = await factorInDialog(2)
    assert(Math.abs(shown - facts.factor2) < 0.006, `AI mode × ${shown}, baseline × ${facts.factor2.toFixed(2)}`)
    await page.getByRole('dialog').getByRole('button', { name: 'Re-run with this correction' }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 5000 })
    await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 60_000 }).catch(() => {})
    await idle()
    const t = await readout()
    assert(/Corrected\s+× /.test(t), 'no "Corrected" line on the AI run')
    // Still AI-Assisted, using the same AI review: no new calls.
    await page.getByText(/Uses the AI review you already have/).waitFor({ timeout: 3000 })
    await publish()
    const corrected = (await runs()).find((r) => r.result.config.mode === 'ai' && r.result.config.correction)
    assert(corrected, 'corrected AI run not saved')
    assert(JSON.stringify(corrected.result.config.segmentAdjust) === JSON.stringify(ai.result.config.segmentAdjust), 'correction dropped the AI adjustments')
    assert(corrected.parentId === ai.id, `parent ${corrected.parentId}, expected ${ai.id}`)
    const predC = corrected.result.series[14].reached.p50
    const moved = predC / facts.predAi
    const want = corrected.result.config.correction.reached ?? corrected.result.config.correction.factor
    assert(Math.abs(moved - want) < 0.06, `AI prediction moved × ${moved.toFixed(2)}, correction says × ${want}`)
    // A day-14 result on the corrected AI run still counts toward the idea's correction.
    await daysAfter(corrected, 14)
    const note = await logResult({ cohort: 'Barangay pet vaccination day, Makati', exposed: 40, converted: Math.round(predC * 40) })
    await page.getByRole('button', { name: 'Log result', exact: true }).click()
    const three = await factorInDialog(3)
    await closeDialog()
    return `AI day-14 ${(facts.predAi * 100).toFixed(1)}% → corrected ${(predC * 100).toFixed(1)}% (× ${moved.toFixed(2)}), AI adjustments kept; then ${note.split(' From this count')[0]}, idea now × ${three.shown.toFixed(2)} over 3 tests`
  })
}

await step('No console errors', async () => {
  assert(consoleErrors.length === 0, consoleErrors.slice(0, 3).join(' | '))
})

await page.screenshot({ path: `${OUT}/final.png` })
await browser.close()
const passed = results.filter((r) => r.ok).length
writeFileSync(`${OUT}/results.json`, JSON.stringify({ ranAt: new Date().toISOString(), facts, results }, null, 2))
console.log(`\n${passed}/${results.length} day-14 steps passed`)
process.exit(passed === results.length ? 0 : 1)
