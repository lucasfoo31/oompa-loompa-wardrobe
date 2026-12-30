import { expect, test } from 'vitest'
import { applyAdjust } from './adjust'
import { at, solid } from '../test/pixels'

const none = { warmth: 0, brightness: 0, strength: 0 }
const jeans = () => solid(1, 1, [118, 124, 130, 200])
const spread = (p: number[]) => Math.max(...p.slice(0, 3)) - Math.min(...p.slice(0, 3))

test('zero settings change nothing', () => {
  expect(at(applyAdjust(jeans(), none), 0, 0)).toEqual([118, 124, 130, 200])
})
test('warmer raises red and lowers blue', () => {
  const [r, , b] = at(applyAdjust(jeans(), { ...none, warmth: 0.5 }), 0, 0)
  expect(r).toBeGreaterThan(118)
  expect(b).toBeLessThan(130)
})
test('more strength moves a color away from grey but keeps grey grey', () => {
  expect(spread(at(applyAdjust(jeans(), { ...none, strength: 1 }), 0, 0))).toBeGreaterThan(20)
  expect(at(applyAdjust(solid(1, 1, [128, 128, 128, 255]), { ...none, strength: 1 }), 0, 0)).toEqual([128, 128, 128, 255])
})
test('brightness changes the color but never the transparency', () => {
  const p = at(applyAdjust(jeans(), { ...none, brightness: 0.5 }), 0, 0)
  expect(p[1]).toBeGreaterThan(124)
  expect(p[3]).toBe(200)
})
test('the photo passed in is not changed', () => {
  const img = jeans()
  applyAdjust(img, { warmth: 1, brightness: 1, strength: 1 })
  expect(at(img, 0, 0)).toEqual([118, 124, 130, 200])
})
