import { pairMotion } from './types'

export const speeds = [54, 72, 90, 108] as const
export type Traffic = { count: number; flow: 'mixed' | 'parallel'; speed: number }
export const initialTraffic: Traffic = { count: 2, flow: 'mixed', speed: 90 }

export function parseTraffic(input: unknown): Traffic | undefined {
  if (!input || typeof input !== 'object') return
  const { count, flow, speed } = input as Traffic
  if (!Number.isInteger(count) || count < 2 || count > 10 ||
      (flow !== 'mixed' && flow !== 'parallel') || !speeds.some(value => value === speed)) return
  return { count, flow, speed }
}

// Both clients use the server simulation clock. Recycle cars outside the pair's lane.
export function nearbyCars(config: Traffic, timeMs: number, sinceStop: number | null) {
  const seconds = timeMs / 1000
  const travelled = sinceStop == null ? seconds * 20 :
    Math.max(0, timeMs - sinceStop) / 1000 * 20 +
    pairMotion(Math.max(0, sinceStop - timeMs)).gap - pairMotion(sinceStop).gap
  return Array.from({ length: config.count - 2 }, (_, i) => {
    const side = i % 2 ? -1 : 1
    const opposite = side === 1 && config.flow === 'mixed'
    const start = 15 + Math.floor(i / 2) * 38 + (i % 2) * 19
    const offset = start + (opposite ? -1 : 1) * seconds * config.speed / 3.6 - travelled
    return { id: 'Traffic-' + i, side, opposite, distance: ((offset % 152) + 152) % 152 }
  })
}
