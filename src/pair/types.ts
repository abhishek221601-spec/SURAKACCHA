import type { Alert } from '../core/types'
import type { Simulation } from '../sim/simulator'

export type PairAction = 'brake' | 'reset'
export const PAIR_LEAD = 'Lead'
export const PAIR_FOLLOWER = 'Car A'

export type PairSnapshot = {
  revision: number
  state: Simulation
  alerts: Alert[]
  followerOnline: boolean
  phase: 'ready' | 'running' | 'finished'
  warning: (Alert & { atMs: number }) | null
}

export type NewPair = { id: string; hostKey: string; snapshot: PairSnapshot }
