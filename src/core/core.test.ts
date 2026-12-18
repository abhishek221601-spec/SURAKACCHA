import { describe, expect, it } from 'vitest'
import { alertLevel, computeAlerts, directionSign, timeToHazardS } from './alerts'
import { safeSpeedKmh } from './safeSpeed'
import { advanceIncident, isExcluded, type Incident, type Movement } from './trust'
import type { HazardReport, Vehicle } from './types'

const vehicle: Vehicle = { id: 'car', direction: 'up', positionM: 90, speedKmh: 72, updatedAt: 0 }
const incident: Incident = {
  stoppedVehicleId: 'stop', direction: 'up', positionM: 100, stoppedSince: 0,
  confirmedAt: null, passerIds: [], status: 'pending',
}
const report: HazardReport = { id: '1', reporterId: 'A', direction: 'up', positionM: 100, reportedAt: 0 }
const second = { ...report, id: '2', reporterId: 'B' }
const crossing: Movement = { before: vehicle, after: { ...vehicle, positionM: 101, speedKmh: 40 } }

describe('alerts', () => {
  it('maps directions to signed movement', () => {
    expect([directionSign('up'), directionSign('down')]).toEqual([1, -1])
  })
  it('converts km/h and keeps zero-speed estimates finite', () => {
    expect(timeToHazardS(200, 72)).toBe(10)
    expect(timeToHazardS(200, 0)).toBe(2000)
  })
  it('applies inclusive tier boundaries', () => {
    expect([8, 8.01, 20, 20.01].map(alertLevel)).toEqual(['red', 'amber', 'amber', 'green'])
  })
  it.each(['up', 'down'] as const)('alerts only vehicles strictly behind in the %s direction', direction => {
    const sign = directionSign(direction)
    const behind = { ...vehicle, direction, positionM: 100 - 10 * sign }
    expect(computeAlerts([
      behind,
      { ...behind, id: 'ahead', positionM: 100 + sign },
      { ...behind, id: 'marker', positionM: 100 },
      { ...behind, id: 'other', direction: direction === 'up' ? 'down' : 'up' },
    ], { ...incident, direction, confirmedAt: 0 })).toEqual([
      { vehicleId: 'car', distanceM: 10, timeToHazardS: 0.5, level: 'red' },
    ])
  })
})

describe('trust', () => {
  it('matches inclusive exclusion bounds and optional direction', () => {
    expect(isExcluded(incident, [{ fromM: 100, toM: 120 }])).toBe(true)
    expect(isExcluded(incident, [{ fromM: 50, toM: 100, direction: 'down' }])).toBe(false)
    expect(isExcluded(incident, [{ fromM: 50, toM: 99 }])).toBe(false)
  })
  it('counts distinct matching reports only, excluding future reports', () => {
    const invalid = [
      { ...report, id: 'dup' },
      { ...second, direction: 'down' as const },
      { ...second, positionM: 101 },
      { ...second, reportedAt: 1001 },
    ]
    expect(advanceIncident(incident, [report, ...invalid], [], 1000).status).toBe('pending')
    expect(advanceIncident(incident, [report, second], [], 1000).confirmedAt).toBe(1000)
  })
  it('confirms at 20 seconds and expires 120 seconds after confirmation', () => {
    expect(advanceIncident(incident, [], [], 19_999).status).toBe('pending')
    const confirmed = advanceIncident(incident, [], [], 20_000)
    expect(confirmed.confirmedAt).toBe(20_000)
    expect(advanceIncident(confirmed, [], [], 139_999).status).toBe('confirmed')
    const expired = advanceIncident(confirmed, [], [], 140_000)
    expect(expired.status).toBe('expired')
    expect(advanceIncident(expired, [], [], 150_000)).toBe(expired)
  })
  it('retains only the last 30 seconds of reports before a confirmation decision', () => {
    const reportedOnly = { ...incident, stoppedVehicleId: null, stoppedSince: null }
    const reports = [report, { ...second, reportedAt: 30_000 }]
    expect(advanceIncident(reportedOnly, reports, [], 30_000).confirmedAt).toBe(30_000)
    expect(advanceIncident(reportedOnly, reports, [], 30_001).status).toBe('pending')
  })
  it('clears only after three distinct fast crossings on the same carriageway', () => {
    const confirmed = advanceIncident(incident, [report, second], [], 0)
    const passed = advanceIncident(confirmed, [
      report,
    ], [crossing, crossing, { before: vehicle, after: { ...crossing.after, id: 'slow', speedKmh: 39 } },
      { before: vehicle, after: { ...crossing.after, id: 'other', direction: 'down' } }], 100)
    expect(passed.passerIds).toEqual(['car'])
    const more = ['car2', 'car3'].map(id => ({
      before: { ...crossing.before, id }, after: { ...crossing.after, id },
    }))
    const cleared = advanceIncident(passed, [], more, 200)
    expect(cleared.status).toBe('cleared')
    expect(advanceIncident(cleared, [], [], 300)).toBe(cleared)
  })
})

describe('fog advisor', () => {
  it('returns a speed whose stopping distance equals visibility', () => {
    const speed = safeSpeedKmh(100, 2, 0.4) / 3.6
    expect(speed * 2 + speed ** 2 / (2 * 0.4 * 9.81)).toBeCloseTo(100)
    expect(safeSpeedKmh(20)).toBeLessThan(safeSpeedKmh(500))
    expect(safeSpeedKmh(0)).toBe(0)
  })
  it('rejects invalid inputs', () => {
    expect(() => safeSpeedKmh(-1)).toThrow(RangeError)
    expect(() => safeSpeedKmh(10, Infinity)).toThrow(RangeError)
    expect(() => safeSpeedKmh(10, 1.5, 0)).toThrow(RangeError)
  })
})
