import { expect, it } from 'vitest'
import { live, memoryRooms } from './live'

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
