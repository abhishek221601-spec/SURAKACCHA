import type { Incident } from '../core/trust'
import type { Alert, HazardReport, Vehicle } from '../core/types'

export const MAX_VEHICLES = 1_000
export const MAX_REPORTS = 1_000
export const MAX_INCIDENTS = 100
export const MAX_REQUEST_BYTES = 512 * 1024

export type AlertRequest = {
  now: number
  vehicles: Vehicle[]
  reports: HazardReport[]
  // A stateless invocation needs the stop and passage history observed between polls.
  incidents: Incident[]
}

export type AlertResponse = {
  alerts: Alert[]
  calculationMs: number
}
