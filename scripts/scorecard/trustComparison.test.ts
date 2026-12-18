import { expect, it } from 'vitest'
import { createTrials } from './scenarios'
import { runScorecardTrials, summarizeTrust } from './trustComparison'

it('scores both policies on the same stops and keeps fixture truth distinct from confirmation', () => {
  const { scenarios, stopEvents } = runScorecardTrials(createTrials(207, 1), () => 0)
  expect(scenarios.find(result => result.trial.scenario.id === 'single')?.failures).toEqual([])
  expect(stopEvents.find(event => event.scenarioId === 'single')).toMatchObject({
    trust: { missedAlert: true }, naive: { missedAlert: false },
  })
  expect(stopEvents.find(event => event.scenarioId === 'toll')).toMatchObject({
    trust: { falseAlert: false }, naive: { falseAlert: true },
  })
  expect(stopEvents.find(event => event.scenarioId === 'clear')).toMatchObject({
    trust: { falseAlert: false }, naive: { falseAlert: true },
  })
  expect(summarizeTrust(stopEvents)).toEqual([
    { policy: 'trust', stopEvents: 6, falseEvents: 0, missedEvents: 1, falsePer100: 0, missedPer100: 100 / 6 },
    { policy: 'naive', stopEvents: 6, falseEvents: 2, missedEvents: 0, falsePer100: 200 / 6, missedPer100: 0 },
  ])
})
