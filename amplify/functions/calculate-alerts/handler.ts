import { advanceIncident, isExcluded, type Incident } from '../../../src/core/trust'
import { nearestAlerts, TOLL_ZONE } from '../../../src/sim/simulator'
import type { AlertResponse } from '../../../src/cloud/alertContract'
import type { Schema } from '../../data/resource'
import { parseAlertRequest } from './request'

type Event = Pick<Parameters<Schema['calculateAlerts']['functionHandler']>[0], 'arguments'>

export async function handler(event: Event): Promise<AlertResponse> {
  const request = parseAlertRequest(event.arguments.request)
  const start = performance.now()
  const candidates = [...request.incidents]
  const knownLocations = new Set(candidates.map(item => `${item.direction}:${item.positionM}`))
  for (const report of request.reports) {
    const { direction, positionM } = report
    const key = `${direction}:${positionM}`
    if (knownLocations.has(key)) continue
    knownLocations.add(key)
    const reportedIncident: Incident = {
      direction, positionM, stoppedVehicleId: null, stoppedSince: null,
      confirmedAt: null, passerIds: [], status: 'pending',
    }
    candidates.push(reportedIncident)
  }
  const zones = [TOLL_ZONE]
  const incidents = candidates.filter(incident => !isExcluded(incident, zones))
    .map(incident => advanceIncident(incident, request.reports, [], request.now))
  const alerts = nearestAlerts({ ...request, zones, incidents })
  return { alerts, calculationMs: performance.now() - start }
}
