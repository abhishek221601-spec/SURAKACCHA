import { expect, it } from 'vitest'
import { mapSpacing } from './pairMap'

it('hides missing gaps and keeps both markers legible at short and long distances', () => {
  expect(mapSpacing(400, null)).toBeNull()
  expect(mapSpacing(400, 0)).toBeGreaterThan(28)
  expect(mapSpacing(400, 30)!).toBeLessThan(mapSpacing(400, 100)!)
  expect(mapSpacing(400, 500)).toBe(mapSpacing(400, 200))
})
