import { advanceScenario, type Scenario } from '../sim/scenarios'
import { applyAction, createSimulation, type Action, type Simulation } from '../sim/simulator'
import type { Store } from './store'

export class SimulationSession {
  private state: Simulation
  private queue: Promise<unknown>

  constructor(private readonly store: Store, private readonly scenario: Scenario) {
    this.state = createSimulation(scenario.vehicles)
    this.queue = Promise.all(this.state.vehicles.map(vehicle => store.saveVehicle(vehicle)))
  }

  update(action?: Action): Promise<Simulation> {
    const result = this.queue.then(async () => {
      const [vehicles, reports] = await Promise.all([this.store.listVehicles(), this.store.listHazardReports()])
      const previous = { ...this.state, vehicles, reports }
      const next = action ? applyAction(previous, action) : advanceScenario(previous, this.scenario)
      const knownReportIds = new Set(reports.map(report => report.id))
      await Promise.all([
        ...next.vehicles.map(vehicle => this.store.saveVehicle(vehicle)),
        ...next.reports.filter(report => !knownReportIds.has(report.id))
          .map(report => this.store.saveHazardReport(report)),
      ])
      await this.store.clearExpired(next.now)
      this.state = next
      return next
    })
    this.queue = result
    return result
  }
}
