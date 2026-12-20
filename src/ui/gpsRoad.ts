import type { Reading } from './LiveDrive'

type Role = 'lead' | 'follower'

export function gpsSpeed(data: Reading | undefined, role: Role) {
  const measured = data?.[role]
  const value = measured ?? data?.estimated?.[role]
  if (value == null) return '—'
  return (measured == null ? '≈ ' : '') + Math.round(value * 3.6)
}

export function gpsMotion(data?: Reading) {
  const gap = data?.gap ?? null
  const fresh = data && !data.age && data.synchronized && gap !== null &&
    data.phones.lead === 'online' && data.phones.follower === 'online'
  return {
    lead: data?.lead ?? data?.estimated?.lead ?? null,
    follower: data?.follower ?? data?.estimated?.follower ?? null,
    gap,
    // Keep both sprites legible at very short and long distances.
    displayGap: gap === null ? null : Math.max(30, Math.min(125, gap)),
    animate: Boolean(fresh),
  }
}
