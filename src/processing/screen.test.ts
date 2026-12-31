import { expect, test } from 'vitest'
import type { Pixels } from './alpha'
import type { RGB } from './shop'
import { cutScreen, screenColor } from './screen'

const GREEN: RGB = [63, 163, 77], PINK: RGB = [255, 79, 163]
/** A picture painted by a rule, with a little noise like a JPEG has. */
function paint(width: number, height: number, at: (x: number, y: number) => RGB): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) at(i % width, Math.floor(i / width)).forEach((v, c) => (data[i * 4 + c] = v + ((i * 7 + c * 3) % 5) - 2))
  for (let i = 3; i < data.length; i += 4) data[i] = 255
  return { data, width, height }
}
const mix = (a: RGB, b: RGB, part: number) => a.map((v, c) => v * part + b[c] * (1 - part)) as RGB
/** Trousers: two legs with the background between them, and edges that are half one and half the other. */
const trousers = (cloth: RGB, back: RGB) => paint(120, 160, (x, y) => {
  const leg = (from: number, to: number) => (x > from && x < to ? 1 : x === from || x === to ? 0.5 : 0)
  const part = y < 20 || y > 140 ? 0 : y < 60 ? leg(30, 90) : Math.max(leg(30, 55), leg(65, 90))
  return mix(cloth, back, part)
})
const alpha = (p: Pixels, x: number, y: number) => p.data[(y * p.width + x) * 4 + 3]
const color = (p: Pixels, x: number, y: number) => [...p.data.slice((y * p.width + x) * 4, (y * p.width + x) * 4 + 3)]

test('knows a flat green or pink background, also when its light falls off a little', () => {
  expect(screenColor(trousers([30, 40, 70], GREEN))).not.toBeNull()
  expect(screenColor(trousers([40, 120, 60], PINK))).not.toBeNull()
  expect(screenColor(paint(100, 100, (x) => mix(GREEN, [40, 104, 49], x / 100)))).not.toBeNull()
})
test('a floor, a bed, a lawn and a white studio are no such background', () => {
  expect(screenColor(paint(100, 100, (_x, y) => (Math.floor(y / 9) % 2 ? [170, 122, 74] : [150, 104, 60])))).toBeNull()
  expect(screenColor(paint(100, 100, () => [243, 243, 243]))).toBeNull()
  expect(screenColor(paint(100, 100, (x, y) => ((x * 13 + y * 7) % 11 < 5 ? [70, 110, 45] : [120, 135, 60])))).toBeNull()
})
test.each<[string, RGB, RGB]>([['white', [242, 242, 240], GREEN], ['navy', [26, 33, 52], GREEN], ['black', [18, 18, 20], GREEN], ['olive', [96, 108, 62], GREEN], ['green', [40, 120, 60], PINK]])('cuts out %s trousers whole, with the gap between the legs', (_name, cloth, back) => {
  const cut = cutScreen(trousers(cloth, back))!
  for (const [x, y] of [[60, 40], [40, 100], [80, 100], [35, 130]]) expect(alpha(cut, x, y)).toBe(255)
  for (const [x, y] of [[5, 5], [60, 100], [60, 139], [110, 80], [60, 150]]) expect(alpha(cut, x, y)).toBe(0)
})
test('none of the background is left on the edge', () => {
  const cut = cutScreen(trousers([242, 242, 240], GREEN))!
  for (const x of [30, 31, 55, 54, 65, 90]) if (alpha(cut, x, 100) > 0) {
    const [r, g, b] = color(cut, x, 100)
    expect(g - Math.max(r, b)).toBeLessThan(12)
  }
})
test('specks and buttons on the background are not part of the clothes', () => {
  const p = trousers([26, 33, 52], GREEN)
  for (let y = 5; y < 12; y++) for (let x = 100; x < 110; x++) p.data.set([30, 60, 40], (y * 120 + x) * 4)
  expect(alpha(cutScreen(p)!, 105, 8)).toBe(0)
})
test('without such a background nothing is cut', () => {
  expect(cutScreen(paint(60, 60, () => [243, 243, 243]))).toBeNull()
})
