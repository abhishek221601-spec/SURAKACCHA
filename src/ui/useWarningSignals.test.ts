import { expect, it, vi } from 'vitest'
import { vibrateWarning } from './useWarningSignals'

it('requests a distinct stop vibration and tolerates unsupported or blocked devices', () => {
  const vibrate = vi.fn(() => true)
  expect(vibrateWarning({ vibrate }, 'red')).toBe(true)
  expect(vibrate).toHaveBeenCalledWith([160, 75, 160, 75, 200])
  expect(vibrateWarning({}, 'red')).toBe(false)
  expect(vibrateWarning({ vibrate: () => false }, 'amber')).toBe(false)
  expect(vibrateWarning({ vibrate: () => { throw new Error('blocked') } }, 'red')).toBe(false)
})
