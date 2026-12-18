import { expect, it } from 'vitest'
import { createTrials, runTrial } from './scenarios'

it('repeats seeded inputs and simulated results when the measurement clock is fixed', () => {
  const run = (seed: number) => createTrials(seed, 2).map(trial => runTrial(trial, () => 0))
  expect(run(207)).toEqual(run(207))
  expect(createTrials(208, 2)).not.toEqual(createTrials(207, 2))
})

it('never alerts traffic on the opposite carriageway in the full default set', () => {
  const trials = createTrials(207).filter(trial => trial.scenario.id === 'opposite')
  expect(trials).toHaveLength(100)
  for (const trial of trials) {
    const result = runTrial(trial, () => 0)
    expect(result.raisedAlert).toBe(false)
    expect(result.finalStatus).toBe('confirmed')
    expect(result.failures).toEqual([])
  }
})

it('exercises expiry, all-clear, pending reports and the fog model', () => {
  for (const trial of createTrials(421, 8)) expect(runTrial(trial, () => 0).failures).toEqual([])
})
