import { useEffect, useRef } from 'react'
import type { Alert, Vehicle } from '../core/types'
import { ROAD_M, STEP_MS, type Simulation } from '../sim/simulator'
import { drawDriverView, type CarHit } from './driverView'
import { lanePosition, roadBounds, type CarColor, type RoadLayout } from './roadLayout'
import type { Translate } from './language'
import { drawRouteMap } from './routeMap'

const colors = { green: '#63e5b3', amber: '#ffcb70', red: '#ff707c' }
const CAMERA_M = 850

type Props = {
  state: Simulation
  alerts: Alert[]
  selected: string
  driver: boolean
  chase: boolean
  follow: boolean
  viewRange: number
  tilt: number
  mapZoom: number
  mapCenter: number
  running: boolean
  visibility: number
  layout: RoadLayout
  paint: Partial<Record<string, CarColor>>
  t: Translate
  onSelect: (id: string) => void
}

function stripe(ctx: CanvasRenderingContext2D, x: number, h: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(x, 0, 1, h)
}

function drawRoad(
  ctx: CanvasRenderingContext2D, w: number, h: number, props: Props,
  positions: Map<string, number>,
): CarHit[] {
  const { state, alerts, selected, visibility, layout, paint, t } = props
  const middle = w / 2
  const roadWidth = Math.min(w * .6, 360)
  const left = middle - roadWidth / 2
  const right = middle + roadWidth / 2
  const span = CAMERA_M
  const focus = positions.get(selected) ?? ROAD_M / 2
  const origin = Math.min(ROAD_M - span, Math.max(0, focus - span / 2))
  const yAt = (m: number) => h - (m - origin) * h / span
  const { left: first, median, right: last } = roadBounds(layout)
  const laneWidth = roadWidth / (last - first)
  const atX = (lane: number) => middle + lane * laneWidth
  const bands = { up: [first, median], down: [median, last] }
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#13261f'
  ctx.fillRect(0, 0, w, h)

  // Ground markings and trees share road coordinates so they move with the camera.
  for (let m = Math.floor(origin / 30) * 30; m <= origin + span + 30; m += 30) {
    const y = yAt(m)
    const variation = ((m * 37) % 83 + 83) % 83 / 83
    const xLeft = left * (.12 + variation * .6)
    const xRight = right + (w - right) * (.18 + (1 - variation) * .6)
    for (const x of [xLeft, xRight]) {
      ctx.fillStyle = '#0d1915'
      ctx.beginPath()
      ctx.arc(x + 4, y + 4, 5 + variation * 13, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = m % 90 ? '#1d382b' : '#284535'
      ctx.beginPath()
      ctx.arc(x, y, 4 + variation * 12, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.fillStyle = '#3b453a'
  ctx.fillRect(left - 6, 0, roadWidth + 12, h)
  ctx.fillStyle = '#20282d'
  ctx.fillRect(left, 0, roadWidth, h)
  if (layout.up && layout.down) {
    ctx.fillStyle = '#111b18'
    ctx.fillRect(atX(median) - 3, 0, 6, h)
    for (const x of [atX(median) - 4, atX(median) + 3]) stripe(ctx, x, h, '#aaa886')
  }
  for (const x of [left + 4, right - 5]) stripe(ctx, x, h, '#aaa886')
  ctx.fillStyle = '#687478'
  for (let m = Math.floor(origin / 36) * 36; m <= origin + span + 36; m += 36) {
    for (let boundary = first + 1; boundary < last; boundary++) {
      if (boundary !== median) ctx.fillRect(atX(boundary), yAt(m), 1, Math.max(2, 14 * h / span))
    }
  }

  ctx.font = '600 10px ui-monospace, monospace'
  ctx.textBaseline = 'middle'
  for (const zone of state.zones) {
    const top = yAt(zone.toM)
    const height = yAt(zone.fromM) - top
    const directions = zone.direction ? [zone.direction] : ['up', 'down'] as const
    for (const direction of directions) {
      if (!layout[direction]) continue
      const x = atX(bands[direction][0])
      const width = laneWidth * layout[direction]
      ctx.fillStyle = '#cf9d341a'
      ctx.fillRect(x, top, width, height)
      ctx.strokeStyle = '#9e7639'
      ctx.strokeRect(x, top, width, height)
    }
    ctx.fillStyle = '#e6ba72'
    ctx.textAlign = 'center'
    ctx.fillText(t('Toll zone'), middle, top + height / 2)
  }
  ctx.textAlign = 'center'
  for (let m = Math.ceil(origin / 250) * 250; m <= origin + span; m += 250) {
    const y = yAt(m)
    if (y < 32 || y > h - 24) continue
    ctx.fillStyle = '#101b17'
    ctx.fillRect(middle - 22, y - 6, 44, 12)
    ctx.fillStyle = '#a1b5aa'
    ctx.fillText(`${m} m`, middle, y, 40)
  }

  for (const incident of state.incidents) {
    if (incident.status !== 'confirmed' && incident.status !== 'pending') continue
    if (!layout[incident.direction]) continue
    const x = atX(bands[incident.direction][0])
    const width = laneWidth * layout[incident.direction]
    const y = yAt(incident.positionM)
    const tone = incident.status === 'confirmed' ? colors.red : colors.amber
    ctx.fillStyle = tone + '30'
    ctx.fillRect(x, y - 10, width, 20)
    ctx.fillStyle = tone
    ctx.fillRect(x, y - 1, width, 2)
    ctx.textAlign = 'center'
    ctx.fillText(t(incident.status === 'confirmed' ? 'Hazard' : 'Pending'), x + width / 2, y - 24)
  }

  const haze = Math.max(0, (150 - visibility) / 150) * .27
  ctx.fillStyle = `rgba(163, 184, 180, ${haze})`
  ctx.fillRect(0, 0, w, h)
  const byId = new Map(alerts.map(alert => [alert.vehicleId, alert]))
  const hits: CarHit[] = []
  const labels: Record<Vehicle['direction'], number[]> = { up: [], down: [] }
  const drawOrder = [...state.vehicles].sort((a, b) => Number(a.id === selected) - Number(b.id === selected))
  const size = Math.min(1, roadWidth / 240, laneWidth / 29)

  for (const car of drawOrder) {
    if (!layout[car.direction]) continue
    const alert = byId.get(car.id)
    const y = yAt(positions.get(car.id) ?? car.positionM)
    if (y < -35 || y > h + 35) continue
    const x = atX(lanePosition(car, layout))
    const color = paint[car.id] ?? (car.id === selected ? '#d0ffe6' : '#a3b4bc')
    const accent = alert ? colors[alert.level] : color
    hits.push({ id: car.id, x, y })
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    if (car.direction === 'down') ctx.rotate(Math.PI)
    ctx.fillStyle = color + '28'
    ctx.beginPath()
    ctx.moveTo(-7, -12)
    ctx.lineTo(-17, -38)
    ctx.lineTo(17, -38)
    ctx.lineTo(7, -12)
    ctx.fill()
    if (selected === car.id || alert) {
      ctx.strokeStyle = accent
      ctx.lineWidth = 1.3
      ctx.beginPath()
      ctx.roundRect(-14, -20, 28, 40, 8)
      ctx.stroke()
    }
    ctx.fillStyle = '#0008'
    ctx.beginPath()
    ctx.roundRect(-8, -13, 20, 32, 6)
    ctx.fill()
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(-9, -16, 18, 32, 6)
    ctx.fill()
    ctx.fillStyle = '#24373d'
    ctx.beginPath()
    ctx.roundRect(-6, -7, 12, 13, 3)
    ctx.fill()
    ctx.fillStyle = '#edfff0'
    ctx.fillRect(-7, -13, 4, 2)
    ctx.fillRect(3, -13, 4, 2)
    ctx.fillStyle = car.speedKmh ? '#a94b55' : '#ff5764'
    ctx.fillRect(-7, 12, 4, 2)
    ctx.fillRect(3, 12, 4, 2)
    ctx.restore()

    const marked = labels[car.direction]
    if (car.id !== selected && marked.some(value => Math.abs(value - y) < 25)) continue
    marked.push(y)
    const side = car.direction === 'up' ? left - 8 : right + 8
    ctx.textAlign = car.direction === 'up' ? 'right' : 'left'
    ctx.fillStyle = accent
    ctx.fillText(car.id, side, y - 5, Math.max(18, left - 11))
    ctx.fillStyle = '#aec2bd'
    ctx.fillText(`${car.speedKmh} km/h`, side, y + 7, Math.max(18, left - 11))
  }
  return hits
}

export function RoadCanvas(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef(props)
  const hits = useRef<CarHit[]>([])
  const schedule = useRef(() => {})
  current.current = props

  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let animation = 0
    let start = 0
    let snapshot = current.current.state
    let previous = new Map<string, number>()
    let rendered = new Map<string, number>()

    const render = (now: number) => {
      animation = 0
      const frame = current.current
      if (snapshot !== frame.state) {
        previous = rendered
        snapshot = frame.state
        start = now
      }
      const progress = frame.running && !reduceMotion.matches ? Math.min(1, (now - start) / STEP_MS) : 1
      rendered = new Map(snapshot.vehicles.map(({ id, positionM }) => {
        const from = previous.get(id) ?? positionM
        const difference = positionM - from
        return [id, Math.abs(difference) > ROAD_M / 2 ? positionM : from + difference * progress]
      }))
      const { width, height } = element.getBoundingClientRect()
      if (!width || !height) return
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      const pixelWidth = Math.round(width * ratio)
      const pixelHeight = Math.round(height * ratio)
      if (element.width !== pixelWidth || element.height !== pixelHeight) {
        element.width = pixelWidth
        element.height = pixelHeight
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      hits.current = frame.driver ? drawDriverView(ctx, width, height, frame, rendered)
        : frame.follow ? drawRoad(ctx, width, height, frame, rendered)
        : drawRouteMap(ctx, width, height, frame, rendered)
      if (progress < 1) request()
    }
    const request = () => {
      if (!animation) animation = window.requestAnimationFrame(render)
    }
    schedule.current = request
    const observer = new ResizeObserver(request)
    observer.observe(element)
    request()
    return () => {
      observer.disconnect()
      window.cancelAnimationFrame(animation)
      schedule.current = () => {}
    }
  }, [])

  useEffect(() => { schedule.current() }, [props])

  return <canvas ref={canvas} className="road" aria-label={props.t(props.driver
    ? 'Driver visualization of the selected vehicle and surrounding simulated traffic'
    : props.follow ? 'Portrait highway with moving simulated vehicles' : 'Map of the simulated route')}
    onClick={event => {
      const rect = event.currentTarget.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      const hit = [...hits.current].reverse().find(point => Math.abs(point.x - x) < (point.radiusX ?? 16) &&
        Math.abs(point.y - y) < (point.radiusY ?? 21))
      if (hit) props.onSelect(hit.id)
    }} />
}
