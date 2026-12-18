import { directionSign } from './alerts'
import { TRUST } from './config'
import type { ExclusionZone, HazardLocation, HazardReport, Vehicle } from './types'

export type Incident = HazardLocation & {
  stoppedVehicleId: string | null
  stoppedSince: number | null
  confirmedAt: number | null
  passerIds: string[]
  status: 'pending' | 'confirmed' | 'cleared' | 'expired'
}

export type Movement = { before: Vehicle; after: Vehicle }

export function isExcluded(location: HazardLocation, zones: readonly ExclusionZone[]): boolean {
  return zones.some(zone =>
    (zone.direction === undefined || location.direction === zone.direction) &&
    zone.fromM <= location.positionM && location.positionM <= zone.toM,
  )
}

export function advanceIncident(
  incident: Incident,
  reports: readonly HazardReport[],
  movements: readonly Movement[],
  now: number,
): Incident {
  if (incident.status === 'cleared' || incident.status === 'expired') return incident

  const reporters = new Set(reports.filter(report =>
    report.positionM === incident.positionM && report.direction === incident.direction &&
    report.reportedAt <= now && now - report.reportedAt <= TRUST.reportWindowMs,
  ).map(report => report.reporterId))
  const sustainedStop = incident.stoppedSince !== null && now - incident.stoppedSince >= TRUST.stoppedForMs
  const confirmedAt = incident.confirmedAt ??
    (reporters.size >= TRUST.requiredReporters || sustainedStop ? now : null)
  if (confirmedAt === null) return incident
  if (now - confirmedAt >= TRUST.expiresAfterMs) return { ...incident, status: 'expired' }

  const forward = directionSign(incident.direction)
  const passers = new Set(incident.passerIds)
  // A movement ending on the marker counts when it next travels beyond the marker.
  if (incident.confirmedAt !== null) {
    for (const { before, after } of movements) {
      if (
        after.id !== incident.stoppedVehicleId && after.direction === incident.direction &&
        after.speedKmh >= TRUST.minimumPassSpeedKmh &&
        (before.positionM - incident.positionM) * forward <= 0 &&
        (after.positionM - incident.positionM) * forward > 0
      ) passers.add(after.id)
    }
  }
  return {
    ...incident,
    confirmedAt,
    passerIds: [...passers],
    status: passers.size >= TRUST.requiredPassers ? 'cleared' : 'confirmed',
  }
}
