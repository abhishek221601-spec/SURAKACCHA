import type { Alert } from '../core/types'
import type { Simulation } from '../sim/simulator'

type Milestone = 'pending' | 'confirmed' | 'cleared' | 'expired' | 'amber' | 'red'

export type DemoEvent = {
  id: string
  kind: Milestone
  atMs: number
  vehicleId: string | null
  distanceM?: number
  timeToHazardS?: number
  passers?: number
}

export function collectDemoEvents(
  history: DemoEvent[],
  state: Simulation,
  alerts: readonly Alert[],
): DemoEvent[] {
  const recorded = new Set(history.map(event => event.id))
  const events: DemoEvent[] = []
  for (const [index, incident] of state.incidents.entries()) {
    const { stoppedVehicleId, stoppedSince, status } = incident
    const id = `${index}:${status}`
    if (recorded.has(id)) continue
    events.push({
      id, kind: status, vehicleId: stoppedVehicleId,
      atMs: status === 'pending' ? stoppedSince ?? state.now :
        status === 'confirmed' ? incident.confirmedAt ?? state.now : state.now,
      passers: status === 'cleared' ? incident.passerIds.length : undefined,
    })
  }
  for (const level of ['amber', 'red'] as const) {
    const id = `first:${level}`
    if (recorded.has(id)) continue
    let first: Alert | undefined
    for (const alert of alerts) {
      if (alert.level === level && (!first || alert.timeToHazardS < first.timeToHazardS)) first = alert
    }
    if (first) events.push({
      id, kind: level, vehicleId: first.vehicleId, atMs: state.now,
      distanceM: first.distanceM, timeToHazardS: first.timeToHazardS,
    })
  }
  return events.length ? [...history, ...events] : history
}
