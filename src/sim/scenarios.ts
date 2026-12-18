import { applyAction, makeVehicle, simulateStep, type Action, type Simulation } from './simulator'
import type { Vehicle } from '../core/types'

type TimedAction = { at: number; action: Action }

export type Scenario = {
  id: string
  name: string
  expected: string
  vehicles: Vehicle[]
  events: TimedAction[]
}

const stop = (at: number): TimedAction => ({ at, action: { type: 'stop', id: 'Lead' } })
const report = (at: number, reporterId: string): TimedAction => ({
  at, action: { type: 'report', targetId: 'Lead', reporterId },
})
const traffic = [
  makeVehicle('Lead', 1500, 72),
  makeVehicle('Car A', 1400, 108),
  makeVehicle('Car B', 1080, 90),
  makeVehicle('Car C', 1950, 94, 'down'),
]

export const SCENARIOS: Scenario[] = [
  {
    id: 'sudden', name: 'Sudden stop',
    expected: 'Two reports confirm the stop. Fast cars behind it receive alerts.',
    vehicles: traffic, events: [stop(1000), report(1100, 'Car A'), report(1200, 'Car B')],
  },
  {
    id: 'slow', name: 'Slow truck',
    expected: 'The truck keeps moving at 22 km/h. No hazard is confirmed.',
    vehicles: [makeVehicle('Truck', 1500, 22), ...traffic.slice(1)], events: [],
  },
  {
    id: 'opposite', name: 'Opposite carriageway',
    expected: 'The stopped car confirms after 20 s. Upbound traffic receives no alerts.',
    vehicles: [makeVehicle('Lead', 2400, 72, 'down'), ...traffic.slice(1, 3)], events: [stop(1000)],
  },
  {
    id: 'toll', name: 'Toll plaza',
    expected: 'The stop is inside the marked exclusion zone. No hazard is created.',
    vehicles: [makeVehicle('Lead', 2210, 30), ...traffic.slice(1)],
    events: [stop(1000), report(1100, 'Car A'), report(1200, 'Car B')],
  },
  {
    id: 'single', name: 'Single report',
    expected: 'A repeat from Car A leaves the stop pending. Car B confirms it at 6 s.',
    vehicles: traffic, events: [stop(1000), report(1100, 'Car A'), report(2000, 'Car A'), report(6000, 'Car B')],
  },
  {
    id: 'clear', name: 'All-clear',
    expected: 'Three different cars pass the confirmed marker at 72 km/h. The alert clears.',
    vehicles: [
      makeVehicle('Lead', 1500, 36),
      makeVehicle('Car A', 1410, 72),
      makeVehicle('Car B', 1380, 72),
      makeVehicle('Car C', 1350, 72),
      makeVehicle('Car D', 1050, 72),
    ],
    events: [stop(1000), report(1100, 'Car A'), report(1200, 'Car B')],
  },
]

export function advanceScenario(state: Simulation, scenario: Scenario): Simulation {
  const next = simulateStep(state)
  return scenario.events.filter(event => event.at === next.now)
    .reduce((current, event) => applyAction(current, event.action), next)
}
