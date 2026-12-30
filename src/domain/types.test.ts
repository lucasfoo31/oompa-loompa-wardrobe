import { expect, test } from 'vitest'
import { COLORS, ITEM_TYPES, isAccessory, parseLabel } from './types'

test('has the 14 agreed types and 13 colors', () => {
  expect(ITEM_TYPES).toHaveLength(14)
  expect(COLORS).toHaveLength(13)
})
test('bags count as accessories and shoes and jumpers do not', () => {
  expect(isAccessory('bag')).toBe(true)
  expect(isAccessory('shoes')).toBe(false)
  expect(isAccessory('jumper')).toBe(false)
})
test('accepts a valid label', () => {
  expect(parseLabel({ type: 'top', color: 'blue', sure: true })).toEqual({ type: 'top', color: 'blue', sure: true })
})
test('rejects labels outside the lists', () => {
  expect(parseLabel({ type: 'spaceship', color: 'blue', sure: true })).toBeNull()
  expect(parseLabel({ type: 'top', color: 'mauve', sure: true })).toBeNull()
  expect(parseLabel('nonsense')).toBeNull()
  expect(parseLabel(null)).toBeNull()
})
test('a label that does not say it is sure counts as unsure', () => {
  expect(parseLabel({ type: 'top', color: 'blue' })?.sure).toBe(false)
})
