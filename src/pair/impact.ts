export const REQUIRED_DRIVERS = 5
export const IMPACT_WINDOW_MS = 5 * 60_000
// Exploratory threshold for two high acceleration samples in a short burst.
export const IMPACT_MPS2 = 12

export function motionBurst() {
  let first: number | undefined
  return (sample: Pick<DeviceMotionEvent, 'acceleration' | 'timeStamp'>) => {
    const { x, y, z } = sample.acceleration ?? {}
    if (x == null || y == null || z == null) return false
    const magnitude = Math.hypot(x, y, z)
    if (!Number.isFinite(magnitude) || magnitude < IMPACT_MPS2) return false
    const elapsed = sample.timeStamp - (first ?? -Infinity)
    if (elapsed > 250 || elapsed < 0) first = sample.timeStamp
    else if (elapsed >= 10) {
      first = undefined
      return true
    }
    return false
  }
}

export type ImpactStatus = { count: number; preview?: string }
