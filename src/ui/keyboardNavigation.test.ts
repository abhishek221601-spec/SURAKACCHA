import { expect, it } from 'vitest'
import { nextTab } from './keyboardNavigation'

it('cycles inspector tabs without overriding the Tab key', () => {
  expect(nextTab(0, 4, 'ArrowLeft')).toBe(3)
  expect(nextTab(3, 4, 'ArrowRight')).toBe(0)
  expect(nextTab(2, 4, 'Home')).toBe(0)
  expect(nextTab(1, 4, 'End')).toBe(3)
  expect(nextTab(1, 4, 'Tab')).toBeNull()
})
