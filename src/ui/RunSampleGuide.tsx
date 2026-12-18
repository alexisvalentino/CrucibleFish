import type { RunRecord } from '../core/types'

export function RunSampleGuide({ run }: { run: RunRecord }) {
  const study = run.adaptiveStudy
  const complete = study?.status === 'complete'
  const unit = study?.plan.populationContext?.unit
  const unitDescription = unit === 'household' ? 'Each profile represents one household.'
    : unit === 'person' ? 'Each profile represents one person.'
    : unit === 'organization' ? 'Each profile represents one organization.' : ''

  return <section className="sample-guide" aria-labelledby="sample-guide-title">
    <div>
      <p className="workspace-kicker">Sample size</p>
      <h2 id="sample-guide-title">Which count should I use?</h2>
      {complete ? <>
        <p className="sample-primary"><strong>{study.profiles.length.toLocaleString()}</strong> synthetic journey profiles</p>
        <p className="population-description">Use this count for the idea-specific journey simulation. {unitDescription}</p>
      </> : <p className="population-description">There is no completed idea-specific journey sample for this run yet.</p>}
    </div>
    <dl className="sample-sources">
      <div><dt>Rules simulation</dt><dd>{run.settings.profiles.toLocaleString()} profiles per seed across {run.settings.seeds.toLocaleString()} seeds. These are repeated model runs.</dd></div>
      <div><dt>Written stories</dt><dd>{run.personas.length.toLocaleString()} fictional stories for exploring individual experiences.</dd></div>
    </dl>
    <p className="sample-disclaimer">Do not add these collections together. A real customer test needs a separately planned sample size based on the outcome and precision required.</p>
  </section>
}
