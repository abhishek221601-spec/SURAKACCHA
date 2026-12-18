import type { Alert } from '../core/types'
import type { Simulation } from '../sim/simulator'
import { lanePosition, roadBounds, type CarColor, type RoadLayout } from './roadLayout'
import type { Translate } from './language'

export type CarHit = { id: string; x: number; y: number; radiusX?: number; radiusY?: number }

const colors = { red: '#ff828c', amber: '#ffd182', green: '#68e7b0' }

function body(ctx: CanvasRenderingContext2D, color: string, ego: boolean, oncoming: boolean, stopped: boolean) {
  ctx.fillStyle = '#07100e'
  ctx.beginPath()
  ctx.roundRect(-20, -22, 40, 26, 6)
  ctx.fill()
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(-13, -43)
  ctx.quadraticCurveTo(0, -48, 13, -43)
  ctx.lineTo(21, -13)
  ctx.quadraticCurveTo(22, -2, 15, 0)
  ctx.lineTo(-15, 0)
  ctx.quadraticCurveTo(-22, -2, -21, -13)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#243635'
  ctx.beginPath()
  ctx.moveTo(-11, -34)
  ctx.lineTo(11, -34)
  ctx.lineTo(15, -16)
  ctx.lineTo(-15, -16)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = oncoming || ego ? '#eaffef' : stopped ? '#ff515e' : '#a73d50'
  ctx.fillRect(-18, -10, 7, 3)
  ctx.fillRect(11, -10, 7, 3)
  if (ego) {
    ctx.fillStyle = colors.green
    ctx.beginPath()
    ctx.ellipse(0, 8, 26, 5, 0, 0, Math.PI * 2)
    ctx.globalAlpha = .35
    ctx.fill()
    ctx.globalAlpha = 1
  }
}

export function drawDriverView(
  ctx: CanvasRenderingContext2D, width: number, height: number,
  options: {
    state: Simulation; alerts: readonly Alert[]; selected: string; visibility: number;
    viewRange: number; tilt: number;
    chase: boolean; layout: RoadLayout; paint: Partial<Record<string, CarColor>>; t: Translate;
  },
  positions: ReadonlyMap<string, number>,
): CarHit[] {
  const { state, alerts, selected, viewRange, tilt, visibility, chase, layout, paint, t } = options
  const ego = state.vehicles.find(car => car.id === selected)
  if (!ego) {
    ctx.fillStyle = '#142622'
    ctx.fillRect(0, 0, width, height)
    return []
  }
  const heading = ego.direction === 'up' ? 1 : -1
  const station = positions.get(ego.id) ?? ego.positionM
  const laneUnit = 1.24
  const { left, right, median } = roadBounds(layout)
  const edge = right * laneUnit
  const centre = median * heading * laneUnit
  const egoLane = layout[ego.direction] ? lanePosition(ego, layout) * heading * laneUnit : 0
  const near = chase ? -viewRange * .21 : -38
  const horizon = height * (.34 - (tilt + 10) / 35 * .23)
  const unit = Math.min(width * .136, 150) * Math.min(1.25, 4 / (layout.up + layout.down))
  const depth = viewRange * .29
  const scaleAt = (distance: number) => depth / (depth + distance)
  const farScale = scaleAt(viewRange)
  const ratio = scaleAt(near) - farScale
  const xAt = (x: number, distance: number) => width / 2 + (x - egoLane) * unit * scaleAt(distance)
  const yAt = (distance: number) => horizon + (height - horizon) * (scaleAt(distance) - farScale) / ratio
  const signed = (positionM: number) => (positionM - station) * heading
  const haze = Math.max(0, (175 - visibility) / 175)

  function strip(left: number, right: number, from: number, to: number, fill: string) {
    ctx.beginPath()
    ctx.moveTo(xAt(left, from), yAt(from))
    ctx.lineTo(xAt(right, from), yAt(from))
    ctx.lineTo(xAt(right, to), yAt(to))
    ctx.lineTo(xAt(left, to), yAt(to))
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
  }

  const backdrop = ctx.createLinearGradient(0, 0, 0, height)
  backdrop.addColorStop(0, '#0f2424')
  backdrop.addColorStop(horizon / height, '#3a5752')
  backdrop.addColorStop(1, '#0e1b19')
  ctx.fillStyle = backdrop
  ctx.fillRect(0, 0, width, height)
  strip(-edge - .17, edge + .17, near, viewRange, '#384640')
  strip(-edge, edge, near, viewRange, '#24312f')
  if (layout.up && layout.down) {
    strip(centre - .06, centre + .06, near, viewRange, '#142322')
    strip(centre - .09, centre - .06, near, viewRange, '#829890')
    strip(centre + .06, centre + .09, near, viewRange, '#829890')
  }
  strip(-edge + .04, -edge + .09, near, viewRange, '#a4b5a3')
  strip(edge - .09, edge - .04, near, viewRange, '#a4b5a3')

  const stripeInterval = 42
  const phase = ((station * heading) % stripeInterval + stripeInterval) % stripeInterval
  for (let start = Math.floor(near / stripeInterval) * stripeInterval - phase; start < viewRange; start += stripeInterval) {
    const from = Math.max(near, start)
    const to = Math.min(start + 17, viewRange)
    if (to <= from) continue
    for (let boundary = left + 1; boundary < right; boundary++) {
      if (boundary === median) continue
      const x = boundary * heading * laneUnit
      strip(x - .017, x + .017, from, to, '#829890')
    }
    for (const side of [-1, 1]) {
      const post = xAt(side * (edge + .2), from)
      const y = yAt(from)
      const size = 6 * scaleAt(from)
      ctx.fillStyle = '#95ab9c88'
      ctx.fillRect(post, y - size, 2, size)
    }
  }

  const groundFog = ctx.createLinearGradient(0, horizon, 0, height)
  groundFog.addColorStop(0, `rgba(164, 192, 181, ${.12 + haze * .47})`)
  groundFog.addColorStop(.85, 'rgba(164, 192, 181, 0)')
  ctx.fillStyle = groundFog
  ctx.fillRect(0, horizon, width, height - horizon)

  const visibleHazards = state.incidents.filter(incident => incident.status === 'confirmed' || incident.status === 'pending')
  for (const hazard of visibleHazards) {
    const distance = signed(hazard.positionM)
    if (distance < near || distance > viewRange) continue
    if (!layout[hazard.direction]) continue
    const bounds = hazard.direction === 'up' ? [left, median] : [median, right]
    const [min, max] = bounds.map(value => value * laneUnit * heading).sort((a, b) => a - b)
    const from = Math.max(near, distance - 6)
    const to = Math.min(viewRange, distance + 6)
    strip(min + .12, max - .12, from, to,
      hazard.status === 'confirmed' ? '#ff6a8166' : '#ffd18255')
  }

  const alertById = new Map(alerts.map(alert => [alert.vehicleId, alert]))
  const hazardById = new Map(visibleHazards.map(hazard => [hazard.stoppedVehicleId, hazard]))
  const visible = state.vehicles.map(car => ({ car, distance: signed(positions.get(car.id) ?? car.positionM) }))
    .filter(({ distance, car }) => layout[car.direction] && distance >= near && distance <= viewRange)
    .sort((a, b) => b.distance - a.distance)
  const hits: CarHit[] = []
  const carSize = Math.min(1.35, Math.max(.7, width / 650))

  for (const { car, distance } of visible) {
    const isEgo = car.id === ego.id
    const x = xAt(lanePosition(car, layout) * heading * laneUnit, distance)
    const y = yAt(distance)
    const size = carSize * scaleAt(distance) * (isEgo ? 1.12 : 1)
    const alert = alertById.get(car.id)
    const hazard = hazardById.get(car.id)
    const signal = hazard ? colors[hazard.status === 'confirmed' ? 'red' : 'amber'] : alert ? colors[alert.level] : undefined
    const color = paint[car.id] ?? (isEgo ? '#a1f0d0' : '#b3c4c0')
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    body(ctx, color, isEgo, car.direction !== ego.direction, car.speedKmh === 0)
    if (signal) {
      ctx.strokeStyle = signal
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(-26, -49, 52, 55, 8)
      ctx.stroke()
    }
    ctx.restore()
    hits.push({ id: car.id, x, y: y - size * 21, radiusX: Math.max(12, size * 23), radiusY: Math.max(12, size * 24) })

    if (isEgo || hazard || (distance >= 0 && distance < viewRange * .64)) {
      const label = isEgo ? `${car.id}  ·  ${car.speedKmh} km/h`
        : hazard ? `${t('Stopped')} · ${Math.abs(Math.round(distance))} m`
        : `${car.id}  ·  ${Math.round(distance)} m`
      const labelY = isEgo ? y + 23 : y - size * 46 - 7
      ctx.font = `${isEgo ? '700 12px' : '600 10px'} ui-monospace, monospace`
      const labelWidth = ctx.measureText(label).width
      ctx.fillStyle = '#0d1a19ed'
      ctx.beginPath()
      ctx.roundRect(x - labelWidth / 2 - 7, labelY - 8, labelWidth + 14, 16, 4)
      ctx.fill()
      ctx.fillStyle = signal ?? color
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, x, labelY)
    }
  }
  return hits
}
