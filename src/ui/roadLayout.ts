import type { Direction, Vehicle } from '../core/types'

export type RoadLayout = Record<Direction, number>
export const DEFAULT_LAYOUT: RoadLayout = { up: 2, down: 2 }
export const MAX_LANES = 8
export const CAR_COLORS = ['#9eeed0', '#7cb7fc', '#c7a6ff', '#ffd58c', '#ffadd1', '#dce8e4'] as const
export type CarColor = typeof CAR_COLORS[number]

export function roadBounds(layout: RoadLayout) {
  const edge = (layout.up + layout.down) / 2
  return { left: -edge, median: -edge + layout.up, right: edge }
}

export function lanePosition(car: Vehicle, layout: RoadLayout) {
  const { left, median } = roadBounds(layout)
  const slot = [...car.id].reduce((sum, char) => sum + char.charCodeAt(0), 0) % Math.max(1, layout[car.direction])
  return (car.direction === 'up' ? left : median) + slot + .5
}
