import { expect, test } from 'vitest'
import { composite, paint } from './mask'
import { at, solid } from '../test/pixels'

const W = 100
test('erasing clears the middle and leaves the rest alone', () => {
  const mask = new Uint8ClampedArray(W * W).fill(255)
  paint(mask, W, W, { x: 50, y: 50, r: 20, mode: 'erase' })
  expect(mask[50 * W + 50]).toBe(0)
  expect(mask[50 * W + 71]).toBe(255)
})
test('the brush edge is soft over its outer fifth', () => {
  const mask = new Uint8ClampedArray(W * W).fill(255)
  paint(mask, W, W, { x: 50, y: 50, r: 20, mode: 'erase' })
  expect(mask[50 * W + 65]).toBe(0)
  const edge = mask[50 * W + 68]
  expect(edge).toBeGreaterThan(20)
  expect(edge).toBeLessThan(235)
})
test('restoring brings the original pixels back', () => {
  const mask = new Uint8ClampedArray(W * W)
  paint(mask, W, W, { x: 50, y: 50, r: 20, mode: 'restore' })
  const out = composite(solid(W, W, [10, 20, 30, 255]), mask)
  expect(at(out, 50, 50)).toEqual([10, 20, 30, 255])
  expect(at(out, 5, 5)[3]).toBe(0)
})
test('going over the soft edge twice never undoes a stroke', () => {
  const mask = new Uint8ClampedArray(W * W).fill(255)
  paint(mask, W, W, { x: 50, y: 50, r: 20, mode: 'erase' })
  paint(mask, W, W, { x: 60, y: 50, r: 20, mode: 'erase' })
  expect(mask[50 * W + 50]).toBe(0)
})
test('painting off the picture is harmless', () => {
  const mask = new Uint8ClampedArray(W * W).fill(255)
  paint(mask, W, W, { x: -5, y: 105, r: 20, mode: 'erase' })
  expect(mask[0]).toBe(255)
})
