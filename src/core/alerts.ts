import { ALERT_THRESHOLDS_S } from './config'
import type { Alert, ConfirmedHazard, Direction, Vehicle } from './types'

export function directionSign(direction: Direction): 1 | -1 {
  return direction === 'up' ? 1 : -1
}

export function timeToHazardS(distanceM: number, speedKmh: number): number {
  return distanceM / Math.max(speedKmh / 3.6, 0.1)
}

export function alertLevel(seconds: number): Alert['level'] {
  if (seconds <= ALERT_THRESHOLDS_S.red) return 'red'
  if (seconds <= ALERT_THRESHOLDS_S.amber) return 'amber'
  return 'green'
}

export function computeAlerts(vehicles: readonly Vehicle[], hazard: ConfirmedHazard): Alert[] {
  const alerts: Alert[] = []
  for (const vehicle of vehicles) {
    const distanceM = (hazard.positionM - vehicle.positionM) * directionSign(hazard.direction)
    if (vehicle.direction !== hazard.direction || distanceM <= 0) continue
    const seconds = timeToHazardS(distanceM, vehicle.speedKmh)
    alerts.push({ vehicleId: vehicle.id, distanceM, timeToHazardS: seconds, level: alertLevel(seconds) })
  }
  return alerts
}
