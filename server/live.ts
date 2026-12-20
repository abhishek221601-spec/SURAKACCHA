import { randomUUID } from 'node:crypto'

export type Fix = { lat: number; lon: number; speed: number; heading: number | null; accuracy: number; time: number }
type Role = 'lead' | 'follower'
export type Room = {
  id: string
  expires: number
  version: number
  keys: { lead: string; invite?: string; follower?: string }
  lead?: Fix
  follower?: Fix
  direction?: number
  event?: { time: number; kind: 'stop' | 'slow' }
}

export interface Rooms {
  get(id: string): Promise<Room | undefined>
  put(room: Room): Promise<boolean>
}

export function memoryRooms(): Rooms {
  const rooms = new Map<string, Room>()
  const sweep = setInterval(() => {
    for (const [id, room] of rooms) if (room.expires <= Date.now()) rooms.delete(id)
  }, 10000)
  sweep.unref()
  return {
    async get(id) { return structuredClone(rooms.get(id)) },
    async put(room) {
      if ((!room.version && rooms.size >= 100) || (rooms.get(room.id)?.version ?? -1) !== room.version - 1) return false
      rooms.set(room.id, structuredClone(room))
      return true
    },
  }
}

function fresh(fix: Fix | undefined, now: number): fix is Fix {
  return !!fix && now - fix.time <= 3500 && fix.time <= now + 500
}

function parseFix(value: unknown, now: number): Fix | undefined {
  if (!value || typeof value !== 'object') return
  const { lat, lon, speed, heading, accuracy, time } = value as Fix
  if (![lat, lon, speed, accuracy, time].every(Number.isFinite) || Math.abs(lat) > 90 ||
      Math.abs(lon) > 180 || speed < 0 || speed > 80 || accuracy < 0 || accuracy > 20 ||
      (heading !== null && (!Number.isFinite(heading) || heading < 0 || heading >= 360))) return
  const fix = { lat, lon, speed, heading, accuracy, time }
  if (fresh(fix, now)) return fix
}

function update(room: Room, role: Role, fix: Fix | undefined) {
  const previous = room[role]
  if (fix && previous && fix.time <= previous.time) return
  room[role] = fix
  if (role !== 'lead') return
  if (!fix || !previous || fix.time - previous.time > 3000) {
    room.direction = undefined
    room.event = undefined
  }
  if (!fix) return
  if (fix.speed >= 2) room.direction = fix.heading ?? undefined
  if (!previous) return
  const seconds = (fix.time - previous.time) / 1000
  const drop = previous.speed - fix.speed
  // Pilot heuristics only. GPS gives ground speed, not brake state.
  if (seconds >= .4 && seconds <= 3 && drop >= 2 && drop / seconds >= 1.5) {
    room.event = { time: fix.time, kind: fix.speed <= 1 ? 'stop' : 'slow' }
  } else if (room.event && fix.speed <= 1 && fix.time - room.event.time <= 4000) {
    room.event.kind = 'stop'
  } else if (drop < -1) room.event = undefined
}

const rad = Math.PI / 180
function snapshot(room: Room, now: number) {
  const a = fresh(room.lead, now) ? room.lead : undefined
  const b = fresh(room.follower, now) ? room.follower : undefined
  const speeds = { lead: a?.speed ?? null, follower: b?.speed ?? null, joined: !!room.keys.follower, now }
  if (!a || !b || Math.abs(a.time - b.time) > 1500) return { ...speeds, gap: null }
  const north = (a.lat - b.lat) * rad * 6371000
  const east = ((a.lon - b.lon + 540) % 360 - 180) * rad * 6371000 * Math.cos((a.lat + b.lat) * rad / 2)
  const gap = Math.hypot(north, east)
  const bearing = Math.atan2(east, north)
  const aligned = b.heading !== null && room.direction !== undefined && b.speed >= 2 &&
    Math.cos(b.heading * rad - bearing) > .94 && Math.cos(room.direction * rad - bearing) > .94 &&
    gap > a.accuracy + b.accuracy
  const event = aligned && gap <= 150 && room.event && now - room.event.time <= 4500 ? room.event : undefined
  return { ...speeds, gap, aligned, event, oldest: Math.min(a.time, b.time) }
}

export async function live(rooms: Rooms, input: unknown, now = Date.now()) {
  const fail = { status: 403, data: { error: 'Session unavailable' } }
  if (!input || typeof input !== 'object') return fail
  const { action, id, key, fix } = input as Record<string, unknown>
  if (action === 'create') {
    const room: Room = { id: randomUUID(), keys: { lead: randomUUID(), invite: randomUUID() },
      expires: now + 15 * 60000, version: 0 }
    if (await rooms.put(room)) return { status: 201, data: { id: room.id, key: room.keys.lead, invite: room.keys.invite } }
    return { status: 503, data: {} }
  }
  if (typeof id !== 'string' || id.length !== 36 || typeof key !== 'string' || key.length !== 36) return fail
  for (let attempt = 0; attempt < 4; attempt++) {
    const room = await rooms.get(id)
    if (!room || room.expires <= now) return fail
    room.version++
    if (action === 'join' && key === room.keys.invite) {
      delete room.keys.invite
      room.keys.follower = randomUUID()
      if (await rooms.put(room)) return { status: 200, data: { id, key: room.keys.follower } }
      continue
    }
    const role = key === room.keys.lead ? 'lead' : key === room.keys.follower ? 'follower' : null
    if (!role || (action !== 'sync' && action !== 'end')) return fail
    if (action === 'end') {
      room.expires = now
      delete room.lead
      delete room.follower
      delete room.event
    } else {
      update(room, role, parseFix(fix, now))
    }
    if (await rooms.put(room)) return { status: 200, data: snapshot(room, now) }
  }
  return { status: 503, data: {} }
}
