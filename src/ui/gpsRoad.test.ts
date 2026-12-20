import { expect, it } from 'vitest'
import type { Reading } from './LiveDrive'
import { gpsMotion, gpsSpeed } from './gpsRoad'

const reading: Reading = {
  lead: 0, follower: 12.5, gap: 82, age: 0, now: 1000, joined: true, synchronized: true,
  accuracy: { lead: 4, follower: 6 }, estimated: {}, phones: { lead: 'online', follower: 'online' },
}

it('keeps measured stops distinct from missing and estimated speeds', () => {
  expect(gpsSpeed(reading, 'lead')).toBe('0')
  expect(gpsSpeed(reading, 'follower')).toBe('45')
  expect(gpsSpeed(undefined, 'lead')).toBe('—')
  expect(gpsSpeed({ ...reading, lead: null, estimated: { lead: 10 } }, 'lead')).toBe('≈ 36')
  expect(gpsMotion()).toMatchObject({ gap: null, lead: null, follower: null, animate: false })
})

it('preserves actual separation while fitting the illustration and pauses stale motion', () => {
  expect(gpsMotion(reading)).toMatchObject({ gap: 82, animate: true })
  expect(gpsMotion({ ...reading, gap: 190 }).displayGap).toBeGreaterThan(gpsMotion({ ...reading, gap: 150 }).displayGap!)
  expect(gpsMotion({ ...reading, gap: 0 })).toMatchObject({ gap: 0, displayGap: 30 })
  expect(gpsMotion({ ...reading, gap: 450 })).toMatchObject({ gap: 450, displayGap: 125 })
  expect(gpsMotion({ ...reading, age: 5 }).animate).toBe(false)
  expect(gpsMotion({ ...reading, synchronized: false }).animate).toBe(false)
  expect(gpsMotion({ ...reading, gap: null }).animate).toBe(false)
})
