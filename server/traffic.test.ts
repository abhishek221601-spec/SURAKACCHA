import { expect, it } from 'vitest'
import { nearbyCars, parseTraffic } from '../src/pair/traffic'
import { live, memoryRooms } from './live'

const traffic = { count: 10, flow: 'mixed', speed: 90 } as const

it('keeps passing and opposing traffic separate after braking and wraps the view', () => {
  const cars = nearbyCars(traffic, 0, null)
  expect(cars).toHaveLength(8)
  expect(cars.filter(car => car.opposite)).toHaveLength(4)
  expect(nearbyCars({ ...traffic, flow: 'parallel' }, 500, null).every(car => !car.opposite)).toBe(true)
  expect(nearbyCars({ ...traffic, count: 2 }, 0, null)).toEqual([])
  expect(nearbyCars(traffic, 1000, null)[1].distance).toBe(cars[1].distance + 5)
  expect(nearbyCars(traffic, 1000, 8000)[1].distance).toBe(cars[1].distance + 25)
  for (const car of nearbyCars(traffic, 500000, 12000)) {
    expect(car.distance).toBeGreaterThanOrEqual(0)
    expect(car.distance).toBeLessThan(152)
  }
  for (const change of [{ count: 11 }, { count: 1 }, { count: 2.5 }, { speed: -1 }, { flow: 'bad' }])
    expect(parseTraffic({ ...traffic, ...change })).toBeUndefined()
})

it('only the simulation host controls shared traffic across phones and replay', async () => {
  const rooms = memoryRooms()
  const call = (body: object, time = 0) => live(rooms, body, time)
  const create = async (demo: boolean) => (await call({ action: 'host', demo })).data as Record<string, string>
  const { id, key, invite } = await create(true)
  const phone = (await call({ action: 'join', demo: true, id, key: invite })).data as { key: string }
  const edit = { id, key, action: 'traffic', traffic }
  expect((await call({ ...edit, key: phone.key })).status).toBe(403)
  expect((await call({ ...edit, ...await create(false) })).status).toBe(403)
  expect((await call({ ...edit, traffic: {} })).status).toBe(400)
  expect((await call(edit)).status).toBe(200)
  await call({ action: 'guide', id, key }, 500)
  for (const client of [{ action: 'observe', key }, { action: 'sync', key: phone.key }])
    expect((await call({ id, ...client }, 5500)).data).toMatchObject({ traffic, trafficMs: 5000, event: { kind: 'stop' } })
})
