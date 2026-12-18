import { expect, it } from 'vitest'
import { SCENARIOS, advanceScenario, type Scenario } from './scenarios'
import { applyAction, createSimulation, makeVehicle, nearestAlerts, simulateStep } from './simulator'

function play(id: string, until: number, omitSecondReporter = false) {
  const original = SCENARIOS.find(scenario => scenario.id === id)!
  const scenario: Scenario = omitSecondReporter
    ? { ...original, events: original.events.filter(event => event.at !== 6000) }
    : original
  let state = createSimulation(scenario.vehicles)
  while (state.now < until) state = advanceScenario(state, scenario)
  return state
}

it('confirms a sudden stop and alerts fast traffic behind it', () => {
  const state = play('sudden', 1200)
  expect(state.incidents[0].status).toBe('confirmed')
  expect(nearestAlerts(state).map(({ vehicleId, level }) => [vehicleId, level]))
    .toEqual([['Car A', 'red'], ['Car B', 'amber']])
})
it('does not treat a slow moving truck as stopped', () => {
  const state = play('slow', 30_000)
  expect(state.vehicles[0].speedKmh).toBe(22)
  expect(state.incidents).toEqual([])
  expect(nearestAlerts(state)).toEqual([])
})
it('confirms a stop on the opposite carriageway without alerting upbound cars', () => {
  const state = play('opposite', 21_000)
  expect(state.incidents[0].status).toBe('confirmed')
  expect(nearestAlerts(state)).toEqual([])
})
it('ignores a stop and subsequent reports inside the toll zone', () => {
  const state = play('toll', 25_000)
  expect(state.vehicles[0].speedKmh).toBe(0)
  expect(state.incidents).toEqual([])
  expect(state.reports).toEqual([])
  expect(nearestAlerts(state)).toEqual([])
})
it('waits for a second reporter or twenty seconds of continuous stopping', () => {
  expect(play('single', 5999).now).toBe(6000)
  const pending = play('single', 5900)
  expect(pending.incidents[0].status).toBe('pending')
  expect(nearestAlerts(pending)).toEqual([])
  expect(play('single', 6000).incidents[0].confirmedAt).toBe(6000)
  expect(play('single', 20_900, true).incidents[0].status).toBe('pending')
  expect(play('single', 21_000, true).incidents[0].confirmedAt).toBe(21_000)
})
it('clears after exactly three distinct passes, even with a fourth vehicle still behind', () => {
  expect(play('clear', 8000).incidents[0].passerIds).toEqual(['Car A', 'Car B'])
  const state = play('clear', 8100)
  expect(state.incidents[0].passerIds).toEqual(['Car A', 'Car B', 'Car C'])
  expect(state.incidents[0].status).toBe('cleared')
  expect(nearestAlerts(state)).toEqual([])
})
it('advances in 100 ms steps and wraps at road ends in both directions', () => {
  const current = createSimulation([makeVehicle('up', 2999, 72), makeVehicle('down', 1, 72, 'down')])
  const next = simulateStep(current)
  expect(next.now).toBe(100)
  expect(next.vehicles.map(vehicle => vehicle.positionM)).toEqual([1, 2999])
  expect(current.vehicles[0].positionM).toBe(2999)
})
it('adds only new vehicle IDs and handles missing stop targets', () => {
  const state = createSimulation([])
  expect(applyAction(state, { type: 'stop', id: 'missing' })).toBe(state)
  const action = { type: 'add', vehicle: makeVehicle('one', 0, 40) } as const
  const next = applyAction(state, action)
  expect(next.vehicles).toHaveLength(1)
  expect(applyAction(next, action)).toBe(next)
})
it('moves a stopped vehicle and clears its incident when speed is restored', () => {
  const initial = createSimulation([makeVehicle('Lead', 900, 80), makeVehicle('Follower', 750, 90)])
  const stopped = applyAction(initial, { type: 'set-speed', id: 'Lead', speedKmh: 0 })
  expect(stopped.vehicles[0].speedKmh).toBe(0)
  expect(stopped.incidents[0].status).toBe('pending')
  const resumed = applyAction(stopped, { type: 'set-speed', id: 'Lead', speedKmh: 60 })
  expect(resumed.incidents[0].status).toBe('cleared')
  expect(resumed.vehicles[0].speedKmh).toBe(60)
  expect(simulateStep(resumed).vehicles[0].positionM).toBeGreaterThan(900)
})
