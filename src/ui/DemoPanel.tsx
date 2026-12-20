import type { Scenario } from '../sim/scenarios'
import type { DemoEvent } from './demoEvents'
import type { Translate } from './language'

const eventLabel = {
  pending: 'Stop detected', confirmed: 'Hazard confirmed', cleared: 'All clear',
  expired: 'Hazard expired', amber: 'First amber warning', red: 'First red warning',
}

export function DemoPanel({ scenario, history, vehicleCount, alertCount, running, t }: {
  scenario: Scenario; history: readonly DemoEvent[]; vehicleCount: number; alertCount: number; running: boolean; t: Translate
}) {
  return <>
    <section className="instrument demo-brief">
      <h2>{t(scenario.name)}</h2>
      <p>{t(scenario.expected)}</p>
      <dl className="demo-metrics">
        <div><dt>{t('Live vehicles')}</dt><dd>{vehicleCount}</dd></div>
        <div><dt>{t('Active alerts')}</dt><dd>{alertCount}</dd></div>
      </dl>
    </section>
    <section className="instrument">
      <h2>{t('Run timeline')}</h2>
      {history.length ? <ol className="event-list" aria-label={t('Run timeline')}>
        {history.map(event => <li key={event.id} className={'event-' + event.kind}>
          <time dateTime={`PT${event.atMs / 1000}S`}>{(event.atMs / 1000).toFixed(1)} s</time>
          <div>
            <strong>{t(eventLabel[event.kind])}</strong>
            <small>
              {event.vehicleId ?? ''}
              {event.distanceM !== undefined && event.timeToHazardS !== undefined
                ? ` · ${Math.round(event.distanceM)} m · ${event.timeToHazardS.toFixed(1)} s` : ''}
              {event.passers ? ` · ${event.passers} ${t('qualifying passes')}` : ''}
            </small>
          </div>
        </li>)}
      </ol> : <p className="demo-empty">{t(running ? 'Watching for stops and warnings.' : 'Press Start to see what happens in this scenario.')}</p>}
    </section>
  </>
}
