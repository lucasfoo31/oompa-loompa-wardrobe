import { describe, expect, it } from 'vitest'
import { HALVES, paint, whole } from './drawn'
import { type Clothing } from './dress'
import { type Sheet, prepare } from './fabric'
import { findLandmarks } from './landmarks'
import type { P2 } from './outline'
import { BODY } from './shape'
import type { Color, ItemType } from '../domain/types'

type RGB = [number, number, number]
function photo(type: ItemType, half: P2[], color: Color, ink: (x: number, y: number) => RGB, shopPhoto = false) {
  const d = paint(whole(half)), data = new Uint8ClampedArray(d.width * d.height * 4)
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) { const i = y * d.width + x; if (d.mask[i]) data.set([...ink(x, y), 255], i * 4) }
  const item: Clothing = { type, color, owner: BODY.loompa, shopPhoto, front: { data, width: d.width, height: d.height } }, l = findLandmarks(type, d.mask, d.width, d.height)
  if ('problem' in l) throw new Error(l.problem)
  const sheets = prepare(item, d.mask, l, 0.00128)
  const read = (p: Sheet, x: number, y: number): RGB => { const i = Math.round(y - p.y) * p.width + Math.round(x - p.x); return [p.data[i * 4], p.data[i * 4 + 1], p.data[i * 4 + 2]] }
  return { sheets, read, at: d.at }
}
const light = ([r, g, b]: RGB) => 0.3 * r + 0.59 * g + 0.11 * b

describe('the cloth pictures', () => {
  it('even out lamp light on a plain garment and keep its color', () => {
    const { read, at, sheets } = photo('top', HALVES.tee, 'blue', (x) => { const k = 0.55 + (0.45 * x) / 900; return [90 * k, 130 * k, 200 * k] })
    const a = read(sheets.front, ...at([-150, 350])), b = read(sheets.front, ...at([150, 350]))
    expect(Math.abs(light(a) - light(b))).toBeLessThan(12)
    expect(a[2] - a[0]).toBeGreaterThan(50)
  })
  it('turn a white shirt from a dim yellow room white', () => {
    const { read, at, sheets } = photo('top', HALVES.tee, 'white', () => [186, 180, 160]), c = read(sheets.front, ...at([0, 350]))
    expect(Math.min(...c)).toBeGreaterThan(218)
    expect(Math.max(...c) - Math.min(...c)).toBeLessThan(10)
  })
  it('keep stripes as they are', () => {
    const { read, at, sheets } = photo('top', HALVES.tee, 'multicolor', (x) => (Math.floor(x / 60) % 2 ? [20, 20, 24] : [30, 70, 180]))
    const row = Array.from({ length: 60 }, (_, i) => light(read(sheets.front, ...at([-140 + i * 5, 400]))))
    expect(Math.max(...row) - Math.min(...row)).toBeGreaterThan(38)
  })
  it('leave a chest print off the back, but carry stripes round', () => {
    const print = (x: number, y: number) => Math.abs(x - 450) < 90 && Math.abs(y - 330) < 50
    const plain = photo('top', HALVES.tee, 'red', (x, y) => (print(x, y) ? [240, 220, 60] : [170, 40, 40])), c = plain.read(plain.sheets.back, 450, 330)
    expect(c[1]).toBeLessThan(90)
    expect(plain.read(plain.sheets.front, 450, 330)[1]).toBeGreaterThan(150)
    const striped = photo('top', HALVES.tee, 'multicolor', (x, y) => (print(x, y) ? [240, 220, 60] : Math.floor(x / 60) % 2 ? [20, 20, 24] : [30, 70, 180]))
    const row = Array.from({ length: 60 }, (_, i) => striped.read(striped.sheets.back, ...striped.at([-140 + i * 5, 210])))
    expect(Math.max(...row.map(light)) - Math.min(...row.map(light))).toBeGreaterThan(38)
    expect(Math.max(...row.map((p) => p[0] - p[2]))).toBeLessThan(40)
  })
  it('keep dots as dots, on the back too', () => {
    const { read, at, sheets } = photo('dress', HALVES.dress, 'multicolor', (x, y) => ((x % 40) - 20) ** 2 + ((y % 40) - 20) ** 2 < 60 ? [240, 238, 226] : [120, 140, 190])
    for (const sheet of [sheets.front, sheets.back]) {
      const patch = Array.from({ length: 1600 }, (_, i) => light(read(sheet, ...at([-20 + (i % 40), 380 + Math.floor(i / 40)])))), bright = patch.filter((v) => v > 215).length
      expect(bright).toBeGreaterThan(90)
      expect(bright).toBeLessThan(400)
    }
  })
  it('leave no fly on the back of trousers', () => {
    const { read, sheets, at } = photo('bottom', HALVES.trousers, 'blue', (x, y) => (Math.abs(x - 462) < 9 && y < 320 ? [30, 40, 70] : [120, 150, 190]))
    expect(light(read(sheets.back, ...at([12, 100])))).toBeGreaterThan(light(read(sheets.front, ...at([12, 100]))) + 25)
  })
})

describe('the colors', () => {
  // A little weave, so the cloth is not perfectly flat.
  const cloth = (c: RGB) => (x: number, y: number): RGB => { const k = 1 + (((x * 7 + y * 13) % 5) - 2) * 0.006; return [c[0] * k, c[1] * k, c[2] * k] }
  const four: [string, Color, RGB][] = [['navy', 'blue', [40, 55, 90]], ['red', 'red', [170, 40, 45]], ['green', 'green', [60, 100, 70]], ['ironed jeans', 'blue', [150, 168, 188]]]
  it.each(four)('stay exactly as they are in a clean picture (%s)', (_, color, rgb) => {
    const { read, at, sheets } = photo('top', HALVES.tee, color, cloth(rgb), true), c = read(sheets.front, ...at([60, 350]))
    c.forEach((v, i) => expect(Math.abs(v - rgb[i])).toBeLessThan(5))
  })
  it.each(four)('do not drift in an ordinary photo that is lit well (%s)', (_, color, rgb) => {
    const { read, at, sheets } = photo('top', HALVES.tee, color, cloth(rgb)), c = read(sheets.front, ...at([60, 350]))
    c.forEach((v, i) => expect(Math.abs(v - rgb[i]), `${c}`).toBeLessThan(18))
  })
  it('of dim jeans are still lifted to light blue', () => {
    const { read, at, sheets } = photo('bottom', HALVES.trousers, 'blue', cloth([123, 127, 127])), c = read(sheets.front, ...at([90, 400]))
    expect(light(c)).toBeGreaterThan(150)
    expect(c[2] - c[0]).toBeGreaterThan(22)
  })
  it.each([[true, [225, 60, 40]], [false, [225, 60, 40]], [true, [20, 20, 22]]] as [boolean, RGB][])('of a small logo on a plain sleeve stay (clean picture: %s, %s)', (clean, ink) => {
    const { read, at, sheets } = photo('jumper', HALVES.longSleeve, 'grey', (x, y) => (Math.abs(x - 727) < 14 && Math.abs(y - 420) < 14 ? ink : cloth([170, 170, 172])(x, y)), clean)
    expect(at([277, 300]).map(Math.round)).toEqual([727, 420])
    const c = read(sheets.front, 727, 420)
    c.forEach((v, i) => expect(Math.abs(v - ink[i]), `${c}`).toBeLessThan(clean ? 6 : 45))
  })
  it('keep a small dark logo but not the deep shadow of a fold', () => {
    const base = cloth([170, 170, 172]), shade = (d: number) => 1 - 0.75 * Math.exp(-((d / 7) ** 2))
    const { read, sheets } = photo('top', HALVES.tee, 'grey', (x, y) => (Math.abs(x - 520) < 14 && Math.abs(y - 330) < 14 ? [22, 22, 24] : base(x, y).map((v) => v * (Math.abs(x - 545) < 45 ? shade(y - 146 - (x - 545) * 0.42) : 1)) as RGB))
    const plain = light(read(sheets.front, 450, 480))
    expect(light(read(sheets.front, 520, 330))).toBeLessThan(plain * 0.4)
    expect(light(read(sheets.front, 545, 146))).toBeGreaterThan(plain * 0.75)
  })
  it.each<[string, RGB, RGB]>([['black on gray', [170, 170, 172], [22, 22, 24]], ['red on white', [225, 224, 222], [190, 40, 45]], ['navy on white', [225, 224, 222], [35, 45, 90]]])('keep a logo close to the armpit (%s)', (_, base, ink) => {
    // The armpit of the drawn tee is near 665, 325 in the photo.
    const { read, sheets } = photo('top', HALVES.tee, base[0] > 200 ? 'white' : 'grey', (x, y) => (Math.abs(x - 605) < 16 && Math.abs(y - 345) < 12 ? ink : cloth(base)(x, y)))
    expect(light(read(sheets.front, 605, 345))).toBeLessThan(light(read(sheets.front, 450, 480)) * 0.62)
  })
  it.each([[225, 6], [225, 10], [170, 6], [170, 10]])('keep a black stripe along the shoulder (cloth %i, %i pixels wide)', (base, wide) => {
    const { read, sheets } = photo('top', HALVES.tee, base > 200 ? 'white' : 'grey', (x, y) => { const k = x > 500 && x < 700 ? Math.min(1, Math.max(0, 0.5 - (Math.abs(y - 146 - (x - 545) * 0.42) - wide / 2) / 3)) : 0, v = base * (1 - k) + 22 * k; return cloth([v, v, v])(x, y) })
    expect(light(read(sheets.front, 545, 146))).toBeLessThan(light(read(sheets.front, 450, 480)) * 0.5)
  })
  it('keep a thin red stripe along the shoulder, even in a soft photo', () => {
    const base = cloth([200, 200, 200]), far = (x: number, y: number) => Math.abs(y - 146 - (x - 545) * 0.42)
    const { read, sheets } = photo('top', HALVES.tee, 'grey', (x, y) => { const k = Math.abs(x - 545) < 45 ? Math.exp(-((far(x, y) / 6) ** 2)) : 0, c = base(x, y); return [c[0] * (1 - k) + 150 * k, c[1] * (1 - k) + 20 * k, c[2] * (1 - k) + 30 * k] }), c = read(sheets.front, 545, 146)
    expect(c[0] - c[1], `${c}`).toBeGreaterThan(70)
  })
  it('of a pale logo on navy stay pale in an ordinary photo', () => {
    const { read, sheets } = photo('top', HALVES.tee, 'blue', (x, y) => (Math.hypot(x - 520, y - 330) < 18 ? [235, 232, 220] : cloth([40, 55, 90])(x, y))), c = read(sheets.front, 520, 330)
    expect(c[2] - c[0], `${c}`).toBeLessThan(10)
    expect(light(c)).toBeGreaterThan(205)
  })
  it('of a small print on the chest stay in an ordinary photo', () => {
    const { read, sheets } = photo('top', HALVES.tee, 'white', (x, y) => (Math.abs(x - 520) < 12 && Math.abs(y - 300) < 5 ? [30, 60, 140] : cloth([190, 186, 172])(x, y))), c = read(sheets.front, 520, 300)
    expect(c[2] - c[0]).toBeGreaterThan(60)
    expect(light(c)).toBeLessThan(130)
  })
})
