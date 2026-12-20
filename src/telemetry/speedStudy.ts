export type VehicleRole = 'lead' | 'follower'
export type Quality = 'usable' | 'speed-unavailable' | 'location-uncertain' | 'stale'
export type SpeedSample = {
  atMs: number
  speedMps: number | null
  horizontalAccuracyM: number | null
  quality: Quality
}
export type SpeedRecording = { version: 1; role: VehicleRole; samples: SpeedSample[] }
export type SpeedDecrease = { atMs: number; fromMps: number; toMps: number }

export const MAX_CAPTURE_MS = 15 * 60 * 1000
export const MAX_SAMPLES = 3600
export const MAX_IMPORT_BYTES = 1024 * 1024
const MAX_FIX_AGE_MS = 4000
const MAX_HORIZONTAL_ACCURACY_M = 25
const qualities: readonly Quality[] = ['usable', 'speed-unavailable', 'location-uncertain', 'stale']

function validSpeed(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 80
}

function validAccuracy(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

export function captureSpeed(
  position: Pick<GeolocationPosition, 'timestamp'> & { coords: Pick<GeolocationCoordinates, 'speed' | 'accuracy'> },
  receivedAt: number,
): SpeedSample {
  const speedMps = validSpeed(position.coords.speed) ? position.coords.speed : null
  const horizontalAccuracyM = validAccuracy(position.coords.accuracy) ? position.coords.accuracy : null
  const atMs = validAccuracy(position.timestamp) ? Math.trunc(position.timestamp) : receivedAt
  const age = receivedAt - position.timestamp
  const quality = !Number.isFinite(age) || age < -1000 || age > MAX_FIX_AGE_MS ? 'stale' :
    speedMps === null ? 'speed-unavailable' :
      horizontalAccuracyM === null || horizontalAccuracyM > MAX_HORIZONTAL_ACCURACY_M ? 'location-uncertain' : 'usable'
  return { atMs, speedMps, horizontalAccuracyM, quality }
}

function isUsable(sample: SpeedSample): sample is SpeedSample & { speedMps: number } {
  return sample.quality === 'usable' && sample.speedMps !== null
}

export function findSpeedDecreases(samples: readonly SpeedSample[]): SpeedDecrease[] {
  const events: SpeedDecrease[] = []
  let start: (SpeedSample & { speedMps: number }) | undefined
  let recorded = false
  for (let i = 1; i < samples.length; i++) {
    const previous = samples[i - 1]
    const next = samples[i]
    const seconds = (next.atMs - previous.atMs) / 1000
    // Review filters for the pilot. These do not represent a collision or braking threshold.
    if (!isUsable(previous) || !isUsable(next) || seconds < .5 || seconds > 3 ||
        (previous.speedMps - next.speedMps) / seconds < .75) {
      start = undefined
      recorded = false
      continue
    }
    if (!start) {
      start = previous
      continue
    }
    if (!recorded && start.speedMps - next.speedMps >= 2) {
      events.push({ atMs: next.atMs, fromMps: start.speedMps, toMps: next.speedMps })
      recorded = true
    }
  }
  return events
}

export function compareSpeedRecordings(lead: SpeedRecording, follower: SpeedRecording) {
  const followerSamples = follower.samples.filter(isUsable)
  let index = 0
  return findSpeedDecreases(lead.samples).map(event => {
    while (index + 1 < followerSamples.length &&
      Math.abs(followerSamples[index + 1].atMs - event.atMs) <= Math.abs(followerSamples[index].atMs - event.atMs)) index++
    const sample = followerSamples[index]
    const offsetMs = sample ? sample.atMs - event.atMs : null
    return {
      ...event,
      followerMps: sample && offsetMs !== null && Math.abs(offsetMs) <= 1500 ? sample.speedMps : null,
      offsetMs: offsetMs !== null && Math.abs(offsetMs) <= 1500 ? offsetMs : null,
    }
  })
}

export function readSpeedRecording(data: unknown): SpeedRecording {
  if (!data || typeof data !== 'object' || !('role' in data) || !('samples' in data) || !('version' in data) ||
      data.version !== 1 || (data.role !== 'lead' && data.role !== 'follower') ||
      !Array.isArray(data.samples) || data.samples.length > MAX_SAMPLES) {
    throw new Error('Invalid SURAKACCHA recording.')
  }
  const samples: SpeedSample[] = []
  for (const source of data.samples as Record<string, unknown>[]) {
    if (!source || !Number.isSafeInteger(source.atMs) || Number(source.atMs) < 0 ||
        Number(source.atMs) > 8_640_000_000_000_000 ||
        (source.speedMps !== null && !validSpeed(source.speedMps)) ||
        (source.horizontalAccuracyM !== null && !validAccuracy(source.horizontalAccuracyM)) ||
        !qualities.includes(source.quality as Quality) ||
        (source.quality === 'usable' && (source.speedMps === null || source.horizontalAccuracyM === null ||
          Number(source.horizontalAccuracyM) > MAX_HORIZONTAL_ACCURACY_M))) {
      throw new Error('Invalid SURAKACCHA recording.')
    }
    const atMs = Number(source.atMs)
    if (samples.length && atMs <= samples[samples.length - 1].atMs) throw new Error('Invalid SURAKACCHA recording.')
    samples.push({
      atMs, speedMps: source.speedMps, horizontalAccuracyM: source.horizontalAccuracyM,
      quality: source.quality as Quality,
    })
  }
  return { version: 1, role: data.role, samples }
}
