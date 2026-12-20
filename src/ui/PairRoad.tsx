import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { drawPairMap } from './pairMap'
import { initialTraffic, nearbyCars, type Traffic } from '../pair/traffic'
import { CAR_COLORS, type CarColor } from './roadLayout'
import { PAIR_FOLLOWER, PAIR_LEAD, pairMotion } from '../pair/types'
import { createSimulation, makeVehicle } from '../sim/simulator'
import { drawDriverView } from './driverView'
import { translate, type Language } from './language'
import type { Reading } from './LiveDrive'
import { gpsMotion, gpsSpeed } from './gpsRoad'

const StreetMap = lazy(() => import('./StreetMap'))
type View = 'road' | 'wide' | 'overhead' | 'map'
let lastView: View = 'road'

type Props = { language: Language; active?: boolean; traffic?: Traffic; trafficMs?: number; onMotion?: (value: ReturnType<typeof pairMotion>) => void } & (
  | { elapsedMs: number | null; gps?: never }
  | { gps: Reading | undefined; elapsedMs?: never }
)

export function PairRoad({ language, elapsedMs, gps, active = true, onMotion, traffic = initialTraffic, trafficMs = 0 }: Props) {
  const [view, setView] = useState<View>(lastView)
  const [streets, setStreets] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const clock = useRef({ elapsedMs, gps, trafficMs, received: performance.now() })
  const travelled = useRef(0)
  useEffect(() => {
    clock.current = { elapsedMs, gps, trafficMs, received: performance.now() }
  }, [elapsedMs, gps, trafficMs])
  const { count, speed, flow } = traffic

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const t = translate(language)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const leader = makeVehicle(PAIR_LEAD, 0, 0)
    const chaser = makeVehicle(PAIR_FOLLOWER, 0, 0)
    const state = createSimulation([])
    const config = { count, speed, flow }
    const paint: Record<string, CarColor> = { [leader.id]: '#9eeed0', [chaser.id]: '#c7a6ff' }
    const sides: Record<string, number> = {}
    const cars = nearbyCars(config, 0, null).map((car, i) => {
      paint[car.id] = CAR_COLORS[[1, 3, 4, 5][i % 4]]
      sides[car.id] = car.side
      return makeVehicle(car.id, 0, speed, car.opposite ? 'down' : 'up')
    })
    state.vehicles = [leader, chaser, ...cars]
    state.zones = []
    const positions = new Map<string, number>()
    let renderedGap: number | null = null
    let lastReading = ''
    let last = performance.now()
    let frame = 0
    function draw(now: number) {
      if (!element || !context) return
      const { width, height } = element.getBoundingClientRect()
      const scale = Math.min(2, window.devicePixelRatio || 1)
      if (element.width !== Math.round(width * scale) || element.height !== Math.round(height * scale)) {
        element.width = Math.round(width * scale)
        element.height = Math.round(height * scale)
      }
      const { elapsedMs, received, gps, trafficMs } = clock.current
      const extra = active && !reduced.matches ? Math.max(0, now - received) : 0
      const live = elapsedMs === undefined
      const motion = live ? gpsMotion(gps) : pairMotion(elapsedMs === null ? null : elapsedMs + extra)
      const gap = 'displayGap' in motion ? motion.displayGap : motion.gap
      const moving = !('animate' in motion) || motion.animate
      const dt = Math.min(100, Math.max(0, now - last))
      const animate = active && moving && !reduced.matches
      if (!live || !animate || gap === null || renderedGap === null) renderedGap = gap
      else renderedGap += (gap - renderedGap) * (1 - Math.exp(-dt / 240))
      if (animate) {
        travelled.current += (motion.follower ?? 0) * dt / 1000
      }
      last = now
      chaser.speedKmh = Math.round((motion.follower ?? 0) * 3.6)
      leader.speedKmh = Math.round((motion.lead ?? 0) * 3.6)
      if (onMotion && active && !('animate' in motion)) {
        const reading = [leader.speedKmh, chaser.speedKmh, Math.round(motion.gap)].join('/')
        if (reading !== lastReading) onMotion(motion)
        lastReading = reading
      }
      positions.set(chaser.id, travelled.current)
      const nearby = nearbyCars(config, trafficMs + extra, elapsedMs == null ? null : elapsedMs + extra)
      for (const car of nearby) positions.set(car.id, travelled.current + car.distance)
      // Until both fixes arrive, use a stationary role diagram with an unknown gap.
      positions.set(leader.id, travelled.current + (renderedGap ?? 80))
      context.setTransform(scale, 0, 0, scale, 0, 0)
      if (view === 'map') {
        if (width > 100 && height > 80 && !streets) drawPairMap(context, width, height, {
          distance: travelled.current, gap: active && (!live || (moving && gps?.aligned)) ? motion.gap : null,
          lead: live ? gpsSpeed(gps, 'lead') : String(leader.speedKmh),
          chaser: live ? gpsSpeed(gps, 'follower') : String(chaser.speedKmh),
          warning: live ? gps?.event?.kind : elapsedMs === null ? undefined : 'stop',
          hi: language === 'hi', live, nearby,
        })
      } else if (width && height) drawDriverView(context, width, height, {
        state, alerts: [], selected: chaser.id, visibility: 180, viewRange: 210, tilt: 10,
        paired: true, pairView: view, chase: false, trafficSides: cars.length ? sides : undefined,
        layout: !cars.length ? { up: 1, down: 1 } : flow === 'mixed' ? { up: 2, down: 1 } : { up: 3, down: 0 },
        pairWarning: live ? gps?.event?.kind : elapsedMs === null ? undefined : 'stop',
        motionTime: animate ? now : undefined,
        gpsLabels: live ? {
          [leader.id]: gpsSpeed(gps, 'lead'),
          [chaser.id]: gpsSpeed(gps, 'follower'),
        } : undefined,
        paint, t,
      }, positions)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [language, active, view, onMotion, streets, count, flow, speed])

  const hi = language === 'hi'
  const labels = hi ? { road: 'सड़क', wide: 'विस्तृत', overhead: 'ऊपर से', map: 'नक्शा' } :
    { road: 'Road', wide: 'Wide', overhead: 'Overhead', map: 'Map' }
  return <>
    <canvas ref={canvas} className="road paired-perspective" aria-label={hi
      ? 'आगे और पीछे की गाड़ियों का दृश्य' : 'Leader and Chaser road view'} />
    {view === 'map' && <>
      {streets && <div className="pair-streets">
        <Suspense fallback={hi ? 'लोड हो रहा है…' : 'Loading…'}>
          <StreetMap t={translate(language)} openRoute={() => setStreets(false)} />
        </Suspense>
      </div>}
      <button className="map-switch" onClick={() => setStreets(!streets)}>
        {streets ? (hi ? 'वाहन मार्ग' : 'Vehicle route') : (hi ? 'सड़क नक्शा' : 'Street map')}
      </button>
    </>}
    <div className="pair-camera" role="group" aria-label={hi ? 'कैमरा' : 'Camera'}>
      {(['road', 'wide', 'overhead', 'map'] as const).map(mode =>
        <button key={mode} aria-pressed={view === mode} onClick={() => {
          lastView = mode
          setView(mode)
          setStreets(false)
        }}>{labels[mode]}</button>)}
    </div>
  </>
}
