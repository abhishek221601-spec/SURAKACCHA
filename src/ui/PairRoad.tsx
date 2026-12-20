import { useEffect, useRef } from 'react'
import { PAIR_FOLLOWER, PAIR_LEAD, pairMotion } from '../pair/types'
import { createSimulation, makeVehicle } from '../sim/simulator'
import { drawDriverView } from './driverView'
import { translate, type Language } from './language'

type Props = { language: Language; elapsedMs: number | null; active?: boolean }

export function PairRoad({ language, elapsedMs, active = true }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const clock = useRef({ elapsedMs, received: performance.now() })
  const travelled = useRef(0)
  useEffect(() => {
    clock.current = { elapsedMs, received: performance.now() }
  }, [elapsedMs])

  useEffect(() => {
    const element = canvas.current
    const context = element?.getContext('2d')
    if (!element || !context) return
    const t = translate(language)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const leader = makeVehicle(PAIR_LEAD, 100, 72)
    const chaser = makeVehicle(PAIR_FOLLOWER, 0, 72)
    const state = createSimulation([])
    state.vehicles = [leader, chaser]
    state.zones = []
    const positions = new Map<string, number>()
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
      const { elapsedMs, received } = clock.current
      const extra = active && !reduced.matches ? Math.max(0, now - received) : 0
      const motion = pairMotion(elapsedMs === null ? null : elapsedMs + extra)
      if (active && !reduced.matches) travelled.current += motion.follower * Math.min(100, now - last) / 1000
      last = now
      chaser.speedKmh = Math.round(motion.follower * 3.6)
      leader.speedKmh = motion.lead * 3.6
      positions.set(chaser.id, travelled.current)
      positions.set(leader.id, travelled.current + motion.gap)
      context.setTransform(scale, 0, 0, scale, 0, 0)
      if (width && height) drawDriverView(context, width, height, {
        state, alerts: [], selected: chaser.id, visibility: 180, viewRange: 210, tilt: 10,
        paired: true, chase: false, layout: { up: 1, down: 1 },
        paint: { [leader.id]: '#9eeed0', [chaser.id]: '#c7a6ff' }, t,
      }, positions)
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [language, active])

  return <canvas ref={canvas} className="road paired-perspective" aria-label={language === 'hi'
    ? 'आगे और पीछे की दो गाड़ियों का सिमुलेशन' : 'Leader and Chaser on the simulated highway'} />
}
