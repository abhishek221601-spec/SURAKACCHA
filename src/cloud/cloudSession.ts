import type { Simulation } from '../sim/simulator'
import { AmplifyStore } from '../store/amplifyStore'
import type { AlertResponse } from './alertContract'
import { connectData, queryAlerts } from './client'

const outputLoaders = import.meta.glob('../../amplify_outputs.json', { import: 'default' })

export type CloudSample = AlertResponse & {
  roundTripMs: number
  simulationTime: number
}

export async function createCloudSession(runId: string) {
  const loadOutputs = outputLoaders['../../amplify_outputs.json']
  if (!loadOutputs) {
    throw new Error('Amplify outputs are missing. Run the sandbox and restart Vite.')
  }
  const client = connectData(await loadOutputs())
  const store = new AmplifyStore(client, runId)

  return async (state: Simulation): Promise<CloudSample> => {
    const writes = await Promise.allSettled([
      ...state.vehicles.map(vehicle => store.saveVehicle(vehicle)),
      ...state.reports.map(report => store.saveHazardReport(report)),
    ])
    const failed = writes.find(result => result.status === 'rejected')
    if (failed?.status === 'rejected') throw failed.reason
    await store.clearExpired(state.now)
    const [vehicles, reports] = await Promise.all([store.listVehicles(), store.listHazardReports()])
    const start = performance.now()
    const response = await queryAlerts(client, { now: state.now, vehicles, reports, incidents: state.incidents })
    return { ...response, simulationTime: state.now, roundTripMs: performance.now() - start }
  }
}
