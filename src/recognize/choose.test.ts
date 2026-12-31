import { expect, test } from 'vitest'
import type { Pixels } from '../processing/alpha'
import { solid } from '../test/pixels'
import { type Look, chooseLabel, lookAt, readWords } from './choose'

const pack = (...v: number[]) => btoa(String.fromCharCode(...v.map((n) => n & 255)))
/** Each word points its own way: three for the kinds, three for the colors. */
const words = readWords([
  { type: 'top', v: pack(127, 0, 0, 0, 0, 0) }, { type: 'jumper', v: pack(0, 127, 0, 0, 0, 0) },
  { type: 'top', color: 'grey', v: pack(0, 0, 0, 127, 0, 0) }, { type: 'top', color: 'black', v: pack(0, 0, 0, 0, 127, 0) },
  { type: 'jumper', color: 'red', v: pack(0, 0, 0, 0, 0, 127) },
])
const picture = (...v: number[]) => Float32Array.from(v)

const even = (light: number, more: Partial<Look> = {}): Look => ({ light, chroma: 0, hue: 0, even: true, twoTone: false, ...more })
test('takes the kind and then the color that are most like the picture', () => {
  expect(chooseLabel(picture(0.5, 0.1, 0, 0.3, 0.2, 0), even(60), words)).toEqual({ type: 'top', color: 'grey', sure: true })
})
test('compares colors only with the words for that kind of clothes', () => {
  expect(chooseLabel(picture(0.5, 0.1, 0, 0.1, 0.2, 0.9), even(60), words).color).toBe('black')
})
test('very dark clothes that look grey are black, because the light in a shop picture makes black look grey', () => {
  expect(chooseLabel(picture(0.5, 0, 0, 0.3, 0.2, 0), even(15), words).color).toBe('black')
  expect(chooseLabel(picture(0.5, 0, 0, 0.3, 0.2, 0), even(24), words).color).toBe('grey')
})
test('the length of a word or picture does not matter, only its direction', () => {
  const uneven = readWords([{ type: 'top', v: pack(20, 0) }, { type: 'jumper', v: pack(90, 90) }, { type: 'top', color: 'red', v: pack(1, 1) }, { type: 'jumper', color: 'blue', v: pack(1, 1) }])
  expect(chooseLabel(picture(9, 1), even(50), uneven).type).toBe('top')
})
const plain = readWords(['grey', 'white', 'beige'].map((color, i) => ({ type: 'top', color, v: pack(...[0, 1, 2, 3].map((k) => (k === i + 1 ? 127 : 0))) })).concat([{ type: 'top', color: 'multicolor', v: pack(0, 0, 0, 0) }]).concat([{ type: 'top', v: pack(127, 0, 0, 0) } as never, { type: 'shoes', v: pack(-127, 0, 0, 0) } as never, { type: 'shoes', color: 'white', v: pack(0, 0, 127, 0) }]))
test('something almost white is not grey, and something clearly darker is not white', () => {
  const greyish = picture(0.9, 0.3, 0.2, 0), whitish = picture(0.9, 0.2, 0.3, 0)
  expect(chooseLabel(greyish, even(93), plain).color).toBe('white')
  expect(chooseLabel(greyish, even(83), plain).color).toBe('grey')
  expect(chooseLabel(whitish, even(75), plain).color).toBe('grey')
  expect(chooseLabel(whitish, even(85), plain).color).toBe('white')
  expect(chooseLabel(whitish, even(75, { even: false }), plain).color).toBe('white') // white with dark parts, not grey
})
test('a warm light grey is beige', () => {
  expect(chooseLabel(picture(0.9, 0.3, 0, 0.2), even(80, { chroma: 13, hue: 80 }), plain).color).toBe('beige')
  expect(chooseLabel(picture(0.9, 0.3, 0, 0.2), even(80, { chroma: 13, hue: 250 }), plain).color).toBe('grey')
})
test('clothes in two clear colors are multicolor, but shoes with a dark part keep their main color', () => {
  expect(chooseLabel(picture(0.9, 0.3, 0, 0), even(60, { twoTone: true }), plain).color).toBe('multicolor')
  expect(chooseLabel(picture(-0.9, 0, 0.3, 0), even(60, { twoTone: true, even: false }), plain).color).toBe('white')
})

type RGBA = [number, number, number, number]
function striped(one: RGBA, two: RGBA, share = 0.5): Pixels {
  const p = solid(280, 280, one)
  for (let i = 0; i < 280 * 280; i++) if ((i % 280) % 40 < 40 * share) p.data.set(two, i * 4)
  return p
}
test('looks at the cloth only, not at what was cut away', () => {
  const black = solid(10, 10, [0, 0, 0, 255])
  for (let i = 0; i < 40; i++) black.data.set([255, 255, 255, 0], i * 4)
  expect(lookAt(black).light).toBeCloseTo(0)
  expect(lookAt(solid(4, 4, [255, 255, 255, 255]))).toMatchObject({ light: expect.closeTo(100), chroma: expect.closeTo(0, 0), even: true, twoTone: false })
  expect(lookAt(solid(4, 4, [119, 119, 119, 255])).light).toBeCloseTo(50, 0)
  expect(lookAt(solid(4, 4, [214, 191, 155, 255])).hue).toBeGreaterThan(60)
})
test('sees two colors in stripes, also when one is dark, but not in a fold, a fade or a small print', () => {
  expect(lookAt(striped([0, 60, 170, 255], [20, 20, 24, 255])).twoTone).toBe(true)
  expect(lookAt(striped([255, 255, 255, 255], [25, 40, 90, 255])).twoTone).toBe(true)
  expect(lookAt(striped([255, 255, 255, 255], [215, 215, 218, 255])).twoTone).toBe(false)
  expect(lookAt(striped([60, 60, 64, 255], [110, 110, 114, 255])).twoTone).toBe(false)
  expect(lookAt(striped([255, 255, 255, 255], [200, 20, 20, 255], 0.1)).twoTone).toBe(false)
})
test('a few bright letters do not hide the stripes under them', () => {
  const shirt = striped([0, 60, 170, 255], [20, 20, 24, 255])
  for (let y = 100; y < 130; y++) for (let x = 60; x < 160; x++) shirt.data.set([250, 190, 40, 255], (y * 280 + x) * 4)
  expect(lookAt(shirt).twoTone).toBe(true)
})
test('an empty picture has a look too', () => {
  expect(lookAt(solid(5, 5, [0, 0, 0, 0])).twoTone).toBe(false)
})
