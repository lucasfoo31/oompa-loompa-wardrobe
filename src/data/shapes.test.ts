import { expect, test } from 'vitest'
import { BODY } from '../body/shape'
import { shapesOf } from './shapes'

const own = { ...BODY.loompa, height: 1.5 }
const read = (shape: unknown) => shapesOf([{ id: 'loompa', shape }, { id: 'oompa', shape: null }])

test('a person\'s own body is used, and nobody else\'s', () => {
  expect(read(own)).toEqual({ loompa: own })
  expect(read(null)).toEqual({})
  expect(shapesOf([])).toEqual({})
})
test('extra notes beside the numbers are left out', () => {
  expect(read({ ...own, note: 'by eye' })).toEqual({ loompa: own })
})
test.each<[string, unknown]>([
  ['a missing number', { ...own, waist: undefined }],
  ['a number written as text', { ...own, waist: '0.8' }],
  ['centimeters instead of meters', { ...own, height: 150 }],
  ['a slipped decimal', { ...own, head: 2.3 }],
  ['legs that leave no room for a torso', { ...own, inseam: 1.05 }],
  ['a waist where the wrist should be', { ...own, wrist: 0.84 }],
  ['a zero', { ...own, arm: 0 }],
  ['not a number', { ...own, arm: NaN }],
  ['an unknown build', { ...own, build: 'robot' }],
  ['text', 'tall'],
  ['a list', []],
])('%s gives the average body instead of a broken model', (_, shape) => {
  expect(read(shape)).toEqual({})
})
