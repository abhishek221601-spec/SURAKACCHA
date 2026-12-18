import { computeAlerts, directionSign } from '../core/alerts'
import { TRUST } from '../core/config'
import { advanceIncident, isExcluded, type Incident, type Movement } from '../core/trust'
import type { Alert, Direction, ExclusionZone, HazardReport, Vehicle } from '../core/types'

export const ROAD_M = 3_000
export const STEP_MS = 100
export const TOLL_ZONE = { fromM: 2_150, toM: 2_350 }

export type Action =
  | { type: 'stop'; id: string }
  | { type: 'set-speed'; id: string; speedKmh: number }
  | { type: 'report'; targetId: string; reporterId: string }
  | { type: 'add'; vehicle: Omit<Vehicle, 'updatedAt'> }

export type Simulation = {
  now: number
  vehicles: Vehicle[]
  reports: HazardReport[]
  incidents: Incident[]
  zones: ExclusionZone[]
}

export function createSimulation(vehicles: readonly Vehicle[]): Simulation {
  return { now: 0, vehicles: vehicles.map(vehicle => ({ ...vehicle })), reports: [], incidents: [], zones: [TOLL_ZONE] }
}

export function applyAction(state: Simulation, action: Action): Simulation {
  if (action.type === 'add') {
    if (state.vehicles.some(vehicle => vehicle.id === action.vehicle.id)) return state
    return { ...state, vehicles: [...state.vehicles, { ...action.vehicle, updatedAt: state.now }] }
  }

  const target = state.vehicles.find(vehicle => vehicle.id === (
    action.type === 'report' ? action.targetId : action.id
  ))
  if (!target) return state
  if (action.type === 'stop' || action.type === 'set-speed') {
    const requested = action.type === 'stop' ? 0 : action.speedKmh
    if (!Number.isFinite(requested)) return state
    const speedKmh = Math.min(160, Math.max(0, requested))
    if (target.speedKmh === speedKmh) return state
    const vehicles = state.vehicles.map(vehicle => vehicle.id === target.id
      ? { ...vehicle, speedKmh, updatedAt: state.now }
      : vehicle)
    if (speedKmh > 0) {
      const incidents = state.incidents.map(incident =>
        incident.stoppedVehicleId === target.id &&
        (incident.status === 'pending' || incident.status === 'confirmed')
          ? { ...incident, status: 'cleared' as const }
          : incident,
      )
      return { ...state, vehicles, incidents }
    }
    if (isExcluded(target, state.zones)) return { ...state, vehicles }
    const incident: Incident = {
      stoppedVehicleId: target.id, stoppedSince: state.now, positionM: target.positionM,
      direction: target.direction, confirmedAt: null, passerIds: [], status: 'pending',
    }
    return { ...state, vehicles, incidents: [...state.incidents, incident] }
  }

  const incident = state.incidents.find(item => item.stoppedVehicleId === target.id && item.status === 'pending')
  const reporter = state.vehicles.find(vehicle => vehicle.id === action.reporterId)
  if (!incident || !reporter || reporter.id === target.id || reporter.direction !== target.direction) return state
  const report: HazardReport = {
    id: `${target.id}:${reporter.id}:${state.now}`,
    reporterId: reporter.id,
    positionM: incident.positionM,
    direction: incident.direction,
    reportedAt: state.now,
  }
  const reports = [...state.reports, report]
  return {
    ...state,
    reports,
    incidents: state.incidents.map(item =>
      item === incident ? advanceIncident(item, reports, [], state.now) : item),
  }
}

export function simulateStep(state: Simulation): Simulation {
  const now = state.now + STEP_MS
  const movements: Movement[] = state.vehicles.map(before => ({
    before,
    after: {
      ...before,
      updatedAt: now,
      positionM: before.positionM + directionSign(before.direction) * before.speedKmh / 3.6 * STEP_MS / 1000,
    },
  }))
  const reports = state.reports.filter(report => now - report.reportedAt <= TRUST.reportWindowMs)
  const incidents = state.incidents.map(incident => advanceIncident(incident, reports, movements, now))
  const vehicles = movements.map(({ after }) => {
    if (after.positionM > ROAD_M) return { ...after, positionM: after.positionM - ROAD_M }
    if (after.positionM < 0) return { ...after, positionM: after.positionM + ROAD_M }
    return after
  })
  return { ...state, now, vehicles, reports, incidents }
}

export function nearestAlerts(state: Simulation): Alert[] {
  const alerts = new Map<string, Alert>()
  for (const incident of state.incidents) {
    if (incident.status !== 'confirmed' || incident.confirmedAt === null) continue
    for (const alert of computeAlerts(state.vehicles, { ...incident, confirmedAt: incident.confirmedAt })) {
      const nearest = alerts.get(alert.vehicleId)
      if (!nearest || alert.distanceM < nearest.distanceM) alerts.set(alert.vehicleId, alert)
    }
  }
  return [...alerts.values()]
}

export function makeVehicle(id: string, positionM: number, speedKmh: number, direction: Direction = 'up'): Vehicle {
  return { id, positionM, speedKmh, direction, updatedAt: 0 }
}
