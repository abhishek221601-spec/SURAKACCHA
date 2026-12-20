import { expect, it } from 'vitest'
import { captureSpeed, compareSpeedRecordings, findSpeedDecreases, readSpeedRecording, type SpeedSample } from './speedStudy'

const sample = (atMs: number, speedMps: number): SpeedSample => captureSpeed({ timestamp: atMs, coords: { speed: speedMps, accuracy: 5 } }, atMs)

it('keeps missing speeds, poor location accuracy and stale fixes out of the review', () => {
  expect(captureSpeed({ timestamp: 50, coords: { speed: null, accuracy: 4 } }, 100)).toEqual({
    atMs: 50, speedMps: null, horizontalAccuracyM: 4, quality: 'speed-unavailable',
  })
  expect(captureSpeed({ timestamp: 100, coords: { speed: 4, accuracy: 30 } }, 100).quality).toBe('location-uncertain')
  expect(captureSpeed({ timestamp: 100, coords: { speed: 4, accuracy: 3 } }, 5000).quality).toBe('stale')
  expect(findSpeedDecreases([sample(0, 10), sample(1000, 8), sample(5000, 4)])).toEqual([])
})

it('flags one sustained decrease and compares only a nearby follower sample', () => {
  const lead = readSpeedRecording({ version: 1, role: 'lead', samples: [
    { ...sample(0, 10), latitude: 0, longitude: 0 }, sample(1000, 9), sample(2000, 7), sample(3000, 5),
  ] })
  expect(lead.samples[0]).not.toHaveProperty('latitude')
  expect(findSpeedDecreases(lead.samples)).toEqual([{ atMs: 2000, fromMps: 10, toMps: 7 }])
  const follower = readSpeedRecording({ version: 1, role: 'follower', samples: [sample(2200, 8)] })
  expect(compareSpeedRecordings(lead, follower)).toMatchObject([{ followerMps: 8, offsetMs: 200 }])
  expect(compareSpeedRecordings(lead, { ...follower, samples: [sample(5000, 8)] })[0].followerMps).toBeNull()
})
