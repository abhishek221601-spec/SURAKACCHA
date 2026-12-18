import { expect, it, vi } from 'vitest'
import type { DataClient } from '../cloud/client'
import { makeVehicle } from '../sim/simulator'
import { AmplifyStore } from './amplifyStore'

it('maps the simulation timestamp, upserts scoped IDs, and follows pagination', async () => {
  const row = { id: 'run#Car', direction: 'up', positionM: 20, speedKmh: 72, simulationUpdatedAt: 100 }
  const model = {
    get: vi.fn().mockResolvedValue({ data: null }),
    create: vi.fn().mockResolvedValue({ data: row }),
    update: vi.fn().mockResolvedValue({ data: row }),
    list: vi.fn().mockResolvedValueOnce({ data: [], nextToken: 'more' })
      .mockResolvedValueOnce({ data: [row], nextToken: null }),
  }
  const client = { models: { Vehicle: model } } as unknown as DataClient
  const store = new AmplifyStore(client, 'run')
  const car = { ...makeVehicle('Car', 20, 72), updatedAt: 100 }
  await store.saveVehicle(car)
  await store.saveVehicle(car)
  await store.saveVehicle({ ...car, positionM: 22, updatedAt: 200 })
  expect(model.create).toHaveBeenCalledExactlyOnceWith(row)
  expect(model.update).toHaveBeenCalledExactlyOnceWith({ ...row, positionM: 22, simulationUpdatedAt: 200 })
  expect(await store.listVehicles()).toEqual([car])
  expect(model.list).toHaveBeenLastCalledWith({ filter: { id: { beginsWith: 'run#' } }, nextToken: 'more' })
})

it('expires only reports older than the simulation window under the run prefix', async () => {
  const model = {
    list: vi.fn().mockResolvedValue({ data: [{ id: 'run#old' }] }),
    delete: vi.fn().mockResolvedValue({ data: { id: 'run#old' } }),
  }
  const store = new AmplifyStore({ models: { HazardReport: model } } as unknown as DataClient, 'run')
  await store.clearExpired(30_100)
  expect(model.list).toHaveBeenCalledExactlyOnceWith({
    filter: { id: { beginsWith: 'run#' }, reportedAt: { lt: 100 } },
    nextToken: undefined,
  })
  expect(model.delete).toHaveBeenCalledExactlyOnceWith({ id: 'run#old' })
})

it('surfaces GraphQL errors so the UI can fall back locally', async () => {
  const model = { list: vi.fn().mockResolvedValue({ data: [], errors: [{ message: 'Unauthorized' }] }) }
  const store = new AmplifyStore({ models: { Vehicle: model } } as unknown as DataClient, 'run')
  await expect(store.listVehicles()).rejects.toThrow('Amplify Data failed to list vehicles')
})
