import { expect, test } from 'vitest'
import { block, solid } from '../test/pixels'
import { SIDE, toInput } from './input'

const at = (input: Float32Array, x: number, y: number) => [0, 1, 2].map((c) => input[c * SIDE * SIDE + y * SIDE + x])

test('puts the clothes in the middle of a white square, with a small edge around them', () => {
  const input = toInput(solid(100, 200, [0, 0, 0, 255]))
  expect(input).toHaveLength(3 * SIDE * SIDE)
  expect(at(input, SIDE / 2, SIDE / 2)).toEqual([-1, -1, -1]) // black
  expect(at(input, 2, SIDE / 2)).toEqual([1, 1, 1]) // white
  expect(at(input, SIDE / 2, 2)).toEqual([1, 1, 1])
  const row = Array.from({ length: SIDE }, (_, x) => at(input, x, SIDE / 2)[0]), wide = row.filter((v) => v < 0).length
  expect(wide / SIDE).toBeCloseTo(100 / 220, 1)
})
test('empty room around the clothes does not make them smaller', () => {
  const tight = toInput(solid(100, 100, [200, 30, 30, 255])), loose = toInput(block(200, 200, { x: 50, y: 50, w: 100, h: 100 }))
  const wide = (input: Float32Array) => Array.from({ length: SIDE }, (_, x) => at(input, x, SIDE / 2)[1]).filter((v) => v < 0.9).length
  expect(Math.abs(wide(tight) - wide(loose))).toBeLessThanOrEqual(1)
})
test('keeps red, green and blue apart, and fine patterns become their average', () => {
  const dots = solid(448, 448, [255, 0, 0, 255])
  for (let i = 0; i < 448 * 448; i++) if ((i + Math.floor(i / 448)) % 2) dots.data.set([0, 0, 255, 255], i * 4)
  const [r, g, b] = at(toInput(dots), SIDE / 2, SIDE / 2)
  expect(g).toBeCloseTo(-1)
  expect(r).toBeCloseTo(0, 0)
  expect(b).toBeCloseTo(0, 0)
})
