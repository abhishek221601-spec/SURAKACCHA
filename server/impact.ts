import { ALERT_RADIUS_M } from '../src/pair/types'
import { IMPACT_WINDOW_MS, REQUIRED_DRIVERS, type ImpactStatus } from '../src/pair/impact'

export type Impact = {
  lat: number
  lon: number
  at: number
  voters: { slot: number; device: string }[]
  preview?: string
}

export function impactStatus(impact: Impact | undefined, now: number): ImpactStatus {
  if (!impact || (!impact.preview && now - impact.at > IMPACT_WINDOW_MS)) return { count: 0 }
  return { count: impact.voters.length, preview: impact.preview }
}

export function confirmImpact(
  existing: Impact | undefined, point: { lat: number; lon: number; time: number },
  slot: number, device: string, now: number, simulated: boolean,
): Impact | string {
  if (existing?.preview) return existing
  const impact = existing && now - existing.at <= IMPACT_WINDOW_MS ? existing :
    { lat: point.lat, lon: point.lon, at: point.time, voters: [] } as Impact
  if (Math.abs(impact.at - point.time) > IMPACT_WINDOW_MS) return 'expired'
  if (impact.voters.some(vote => vote.slot === slot || vote.device === device)) return 'duplicate'
  const rad = Math.PI / 180
  const dy = (point.lat - impact.lat) * rad
  const dx = ((point.lon - impact.lon + 540) % 360 - 180) * rad
  const distance = 6371000 * Math.hypot(dy, dx * Math.cos(impact.lat * rad))
  if (distance > ALERT_RADIUS_M) return 'outside'
  impact.voters.push({ slot, device })
  if (impact.voters.length === REQUIRED_DRIVERS) {
    const where = simulated ? 'Simulated test course' :
      'Approximate GPS location ' + impact.lat.toFixed(4) + ', ' + impact.lon.toFixed(4)
    impact.preview = [
      'Subject — Road surface inspection requested',
      'Highway maintenance team,',
      'Five participants reported strong jolts within ' + ALERT_RADIUS_M + ' m of the first reading.',
      where, 'First report at ' + new Date(impact.at).toISOString(),
      'Please inspect the road surface. The cause is unverified.',
      'SURAKACCHA · ' + (simulated ? 'Simulated exercise' : 'Private-course pilot'),
    ].join('\n')
  }
  return impact
}
