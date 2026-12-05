// End-to-end click-through of every user flow against the running dev server.
// Usage: npm run e2e            (dev server must be running on :4740)
//        E2E_URL=http://... npm run e2e
//        E2E_LIVE=0 npm run e2e   skip the seven steps that call OpenAI / Firecrawl
import { chromium } from 'playwright-core'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const URL_ = process.env.E2E_URL ?? 'http://localhost:4740'
const LIVE = process.env.E2E_LIVE !== '0'
const OUT = '.shots/e2e'
mkdirSync(OUT, { recursive: true })

function chromePath() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const base = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
  for (const dir of ['chromium-1255', 'chromium-1234']) {
    const p = join(base, dir, 'chrome-win64', 'chrome.exe')
    if (existsSync(p)) return p
  }
  return undefined // fall back to playwright's own lookup
}

// The test idea: on-demand home-service robots, dispatched by self-driving vans, launching in San Francisco.
const IDEA = {
  ideaName: 'HomeSwarm',
  targetUsers: 'Busy dual-income households in San Francisco apartments and houses who outsource cleaning and small chores',
  coreOffer: 'Book home-service robots like booking a ride: a self-driving van brings a swarm of robots from a nearby depot to clean, do laundry and handle small fixes, all managed in one booking portal on a monthly subscription',
  currentWorkaround: 'Hiring house cleaners and handymen through Handy, TaskRabbit, Thumbtack or word of mouth',
  region: 'San Francisco, California, USA',
}
const NAME_RE = /HOMESWARM/

const results = []
const consoleErrors = []

async function step(name, fn) {
  const t0 = Date.now()
  try {
    const note = await fn()
    results.push({ name, ok: true, ms: Date.now() - t0, note: note ?? '' })
    console.log(`PASS  ${name}${note ? `  (${note})` : ''}`)
  } catch (e) {
    results.push({ name, ok: false, ms: Date.now() - t0, note: String(e?.message ?? e).split('\n')[0] })
    console.log(`FAIL  ${name}  ${String(e?.message ?? e).split('\n')[0]}`)
    await page.screenshot({ path: `${OUT}/fail-${results.length}.png` }).catch(() => {})
  }
}

const assert = (cond, msg) => {
  if (!cond) throw new Error(msg)
}

const browser = await chromium.launch({ executablePath: chromePath(), headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await ctx.newPage()
page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()))
page.on('pageerror', (e) => consoleErrors.push(String(e)))

const readout = () => page.locator('main').first().innerText()
const actionText = async () => (await page.getByText(/^ACTION: /).first().innerText()).replace('ACTION: ', '')
const p50Text = async () => (await readout()).match(/P50 active\s+([\d.]+%)/)?.[1]
const waitIdle = () => page.getByRole('button', { name: /^Run Simulation$/ }).waitFor({ state: 'visible', timeout: 30_000 })
const runSim = async () => {
  await page.getByRole('button', { name: /^Run Simulation$/ }).click()
  await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {})
  await waitIdle()
}

/* ---------------------------------------------------------------- Flows */

await step('Page loads and the first run finishes', async () => {
  await page.goto(URL_)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.getByText(/^ACTION: /).first().waitFor({ timeout: 30_000 })
  return `default sample: ${await actionText()}, P50 ${await p50Text()}`
})

await step('Enter the marketplace idea and region', async () => {
  for (const [id, v] of Object.entries(IDEA)) {
    const f = page.locator(`#${id}`)
    await f.fill(v)
    assert((await f.inputValue()) === v, `${id} did not keep its value`)
  }
  assert(await page.getByText('Starts in San Francisco, California, USA.').isVisible(), 'region hint did not update')
})

await step('Set market inputs: consumer, weekly, $199/month, pays $300 today, trust risk', async () => {
  await page.getByRole('radiogroup', { name: 'Who pays' }).getByRole('radio', { name: 'Consumer' }).click()
  await page.getByRole('radiogroup', { name: 'How often the problem comes up' }).getByRole('radio', { name: 'Weekly' }).click()
  const price = page.getByLabel('Your price / month (USD)')
  await price.fill('199')
  await price.blur()
  const spend = page.getByLabel('They pay today / month (optional)')
  await spend.fill('300')
  await spend.blur()
  const trust = page.getByRole('checkbox', { name: /Handles money/ })
  if (!(await trust.isChecked())) await trust.check()
  assert((await price.inputValue()) === '199', 'price did not stick')
  assert(await page.getByText('Price is compared with $300/month, what they pay today.').isVisible(), 'current spend not used as reference')
})

let chosenPrice
await step('Price check: compare 7 prices and use the best one', async () => {
  await page.getByRole('button', { name: 'Check 7 prices' }).click()
  const table = page.getByRole('table', { name: 'Price check' })
  await table.waitFor({ timeout: 10_000 })
  const rows = await table.locator('tbody tr').count()
  assert(rows >= 7, `expected 7+ prices, got ${rows}`)
  const best = await page.getByText(/Highest simulated revenue at/).innerText()
  chosenPrice = best.match(/\$(\d+)\/month/)?.[1]
  assert(chosenPrice, 'no best price shown')
  await page.screenshot({ path: `${OUT}/05-price-check.png` })
  if (chosenPrice !== '199') {
    await table
      .locator('tbody tr')
      .filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^${chosenPrice}$`) }) })
      .getByRole('button', { name: 'Use' })
      .click()
  }
  assert((await page.getByLabel('Your price / month (USD)').inputValue()) === chosenPrice, 'best price not applied')
  const summary = await table.locator('tbody tr').allInnerTexts()
  return `best $${chosenPrice}/mo · ` + summary.map((r) => r.replace(/\s+/g, ' ').replace(/ Use$| yours/, '').trim()).join(' | ')
})

let baseP50
await step('Run Simulation with the new idea', async () => {
  await runSim()
  baseP50 = await p50Text()
  assert(baseP50, 'no P50 shown')
  await page.screenshot({ path: `${OUT}/01-run.png` })
  return `${await actionText()}, P50 ${baseP50}`
})

await step('Renaming the idea does not change the result', async () => {
  await page.locator('#ideaName').fill('HomeSwarm Pro')
  await runSim()
  const p = await p50Text()
  await page.locator('#ideaName').fill(IDEA.ideaName)
  await runSim()
  assert(p === baseP50, `P50 changed from ${baseP50} to ${p}`)
  return `still ${p}`
})

await step('Market inputs change the result (a 5× price lowers it)', async () => {
  const price = page.getByLabel('Your price / month (USD)')
  const high = String(Number(chosenPrice) * 5)
  await price.fill(high)
  await price.blur()
  await runSim()
  const highP50 = await p50Text()
  await price.fill(chosenPrice)
  await price.blur()
  await runSim()
  assert(parseFloat(highP50) < parseFloat(baseP50), `$${high} gave ${highP50}, $${chosenPrice} gave ${baseP50}`)
  return `$${chosenPrice} → ${baseP50}, $${high} → ${highP50}`
})

await step('Empty region falls back to Global', async () => {
  await page.locator('#region').fill('')
  assert(await page.getByText('Leave empty to treat the idea as global.').isVisible(), 'no global hint')
  await page.locator('#region').fill(IDEA.region)
})

await step('Sensitivity slider re-runs locally', async () => {
  const slider = page.getByRole('slider', { name: 'Workaround Gap sensitivity' })
  await slider.focus()
  await page.keyboard.press('End') // 2.0×, a large enough change to show at 1-point precision
  await page.waitForTimeout(400)
  await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {})
  const p = await p50Text()
  await page.getByRole('button', { name: 'Reset all sensitivities' }).click()
  await page.waitForTimeout(400)
  await waitIdle()
  assert(p !== baseP50, 'P50 did not change after moving the slider')
  return `${baseP50} → ${p}`
})

await step('Chart views: States, Graph, Net flow, Waterfall', async () => {
  await page.getByRole('group', { name: /^Cohort .* view$/ }).getByRole('button', { name: 'States' }).click()
  await page.getByRole('group', { name: /^Causal driver .* view$/ }).getByRole('button', { name: 'Graph' }).click()
  assert(await page.getByRole('img', { name: 'Causal driver graph' }).isVisible(), 'driver graph not shown')
  await page.screenshot({ path: `${OUT}/02-views.png` })
  await page.getByRole('group', { name: /^Cohort .* view$/ }).getByRole('button', { name: 'Net flow' }).click()
  await page.getByRole('group', { name: /^Causal driver .* view$/ }).getByRole('button', { name: 'Waterfall' }).click()
})

await step('Toolbar: trendline and ruler', async () => {
  await page.getByRole('button', { name: /Trendline/ }).click()
  await page.getByText(/R²/).first().waitFor({ timeout: 5000 })
  await page.getByRole('button', { name: /Ruler/ }).click()
  await page.getByRole('button', { name: /Crosshair/ }).click()
})

await step('Branch from day 12 with a shock', async () => {
  await page.getByRole('button', { name: 'Compare Branch' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.waitFor()
  await dlg.getByRole('button', { name: /Competitor/ }).click()
  await dlg.getByRole('button', { name: 'Apply branch' }).click()
  await dlg.waitFor({ state: 'detached' })
  await waitIdle()
  await page.getByText(/Branch D\d+/).first().waitFor({ timeout: 10_000 })
  return 'branch line shown'
})

await step('Cohort Watchlist', async () => {
  await page.getByRole('tab', { name: 'Cohort Watchlist' }).click()
  await page.getByText('Core Urban').first().waitFor()
})

const guideBox = () => page.getByRole('textbox', { name: 'Ask Run Guide' })
const answers = () => page.getByText(/^(AI answer from this run’s data|Exact lookup, no AI call|Not answered)/)
const askAndWait = async (q) => {
  const before = await answers().count()
  await guideBox().fill(q)
  await guideBox().press('Enter')
  await page.waitForFunction(
    (n) => document.querySelectorAll('[aria-live="polite"] p.mt-1').length > n,
    before,
    { timeout: 45_000 },
  )
  const last = page.locator('[aria-live="polite"] > div.grid').last()
  return { text: await last.locator('p.whitespace-pre-wrap').last().innerText(), source: await last.locator('p.mt-1').innerText() }
}

await step('Run Guide: profile lookup is free and exact', async () => {
  await page.getByRole('tab', { name: 'Run Guide' }).click()
  await page.getByText(/Your next step: a 14-day test with 40 people/).first().waitFor({ timeout: 5000 })
  await page.screenshot({ path: `${OUT}/06-plan.png` })
  const counter = await page.getByText(/AI questions left for this idea|No AI calls/).innerText()
  const a = await askAndWait('what happened to P-003?')
  assert(/^P-003 ·/.test(a.text), `unexpected answer: ${a.text.slice(0, 80)}`)
  assert(a.source.startsWith('Exact lookup'), `wrong source: ${a.source}`)
  assert((await page.getByText(/AI questions left for this idea|No AI calls/).innerText()) === counter, 'counter moved for a free lookup')
  return counter
})

if (LIVE) {
  let guideFirst
  await step('Run Guide: open question answered from run data (OpenAI, live)', async () => {
    const action = await actionText()
    const a = await askAndWait(`Why did this idea get ${action}, and which driver hurts it most?`)
    assert(a.source.startsWith('AI answer'), `source: ${a.source}; text: ${a.text.slice(0, 120)}`)
    assert(a.text.includes(action) && /\d/.test(a.text), `answer does not cite the run: ${a.text.slice(0, 160)}`)
    assert(await page.getByText(/19 of 20 AI questions left/).isVisible(), 'counter did not drop to 19')
    guideFirst = a.text
    return a.text.replace(/\s+/g, ' ').slice(0, 140) + '…'
  })

  await step('Run Guide: follow-up keeps the conversation (OpenAI, live)', async () => {
    const a = await askAndWait('And what single test should I run next to check that?')
    assert(a.source.startsWith('AI answer'), `source: ${a.source}`)
    assert(a.text !== guideFirst, 'same answer repeated')
    return a.text.replace(/\s+/g, ' ').slice(0, 140) + '…'
  })

  await step('Run Guide: off-topic question is declined (OpenAI, live)', async () => {
    const a = await askAndWait('Write me a short poem about the ocean.')
    assert(/only|this run/i.test(a.text) && !/\bwaves?\b.*\bwaves?\b/i.test(a.text), `did not decline: ${a.text.slice(0, 160)}`)
    return a.text.replace(/\s+/g, ' ').slice(0, 120)
  })
}

await step('Run Guide: re-running marks older answers as stale', async () => {
  await page.getByRole('tab', { name: 'Idea & Data' }).click()
  await runSim()
  await page.getByRole('tab', { name: 'Run Guide' }).click()
  await page.getByText(/from an earlier run, numbers may have changed/).first().waitFor({ timeout: 5000 })
  await page.screenshot({ path: `${OUT}/04-guide.png` })
  await page.getByRole('tab', { name: 'Idea & Data' }).click()
})

await step('Customer Data mode with a JSON upload (PII stripped)', async () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({
    status: ['heard', 'trying', 'using', 'paying', 'stopped'][i % 5],
    region: 'SG',
    activeDaysLast30: (i * 7) % 31,
    featuresUsed: i % 3 ? ['quotes'] : ['quotes', 'booking', 'payment'],
    email: `owner${i}@example.com`,
  }))
  await page.locator('input[type=file]').setInputFiles({ name: 'customers.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(rows)) })
  await page.getByText(/PII stripped/).waitFor({ timeout: 5000 })
  assert(await page.getByText(/Removed before simulation/).isVisible(), 'email field not reported as removed')
  await runSim()
  const p = await p50Text()
  await page.getByRole('button', { name: 'Remove customer data' }).click()
  await page.getByRole('radiogroup', { name: 'Run mode' }).getByRole('radio', { name: 'Baseline' }).click()
  await runSim()
  return `with data P50 ${p}`
})

if (LIVE) {
  await step('Collect public citations (Firecrawl, live)', async () => {
    await page.getByRole('button', { name: /public citations/ }).click()
    await page.getByText(/^\d+\/20$/).filter({ hasNotText: /^0\/20$/ }).first().waitFor({ timeout: 60_000 })
    return (await page.getByText(/^\d+\/20$/).first().innerText()) + ' citations'
  })

  await step('Find market evidence (Firecrawl + OpenAI, live)', async () => {
    const before = await p50Text()
    await page.getByRole('button', { name: 'Find market evidence' }).click()
    await page.getByText(/^\d+ of \d+ used$/).or(page.getByText(/^No quoted facts found/)).first().waitFor({ timeout: 90_000 })
    assert((await p50Text()) === before, 'result changed before any fact was accepted')
    const facts = await page.getByRole('list', { name: 'Market facts' }).getByRole('listitem').count().catch(() => 0)
    const offers = await page.getByRole('button', { name: /^Use: / }).count()
    return `${facts} quoted facts, ${offers} with an input change`
  })

  await step('AI-Assisted run (OpenAI, live, 4 calls)', async () => {
    await page.getByRole('radiogroup', { name: 'Run mode' }).getByRole('radio', { name: /AI-Assisted/ }).click()
    await page.getByRole('button', { name: /Fetch AI review & run/ }).click()
    await page.getByText(/AI review applied \(\d+ of 100 calls\)/).waitFor({ timeout: 90_000 })
    await waitIdle().catch(() => {})
    await page.getByText(/^ACTION: /).first().waitFor()
    const base = (await readout()).match(/Baseline\s+([\d.]+%)\s*\(AI ([+−-][\d.]+ pts)\)/)
    assert(base, 'baseline not shown next to the AI result')
    return `${await actionText()}, P50 ${await p50Text()}, baseline ${base[1]}, AI ${base[2]}`
  })
}

await step('Publish saves the run', async () => {
  await page.getByRole('button', { name: 'Publish / Log outcome' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.waitFor()
  await dlg.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Log outcome', exact: true }).waitFor({ timeout: 5000 })
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]'))
  assert(saved.length === 1, `expected 1 saved run, found ${saved.length}`)
  assert(saved[0].brief.region === IDEA.region, 'region not saved')
  return `saved ${saved[0].brief.ideaName}`
})

await step('Logging after a re-run scores the published prediction, not the new one', async () => {
  const before = (await page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]')))[0]
  // Change the run after publishing.
  const slider = page.getByRole('slider', { name: 'Workaround Gap sensitivity' })
  await slider.focus()
  await page.keyboard.press('End')
  // AI mode labels the run button "Re-run", so wait for the publish button to reset instead.
  await page.getByRole('button', { name: 'Publish / Log outcome' }).waitFor({ timeout: 30_000 })
  await page.getByText(/Running \d+%/).waitFor({ state: 'detached', timeout: 30_000 }).catch(() => {})
  // Reload the published run from the idea menu, then log against it.
  await page.getByRole('button', { name: /^Saved runs for / }).click()
  await page.getByRole('button', { name: NAME_RE }).last().click()
  await page.getByRole('button', { name: 'Log outcome', exact: true }).waitFor({ timeout: 10_000 })
  const after = (await page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]')))
  assert(after.length === 1, `expected 1 saved run, found ${after.length}`)
  assert(after[0].result.final.p50 === before.result.final.p50, 'published prediction changed')
  assert(after[0].createdAt === before.createdAt, 'publish time changed')
  return `published P50 ${(before.result.final.p50 * 100).toFixed(1)}% kept`
})

await step('Log a real outcome and see it scored', async () => {
  await page.getByRole('button', { name: 'Log outcome', exact: true }).click()
  const dlg = page.getByRole('dialog')
  await dlg.locator('#cohort').fill('Noe Valley households')
  await dlg.locator('#offer').fill('First robot clean free')
  await dlg.locator('#price').fill(`$$${chosenPrice}/mo`)
  await dlg.locator('#windowDays').fill('14')
  await dlg.locator('#exposed').fill('120')
  await dlg.locator('#converted').fill('9')
  await dlg.getByRole('button', { name: 'Save and score' }).click()
  await dlg.waitFor({ state: 'detached', timeout: 5000 })
  const brier = (await readout()).match(/Brier\s+([\d.]+)/)?.[1]
  assert(brier, 'Brier score not shown after logging')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('cruciblefish.runs.v1') ?? '[]'))
  assert(saved[0].outcome?.exposed === 120, 'outcome not saved')
  // The score must use the saved run's own day-14 reached conversion.
  const expect14 = saved[0].result.series[14].reached.p50
  assert(Math.abs(saved[0].outcome.predicted - expect14) < 1e-12, `scored against ${saved[0].outcome.predicted}, saved run says ${expect14}`)
  return `Brier ${brier}, predicted ${(saved[0].outcome.predicted * 100).toFixed(1)}% vs observed 7.5%`
})

await step('Saved run reloads from the idea menu after a page refresh', async () => {
  await page.reload()
  await page.getByText(/^ACTION: /).first().waitFor({ timeout: 30_000 })
  await page.getByRole('button', { name: /^Saved runs for / }).click()
  await page.getByRole('button', { name: NAME_RE }).last().click()
  assert((await page.locator('#ideaName').inputValue()) === IDEA.ideaName, 'saved brief not restored')
  assert((await page.locator('#region').inputValue()) === IDEA.region, 'saved region not restored')
})

await step('Report opens with region, next steps and citations', async () => {
  await page.getByRole('button', { name: 'Export PDF' }).click()
  await page.getByText(/Decision report · HomeSwarm/).waitFor({ timeout: 10_000 })
  const body = await page.locator('article').innerText()
  assert(body.includes('San Francisco'), 'region missing from report')
  assert(/More tests to try/.test(body) && /Switch interview/.test(body), 'extra tests missing')
  assert(/Why it could work/.test(body) && /What holds it back/.test(body), 'plain-language reasons missing')
  assert(/Your next step: a 14-day test with 40 people/.test(body) && /Go\./.test(body) && /Stop or rethink\./.test(body), 'test plan missing')
  await page.screenshot({ path: `${OUT}/03-report.png`, fullPage: true })
})

if (LIVE) {
  await step('Decisions audit (OpenAI, live)', async () => {
    await page.getByRole('button', { name: /Run audit/ }).click()
    await page.getByRole('img', { name: /Pass|Flag/ }).first().waitFor({ timeout: 90_000 })
    const pass = await page.getByRole('img', { name: 'Pass' }).count()
    const flag = await page.getByRole('img', { name: 'Flag' }).count()
    return `${pass} pass, ${flag} flag`
  })
}

await step('Back to workbench', async () => {
  await page.getByRole('button', { name: 'Workbench' }).click()
  await page.getByText(/^ACTION: /).first().waitFor()
})

await step('No console errors during the session', async () => {
  const real = consoleErrors.filter((e) => !/favicon|Download the React DevTools/.test(e))
  assert(real.length === 0, `${real.length} error(s): ${real.slice(0, 3).join(' | ')}`)
})

await browser.close()

const failed = results.filter((r) => !r.ok)
writeFileSync(`${OUT}/results.json`, JSON.stringify({ url: URL_, live: LIVE, results, consoleErrors }, null, 2))
console.log(`\n${results.length - failed.length}/${results.length} flows passed`)
process.exit(failed.length ? 1 : 0)
