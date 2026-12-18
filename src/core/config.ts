// Illustrative demo values to confirm against road-safety research.
// https://www.gov.uk/guidance/the-highway-code/general-rules-techniques-and-advice-for-all-drivers-and-riders-103-to-158#rule126
export const ALERT_THRESHOLDS_S = { red: 8, amber: 20 }

export const TRUST = {
  reportWindowMs: 30_000,
  requiredReporters: 2,
  stoppedForMs: 20_000,
  expiresAfterMs: 120_000,
  requiredPassers: 3,
  minimumPassSpeedKmh: 40,
}

export const ADVISOR = { reactionS: 1.5, friction: 0.5, gravity: 9.81 }
