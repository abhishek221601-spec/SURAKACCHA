import { randomUUID } from 'node:crypto'
import { PAIR_FOLLOWER, PAIR_LEAD, type NewPair, type PairAction, type PairSnapshot } from '../src/pair/types'
import { pairMotion } from '../src/pair/types'
import { applyAction, createSimulation, makeVehicle, nearestAlerts, simulateStep, STEP_MS } from '../src/sim/simulator'

const vehicles = [makeVehicle(PAIR_LEAD, 1500, 72), makeVehicle(PAIR_FOLLOWER, 1400, 72)]
const ROOM_LIFETIME_MS = 30 * 60 * 1000
const MAX_ROOMS = 100
const RUN_MS = 6_000
const FOLLOWER_GRACE_MS = 3500

type Room = {
  hostKey: string
  expires: number
  started: number | null
  followerSeen: number | null
  revision: number
  state: PairSnapshot['state']
  alerts: PairSnapshot['alerts']
  warning: PairSnapshot['warning']
}

export class PairRooms {
  private readonly rooms = new Map<string, Room>()

  constructor(private readonly time = Date.now) {}

  create(): NewPair | null {
    const now = this.time()
    for (const [id, room] of this.rooms) if (room.expires <= now) this.rooms.delete(id)
    if (this.rooms.size >= MAX_ROOMS) return null
    const id = randomUUID()
    const hostKey = randomUUID()
    const room: Room = {
      hostKey, expires: now + ROOM_LIFETIME_MS, started: null, followerSeen: null,
      revision: 0, state: createSimulation(vehicles), alerts: [], warning: null,
    }
    this.rooms.set(id, room)
    return { id, hostKey, snapshot: this.snapshot(room, now) }
  }

  read(id: string, hostKey?: string): PairSnapshot | null {
    const now = this.time()
    const room = this.activeRoom(id, now)
    if (!room) return null
    if (hostKey !== room.hostKey) room.followerSeen = now
    return this.snapshot(room, now)
  }

  act(id: string, hostKey: string, action: PairAction): PairSnapshot | 'forbidden' | null {
    const now = this.time()
    const room = this.activeRoom(id, now)
    if (!room) return null
    if (hostKey !== room.hostKey) return 'forbidden'
    if (action === 'reset') {
      room.started = null
      room.state = createSimulation(vehicles)
      room.alerts = []
      room.warning = null
    } else if (room.started === null) {
      room.started = now
      room.state = applyAction(room.state, { type: 'stop', id: PAIR_LEAD })
      const leader = room.state.vehicles[0]
      room.state.reports.push({
        id: 'leader-stop', reporterId: PAIR_LEAD, reportedAt: 0,
        positionM: leader.positionM, direction: leader.direction,
      })
    }
    return this.snapshot(room, now)
  }

  private activeRoom(id: string, now: number) {
    const room = this.rooms.get(id)
    if (room && room.expires <= now) {
      this.rooms.delete(id)
      return undefined
    }
    return room
  }

  private snapshot(room: Room, now: number): PairSnapshot {
    const elapsed = room.started === null ? 0 : Math.min(RUN_MS, now - room.started)
    while (room.state.now + STEP_MS <= elapsed) {
      let state = simulateStep(room.state)
      const motion = pairMotion(state.now)
      state.vehicles[1].speedKmh = Math.round(motion.follower * 3.6)
      state.vehicles[1].positionM = state.vehicles[0].positionM - motion.gap
      if (state.now === 200) {
        state = applyAction(state, { type: 'report', targetId: PAIR_LEAD, reporterId: PAIR_FOLLOWER })
      }
      room.state = state
      room.alerts = nearestAlerts(state)
      const alert = room.alerts.find(item => item.vehicleId === PAIR_FOLLOWER && item.level !== 'green')
      if (alert && !room.warning) room.warning = { ...alert, atMs: state.now }
    }
    return {
      revision: ++room.revision,
      state: room.state,
      alerts: room.alerts,
      phase: room.started === null ? 'ready' : room.state.now >= RUN_MS ? 'finished' : 'running',
      followerOnline: room.followerSeen !== null && now - room.followerSeen < FOLLOWER_GRACE_MS,
      warning: room.warning,
    }
  }
}
