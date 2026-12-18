import type { Alert } from '../core/types'
import { ROAD_M, type Simulation } from '../sim/simulator'
import type { CarHit } from './driverView'
import type { Translate } from './language'
import { lanePosition, roadBounds, type CarColor, type RoadLayout } from './roadLayout'

const alertColor = { green: '#7ce5b8', amber: '#ffd182', red: '#ff949e' }

export function mapWindow(zoom: number, center: number) {
  const span = ROAD_M / zoom
  const first = Math.min(ROAD_M - span, Math.max(0, center - span / 2))
  return { first, last: first + span, span }
}

export function drawRouteMap(
  ctx: CanvasRenderingContext2D, width: number, height: number,
  props: {
    state: Simulation; alerts: readonly Alert[]; selected: string; layout: RoadLayout
    paint: Partial<Record<string, CarColor>>; t: Translate; mapZoom: number; mapCenter: number
  },
  positions: ReadonlyMap<string, number>,
): CarHit[] {
  const { state, alerts, selected, layout, paint, t, mapZoom, mapCenter } = props
  const { first, last, span } = mapWindow(mapZoom, mapCenter)
  const pad = Math.min(32, height * .14)
  const yAt = (m: number) => height - pad - (m - first) * (height - 2 * pad) / span
  const bounds = roadBounds(layout)
  const laneWidth = Math.min(26, width * .34 / (layout.up + layout.down))
  const xAt = (lane: number) => width / 2 + lane * laneWidth
  const left = xAt(bounds.left)
  const right = xAt(bounds.right)
  const band = { up: [left, xAt(bounds.median)], down: [xAt(bounds.median), right] }
  const grid = ctx.createRadialGradient(width / 2, height / 2, 5, width / 2, height / 2, width * .75)
  grid.addColorStop(0, '#1d2c42')
  grid.addColorStop(1, '#0c1320')
  ctx.fillStyle = grid
  ctx.fillRect(0, 0, width, height)

  const tick = span > 1600 ? 500 : span > 900 ? 250 : 100
  ctx.font = '11px ui-monospace, monospace'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let m = Math.ceil(first / tick) * tick; m <= last; m += tick) {
    const y = yAt(m)
    ctx.fillStyle = '#354660'
    ctx.fillRect(18, y, width - 36, 1)
    ctx.fillStyle = '#9daec8'
    const ruler = Math.min(left - 8, Math.max(72, width * .28))
    ctx.fillText(`${m} m`, ruler, y - 8, Math.max(28, ruler - 12))
  }

  ctx.fillStyle = '#101a29'
  ctx.strokeStyle = '#637892'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.roundRect(left, pad, right - left, height - pad * 2, 8)
  ctx.fill()
  ctx.stroke()
  for (let lane = bounds.left + 1; lane < bounds.right; lane++) {
    ctx.setLineDash(lane === bounds.median ? [] : [3, 7])
    ctx.strokeStyle = lane === bounds.median ? '#7790b2' : '#435674'
    ctx.beginPath()
    ctx.moveTo(xAt(lane), pad)
    ctx.lineTo(xAt(lane), height - pad)
    ctx.stroke()
  }
  ctx.setLineDash([])

  ctx.textAlign = 'left'
  for (const zone of state.zones) {
    if (zone.fromM > last || zone.toM < first) continue
    const top = yAt(Math.min(last, zone.toM))
    const bottom = yAt(Math.max(first, zone.fromM))
    const [x, edge] = zone.direction ? band[zone.direction] : [left, right]
    ctx.fillStyle = '#ffd18238'
    ctx.fillRect(x, top, edge - x, bottom - top)
    ctx.fillStyle = alertColor.amber
    ctx.fillText(t('Toll zone'), right + 10, (top + bottom) / 2, Math.max(30, width - right - 18))
  }
  for (const incident of state.incidents) {
    if (!layout[incident.direction] || incident.positionM < first || incident.positionM > last ||
        (incident.status !== 'pending' && incident.status !== 'confirmed')) continue
    const [x, edge] = band[incident.direction]
    const y = yAt(incident.positionM)
    ctx.fillStyle = incident.status === 'confirmed' ? alertColor.red : alertColor.amber
    ctx.fillRect(x, y - 1, edge - x, 2)
    ctx.fillText(t(incident.status === 'confirmed' ? 'Hazard' : 'Pending'), right + 10, y - 14, Math.max(30, width - right - 18))
  }

  const hits: CarHit[] = []
  const lookup = new Map(alerts.map(alert => [alert.vehicleId, alert.level]))
  const cars = [...state.vehicles].sort((a, b) => Number(a.id === selected) - Number(b.id === selected))
  for (const car of cars) {
    const m = positions.get(car.id) ?? car.positionM
    if (m < first || m > last || !layout[car.direction]) continue
    const x = xAt(lanePosition(car, layout))
    const y = yAt(m)
    const level = lookup.get(car.id)
    const accent = level ? alertColor[level] : '#a8ceff'
    ctx.beginPath()
    ctx.arc(x, y, car.id === selected ? 6 : 4, 0, 2 * Math.PI)
    ctx.fillStyle = paint[car.id] ?? (car.id === selected ? '#b2d0f8' : '#d2e0f1')
    ctx.fill()
    if (level || car.id === selected) {
      ctx.beginPath()
      ctx.arc(x, y, car.id === selected ? 10 : 7, 0, 2 * Math.PI)
      ctx.strokeStyle = accent
      ctx.stroke()
    }
    if (car.id === selected) {
      ctx.textAlign = 'right'
      ctx.fillStyle = accent
      ctx.fillText(`${car.direction === 'up' ? '↑' : '↓'} ${car.id}`, left - 10, y, Math.max(30, left - 19))
    }
    hits.push({ id: car.id, x, y, radiusX: 11, radiusY: 11 })
  }
  return hits
}
