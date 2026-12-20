import type { Alert } from '../core/types'
import type { Simulation } from '../sim/simulator'
import { lanePosition, roadBounds, type CarColor, type RoadLayout } from './roadLayout'
import type { Translate } from './language'

export type CarHit = { id: string; x: number; y: number; radiusX?: number; radiusY?: number }

const colors = { red: '#ff828c', amber: '#ffd182', green: '#68e7b0' }

function shape(ctx: CanvasRenderingContext2D, fill: string | CanvasGradient, points: readonly (readonly [number, number])[]) {
  ctx.beginPath()
  ctx.moveTo(...points[0])
  for (const point of points.slice(1)) ctx.lineTo(...point)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

function body(ctx: CanvasRenderingContext2D, color: string, ego: boolean, oncoming: boolean, stopped: boolean) {
  ctx.fillStyle = '#080c13c0'
  ctx.beginPath()
  ctx.ellipse(0, -3, 26, 11, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#10151f'
  ctx.beginPath()
  ctx.roundRect(-22, -24, 44, 28, 7)
  ctx.fill()

  const paint = ctx.createLinearGradient(-23, -23, 24, -12)
  paint.addColorStop(0, color + '8a')
  paint.addColorStop(.28, color)
  paint.addColorStop(.73, color)
  paint.addColorStop(1, color + '74')
  ctx.beginPath()
  ctx.moveTo(-9, -44)
  ctx.quadraticCurveTo(0, -49, 9, -44)
  ctx.lineTo(15, -34)
  ctx.lineTo(22, -21)
  ctx.quadraticCurveTo(25, -14, 21, -5)
  ctx.lineTo(15, 0)
  ctx.lineTo(-15, 0)
  ctx.lineTo(-21, -5)
  ctx.quadraticCurveTo(-25, -14, -22, -21)
  ctx.lineTo(-15, -34)
  ctx.closePath()
  ctx.fillStyle = paint
  ctx.fill()

  const glass = ctx.createLinearGradient(0, -40, 0, -19)
  glass.addColorStop(0, '#546984')
  glass.addColorStop(.55, '#24364e')
  glass.addColorStop(1, '#111c2b')
  shape(ctx, glass, [[-8, -41], [8, -41], [15, -24], [12, -20], [-12, -20], [-15, -24]])
  shape(ctx, '#bfdaff26', [[-7, -39], [8, -39], [11, -33], [-9, -34]])
  shape(ctx, '#121923b8', [[-22, -15], [22, -15], [20, -6], [14, -2], [-14, -2], [-20, -6]])
  ctx.strokeStyle = '#edf7ff60'
  ctx.lineWidth = .85
  ctx.beginPath()
  ctx.moveTo(-20, -18)
  ctx.quadraticCurveTo(0, -15, 20, -18)
  ctx.stroke()
  const lamp = oncoming ? '#e5f3ff' : stopped ? '#ff6c7c' : '#ee7688'
  ctx.shadowBlur = oncoming || stopped ? 6 : 2
  ctx.shadowColor = lamp
  shape(ctx, lamp, [[-21, -13], [-12, -12], [-10, -9], [-20, -10]])
  shape(ctx, lamp, [[21, -13], [12, -12], [10, -9], [20, -10]])
  ctx.shadowBlur = 0
  ctx.fillStyle = '#788ca5'
  ctx.fillRect(-4, -8, 8, 2)
  if (ego) {
    ctx.strokeStyle = '#a0caffb0'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.ellipse(0, 2, 31, 11, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
}

function terrain(ctx: CanvasRenderingContext2D, width: number, height: number, horizon: number, dusk = false) {
  const sky = ctx.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, dusk ? '#111c3b' : '#162337')
  if (dusk) sky.addColorStop(horizon / height * .65, '#735989')
  sky.addColorStop(horizon / height, dusk ? '#f7ab8e' : '#75879a')
  sky.addColorStop(Math.min(.82, horizon / height + .25), '#354556')
  sky.addColorStop(1, '#182331')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, width, height)

  const light = ctx.createRadialGradient(width * .63, horizon, 0, width * .63, horizon, width * .64)
  light.addColorStop(0, '#b2c1d355')
  light.addColorStop(1, '#8ba6c800')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, width, Math.min(height, horizon + 90))
  if (dusk) {
    ctx.save()
    ctx.shadowBlur = 24
    ctx.shadowColor = '#ffbc90'
    ctx.fillStyle = '#ffe5ba'
    ctx.beginPath()
    ctx.arc(width * .31, horizon * .76, Math.min(width * .042, horizon * .19), 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  for (const [index, tone] of ['#4c5f73', '#35465b'].entries()) {
    const baseline = horizon + index * height * .034
    const amplitude = height * (.1 - index * .019)
    ctx.beginPath()
    ctx.moveTo(0, baseline)
    for (let i = 0; i <= 43; i++) {
      const x = i / 43
      const hills = Math.abs(Math.sin(x * 13 + index * 2)) * .68 + Math.abs(Math.sin(x * 53 + index)) * .29
      ctx.lineTo(x * width, baseline - hills * amplitude * (1 - .72 * Math.exp(-((x - .53) ** 2) / .026)))
    }
    ctx.lineTo(width, baseline + 22)
    ctx.lineTo(0, baseline + 22)
    ctx.closePath()
    const fade = ctx.createLinearGradient(0, baseline - 5, 0, baseline + 22)
    fade.addColorStop(0, tone)
    fade.addColorStop(1, tone + '00')
    ctx.fillStyle = fade
    ctx.fill()
  }
}

export function drawDriverView(
  ctx: CanvasRenderingContext2D, width: number, height: number,
  options: {
    state: Simulation; alerts: readonly Alert[]; selected: string; visibility: number;
    viewRange: number; tilt: number;
    chase: boolean; layout: RoadLayout; paint: Partial<Record<string, CarColor>>; t: Translate;
    paired?: boolean
    trafficSides?: Record<string, number>
    pairView?: 'road' | 'wide' | 'overhead'
    pairWarning?: 'stop' | 'slow'
    motionTime?: number
    gpsLabels?: Record<string, string>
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
  const egoLane = options.trafficSides ? 0 : layout[ego.direction] ? lanePosition(ego, layout) * heading * laneUnit : 0
  const overhead = options.pairView === 'overhead'
  const wide = options.pairView === 'wide'
  const near = overhead ? -55 : options.paired ? -viewRange * (wide ? .09 : .04) : chase ? -viewRange * .21 : -38
  const horizon = overhead ? 0 : height * (.34 - (tilt + 10) / 35 * .23)
  const unit = Math.min(width * (wide ? .105 : overhead ? .2 : .136), 150) * Math.min(1.25, 4 / (layout.up + layout.down))
  const depth = viewRange * .29
  const scaleAt = (distance: number) => overhead ? 1 : depth / (depth + distance)
  const farScale = scaleAt(viewRange)
  const ratio = scaleAt(near) - farScale
  const xAt = (x: number, distance: number) => width / 2 + (x - egoLane) * unit * scaleAt(distance)
  const yAt = (distance: number) => overhead ? height * (.82 - distance / 140 * .61) :
    horizon + (height - horizon) * (scaleAt(distance) - farScale) / ratio
  const signed = (positionM: number) => (positionM - station) * heading
  const haze = Math.max(0, (175 - visibility) / 175)

  function strip(left: number, right: number, from: number, to: number, fill: string | CanvasGradient) {
    ctx.beginPath()
    ctx.moveTo(xAt(left, from), yAt(from))
    ctx.lineTo(xAt(right, from), yAt(from))
    ctx.lineTo(xAt(right, to), yAt(to))
    ctx.lineTo(xAt(left, to), yAt(to))
    ctx.closePath()
    ctx.fillStyle = fill
    ctx.fill()
  }

  if (overhead) {
    ctx.fillStyle = '#1b3936'
    ctx.fillRect(0, 0, width, height)
  } else terrain(ctx, width, height, horizon, options.paired)
  const road = ctx.createLinearGradient(0, horizon, 0, height)
  road.addColorStop(0, '#4f5c6d')
  road.addColorStop(.58, '#273240')
  road.addColorStop(1, '#161f2a')
  strip(-edge - .58, edge + .58, near, viewRange, '#324354')
  strip(-edge - .23, edge + .23, near, viewRange, '#53616d')
  strip(-edge, edge, near, viewRange, road)
  if (layout.up && layout.down) {
    strip(centre - .06, centre + .06, near, viewRange, '#1b2533')
    strip(centre - .09, centre - .06, near, viewRange, '#aa976f')
    strip(centre + .06, centre + .09, near, viewRange, '#aa976f')
  }
  strip(-edge + .04, -edge + .09, near, viewRange, '#a4b5a3')
  strip(edge - .09, edge - .04, near, viewRange, '#a4b5a3')

  const warningColor = options.pairWarning === 'stop' ? colors.red : colors.amber
  if (options.paired) {
    const glow = options.pairWarning ? warningColor : '#7ae9dd'
    const path = ctx.createLinearGradient(0, horizon, 0, height)
    path.addColorStop(0, glow + '04')
    path.addColorStop(.72, glow + (options.pairWarning ? '4a' : '22'))
    path.addColorStop(1, glow + '00')
    strip(egoLane - .42, egoLane + .42, near, viewRange, path)
    for (const side of [-1, 1]) {
      const rail = side * (edge + .32)
      strip(rail - .032, rail + .032, near, viewRange, '#91a7bd')
      strip(rail - .012, rail + .012, near, viewRange, '#e0e9ff')
    }
  }
  const stripeInterval = options.paired ? 16 : 42
  const phase = ((station * heading) % stripeInterval + stripeInterval) % stripeInterval
  for (let start = Math.floor(near / stripeInterval) * stripeInterval - phase; start < viewRange; start += stripeInterval) {
    const from = Math.max(near, start)
    const to = Math.min(start + 17, viewRange)
    if (to <= from) continue
    if (options.paired) {
      const end = Math.min(start + 6, viewRange)
      if (end > from) {
        for (const side of [-1, 1]) {
          const line = egoLane + side * .44
          strip(line - .014, line + .014, from, end, options.pairWarning ? warningColor : '#a0e3e8ad')
        }
      }
    }
    for (let boundary = left + 1; boundary < right; boundary++) {
      if (boundary === median) continue
      const x = boundary * heading * laneUnit
      strip(x - .017, x + .017, from, to, '#aebacc')
    }
    for (const side of [-1, 1]) {
      const post = xAt(side * (edge + .38), from)
      const y = yAt(from)
      const size = 6 * scaleAt(from)
      ctx.fillStyle = '#acbfd0aa'
      ctx.fillRect(post, y - size, 2, size)
      ctx.fillStyle = side > 0 ? '#86b7fc' : '#e3b67b'
      ctx.fillRect(post - 1, y - size - 1, 4, 2)
    }
  }

  const fogTop = Math.max(0, horizon - 24)
  const groundFog = ctx.createLinearGradient(0, fogTop, 0, height)
  groundFog.addColorStop(0, 'rgba(172, 190, 210, 0)')
  groundFog.addColorStop((horizon - fogTop) / (height - fogTop), `rgba(172, 190, 210, ${.18 + haze * .49})`)
  groundFog.addColorStop(.72, 'rgba(172, 190, 210, 0)')
  ctx.fillStyle = groundFog
  ctx.fillRect(0, fogTop, width, height - fogTop)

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
    const gpsLabel = options.gpsLabels?.[car.id]
    const isEgo = car.id === ego.id
    const side = options.trafficSides?.[car.id]
    const lane = options.trafficSides ? side ?? 0 : lanePosition(car, layout) * heading
    const x = xAt(lane * laneUnit, distance)
    const y = yAt(distance)
    const size = side ? (overhead ? Math.min(.86, height / 480) : Math.min(1.05, width / 400) * scaleAt(distance)) :
      overhead ? Math.min(.95, height / 480) : options.paired
      ? Math.min(1.36, Math.max(.82, width / 480)) * (isEgo ? 1.12 : Math.sqrt(scaleAt(distance)))
      : carSize * scaleAt(distance) * (isEgo ? 1.12 : 1)
    const alert = alertById.get(car.id)
    const hazard = hazardById.get(car.id)
    const signal = options.pairWarning && !isEgo && !side ? warningColor :
      hazard ? colors[hazard.status === 'confirmed' ? 'red' : 'amber'] : alert ? colors[alert.level] : undefined
    const color = paint[car.id] ?? (isEgo ? '#a7cafa' : '#b9c6d5')
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(size, size)
    if (options.motionTime !== undefined && car.speedKmh > 0) {
      const phase = (options.motionTime * car.speedKmh / 36000) % 1
      const trail = ctx.createLinearGradient(0, 0, 0, 32)
      trail.addColorStop(0, color + 'a0')
      trail.addColorStop(1, color + '00')
      for (const side of [-1, 1]) {
        ctx.fillStyle = trail
        ctx.fillRect(side * 18, 2, 3, 31)
        ctx.fillStyle = color
        ctx.fillRect(side * 25, -20 + phase * 38, 1.6, 8)
      }
    }
    if (options.pairWarning && !isEgo && !side) {
      ctx.shadowColor = warningColor
      ctx.shadowBlur = 22
      ctx.fillStyle = warningColor + '88'
      ctx.beginPath()
      ctx.ellipse(0, -5, 33, 13, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.shadowBlur = 0
    }
    if (overhead) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.roundRect(-14, -42, 28, 48, 8)
      ctx.fill()
      ctx.fillStyle = '#162637'
      ctx.fillRect(-11, -34, 22, 9)
      ctx.fillRect(-11, -10, 22, 7)
      ctx.fillStyle = signal ?? '#ef8096'
      ctx.fillRect(-12, 1, 24, 3)
    } else body(ctx, color, isEgo, car.direction !== ego.direction, gpsLabel === undefined ? car.speedKmh === 0 : gpsLabel === '0')
    if (signal) {
      ctx.strokeStyle = signal
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(-26, -49, 52, 55, 8)
      ctx.stroke()
    }
    ctx.restore()
    hits.push({ id: car.id, x, y: y - size * 21, radiusX: Math.max(12, size * 23), radiusY: Math.max(12, size * 24) })

    if (!side && (isEgo || hazard || (distance >= 0 && distance < viewRange * .64))) {
      const label = options.paired ? `${t(car.id)}  ·  ${gpsLabel ?? car.speedKmh} km/h`
        : isEgo ? `${car.id}  ·  ${car.speedKmh} km/h`
        : hazard ? `${t('Stopped')} · ${Math.abs(Math.round(distance))} m`
        : `${car.id}  ·  ${Math.round(distance)} m`
      const labelY = isEgo ? Math.min(height - 13, y + 23) : y - size * 46 - 12
      ctx.font = `${isEgo ? '700 12px' : '600 10px'} ui-monospace, monospace`
      const labelWidth = ctx.measureText(label).width
      ctx.fillStyle = '#111c2be8'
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
