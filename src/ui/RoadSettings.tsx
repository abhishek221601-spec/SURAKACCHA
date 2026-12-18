import { useEffect, useRef, useState } from 'react'
import type { Direction } from '../core/types'
import { lookupRoadAtDevice } from './roadMatch'
import { MAX_LANES, type RoadLayout } from './roadLayout'
import type { Translate } from './language'

const options = Array.from({ length: MAX_LANES + 1 }, (_, value) => value)

export function RoadSettings({ layout, onLayout, t }: { layout: RoadLayout; onLayout: (layout: RoadLayout) => void; t: Translate }) {
  const [working, setWorking] = useState(false)
  const [status, setStatus] = useState('')
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  async function locate() {
    setWorking(true)
    setStatus('')
    try {
      const result = await lookupRoadAtDevice()
      if (!alive.current) return
      if (result) {
        onLayout(result.layout)
        setStatus(result.estimated ? 'Mapped lane total found. Direction split is estimated.' : 'Lane counts matched to the nearby mapped road.')
      } else setStatus('No reliable lane match. Set the lanes manually.')
    } catch {
      if (alive.current) setStatus('Location or map service unavailable. Set the lanes manually.')
    } finally {
      if (alive.current) setWorking(false)
    }
  }

  return <section className="panel instrument road-settings">
    <h2>{t('Road layout')}</h2>
    <div className="lane-settings">
      {(['up', 'down'] as const).map((direction: Direction) => <label className="field" key={direction}>
        {t(direction === 'up' ? 'Upbound lanes' : 'Downbound lanes')}
        <select value={layout[direction]} disabled={working} onChange={event => {
          setStatus('')
          onLayout({ ...layout, [direction]: Number(event.target.value) })
        }}>
          {options.map(value => <option key={value} disabled={!value && !layout[direction === 'up' ? 'down' : 'up']} value={value}>{value}</option>)}
        </select>
      </label>)}
    </div>
    <button className="wide" disabled={working} onClick={() => void locate()}>
      {t(working ? 'Matching road…' : 'Match nearby road')}
    </button>
    <p className="assumptions">{t('One lookup shares your approximate location with OpenStreetMap Overpass. Only lane counts change.')}</p>
    {status && <p className="match-status" role="status">{t(status)}</p>}
    <a className="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>
  </section>
}
