const randomUUID = () => globalThis.crypto.randomUUID()
import { initialTraffic, parseTraffic, type Traffic } from '../src/pair/traffic'
import { ALERT_RADIUS_M, pairMotion } from '../src/pair/types'
import { IMPACT_WINDOW_MS, REQUIRED_DRIVERS } from '../src/pair/impact'
import { confirmImpact, impactStatus, type Impact } from './impact'

export type Fix = { lat: number; lon: number; speed: number | null; heading: number | null; accuracy: number; time: number }
type Role = 'lead' | 'follower'
export type Room = {
  id: string
  expires: number
  version: number
  keys: { lead: string; invite?: string; follower?: string; host?: string; leadInvite?: string }
  seen?: Partial<Record<Role, number>>
  demo?: boolean
  traffic?: Traffic
  trafficStart?: number
  witnesses?: string[]
  impact?: Impact
  stoppedAt?: number
  guidedAt?: number
  lead?: Fix
  follower?: Fix
  estimates?: Partial<Record<Role, { anchor: Fix; speed?: number }>>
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
  sweep.unref?.()
  return {
    async get(id) { return structuredClone(rooms.get(id)) },
    async put(room) {
      if ((!room.version && rooms.size >= 100) || (rooms.get(room.id)?.version ?? -1) !== room.version - 1) return false
      rooms.set(room.id, structuredClone(room))
      return true
    },
  }
}

function recent(fix: Fix | undefined, now: number): fix is Fix {
  return !!fix && now - fix.time <= 15000 && fix.time <= now + 500
}

function measured(fix: Fix | undefined): fix is Fix & { speed: number } {
  return !!fix && fix.speed !== null && fix.accuracy <= 20
}

function parseFix(value: unknown, now: number): Fix | undefined {
  if (!value || typeof value !== 'object') return
  const { lat, lon, speed, heading, accuracy, time } = value as Fix
  if (![lat, lon, accuracy, time].every(Number.isFinite) || Math.abs(lat) > 90 ||
      Math.abs(lon) > 180 || accuracy < 0 || accuracy > 100 ||
      (speed !== null && (!Number.isFinite(speed) || speed < 0 || speed > 80)) ||
      (heading !== null && (!Number.isFinite(heading) || heading < 0 || heading >= 360))) return
  const fix = { lat, lon, speed, heading, accuracy, time }
  if (recent(fix, now)) return fix
}

const rad = Math.PI / 180
function displacement(a: Fix, b: Fix) {
  const north = (a.lat - b.lat) * rad * 6371000
  const east = ((a.lon - b.lon + 540) % 360 - 180) * rad * 6371000 * Math.cos((a.lat + b.lat) * rad / 2)
  return { north, east, gap: Math.hypot(north, east) }
}

// Display-only fallback. Never feed position-derived speeds into the alert detector.
function estimate(room: Room, role: Role, fix: Fix | undefined) {
  room.estimates ??= {}
  if (!fix || fix.speed !== null || fix.accuracy > 20) {
    delete room.estimates[role]
    return
  }
  const sample = room.estimates[role]
  if (!sample || fix.time - sample.anchor.time > 10000) {
    room.estimates[role] = { anchor: fix }
    return
  }
  const seconds = (fix.time - sample.anchor.time) / 1000
  if (seconds < 2) return
  const { gap } = displacement(fix, sample.anchor)
  sample.speed = undefined
  if (gap > fix.accuracy + sample.anchor.accuracy && gap / seconds <= 80) {
    sample.speed = gap / seconds
    sample.anchor = fix
  }
}

function update(room: Room, role: Role, fix: Fix | undefined) {
  const previous = room[role]
  if (fix && previous && fix.time <= previous.time) return
  room[role] = fix
  estimate(room, role, fix)
  if (role !== 'lead') return
  if (!measured(fix) || !measured(previous) || fix.time - previous.time > 3000) {
    room.direction = undefined
    room.event = undefined
  }
  if (!measured(fix)) return
  if (fix.speed >= 2) room.direction = fix.heading ?? undefined
  if (!measured(previous)) return
  const seconds = (fix.time - previous.time) / 1000
  const drop = previous.speed - fix.speed
  // Pilot heuristics only. GPS gives ground speed, not brake state.
  if (seconds >= .4 && seconds <= 3 && drop >= 2 && drop / seconds >= 1.5) {
    room.event = { time: fix.time, kind: fix.speed <= 1 ? 'stop' : 'slow' }
  } else if (room.event && fix.speed <= 1 && fix.time - room.event.time <= 4000) {
    room.event.kind = 'stop'
  } else if (drop < -1) room.event = undefined
}

function presence(room: Room, now: number) {
  const state = (role: Role) => {
    if (role === 'lead' ? room.keys.leadInvite : !room.keys.follower) return 'waiting'
    const seen = room.seen?.[role]
    return seen !== undefined && now - seen < 5500 ? 'online' : 'offline'
  }
  return { lead: state('lead'), follower: state('follower') }
}

// Derive the whole sequence from one clock, even if a screen misses a poll.
function guidedReport(start: number, now: number) {
  let impact: Impact | undefined
  for (let slot = 0; slot < REQUIRED_DRIVERS; slot++) {
    const time = start + 12000 + slot * 2000
    if (time > now) break
    const next = confirmImpact(impact, { lat: 0, lon: 0, time }, slot, String(slot), time, true)
    if (typeof next === 'string') break
    impact = next
  }
  return impactStatus(impact, now)
}

function snapshot(room: Room, now: number) {
  const phones = presence(room, now)
  const remainingMs = room.expires - now
  const joined = !!room.keys.follower && !room.keys.leadInvite
  if (room.demo) {
    const stoppedAt = room.guidedAt === undefined ? room.stoppedAt :
      now >= room.guidedAt + 4000 ? room.guidedAt + 4000 : undefined
    return {
      remainingMs, phones, joined, now, demo: true, accuracy: {}, estimated: {}, aligned: true, synchronized: true,
      guided: room.guidedAt !== undefined,
      traffic: room.traffic ?? initialTraffic,
      trafficMs: now - (room.trafficStart ?? now),
      ...pairMotion(stoppedAt === undefined ? null : now - stoppedAt),
      event: stoppedAt === undefined ? undefined : { time: stoppedAt, kind: 'stop' },
    }
  }
  const a = recent(room.lead, now) ? room.lead : undefined
  const b = recent(room.follower, now) ? room.follower : undefined
  const speeds = {
    lead: a?.speed ?? null, follower: b?.speed ?? null, joined, phones, now, remainingMs,
    accuracy: { lead: a?.accuracy ?? null, follower: b?.accuracy ?? null },
    estimated: {
      lead: a && room.estimates?.lead?.speed,
      follower: b && room.estimates?.follower?.speed,
    },
    oldest: Math.min(a?.time ?? now, b?.time ?? now),
  }
  if (!a || !b) return { ...speeds, gap: null }
  const { north, east, gap } = displacement(a, b)
  const bearing = Math.atan2(east, north)
  const synchronized = Math.abs(a.time - b.time) <= 1500
  const aligned = synchronized && now - speeds.oldest <= 3500 && measured(a) && measured(b) &&
    b.heading !== null && room.direction !== undefined && b.speed >= 2 &&
    Math.cos(b.heading * rad - bearing) > .94 && Math.cos(room.direction * rad - bearing) > .94 &&
    gap > a.accuracy + b.accuracy
  const event = aligned && gap <= ALERT_RADIUS_M && room.event && now - room.event.time <= 4500 ? room.event : undefined
  return { ...speeds, gap, aligned, event, synchronized }
}

export async function live(rooms: Rooms, input: unknown, now = Date.now()) {
  const fail = { status: 403, data: { error: 'Session unavailable' } }
  if (!input || typeof input !== 'object') return fail
  const { action, id, key, fix, device, detected } = input as Record<string, unknown>
  if (action === 'create' || action === 'host') {
    const room: Room = { id: randomUUID(), keys: { lead: randomUUID(), invite: randomUUID() },
      expires: now + 15 * 60000, version: 0 }
    if (action === 'host') {
      room.keys.host = randomUUID()
      room.keys.leadInvite = randomUUID()
      room.demo = 'demo' in input && input.demo === true
      if (room.demo) room.trafficStart = now
      if (!room.demo) room.witnesses = Array.from({ length: REQUIRED_DRIVERS - 2 }, () => randomUUID())
    }
    if (await rooms.put(room)) return { status: 201, data: {
      id: room.id, key: room.keys.host ?? room.keys.lead, invite: room.keys.invite, leadInvite: room.keys.leadInvite,
      witnesses: room.witnesses,
    } }
    return { status: 503, data: {} }
  }
  if (typeof id !== 'string' || id.length !== 36 || typeof key !== 'string' || key.length !== 36) return fail
  for (let attempt = 0; attempt < 4; attempt++) {
    const room = await rooms.get(id)
    if (!room || room.expires <= now) return fail
    room.version++
    if (action === 'join') {
      const lead = 'seat' in input && input.seat === 'lead'
      if (Boolean(room.demo) !== ('demo' in input && input.demo === true)) return fail
      if (key !== (lead ? room.keys.leadInvite : room.keys.invite)) return fail
      const role = lead ? 'lead' : 'follower'
      if (lead) delete room.keys.leadInvite
      else delete room.keys.invite
      room.keys[role] = randomUUID()
      if (await rooms.put(room)) return { status: 200, data: { id, key: room.keys[role] } }
      continue
    }
    const host = key === room.keys.host
    if (host && action === 'observe') return { status: 200, data: {
      ...snapshot(room, now), impact: room.guidedAt === undefined
        ? impactStatus(room.impact, now) : guidedReport(room.guidedAt, now),
    } }
    if (host && action === 'reinvite') {
      const role = 'seat' in input && input.seat
      if (role !== 'lead' && role !== 'follower') return fail
      if (presence(room, now)[role] === 'online') return fail
      const invite = randomUUID()
      if (role === 'lead') {
        room.keys.lead = randomUUID()
        room.keys.leadInvite = invite
        delete room.direction
      } else {
        delete room.keys.follower
        room.keys.invite = invite
      }
      delete room[role]
      delete room.seen?.[role]
      delete room.estimates?.[role]
      delete room.event
      if (await rooms.put(room)) return { status: 200, data: { invite } }
      continue
    }
    if (action === 'impact' || action === 'demoImpact') {
      let result: Impact | string
      if (action === 'demoImpact') {
        if (!host || !room.demo || room.guidedAt !== undefined) return fail
        const slot = impactStatus(room.impact, now).count
        result = confirmImpact(room.impact, { lat: 0, lon: 0, time: now }, slot, String(slot), now, true)
      } else {
        if (!room.witnesses || room.demo || typeof device !== 'string' || !/^[a-f0-9-]{36}$/.test(device)) return fail
        const slot = [room.keys.lead, room.keys.follower, ...room.witnesses].indexOf(key)
        if (slot < 0) return fail
        const point = parseFix(fix, typeof detected === 'number' ? detected : now)
        if (typeof detected !== 'number' || !Number.isSafeInteger(detected) || detected > now + 500 ||
          now - detected > IMPACT_WINDOW_MS || !measured(point) || point.speed < 2 ||
          Math.abs(point.time - detected) > 3500) return { status: 400, data: { error: 'invalid' } }
        result = confirmImpact(room.impact, point, slot, device, now, false)
      }
      if (typeof result === 'string') return { status: 200, data: { error: result, count: impactStatus(room.impact, now).count } }
      room.impact = result
      if (await rooms.put(room)) return { status: 200, data: { count: result.voters.length } }
      continue
    }
    if (host && room.demo && action === 'traffic') {
      const traffic = parseTraffic('traffic' in input && input.traffic)
      if (!traffic) return { status: 400, data: { error: 'Invalid traffic options' } }
      room.traffic = traffic
      room.trafficStart = now
      if (await rooms.put(room)) return { status: 200, data: snapshot(room, now) }
      continue
    }
    if (host && room.demo && (action === 'stop' || action === 'reset' || action === 'guide')) {
      if (action === 'stop' && room.guidedAt !== undefined) return fail
      if (action === 'guide' && room.expires - now < 22000) return fail
      room.guidedAt = action === 'guide' ? now : undefined
      room.stoppedAt = action === 'stop' ? now : undefined
      if (action !== 'stop') room.trafficStart = now
      if (action !== 'stop') delete room.impact
      if (await rooms.put(room)) return { status: 200, data: snapshot(room, now) }
      continue
    }
    const role = key === room.keys.lead ? 'lead' : key === room.keys.follower ? 'follower' : null
    if (!role && !host) return fail
    if (action === 'end') {
      room.expires = now
      delete room.lead
      delete room.follower
      delete room.estimates
      delete room.impact
      delete room.witnesses
      delete room.event
    } else if (role && action === 'sync') {
      room.seen ??= {}
      room.seen[role] = now
      if (!room.demo) update(room, role, parseFix(fix, now))
    } else return fail
    if (await rooms.put(room)) return { status: 200, data: snapshot(room, now) }
  }
  return { status: 503, data: {} }
}
