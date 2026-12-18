import { computeAlerts } from '../../src/core/alerts'
import type { Alert } from '../../src/core/types'
import type { Simulation } from '../../src/sim/simulator'
import { isApproaching, replay, runTrial, type Trial } from './scenarios'

function classify(trial: Trial) {
  let warranted = false
  let warned = false
  const falseRecipients = new Set<string>()

  return {
    observe(state: Simulation, alerts: Alert[]) {
      // Fixture labels describe the simulated road episode independently of report confirmation.
      const active = trial.stopAtMs !== null && state.now >= trial.stopAtMs &&
        trial.scenario.id !== 'toll' &&
        (trial.clearanceAtMs === null || state.now < trial.clearanceAtMs)
      const eligible = active ? state.vehicles.filter(car => isApproaching(trial.stop, car)) : []
      if (eligible.length) warranted = true
      for (const alert of alerts) {
        if (eligible.some(car => car.id === alert.vehicleId)) warned = true
        else falseRecipients.add(alert.vehicleId)
      }
    },
    outcome() {
      return {
        warranted, warned, falseAlert: falseRecipients.size > 0, missedAlert: warranted && !warned,
        falseRecipients: [...falseRecipients],
      }
    },
  }
}

export function runScorecardTrials(trials: readonly Trial[], clock = () => performance.now()) {
  const scenarios = []
  const stopEvents = []
  for (const trial of trials) {
    const trusted = classify(trial)
    scenarios.push(runTrial(trial, clock, trusted.observe))
    if (trial.stopAtMs === null || trial.stop === null) continue

    const naive = classify(trial)
    for (const { state } of replay(trial)) {
      const stoppedVehicle = state.vehicles[0]
      const hazard = { ...stoppedVehicle, confirmedAt: trial.stopAtMs }
      const alerts = state.now < trial.stopAtMs ? [] : computeAlerts(state.vehicles, hazard)
      naive.observe(state, alerts)
    }
    stopEvents.push({
      scenarioId: trial.scenario.id,
      run: trial.run,
      trust: trusted.outcome(),
      naive: naive.outcome(),
    })
  }
  return { scenarios, stopEvents }
}

export function summarizeTrust(events: ReturnType<typeof runScorecardTrials>['stopEvents']) {
  return (['trust', 'naive'] as const).map(policy => {
    const falseEvents = events.filter(event => event[policy].falseAlert).length
    const missedEvents = events.filter(event => event[policy].missedAlert).length
    return {
      policy, stopEvents: events.length, falseEvents, missedEvents,
      falsePer100: events.length ? 100 * falseEvents / events.length : null,
      missedPer100: events.length ? 100 * missedEvents / events.length : null,
    }
  })
}
