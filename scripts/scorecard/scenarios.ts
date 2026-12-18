import { ADVISOR, TRUST } from '../../src/core/config'
import { safeSpeedKmh } from '../../src/core/safeSpeed'
import type { Alert, HazardLocation, Vehicle } from '../../src/core/types'
import { advanceScenario, SCENARIOS, type Scenario } from '../../src/sim/scenarios'
import { createSimulation, nearestAlerts, STEP_MS, TOLL_ZONE, type Simulation } from '../../src/sim/simulator'

export const RUNS_PER_SCENARIO = 100

export function seededRandom(seed: number) {
  let state = seed >>> 0
  return (min: number, max: number) => {
    state = (Math.imul(1_664_525, state) + 1_013_904_223) >>> 0
    return min + (max - min) * state / 0x1_0000_0000
  }
}

export type Trial = {
  run: number
  scenario: Scenario
  stopAtMs: number | null
  stop: HazardLocation | null
  endMs: number
  expectedAlert: boolean
  warningWindow: [number, number] | null
  expectedStatus: 'confirmed' | 'pending' | 'cleared' | 'expired' | null
  clearanceAtMs: number | null
  visibilityM: number | null
}

const preset = SCENARIOS.find(scenario => scenario.id === 'sudden')!
const fog = { ...preset, id: 'fog', name: 'Heavy fog' }
const observationMs: Record<string, number> = { single: 5000, slow: 13_000, fog: 27_000 }

export function createTrials(seed: number, runs = RUNS_PER_SCENARIO): Trial[] {
  const pick = seededRandom(seed)
  return [...SCENARIOS, fog].flatMap(template => Array.from({ length: runs }, (_, index) => {
    const id = template.id
    const stopEvent = template.events.find(event => event.action.type === 'stop')
    const stopAtMs = stopEvent ? stopEvent.at + Math.floor(pick(-2, 3)) * STEP_MS : null
    const positionM = id === 'toll' ? pick(TOLL_ZONE.fromM + 35, TOLL_ZONE.toM - 35) :
      id === 'opposite' ? pick(2450, 2520) : pick(1330, 1720)
    const stop = stopEvent ? { positionM, direction: template.vehicles[0].direction } : null
    const gapRanges: [number, number][] = id === 'clear'
      ? [[45, 65], [80, 105], [120, 150], [500, 570]]
      : [[70, 140], [230, 380], [400, 550]]
    const gaps = template.vehicles.slice(1).map((_, i) => pick(...gapRanges[i]))
    const vehicles = template.vehicles.map((vehicle, i) => {
      const speedKmh = id === 'slow' && i === 0 ? pick(14, 28) :
        id === 'opposite' && i > 0 ? pick(40, 52) :
        (id === 'sudden' || id === 'fog') && i === 1 ? pick(75, 100) : pick(40, 100)
      const atStop = i === 0 ? positionM :
        id === 'opposite' ? positionM + 35 + gaps[i - 1] / 8 :
        positionM + (vehicle.direction === 'up' ? -1 : 1) * gaps[i - 1]
      const delta = speedKmh / 3.6 * (stopAtMs ?? 0) / 1000
      return { ...vehicle, speedKmh, positionM: atStop - (vehicle.direction === 'up' ? delta : -delta) }
    })
    let lastAt = (stopAtMs ?? 0) - STEP_MS
    const events = template.events.filter(({ action }) =>
      id !== 'single' || action.type !== 'report' || action.reporterId === 'Car A',
    ).map(event => {
      const offset = event.at - stopEvent!.at
      const jitter = event.action.type === 'report' ? Math.floor(pick(-1, 2)) * STEP_MS : 0
      lastAt = Math.max(lastAt + STEP_MS, stopAtMs! + offset + jitter)
      return { ...event, at: lastAt }
    })
    const confirmationAt = events.filter(event => event.action.type === 'report').at(-1)?.at
    const clearanceAtMs = id === 'clear' ? stopAtMs! + Math.max(...vehicles.slice(1, 4).map((car, i) => {
      const travelMs = 1000 * gaps[i] / (car.speedKmh / 3.6)
      return (Math.floor(travelMs / STEP_MS) + 1) * STEP_MS
    })) : null
    const expiryAt = id === 'sudden' ? confirmationAt! + TRUST.expiresAfterMs : null
    const endMs = clearanceAtMs !== null ? clearanceAtMs + 2000 :
      expiryAt !== null ? expiryAt + 2000 :
      (stopAtMs ?? 0) + (observationMs[id] ?? 22_000)
    const expectedAlert = id === 'sudden' || id === 'clear' || id === 'fog'
    return {
      run: index + 1,
      scenario: { ...template, vehicles, events },
      stopAtMs, stop, endMs, expectedAlert, clearanceAtMs,
      warningWindow: expectedAlert ? [confirmationAt!, clearanceAtMs ?? expiryAt ?? endMs + STEP_MS] : null,
      expectedStatus: id === 'clear' ? 'cleared' : id === 'sudden' ? 'expired' : id === 'single' ? 'pending' :
        id === 'fog' || id === 'opposite' ? 'confirmed' : null,
      visibilityM: id === 'fog' ? pick(20, 55) : null,
    }
  }))
}

function signedDistance(stop: HazardLocation, car: Vehicle) {
  return stop.direction === 'up' ? stop.positionM - car.positionM : car.positionM - stop.positionM
}

export function isApproaching(stop: HazardLocation | null, car: Vehicle): boolean {
  return stop !== null && car.direction === stop.direction && signedDistance(stop, car) > 1e-7
}

export function* replay(trial: Trial) {
  let state = createSimulation(trial.scenario.vehicles)
  while (state.now < trial.endMs) {
    const previous = state
    state = advanceScenario(state, trial.scenario)
    yield { previous, state }
  }
}

export function runTrial(
  trial: Trial,
  clock = () => performance.now(),
  observe?: (state: Simulation, alerts: Alert[]) => void,
) {
  let firstAlert: { atMs: number; calculationMs: number; sinceStopS: number | null } | null = null
  let firstWarning: {
    atMs: number; vehicleId: string; level: Alert['level']; distanceM: number;
    estimatedLeadS: number; observedLeadS: number | null
  } | null = null
  const unexpected = new Map<string, { vehicleId: string; firstAtMs: number; lastAtMs: number; count: number }>()
  let incident: Simulation['incidents'][number] | undefined

  for (const { previous, state } of replay(trial)) {
    const started = clock()
    const alerts = nearestAlerts(state)
    const calculationMs = clock() - started
    observe?.(state, alerts)
    incident = state.incidents[0]
    if (!firstAlert && alerts.length > 0) {
      firstAlert = {
        atMs: state.now, calculationMs,
        sinceStopS: trial.stopAtMs === null ? null : (state.now - trial.stopAtMs) / 1000,
      }
    }
    if (firstWarning?.observedLeadS === null && trial.stop) {
      const car = state.vehicles.find(vehicle => vehicle.id === firstWarning!.vehicleId)!
      const before = previous.vehicles.find(vehicle => vehicle.id === car.id)!
      const fromM = signedDistance(trial.stop, before)
      const toM = signedDistance(trial.stop, car)
      if (fromM > 0 && toM <= 0) {
        const crossingAt = previous.now + STEP_MS * fromM / (fromM - toM)
        firstWarning.observedLeadS = (crossingAt - firstWarning.atMs) / 1000
      }
    }
    if (!firstWarning) {
      const urgent = alerts.filter(alert => alert.level !== 'green')
        .sort((left, right) => left.timeToHazardS - right.timeToHazardS)[0]
      if (urgent) {
        firstWarning = {
          atMs: state.now, vehicleId: urgent.vehicleId, level: urgent.level, distanceM: urgent.distanceM,
          estimatedLeadS: urgent.timeToHazardS, observedLeadS: null,
        }
      }
    }
    const inWindow = trial.warningWindow && trial.warningWindow[0] <= state.now && state.now < trial.warningWindow[1]
    for (const alert of alerts) {
      const car = state.vehicles.find(vehicle => vehicle.id === alert.vehicleId)
      if (inWindow && car && isApproaching(trial.stop, car)) continue
      const record = unexpected.get(alert.vehicleId) ?? {
        vehicleId: alert.vehicleId, firstAtMs: state.now, lastAtMs: state.now, count: 0,
      }
      record.lastAtMs = state.now
      record.count++
      unexpected.set(alert.vehicleId, record)
    }
  }
  const fog = trial.visibilityM === null ? null : {
    visibilityM: trial.visibilityM,
    safeSpeedKmh: safeSpeedKmh(trial.visibilityM),
  }
  const actualStatus = incident?.status ?? null
  const failures: string[] = []
  if (Boolean(firstAlert) !== trial.expectedAlert) failures.push('Alert outcome disagreed with the fixture.')
  if (trial.expectedAlert && firstWarning?.observedLeadS == null) failures.push('No observed red or amber warning lead time.')
  if (unexpected.size) failures.push('An alert went to an ineligible vehicle or arrived outside the expected window.')
  if (actualStatus !== trial.expectedStatus) failures.push('Unexpected final hazard state.')
  if (trial.expectedStatus === 'cleared' && incident?.passerIds.length !== TRUST.requiredPassers) {
    failures.push('All-clear did not have the required distinct passers.')
  }
  if (fog) {
    const speed = fog.safeSpeedKmh / 3.6
    const distance = speed * ADVISOR.reactionS + speed ** 2 / (2 * ADVISOR.friction * ADVISOR.gravity)
    if (Math.abs(distance - fog.visibilityM) > 1e-8) failures.push('Fog advisory speed did not solve the model.')
  }
  return {
    trial,
    raisedAlert: firstAlert !== null,
    firstAlert,
    firstWarning,
    unexpectedAlerts: [...unexpected.values()],
    finalStatus: actualStatus,
    passerIds: incident?.passerIds ?? [],
    fog,
    failures,
  }
}

export type ScenarioResult = ReturnType<typeof runTrial>
