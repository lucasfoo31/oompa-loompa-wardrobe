import { expect, test } from 'vitest'
import { solid } from '../test/pixels'
import { type Area, BLACK, GREY, type RGB, STUDIO, SUN, WHITE, shaded, shopPicture } from '../test/shop'
import type { Pixels } from './alpha'
import { maskFrom } from './cut'
import { studioColor, takeShadow } from './shop'

const seen = (img: Pixels, x: number, y: number) => img.data[(y * img.width + x) * 4 + 3] > 127
const count = (img: Pixels, { x, y, w, h }: { x: number; y: number; w: number; h: number }) => {
  let n = 0
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (seen(img, i, j)) n++
  return n
}
// The corners of the new edge are rounded by a few pixels, so "whole" allows for those.
const SHIRT = { x: 100, y: 100, w: 200, h: 300 }, SIDE = { x: 300, y: 110, w: 4, h: 290 }

test('a plain light background is a studio, also with the small noise of a saved picture', () => {
  for (const noise of [0, 3]) {
    const { original, cutout } = shopPicture(shaded(WHITE), STUDIO, noise)
    studioColor(original, maskFrom(cutout))!.forEach((v, i) => expect(Math.abs(v - STUDIO[i])).toBeLessThanOrEqual(2))
  }
})
test('a background that changes from one side to the other is a room, not a studio', () => {
  const { original, cutout } = shopPicture(shaded(WHITE))
  for (let i = 0; i < original.data.length; i += 4) if (!cutout.data[i + 3]) for (let c = 0; c < 3; c++) original.data[i + c] -= ((i / 4) % 400) / 8
  expect(studioColor(original, maskFrom(cutout))).toBeNull()
})
test.each<[string, RGB]>([['colored', [90, 120, 160]], ['pale but colored', [240, 215, 180]], ['dark', [60, 60, 60]]])('a %s background is not a studio', (_, color) => {
  const { original, cutout } = shopPicture(shaded(WHITE), color)
  expect(studioColor(original, maskFrom(cutout))).toBeNull()
})
test('a phone screenshot of a shop picture, with black bars above and below it, counts too', () => {
  const { original, cutout } = shopPicture(shaded(BLACK), [255, 255, 255])
  for (let i = 0; i < original.data.length; i += 4) { const y = Math.floor(i / 4 / 400); if (y < 60 || y > 440) original.data.set([0, 0, 0], i) }
  expect(studioColor(original, maskFrom(cutout))).toBeNull() // nobody's phone has this shape
  const bars = (p: Pixels, color: number): Pixels => {
    const data = new Uint8ClampedArray(400 * 860 * 4)
    for (let i = 3; i < data.length; i += 4) data[i] = color
    data.set(p.data, 400 * 180 * 4)
    return { data, width: 400, height: 860 }
  }
  expect(studioColor(bars(original, 255), maskFrom(bars(cutout, 0)))).toEqual([255, 255, 255])
})
test('nothing is known about a background that is clear, or that the item covers', () => {
  const { cutout } = shopPicture(shaded(WHITE))
  for (let i = 0; i < cutout.data.length; i += 4) if (!cutout.data[i + 3]) cutout.data.set([...STUDIO, 0], i)
  expect(studioColor(cutout, maskFrom(cutout))).toBeNull()
  const whole = solid(400, 500, [...STUDIO, 255])
  expect(studioColor(whole, maskFrom(whole))).toBeNull()
})

test.each<[string, RGB]>([['white', WHITE], ['black', BLACK], ['red', [160, 40, 45]]])('the shadow beside a %s shirt goes, and the shirt stays whole', (_, color) => {
  const { cutout } = shopPicture(shaded(color))
  expect(count(cutout, SIDE)).toBe(4 * 290)
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, SIDE)).toBe(0)
  expect(count(cutout, SHIRT)).toBeGreaterThan(200 * 300 - 20)
})
test('a shirt without a shadow is left exactly as it was', () => {
  const { cutout } = shopPicture([{ ...SHIRT, color: WHITE }]), before = cutout.data.slice()
  expect(takeShadow(cutout, STUDIO)).toBe(false)
  expect(cutout.data.every((v, i) => v === before[i])).toBe(true)
})
test('a grey shirt in the color of the shadow is not eaten', () => {
  for (const color of [GREY, SUN]) {
    const { cutout } = shopPicture(shaded(color))
    takeShadow(cutout, STUDIO)
    expect(count(cutout, SHIRT)).toBeGreaterThan(200 * 300 - 20)
  }
})
test('a grey border that belongs to the shirt stays', () => {
  for (const h of [8, 14, 24]) {
    const hem = { x: 100, y: 400 - h, w: 200, h, color: GREY }
    const { cutout } = shopPicture([{ ...SHIRT, color: WHITE }, hem])
    expect(takeShadow(cutout, STUDIO)).toBe(false)
    expect(count(cutout, hem)).toBe(200 * h)
  }
})
const METAL: RGB = [135, 135, 135]
test.each<[string, Area[], Area]>([
  ['the sole of a shoe', [{ x: 50, y: 200, w: 300, h: 120, color: WHITE }], { x: 50, y: 312, w: 300, h: 8, color: METAL }],
  ['the metal strap of a bag', [{ x: 100, y: 250, w: 200, h: 180, color: BLACK }, { x: 120, y: 60, w: 160, h: 5, color: METAL }, { x: 275, y: 60, w: 5, h: 190, color: METAL }], { x: 120, y: 60, w: 5, h: 190, color: METAL }],
  ['the bridge of sunglasses', [{ x: 60, y: 200, w: 120, h: 90, color: BLACK }, { x: 220, y: 200, w: 120, h: 90, color: BLACK }], { x: 180, y: 215, w: 40, h: 6, color: METAL }],
  ['a stripe down both sides', [{ ...SHIRT, color: WHITE }, { x: 294, y: 100, w: 6, h: 300, color: METAL }], { x: 100, y: 100, w: 6, h: 300, color: METAL }],
])('%s is not a shadow', (_, others, part) => {
  const { cutout } = shopPicture([...others, part])
  expect(takeShadow(cutout, STUDIO)).toBe(false)
  expect(count(cutout, part)).toBe(part.w * part.h)
})
test('a thin strap stays when the shadow beside it goes', () => {
  const strap = { x: 150, y: 20, w: 8, h: 84 }
  const { cutout } = shopPicture([{ x: strap.x + 4, y: strap.y + 4, w: 8, h: 80, color: SUN }, ...shaded(WHITE), { ...strap, color: WHITE }])
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, strap)).toBeGreaterThan(strap.w * strap.h * 0.95)
  expect(count(cutout, SIDE)).toBe(0)
})
test('a thin colored edge is not a shadow', () => {
  const { cutout } = shopPicture([{ x: 100, y: 100, w: 204, h: 304, color: [170, 60, 70] }, { ...SHIRT, color: WHITE }])
  expect(takeShadow(cutout, STUDIO)).toBe(false)
})
test('a sliver of cloth that only the shadow held in place goes with it', () => {
  // The far edge of a sleeve: a lit thread beyond the shadow.
  const { cutout } = shopPicture([{ x: 300, y: 150, w: 7, h: 60, color: WHITE }, { x: 300, y: 150, w: 5, h: 60, color: SUN }, { x: 300, y: 209, w: 5, h: 1, color: WHITE }, { x: 104, y: 400, w: 200, h: 4, color: SUN }, { ...SHIRT, color: WHITE }, { x: 300, y: 215, w: 4, h: 185, color: SUN }])
  // Shadow that touches the outside only at its ends still has to go, so open it there.
  for (let x = 300; x < 305; x++) cutout.data[(150 * 400 + x) * 4 + 3] = 0
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, { x: 300, y: 100, w: 20, h: 300 })).toBe(0)
  expect(count(cutout, SHIRT)).toBeGreaterThan(200 * 300 - 20)
})
test('something as thin as a chain is left alone', () => {
  const { cutout } = shopPicture([{ x: 100, y: 100, w: 5, h: 300, color: SUN }])
  expect(takeShadow(cutout, STUDIO)).toBe(false)
  expect(count(cutout, { x: 100, y: 100, w: 5, h: 300 })).toBe(1500)
})
test('a shadow with a soft outer rim goes too, rim and all', () => {
  const soft: RGB = [218, 218, 218]
  const { cutout } = shopPicture([{ x: 104, y: 104, w: 203, h: 303, color: soft }, ...shaded(WHITE)])
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, { x: 300, y: 0, w: 100, h: 500 })).toBe(0)
  expect(count(cutout, SHIRT)).toBeGreaterThan(200 * 300 - 20)
})
test('no faint specks are left where the shadow was', () => {
  const { cutout } = shopPicture(shaded(BLACK))
  for (let y = 104; y < 404; y++) cutout.data.set([...SUN, 90], (y * 400 + 304) * 4) // half-clear, as at the edge of every cut-out
  takeShadow(cutout, STUDIO)
  for (let y = 104; y < 404; y++) expect(cutout.data[(y * 400 + 304) * 4 + 3]).toBe(0)
})
test('the shadow under a sleeve may reach further in than the rest of it', () => {
  const pit = { x: 290, y: 200, w: 10, h: 14 }
  const { cutout } = shopPicture([...shaded(WHITE), { ...pit, color: SUN }, { x: 300, y: 170, w: 60, h: 30, color: WHITE }])
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, pit) + count(cutout, { x: 300, y: 214, w: 4, h: 186 })).toBe(0)
})
test('the thin line where a dark shirt blends into the background is not a shadow', () => {
  const { cutout } = shopPicture([{ x: 98, y: 98, w: 204, h: 304, color: [130, 131, 133] }, { ...SHIRT, color: BLACK }])
  expect(takeShadow(cutout, STUDIO)).toBe(false)
})
test('a dark fold that runs inward from the edge, as in a collar, stays', () => {
  const fold = { x: 180, y: 100, w: 4, h: 14 }
  const { cutout } = shopPicture([...shaded(WHITE), { ...fold, color: SUN }])
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, fold)).toBe(4 * 14)
})
test('no loose crumbs are left beside the item', () => {
  const crumb = { x: 306, y: 250, w: 6, h: 6 }
  const { cutout } = shopPicture([...shaded(WHITE), { x: 304, y: 251, w: 3, h: 3, color: SUN }, { ...crumb, color: WHITE }])
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, { x: 301, y: 100, w: 60, h: 300 })).toBe(0)
})
test('a small part that lies apart from the item, away from any shadow, stays', () => {
  const button = { x: 60, y: 60, w: 12, h: 12 }
  const { cutout } = shopPicture([...shaded(WHITE), { ...button, color: WHITE }])
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, button)).toBe(144)
})
test('a room that is even right around a small item, but not across the picture, is not a studio', () => {
  const { original, cutout } = shopPicture([{ x: 170, y: 220, w: 60, h: 70, color: WHITE }], [215, 215, 215])
  for (let i = 0; i < original.data.length; i += 4) if (!cutout.data[i + 3]) for (let c = 0; c < 3; c++) original.data[i + c] -= ((i / 4) % 400) / 16
  expect(studioColor(original, maskFrom(cutout))).toBeNull()
})
test('a shadow may also fall to the left', () => {
  const { cutout } = shopPicture([{ x: 96, y: 104, w: 200, h: 300, color: SUN }, { ...SHIRT, color: WHITE }])
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, { x: 90, y: 110, w: 10, h: 290 })).toBe(0)
})
test('a shine on dark leather is not a shadow, even where it reaches the edge', () => {
  const shine: RGB = [112, 113, 114]
  const { cutout } = shopPicture([{ ...SHIRT, color: BLACK }, { x: 294, y: 180, w: 6, h: 60, color: shine }, { x: 150, y: 200, w: 10, h: 25, color: shine }], [255, 255, 255])
  expect(takeShadow(cutout, [255, 255, 255])).toBe(false)
})
test('a shine on dark leather stays, even where it lies on one side and below', () => {
  const shine: RGB = [112, 113, 114]
  const { cutout } = shopPicture([{ ...SHIRT, color: BLACK }, { x: 294, y: 100, w: 6, h: 300, color: shine }, { x: 100, y: 394, w: 200, h: 6, color: shine }, { x: 150, y: 200, w: 12, h: 25, color: shine }])
  expect(takeShadow(cutout, STUDIO)).toBe(false)
})
test('a wide grey panel on one side and below is part of the item', () => {
  const { cutout } = shopPicture([{ ...SHIRT, color: GREY }, { x: 100, y: 100, w: 176, h: 276, color: WHITE }])
  expect(takeShadow(cutout, STUDIO)).toBe(false)
  expect(count(cutout, SHIRT)).toBe(200 * 300)
})
test('a metal strap stays on a bag that has a real shadow', () => {
  const strap = { x: 150, y: 20, w: 6, h: 84, color: [135, 135, 135] as RGB }
  const { cutout } = shopPicture([...shaded(WHITE), strap])
  expect(takeShadow(cutout, STUDIO)).toBe(true)
  expect(count(cutout, { ...strap, h: 76 })).toBe(6 * 76)
  expect(count(cutout, SIDE)).toBe(0)
})
test('the soft shading of a white shirt itself is not a shadow', () => {
  const own: RGB = [207, 208, 209]
  const { cutout } = shopPicture([{ ...SHIRT, color: own }, { x: 100, y: 100, w: 194, h: 294, color: WHITE }])
  expect(takeShadow(cutout, STUDIO)).toBe(false)
})
test('the sole of a shoe stays, even when it runs up the heel', () => {
  const sole = { x: 50, y: 312, w: 300, h: 8, color: METAL }, heel = { x: 344, y: 200, w: 6, h: 120, color: METAL }
  const { cutout } = shopPicture([{ x: 50, y: 200, w: 300, h: 120, color: WHITE }, sole, heel])
  expect(takeShadow(cutout, STUDIO)).toBe(false)
  expect(count(cutout, { x: 50, y: 200, w: 300, h: 120 })).toBe(300 * 120)
})
