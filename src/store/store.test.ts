import { expect, it } from 'vitest'
import { SCENARIOS } from '../sim/scenarios'
import { makeVehicle } from '../sim/simulator'
import { SimulationSession } from './session'
import { InMemoryStore } from './store'

it('upserts by ID and isolates stored vehicle copies', async () => {
  const store = new InMemoryStore()
  const vehicle = makeVehicle('Car', 10, 30)
  await store.saveVehicle(vehicle)
  await store.saveVehicle({ ...vehicle, speedKmh: 72 })
  const listed = await store.listVehicles()
  expect(listed).toEqual([{ ...vehicle, speedKmh: 72 }])
  listed[0].speedKmh = 0
  expect((await store.listVehicles())[0].speedKmh).toBe(72)
})

it('upserts reports and removes them just after their inclusive trust window', async () => {
  const store = new InMemoryStore()
  const report = { id: '1', reporterId: 'Car', direction: 'down' as const, positionM: 10, reportedAt: 100 }
  await store.saveHazardReport(report)
  await store.saveHazardReport(report)
  await store.clearExpired(30_100)
  const listed = await store.listHazardReports()
  expect(listed).toEqual([report])
  listed[0].positionM = 20
  expect(await store.listHazardReports()).toEqual([report])
  await store.clearExpired(30_101)
  expect(await store.listHazardReports()).toEqual([])
})

it('stores reports and vehicles through the same serialized path used by the UI', async () => {
  const store = new InMemoryStore()
  const session = new SimulationSession(store, SCENARIOS[0])
  const states = await Promise.all(Array.from({ length: 12 }, () => session.update()))
  expect(states.map(state => state.now)).toEqual(Array.from({ length: 12 }, (_, i) => (i + 1) * 100))
  expect(states[11].incidents[0].status).toBe('confirmed')
  expect(await store.listHazardReports()).toHaveLength(2)
  const next = await session.update({ type: 'add', vehicle: makeVehicle('New', 0, 75) })
  expect(next.vehicles).toEqual(await store.listVehicles())
})
