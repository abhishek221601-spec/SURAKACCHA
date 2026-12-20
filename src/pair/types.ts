import type { Alert } from '../core/types'
import type { Simulation } from '../sim/simulator'

export type PairAction = 'brake' | 'reset'
export const PAIR_LEAD = 'Leader'
export const PAIR_FOLLOWER = 'Chaser'
// Requested private-course test radius, not a validated stopping distance.
export const ALERT_RADIUS_M = 200

// Both cars cruise at 72 km/h. After the leader stops, the chaser reacts
// for one second and decelerates uniformly over five seconds.
export function pairMotion(elapsedMs: number | null) {
  const seconds = Math.max(0, elapsedMs ?? 0) / 1000
  const braking = Math.min(5, Math.max(0, seconds - 1))
  const travelled = 20 * Math.min(seconds, 1) + 20 * braking - 2 * braking ** 2
  return { lead: elapsedMs === null ? 20 : 0, follower: 20 - 4 * braking, gap: 100 - travelled }
}

export type PairSnapshot = {
  revision: number
  state: Simulation
  alerts: Alert[]
  followerOnline: boolean
  phase: 'ready' | 'running' | 'finished'
  warning: (Alert & { atMs: number }) | null
}

export type NewPair = { id: string; hostKey: string; snapshot: PairSnapshot }
