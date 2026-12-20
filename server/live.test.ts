import { expect, it } from 'vitest'
import { live, memoryRooms } from './live'

it('runs the guided simulation from server time and keeps the draft on the host', async () => {
  const rooms = memoryRooms()
  const { id, key, invite } = (await live(rooms, { action: 'host', demo: true }, 0)).data as Record<string, string>
  const phone = (await live(rooms, { action: 'join', demo: true, id, key: invite }, 0)).data as { key: string }
  const host = (action: string, time: number) => live(rooms, { action, id, key }, time)
  expect((await live(rooms, { action: 'guide', id, key: phone.key }, 0)).status).toBe(403)
  expect((await host('guide', 0)).data).toMatchObject({ guided: true, lead: 20 })
  expect((await host('observe', 3999)).data).toMatchObject({ lead: 20 })
  expect((await host('observe', 4000)).data).toMatchObject({ lead: 0, event: { kind: 'stop' } })
  expect((await host('demoImpact', 5000)).status).toBe(403)
  expect((await host('observe', 10000)).data).toMatchObject({ follower: 0, impact: { count: 0 } })
  expect((await host('observe', 19999)).data).toMatchObject({ impact: { count: 4, preview: undefined } })
  expect((await host('observe', 20000)).data).toMatchObject({ impact: { count: 5, preview: expect.stringContaining('Simulated exercise') } })
  const sync = await live(rooms, { action: 'sync', id, key: phone.key }, 21000)
  expect(sync.data).not.toHaveProperty('impact')
  expect((await host('guide', 22000)).data).toMatchObject({ guided: true, lead: 20 })
  await host('reset', 23000)
  expect((await host('observe', 50000)).data).toMatchObject({ guided: false, lead: 20, impact: { count: 0 } })
  expect((await host('guide', 899000)).status).toBe(403)
  const gps = (await live(rooms, { action: 'host' }, 0)).data as { id: string; key: string }
  expect((await live(rooms, { action: 'guide', id: gps.id, key: gps.key }, 0)).status).toBe(403)
})

it('pairs two distinct phones with one computer, tracks presence and synchronizes a simulated stop', async () => {
  const rooms = memoryRooms()
  const call = async (body: object, time = 1000) => live(rooms, body, time)
  const created = await call({ action: 'host', demo: true })
  const { id, key, leadInvite, invite } = created.data as Record<string, string>
  const host = { id, key }
  expect((await call({ ...host, action: 'observe' })).data).toMatchObject({ phones: { lead: 'waiting', follower: 'waiting' } })
  const join = { action: 'join', id, demo: true }
  expect((await call({ ...join, key: invite, seat: 'lead' })).status).toBe(403)
  const lead = (await call({ ...join, key: leadInvite, seat: 'lead' })).data as { key: string }
  const follower = (await call({ ...join, key: invite })).data as { key: string }
  expect((await call({ ...join, key: invite })).status).toBe(403)
  expect((await call({ ...lead, id, action: 'stop' })).status).toBe(403)
  for (const phone of [lead, follower]) await call({ ...phone, id, action: 'sync' })
  expect((await call({ ...host, action: 'stop' })).data).toMatchObject({ gap: 100, phones: { lead: 'online', follower: 'online' } })
  for (const phone of [lead, follower]) {
    expect((await call({ ...phone, id, action: 'sync' }, 7000)).data).toMatchObject({ gap: 30, lead: 0, follower: 0, event: { kind: 'stop' } })
  }
  expect((await call({ ...host, action: 'reset' }, 14000)).data).toMatchObject({ gap: 100, lead: 20, phones: { lead: 'offline' } })
})

it('keeps GPS sessions separate from simulation controls', async () => {
  const rooms = memoryRooms()
  const { id, key, leadInvite } = (await live(rooms, { action: 'host' })).data as Record<string, string>
  expect((await live(rooms, { id, key, action: 'stop' })).status).toBe(403)
  expect((await live(rooms, { id, key: leadInvite, action: 'join', seat: 'lead', demo: true })).status).toBe(403)
})

async function pair() {
  const rooms = memoryRooms()
  const now = 100000
  const created = await live(rooms, { action: 'create' }, now)
  const { id, key, invite } = created.data as { id: string; key: string; invite: string }
  const join = { action: 'join', id, key: invite }
  const follower = (await live(rooms, join, now)).data as { key: string }
  const lead = { action: 'sync', id, key }
  const rear = { action: 'sync', id, key: follower.key }
  const fix = { lat: 0, lon: 0, speed: 12, heading: 0, accuracy: 4, time: now }
  const front = { ...fix, lat: 100 / 111195 }
  await live(rooms, { ...lead, fix: front }, now)
  return { rooms, lead, rear, join, now, fix, front }
}

it('reports a 100 m stop without returning positions or keys and clears stale data', async () => {
  const { rooms, lead, rear, now, fix, front } = await pair()
  const time = now + 1000
  await live(rooms, { ...lead, fix: { ...front, speed: 0, time, heading: null } }, time)
  const result = await live(rooms, { ...rear, fix: { ...fix, time } }, time)
  expect(result.data).toMatchObject({ lead: 0, follower: 12, event: { kind: 'stop' }, gap: expect.closeTo(100, 1) })
  expect(JSON.stringify(result)).not.toMatch(/lat|lon|key|invite/)
  expect((await live(rooms, { ...rear, fix }, time + 5000)).data).toMatchObject({ aligned: false, event: undefined })
  expect((await live(rooms, { ...rear, fix }, time + 16000)).data).toMatchObject({ gap: null, lead: null })
})

it.each([175, 200, 201])('checks the Chaser stop alert at %i metres', async distance => {
  const { rooms, lead, rear, now, fix } = await pair()
  const lat = distance / 6371000 * 180 / Math.PI
  await live(rooms, { ...lead, fix: { ...fix, lat, time: now + 1000 } }, now + 1000)
  const time = now + 2000
  await live(rooms, { ...lead, fix: { ...fix, lat, time, speed: 0, heading: null } }, time)
  const result = await live(rooms, { ...rear, fix: { ...fix, time } }, time)
  expect(result.data).toMatchObject({ gap: expect.closeTo(distance, 5), aligned: true })
  const event = (result.data as { event?: { kind: string } }).event
  expect(event?.kind).toBe(distance <= 200 ? 'stop' : undefined)
})

it('shows separation without phone speed and keeps derived speeds out of alerts', async () => {
  const { rooms, lead, rear, now, fix, front } = await pair()
  const missing = { ...fix, speed: null, heading: null }
  const first = await live(rooms, { ...rear, fix: missing }, now)
  expect(first.data).toMatchObject({ gap: expect.closeTo(100, 1), follower: null, aligned: false })
  const time = now + 2000
  await live(rooms, { ...lead, fix: { ...front, speed: 0, time } }, time)
  const result = await live(rooms, { ...rear, fix: { ...missing, lat: 20 / 111195, time } }, time)
  expect(result.data).toMatchObject({ gap: expect.closeTo(80, 1), estimated: { follower: expect.closeTo(10, 1) }, event: undefined })
})

it('suppresses opposite, passed, inaccurate and distant readings, then detects slowing', async () => {
  const { rooms, lead, rear, now, fix, front } = await pair()
  const time = now + 1000
  await live(rooms, { ...lead, fix: { ...front, speed: 7, time } }, time)
  let tick = time
  for (const change of [{ heading: 180 }, { lat: .002 }, { accuracy: 80 }, { lat: -.002 }, { heading: null }, {}]) {
    tick += 100
    const result = await live(rooms, { ...rear, fix: { ...fix, ...change, time: tick } }, tick)
    expect((result.data as { event?: { kind: string } }).event?.kind).toBe(Object.keys(change).length ? undefined : 'slow')
  }
})

it('rejects reused invites, unknown keys, expired sessions and sync after ending', async () => {
  const { rooms, lead, rear, join, now } = await pair()
  expect((await live(rooms, join, now)).status).toBe(403)
  expect((await live(rooms, { ...rear, key: 'x'.repeat(36) }, now)).status).toBe(403)
  expect((await live(rooms, rear, now + 900000)).status).toBe(403)
  await live(rooms, { ...lead, action: 'end' }, now)
  expect((await live(rooms, rear, now)).status).toBe(403)
})

it.each(['lead', 'follower'])('only the host can replace an offline %s without extending the session', async seat => {
  const rooms = memoryRooms()
  const call = async (body: object, time = 1000) => live(rooms, body, time)
  const { id, key, leadInvite, invite } = (await call({ action: 'host' })).data as Record<string, string>
  const join = { action: 'join', id, seat, key: seat === 'lead' ? leadInvite : invite }
  const phone = (await call(join)).data as { key: string }
  const sync = { action: 'sync', id, key: phone.key }
  const replace = { action: 'reinvite', id, key, seat }
  await call(sync)
  expect((await call(replace)).status).toBe(403)
  expect((await call({ ...replace, key: phone.key }, 8000)).status).toBe(403)
  const next = (await call(replace, 8000)).data as { invite: string }
  expect((await call(sync, 8001)).status).toBe(403)
  expect((await call(join, 8001)).status).toBe(403)
  expect((await call({ ...join, key: next.invite }, 8002)).status).toBe(200)
  expect((await call({ action: 'observe', id, key }, 9000)).data).toMatchObject({ remainingMs: 892000 })
})
