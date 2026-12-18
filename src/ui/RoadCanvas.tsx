import { useEffect, useRef } from 'react'
import { ROAD_M, type Simulation } from '../sim/simulator'
import type { Alert } from '../core/types'

export const alertColors = { green: '#5de2bd', amber: '#ffcb6b', red: '#ff777d' }

type Props = { state: Simulation; alerts: Alert[]; selected: string }

function drawRoad(ctx: CanvasRenderingContext2D, width: number, { state, alerts, selected }: Props) {
  const pad = width < 500 ? 20 : 32
  const span = width - 2 * pad
  const x = (position: number) => pad + position / ROAD_M * span
  const lane = { up: 112, down: 207 }
  ctx.clearRect(0, 0, width, 280)
  ctx.font = '11px system-ui'
  ctx.fillStyle = '#9cabb6'
  ctx.fillText('UPBOUND  →', pad, 26)
  ctx.fillText('←  DOWNBOUND', pad, 172)
  for (const y of Object.values(lane)) {
    ctx.fillStyle = '#202c36'
    ctx.fillRect(pad, y - 20, span, 40)
    ctx.strokeStyle = '#3a4955'
    ctx.strokeRect(pad, y - 20, span, 40)
    ctx.strokeStyle = '#53626e'
    ctx.setLineDash([8, 9])
    ctx.beginPath()
    ctx.moveTo(pad, y)
    ctx.lineTo(width - pad, y)
    ctx.stroke()
    ctx.setLineDash([])
  }

  for (const zone of state.zones) {
    const left = x(zone.fromM)
    const zoneWidth = x(zone.toM) - left
    const zoneLanes = zone.direction ? [lane[zone.direction]] : Object.values(lane)
    ctx.fillStyle = '#ffcb6b29'
    for (const y of zoneLanes) ctx.fillRect(left, y - 20, zoneWidth, 40)
    ctx.fillStyle = '#ffcb6b'
    ctx.textAlign = 'center'
    ctx.fillText('TOLL ZONE', left + zoneWidth / 2, 151)
    ctx.textAlign = 'start'
  }

  for (const incident of state.incidents) {
    if (incident.status !== 'confirmed' && incident.status !== 'pending') continue
    const y = lane[incident.direction]
    const px = x(incident.positionM)
    ctx.fillStyle = incident.status === 'confirmed' ? alertColors.red : alertColors.amber
    ctx.fillRect(px - 1, y - 24, 2, 48)
    ctx.beginPath()
    ctx.moveTo(px, y - 36)
    ctx.lineTo(px - 6, y - 24)
    ctx.lineTo(px + 6, y - 24)
    ctx.fill()
  }

  const byId = new Map(alerts.map(alert => [alert.vehicleId, alert]))
  const labelRows = { up: [-Infinity, -Infinity], down: [-Infinity, -Infinity] }
  const ordered = [...state.vehicles].sort((a, b) => a.positionM - b.positionM)
  for (const car of ordered) {
    const alert = byId.get(car.id)
    const px = x(car.positionM)
    const y = lane[car.direction] + (car.direction === 'up' ? 8 : -8)
    const color = alert ? alertColors[alert.level] : '#a4b7c5'
    const sign = car.direction === 'up' ? 1 : -1
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(px - 10, y - 5, 20, 10, 3)
    ctx.fill()
    ctx.fillStyle = '#182630'
    ctx.fillRect(px + sign * 3 - 2, y - 4, 4, 8)
    if (selected === car.id) {
      ctx.strokeStyle = '#f3f6f7'
      ctx.strokeRect(px - 13, y - 8, 26, 16)
    }

    const label = `${car.id} · ${car.speedKmh} km/h${alert ? ` · ${Math.round(alert.distanceM)} m` : ''}`
    const textWidth = ctx.measureText(label).width
    const left = Math.max(4, Math.min(width - textWidth - 4, px - textWidth / 2))
    const row = labelRows[car.direction].findIndex(end => left >= end + 6)
    if (row === -1) continue
    labelRows[car.direction][row] = left + textWidth
    ctx.fillStyle = color
    ctx.fillText(label, left, car.direction === 'up' ? 56 + row * 16 : 246 + row * 16)
  }

  ctx.fillStyle = '#8193a3'
  ctx.textAlign = 'center'
  for (let km = 0; km <= 3; km++) ctx.fillText(`${km} km`, x(km * 1000), 151 + (km === 2 ? 15 : 0))
  ctx.textAlign = 'start'
}

export function RoadCanvas(props: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef(props)
  current.current = props
  const redraw = useRef(() => {})

  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext('2d')
    if (!element || !ctx) return
    const render = () => {
      const width = element.clientWidth
      if (!width) return
      const ratio = window.devicePixelRatio || 1
      const pixels = Math.round(width * ratio)
      if (element.width !== pixels || element.height !== Math.round(280 * ratio)) {
        element.width = pixels
        element.height = Math.round(280 * ratio)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      drawRoad(ctx, width, current.current)
    }
    redraw.current = render
    const observer = new ResizeObserver(render)
    observer.observe(element)
    render()
    return () => observer.disconnect()
  }, [])

  useEffect(() => { redraw.current() }, [props])
  return <canvas ref={canvas} className="road" aria-label="Simulated two-carriageway highway. The live vehicle table has the same measurements." />
}
