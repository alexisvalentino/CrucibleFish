import { expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { RunService } from '../src/core/service'
import { repeatStudy, studyReport } from '../src/core/adaptive-study'
import { initializeDemos } from './demo-runs'

it('opens the bundled RIKONA demo on first launch and respects new runs and deletions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-demo-'))
  try {
    const runs = path.join(dir, 'runs')
    initializeDemos(dir)
    const svc = new RunService(runs, path.resolve('data/reference/cases.json'))
    const list = svc.list()
    expect(list).toHaveLength(1)
    const rikona = svc.get(list[0].id)!
    expect(rikona.id).toBe('demo-rikona')
    expect(rikona.title).toBe('RIKONA (Demo)')
    expect(rikona.reviewDepth).toBe('deep')
    expect(rikona.parent).toBeUndefined()
    expect(rikona.chat).toEqual([])
    expect(rikona.operationalContext).toBeUndefined()
    expect(rikona.personas).toHaveLength(100)
    expect(rikona.threads).toHaveLength(6)
    expect(rikona.audit?.findings).toHaveLength(7)
    expect(rikona.founderPlan?.sections).toHaveLength(12)
    expect(rikona.brief.region).toBe('Metro Manila')
    expect(rikona.brief.market?.pricing?.model).toBe('free')
    expect(rikona.specialRequestResolution?.status).toBe('fulfilled')
    const completion = svc.runCompletion(rikona.id)
    expect(completion.ready).toBe(true)
    expect(completion.writtenCustomers).toEqual({ count: 100, complete: true })
    const study = rikona.adaptiveStudy!
    expect(study.profiles).toHaveLength(400)
    expect(study.journeys).toHaveLength(400)
    expect(studyReport(study).results?.metrics.find(m => m.id === 'consentedShare')).toMatchObject({ count: 74, denominator: 151 })
    expect(studyReport(study).results?.metrics.find(m => m.id === 'completedCleanShare')).toMatchObject({ count: 54, denominator: 400 })
    expect(repeatStudy(study).repeatability).toEqual(study.repeatability)
    expect(fs.existsSync(path.join(dir, 'conversation.json'))).toBe(false)
    const personal = svc.create({ title: 'My idea', mode: 'new_startup', brief: { ideaName: 'My idea', targetUsers: 'Owners', coreOffer: 'A different service' }, answers: {}, settings: { seeds: 2, profiles: 10, days: 7 } })
    expect(svc.list()).toHaveLength(2)
    svc.delete(rikona.id)
    initializeDemos(dir)
    expect(svc.get(rikona.id)).toBeNull()
    expect(svc.get(personal.id)?.title).toBe('My idea')
    svc.delete(personal.id)
    initializeDemos(dir)
    expect(svc.list()).toEqual([])
  } finally { fs.rmSync(dir, { recursive: true }) }
})

it('leaves existing workspaces alone', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-existing-'))
  try {
    const runs = path.join(dir, 'runs')
    fs.mkdirSync(runs)
    fs.writeFileSync(path.join(runs, 'mine.json'), '{}')
    initializeDemos(dir)
    expect(fs.readdirSync(runs)).toEqual(['mine.json'])
  } finally { fs.rmSync(dir, { recursive: true }) }
})