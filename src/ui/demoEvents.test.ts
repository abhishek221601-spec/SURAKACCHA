import { expect, it } from 'vitest'
import { advanceScenario, SCENARIOS } from '../sim/scenarios'
import { createSimulation, nearestAlerts } from '../sim/simulator'
import { collectDemoEvents, type DemoEvent } from './demoEvents'

it('retains confirmation, warnings, and all-clear without recording them on every tick', () => {
  const scenario = SCENARIOS.find(item => item.id === 'clear')!
  let state = createSimulation(scenario.vehicles)
  let history: DemoEvent[] = []
  while (state.now < 9000) {
    state = advanceScenario(state, scenario)
    history = collectDemoEvents(history, state, nearestAlerts(state))
  }
  expect(history.map(event => event.kind)).toEqual(['pending', 'confirmed', 'red', 'amber', 'cleared'])
  expect(history.find(event => event.kind === 'red')).toMatchObject({ vehicleId: 'Car A', atMs: 1200 })
  expect(history.at(-1)).toMatchObject({ passers: 3 })
  expect(nearestAlerts(state)).toEqual([])
})
