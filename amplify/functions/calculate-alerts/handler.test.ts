import { expect, it } from 'vitest'
import type { AlertRequest } from '../../../src/cloud/alertContract'
import { makeVehicle } from '../../../src/sim/simulator'
import { handler } from './handler'

const vehicle = makeVehicle('follower', 90, 72)
const report = { id: 'report-1', reporterId: 'A', direction: 'up' as const, positionM: 100, reportedAt: 0 }
const request: AlertRequest = {
  now: 1200,
  vehicles: [vehicle, makeVehicle('opposite', 110, 90, 'down')],
  reports: [report, { ...report, id: 'report-2', reporterId: 'B' }],
  incidents: [],
}

const call = (input: AlertRequest) => handler({ arguments: { request: JSON.stringify(input) } })

it('uses two distinct reports and returns only same-direction alerts with calculation time', async () => {
  const result = await call(request)
  expect(result.alerts).toEqual([{ vehicleId: 'follower', distanceM: 10, timeToHazardS: 0.5, level: 'red' }])
  expect(result.calculationMs).toBeGreaterThanOrEqual(0)
  expect((await call({ ...request, reports: [report, { ...report, id: 'duplicate' }] })).alerts).toEqual([])
})

it('preserves confirmed and terminal incidents and recognizes sustained stops', async () => {
  const incident = {
    stoppedVehicleId: 'stopped', positionM: 100, direction: 'up' as const, stoppedSince: 0,
    confirmedAt: null, passerIds: [], status: 'pending' as const,
  }
  expect((await call({ ...request, now: 19_900, reports: [], incidents: [incident] })).alerts).toEqual([])
  expect((await call({ ...request, now: 20_000, reports: [], incidents: [incident] })).alerts).toHaveLength(1)
  const cleared = { ...incident, confirmedAt: 1200, status: 'cleared' as const }
  expect((await call({ ...request, incidents: [cleared] })).alerts).toEqual([])
  const confirmed = { ...cleared, status: 'confirmed' as const }
  expect((await call({ ...request, now: 121_200, incidents: [confirmed] })).alerts).toEqual([])
})

it('ignores reports in the toll zone and rejects invalid or oversized input', async () => {
  expect((await call({
    ...request, reports: request.reports.map(item => ({ ...item, positionM: 2200 })),
  })).alerts).toEqual([])
  await expect(call({ ...request, now: -1 })).rejects.toThrow('simulation time')
  await expect(call({ ...request, vehicles: Array.from({ length: 1001 }, () => vehicle) }))
    .rejects.toThrow('Invalid vehicle')
  await expect(handler({ arguments: { request: ' '.repeat(513 * 1024) } })).rejects.toThrow('512 KiB')
})
