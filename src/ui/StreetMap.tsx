import { useEffect, useRef, useState } from 'react'
import { circleMarker, control, map as createMap, tileLayer, type CircleMarker, type Map, type TileLayer } from 'leaflet'
import type { Translate } from './language'
import 'leaflet/dist/leaflet.css'

const demoCenter: [number, number] = [28.6139, 77.209]
const demoZoom = 13
const tilesUrl = import.meta.env.VITE_STREET_TILES_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const tileCredit = import.meta.env.VITE_STREET_TILES_ATTRIBUTION ||
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'

export default function StreetMap({ t, openRoute }: { t: Translate; openRoute: () => void }) {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<Map | null>(null)
  const tiles = useRef<TileLayer | null>(null)
  const location = useRef<CircleMarker | null>(null)
  const locationRequest = useRef(0)
  const [tileStatus, setTileStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [locating, setLocating] = useState(false)
  const [locationError, setLocationError] = useState(false)

  useEffect(() => {
    if (!container.current) return
    const view = createMap(container.current, {
      center: demoCenter, zoom: demoZoom, minZoom: 2, maxZoom: 19, zoomControl: false,
    })
    map.current = view
    view.attributionControl?.setPrefix(false)
    control.scale({ imperial: false, position: 'bottomleft' }).addTo(view)
    const layer = tileLayer(tilesUrl, { attribution: tileCredit, maxZoom: 19 })
    tiles.current = layer
    let loaded = 0
    let failed = 0
    layer.on({
      loading: () => { loaded = 0; failed = 0; setTileStatus('loading') },
      tileload: () => { loaded++; setTileStatus('ready') },
      tileerror: () => { failed++ },
      load: () => { if (failed && !loaded) setTileStatus('failed') },
    })
    layer.addTo(view)
    const observer = new ResizeObserver(() => view.invalidateSize({ pan: false }))
    observer.observe(container.current)
    return () => {
      observer.disconnect()
      locationRequest.current++
      location.current = null
      tiles.current = null
      map.current = null
      layer.off()
      view.remove()
    }
  }, [])

  function reset() {
    locationRequest.current++
    location.current?.remove()
    location.current = null
    setLocating(false)
    setLocationError(false)
    map.current?.setView(demoCenter, demoZoom)
  }

  function locate() {
    const view = map.current
    if (!view || !navigator.geolocation) {
      setLocationError(true)
      return
    }
    const request = ++locationRequest.current
    setLocating(true)
    setLocationError(false)
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (locationRequest.current !== request || map.current !== view) return
      const point: [number, number] = [coords.latitude, coords.longitude]
      location.current?.remove()
      location.current = circleMarker(point, {
        radius: 7, color: '#fff', weight: 2, fillColor: '#316acb', fillOpacity: 1,
      }).bindTooltip(t('Your location')).addTo(view)
      view.setView(point, 16)
      setLocating(false)
    }, () => {
      if (locationRequest.current !== request) return
      setLocating(false)
      setLocationError(true)
    }, { timeout: 10_000, maximumAge: 0 })
  }

  return <div className="street-map">
    <div ref={container} className="street-map-canvas" aria-label={t('Interactive street map')} />
    <div className="street-actions">
      <button onClick={reset} title={t('Return to the demo area')}>{t('Reset map')}</button>
      <button onClick={locate} disabled={locating} title={t('Centers the map near you using location permission')}>
        {t(locating ? 'Finding your location…' : 'Use my location')}
      </button>
    </div>
    <div className="street-zoom" role="group" aria-label={t('Map zoom')}>
      <button aria-label={t('Zoom in')} onClick={() => map.current?.zoomIn()}>+</button>
      <button aria-label={t('Zoom out')} onClick={() => map.current?.zoomOut()}>−</button>
    </div>
    {(tileStatus !== 'ready' || locationError) && <div className="street-notice" role="status">
      {tileStatus === 'loading' && <span>{t('Loading street map…')}</span>}
      {tileStatus === 'failed' && <span>{t('Street map tiles could not load.')}</span>}
      {locationError && <span>{t('Your location is unavailable.')}</span>}
      {tileStatus === 'failed' && <div className="street-retry">
        <button onClick={() => tiles.current?.redraw()}>{t('Retry')}</button>
        <button onClick={openRoute}>{t('Open simulated route')}</button>
      </div>}
    </div>}
  </div>
}
