import {
  MAX_INCIDENTS, MAX_REPORTS, MAX_REQUEST_BYTES, MAX_VEHICLES, type AlertRequest,
} from '../../../src/cloud/alertContract'
import type { Incident } from '../../../src/core/trust'
import type { HazardLocation, HazardReport, Vehicle } from '../../../src/core/types'
import { ROAD_M } from '../../../src/sim/simulator'

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function isNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && min <= value && value <= max
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 160
}

function isLocation(value: unknown): value is Record<string, unknown> & HazardLocation {
  return isRecord(value) && (value.direction === 'up' || value.direction === 'down') &&
    isNumber(value.positionM, 0, ROAD_M)
}

function isVehicle(value: unknown, now: number): value is Vehicle {
  return isLocation(value) && isId(value.id) && isNumber(value.speedKmh, 0, 500) &&
    isNumber(value.updatedAt, 0, now)
}

function isReport(value: unknown, now: number): value is HazardReport {
  return isLocation(value) && isId(value.id) && isId(value.reporterId) &&
    isNumber(value.reportedAt, 0, now)
}

function isIncident(value: unknown, now: number): value is Incident {
  return isLocation(value) && (
    value.status === 'pending' || value.status === 'confirmed' ||
    value.status === 'cleared' || value.status === 'expired'
  ) && (value.stoppedVehicleId === null || isId(value.stoppedVehicleId)) &&
    (value.stoppedSince === null || isNumber(value.stoppedSince, 0, now)) &&
    (value.status === 'pending' ? value.confirmedAt === null : isNumber(value.confirmedAt, 0, now)) &&
    Array.isArray(value.passerIds) && value.passerIds.length <= MAX_VEHICLES &&
    value.passerIds.every(isId)
}

export function parseAlertRequest(serialized: string): AlertRequest {
  if (Buffer.byteLength(serialized, 'utf8') > MAX_REQUEST_BYTES) {
    throw new Error('Alert request exceeds 512 KiB.')
  }
  const input: unknown = JSON.parse(serialized)
  if (!isRecord(input) || !isNumber(input.now, 0, Number.MAX_SAFE_INTEGER)) {
    throw new Error('Alert request needs a valid simulation time.')
  }
  const { now, vehicles, reports, incidents } = input
  if (!Array.isArray(vehicles) || vehicles.length > MAX_VEHICLES ||
      !vehicles.every(item => isVehicle(item, now)) ||
      !Array.isArray(reports) || reports.length > MAX_REPORTS ||
      !reports.every(item => isReport(item, now)) ||
      !Array.isArray(incidents) || incidents.length > MAX_INCIDENTS ||
      !incidents.every(item => isIncident(item, now))) {
    throw new Error('Invalid vehicle, report, or incident list.')
  }
  return { now, vehicles, reports, incidents }
}
