import { expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { RunService } from '../src/core/service'
import { repeatStudy, studyReport } from '../src/core/adaptive-study'
import { initializeDemos } from './demo-runs'

it('opens both reviewed demos on first launch and respects new runs and deletions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-demo-'))
  try {
    const runs = path.join(dir, 'runs')
    initializeDemos(dir)
    const svc = new RunService(runs, path.resolve('data/reference/cases.json'))
    const list = svc.list()
    expect(list).toHaveLength(2)
    const [enclaves, nationwide] = list.map(s => svc.get(s.id)!)
    expect(enclaves.id).toBe('demo-ask-jojo-metro-manila-cavite')
    expect(nationwide.id).toBe('demo-ask-jojo-nationwide')
    expect(enclaves.title).toBe('Ask Jojo - Affluent Metro Manila & Cavite (Demo)')
    expect(nationwide.title).toBe('Ask Jojo - Nationwide Run (Demo)')
    expect(enclaves.parent).toBeUndefined()
    expect(nationwide.parent).toBeUndefined()
    expect(enclaves.audit?.findings).toHaveLength(7)
    expect(nationwide.audit?.findings).toHaveLength(8)
    expect(nationwide.syntheticComparisons).toHaveLength(1)
    expect(enclaves.brief.market?.pricing?.model).toBe('free')
    expect(enclaves.specialRequestResolution?.status).toBe('fulfilled')
    for (const run of [enclaves, nationwide]) {
      expect(run.title).toContain('Demo')
      expect(run.reviewDepth).toBe('deep')
      expect(run.chat).toEqual([])
      expect(run.operationalContext).toBeUndefined()
      expect(run.personas).toHaveLength(100)
      expect(run.founderPlan?.sections).toHaveLength(12)
      const completion = svc.runCompletion(run.id)
      expect(completion.ready).toBe(true)
      expect(completion.writtenCustomers).toEqual({ count: 100, complete: true })
      const study = run.adaptiveStudy!
      expect(study.profiles).toHaveLength(400)
      expect(study.journeys).toHaveLength(400)
      expect(repeatStudy(study).repeatability).toEqual(study.repeatability)
    }
    expect(studyReport(nationwide.adaptiveStudy!).results?.metrics.find(m => m.id === 'resolvedShare')).toMatchObject({ count: 90, denominator: 120 })
    expect(studyReport(enclaves.adaptiveStudy!).results?.metrics.find(m => m.id === 'resolvedShare')).toMatchObject({ count: 92, denominator: 123 })
    expect(fs.existsSync(path.join(dir, 'conversation.json'))).toBe(false)
    const personal = svc.create({ title: 'My idea', mode: 'new_startup', brief: { ideaName: 'My idea', targetUsers: 'Owners', coreOffer: 'A different service' }, answers: {}, settings: { seeds: 2, profiles: 10, days: 7 } })
    expect(svc.list()).toHaveLength(3)
    svc.delete(nationwide.id)
    initializeDemos(dir)
    expect(svc.get(nationwide.id)).toBeNull()
    expect(svc.runCompletion(enclaves.id).ready).toBe(true)
    expect(svc.get(personal.id)?.title).toBe('My idea')
    svc.delete(enclaves.id); svc.delete(personal.id)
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