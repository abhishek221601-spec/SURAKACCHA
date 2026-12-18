import { ADVISOR } from './config'

export function safeSpeedKmh(
  visibilityM: number,
  reactionS = ADVISOR.reactionS,
  friction = ADVISOR.friction,
): number {
  if (!Number.isFinite(visibilityM) || visibilityM < 0 ||
      !Number.isFinite(reactionS) || reactionS < 0 ||
      !Number.isFinite(friction) || friction <= 0) {
    throw new RangeError('Use finite, nonnegative visibility and reaction time, and positive friction.')
  }
  const braking = friction * ADVISOR.gravity
  const reaction = braking * reactionS
  return 3.6 * (Math.sqrt(reaction ** 2 + 2 * braking * visibilityM) - reaction)
}
