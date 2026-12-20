import { expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { live, memoryRooms } from './live'
import { motionBurst } from '../src/pair/impact'

it('requires two strong samples in one burst', () => {
  const detect = motionBurst()
  const sample = (timeStamp: number, z: number) => detect({ timeStamp, acceleration: { x: 0, y: 0, z } })
  expect(sample(0, 4)).toBe(false)
  expect(sample(20, 14)).toBe(false)
  expect(sample(400, 13)).toBe(false)
  expect(sample(420, 15)).toBe(true)
})

it('requires five different roles and devices near the first impact and exposes only a host preview', async () => {
  const rooms = memoryRooms()
  const now = 500000
  const call = async (input: object, time = now) => (await live(rooms, input, time)).data
  const host = await call({ action: 'host' }) as { id: string; key: string; leadInvite: string; invite: string; witnesses: string[] }
  const { id, key } = host
  const lead = await call({ action: 'join', seat: 'lead', id, key: host.leadInvite }) as { key: string }
  const rear = await call({ action: 'join', id, key: host.invite }) as { key: string }
  const keys = [lead.key, rear.key, ...host.witnesses]
  const devices = keys.map(() => randomUUID())
  const vote = (index: number, lat = 0, device = devices[index], time = now) =>
    call({ action: 'impact', id, key: keys[index], device, detected: time,
      fix: { lat, lon: 0, time, speed: 8, heading: null, accuracy: 6 } }, time)
  const observe = () => call({ action: 'observe', id, key })
  expect(await vote(0)).toMatchObject({ count: 1 })
  expect(await vote(0, 0, randomUUID())).toMatchObject({ error: 'duplicate' })
  expect(await vote(1, 0, devices[0])).toMatchObject({ error: 'duplicate' })
  expect(await vote(1, .003)).toMatchObject({ error: 'outside' })
  await Promise.all([vote(1), vote(2), vote(3)])
  expect(await observe()).toMatchObject({ impact: { count: 4, preview: undefined } })
  expect(await vote(4, .001)).toEqual({ count: 5 })
  expect(await observe()).toMatchObject({ impact: { count: 5, preview: expect.stringContaining('inspection') } })
  expect(await vote(4)).toEqual({ count: 5 })
  expect(await call({ action: 'sync', id, key: lead.key })).not.toHaveProperty('impact')
  expect(await call({ action: 'demoImpact', id, key })).toHaveProperty('error')
})

it('expires pending confirmations and keeps demo previews synthetic', async () => {
  const rooms = memoryRooms()
  const { id, key } = (await live(rooms, { action: 'host', demo: true }, 0)).data as { id: string; key: string }
  const input = { id, key, action: 'demoImpact' }
  await live(rooms, input, 0)
  expect((await live(rooms, input, 300001)).data).toEqual({ count: 1 })
  for (let i = 0; i < 4; i++) await live(rooms, input, 300002 + i)
  const result = await live(rooms, { id, key, action: 'observe' }, 300010)
  expect(result.data).toMatchObject({ impact: { count: 5, preview: expect.stringContaining('Simulated exercise') } })
})
