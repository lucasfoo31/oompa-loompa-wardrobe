import { expect, test } from 'vitest'
import { makeItem } from '../test/makeItem'
import { hemShadow, inside, onCanvas, putOver, seenPart, wear } from './fit'
import type { Fit, Item, ItemType, Layer } from './types'
import { zipGap, zipX } from './zip'

const fit = (patch: Partial<Fit> = {}, neckY = 0.03, neckX = 0.5): Fit =>
  ({ v: 1, tilt: 0, neck: { x: neckX, y: neckY, width: 0.25, depth: 0.02, hood: 0 }, chest: 0.6, hem: { x: 0.5, y: 0.97, width: 0.6 }, ...patch })
const zip = { top: { x: 0.5, y: 0.03 }, bottom: { x: 0.5, y: 0.97 } }
const piece = (type: ItemType, width: number, height: number, patch: Partial<Item> = {}) => makeItem({ id: type, type, width, height, fit: fit(), ...patch })
const tee = piece('top', 800, 600), fleece = piece('jacket', 1000, 800, { zip }), jumper = piece('jumper', 1000, 800, { zip }), jeans = piece('bottom', 700, 1100)
const hooded = piece('jacket', 1000, 1000, { zip: { ...zip, top: { x: 0.5, y: 0.25 } }, fit: fit({ neck: { x: 0.5, y: 0.25, width: 0.25, depth: 0, hood: 0.2 } }) })
const layer = (itemId: string, z: number, patch: Partial<Layer> = {}): Layer => ({ itemId, x: 500, y: 330, width: 560, rotation: 0, z, open: 0, ...patch })
const over = (z: number, patch: Partial<Layer> = {}) => layer('jacket', z, { width: 700, open: 0.5, ...patch })
const of = (layers: Layer[], id: string) => layers.find((l) => l.itemId === id)!
const neck = (l: Layer, i: Item) => onCanvas(i.fit!.neck!.x, i.fit!.neck!.y, l, i)
const hem = (l: Layer, i: Item) => onCanvas(i.fit!.hem.x, i.fit!.hem.y, l, i)
const chest = (l: Layer, i: Item) => l.width * i.fit!.chest

test('clothes photographed at an angle are laid straight, with their own middle where the layout wants them', () => {
  const leaning = piece('top', 800, 800, { fit: fit({ v: 1, tilt: 15 }, 0.05, 0.6) }), legs = piece('bottom', 700, 1100, { fit: fit({ v: 1, tilt: -8 }, 0.02, 0.45) })
  const layers = wear([layer('bottom', 0, { y: 800 }), layer('top', 1)], [leaning, legs])
  expect(of(layers, 'top').rotation).toBe(-15)
  expect(of(layers, 'bottom').rotation).toBe(8)
  expect(neck(of(layers, 'top'), leaning).x).toBeCloseTo(500)
  expect(neck(of(layers, 'bottom'), legs).x).toBeCloseTo(500)
})
test('without measurements, and for small things, everything stays where it was', () => {
  const plain = { ...tee, fit: null }, bag = piece('bag', 400, 500, { fit: fit({ v: 1, tilt: 20 }) })
  const layers = [layer('top', 0), layer('bag', 1, { x: 850 })]
  expect(wear(layers, [plain, bag])).toEqual(layers)
})
for (const [name, outer] of Object.entries({
  'a stand-up collar': fleece, 'a hood': hooded, 'a wide collar': piece('jacket', 900, 1000, { zip, fit: fit({ neck: { x: 0.5, y: 0.02, width: 0.4, depth: 0.06, hood: 0 } }) }),
  'a tilt of 15 degrees': piece('jacket', 1000, 900, { zip: { top: { x: 0.6, y: 0.06 }, bottom: { x: 0.42, y: 0.9 } }, fit: fit({ v: 1, tilt: 15, hem: { x: 0.42, y: 0.9, width: 0.6 } }, 0.05, 0.61) }),
})) test(`under ${name} the shirt's neckline sits just inside the collar, on the zip`, () => {
  const layers = wear([layer('top', 0), over(1)], [tee, outer])
  const [shirt, jacket] = [of(layers, 'top'), of(layers, 'jacket')], at = neck(shirt, tee), rim = neck(jacket, outer)
  const body = chest(jacket, outer)
  expect(at.y - rim.y).toBeGreaterThan(0.09 * body) // room for a piece of the inside of the collar, and no gap
  expect(at.y - rim.y).toBeLessThan(0.16 * body)
  const line = onCanvas(zipX(outer.zip!, outer.fit!.neck!.y), outer.fit!.neck!.y, jacket, outer)
  expect(Math.abs(at.x - line.x)).toBeLessThan(0.02 * body)
  expect(chest(shirt, tee)).toBeLessThan(body)
})
test('under a slanted zip, as on a biker jacket, the shirt stays in the middle of the jacket', () => {
  const biker = piece('jacket', 1000, 800, { zip: { top: { x: 0.35, y: 0.05 }, bottom: { x: 0.6, y: 0.97 } } })
  const layers = wear([layer('top', 0), over(1)], [tee, biker])
  expect(neck(of(layers, 'top'), tee).x).toBeCloseTo(neck(of(layers, 'jacket'), biker).x)
})
test('a hooded top under a jacket goes by its shoulders when it is a jumper, and anything else by its real top', () => {
  const hoodie = { fit: fit({ neck: { x: 0.5, y: 0.25, width: 0.25, depth: 0, hood: 0.2 } }) }
  const down = (type: ItemType) => {
    const inner = piece(type, 800, 800, hoodie), layers = wear([layer(type, 0), over(1)], [inner, fleece])
    return (neck(of(layers, type), inner).y - neck(of(layers, 'jacket'), fleece).y) / chest(of(layers, 'jacket'), fleece)
  }
  expect(down('jumper')).toBeLessThan(0.16)
  expect(down('top')).toBeGreaterThan(0.3)
})
test('the shirt is made a little smaller or larger to go under the jacket, never by more than 12%, and its hem stays over the trousers', () => {
  for (const width of [300, 500, 560, 700, 1000]) {
    const before = layer('top', 0, { width, y: 600 })
    const layers = wear([before, over(1)], [tee, fleece]), shirt = of(layers, 'top')
    expect(shirt.width / width).toBeGreaterThan(0.879)
    expect(shirt.width / width).toBeLessThan(1.121)
    expect(hem(shirt, tee).y).toBeCloseTo(hem(before, tee).y)
  }
  expect(chest(of(wear([layer('top', 0, { width: 640 }), over(1)], [tee, fleece]), 'top'), tee) / 420).toBeCloseTo(0.9, 1)
})
test('a shirt that is a little too long for the jacket is made to end above its hem, but a dress is not', () => {
  const long = piece('top', 800, 760), layers = wear([layer('top', 0), over(1)], [long, fleece])
  expect(hem(of(layers, 'top'), long).y).toBeLessThan(hem(of(layers, 'jacket'), fleece).y)
  const dress = piece('dress', 700, 760), dressed = wear([layer('dress', 0, { width: 600 }), over(1)], [dress, fleece])
  expect(chest(of(dressed, 'dress'), dress)).toBeCloseTo(0.9 * chest(of(dressed, 'jacket'), fleece))
})
test('the outermost layer is fully undone, and one under it less, so every layer can be seen', () => {
  const layers = wear([layer('top', 0), layer('jumper', 1, { width: 640, open: 0.5 }), over(2)], [tee, jumper, fleece])
  expect(layers.map((l) => l.open)).toEqual([0, 0.5, 1])
  expect(chest(layers[0], tee)).toBeLessThan(chest(layers[1], jumper))
  expect(chest(layers[1], jumper)).toBeLessThan(chest(layers[2], fleece))
  expect(neck(layers[0], tee).y).toBeGreaterThan(neck(layers[1], jumper).y)
  expect(neck(layers[1], jumper).y).toBeGreaterThan(neck(layers[2], fleece).y)
})
test('a shirt whose photo leaves room under its hem still reaches over the waistband, and the jacket comes along', () => {
  const short = piece('top', 800, 800, { fit: fit({ hem: { x: 0.5, y: 0.8, width: 0.6 } }) }), legs = layer('bottom', 0, { y: 900, width: 480 })
  const layers = wear([legs, layer('top', 1), over(2)], [short, fleece, jeans]), shirt = of(layers, 'top')
  const lap = hem(shirt, short).y - neck(of(layers, 'bottom'), jeans).y
  expect(lap).toBeCloseTo(53)
  expect(of(layers, 'bottom')).toEqual(legs)
  expect(seenPart(shirt, layers, [short, fleece, jeans])).not.toBeNull()
})
test('a jacket on its own, or beside the shirt, stays closed and where it is', () => {
  const beside = [layer('top', 0, { x: 700 }), layer('jacket', 1, { x: 300, width: 600 })]
  expect(wear(beside, [tee, fleece])).toEqual(beside)
})
test('a jacket can be put over a shirt that was placed by hand, without moving the shirt', () => {
  const shirt = layer('top', 0, { x: 300, y: 700, rotation: 10 })
  const moved = putOver(over(1), fleece, shirt, tee)!
  const at = neck(shirt, tee), rim = neck(moved, fleece)
  expect(Math.hypot(at.x - rim.x, at.y - rim.y)).toBeLessThan(0.2 * chest(moved, fleece))
  expect(putOver(over(1), { ...fleece, fit: null }, shirt, tee)).toBeNull()
})

const all = [tee, fleece, jumper, jeans]
const worn = wear([layer('bottom', 0, { y: 850, width: 480 }), layer('top', 1), over(2)], all)
/** Whether the shirt can be seen at a place that is given by the jacket's photo. */
function shows(u: number, v: number, layers = worn, items = all, id = 'top') {
  const part = seenPart(of(layers, id), layers, items)!
  const [item, jacket] = [id, 'jacket'].map((i) => items.find((x) => x.id === i)!)
  const p = onCanvas(u, v, of(layers, 'jacket'), jacket), l = of(layers, id)
  return inside(part, (p.x - l.x) / l.width + 0.5, ((p.y - l.y) * item.width!) / (l.width * item.height!) + 0.5)
}
test('a shirt under an open jacket shows in the opening, and not beside the body or the sleeves', () => {
  for (const v of [0.12, 0.3, 0.6, 0.9]) expect(shows(0.5, v)).toBe(true)
  for (const u of [0.02, 0.16, 0.84, 0.98]) for (const v of [0.2, 0.5, 0.9]) expect(shows(u, v)).toBe(false)
})
test('under a closed jacket nothing shows but what is longer than it', () => {
  const closed = worn.map((l) => ({ ...l, open: 0 }))
  expect(shows(0.5, 0.5, closed)).toBe(false)
  expect(shows(0.5, 1.1, closed)).toBe(true)
  expect(shows(0.05, 1.1, closed)).toBe(false) // a sleeve
  const dress = piece('dress', 600, 1400), layers = wear([layer('dress', 0, { y: 600 }), over(1)], [dress, fleece])
  expect(shows(0.05, 1.3, layers, [dress, fleece], 'dress')).toBe(true) // a wide skirt
})
test('a shirt or jacket dragged away from the other is whole again, and so is one with no measurements', () => {
  const drag = (id: string, x: number, y: number) => worn.map((l) => (l.itemId === id ? { ...l, x: l.x + x, y: l.y + y } : l))
  const part = (layers: Layer[], items = all) => seenPart(of(layers, 'top'), layers, items)
  expect(part(drag('top', 15, 15))).not.toBeNull()
  for (const id of ['top', 'jacket']) for (const [x, y] of [[250, 0], [0, 250], [-200, 100]]) expect(part(drag(id, x, y))).toBeNull()
  expect(part(worn.map((l) => (l.itemId === 'top' ? { ...l, rotation: 40 } : l)))).toBeNull()
  expect(part(worn, [{ ...tee, fit: null }, fleece, jeans])).toBeNull()
  expect(part(worn.map((l) => (l.itemId === 'jacket' ? { ...l, z: 0.5 } : l)))).toBeNull() // now under the shirt
})
test('nudged up, a shirt shows above the collar only between its two sides, never over the shoulders', () => {
  const up = worn.map((l) => (l.itemId === 'top' ? { ...l, y: l.y - 60 } : l))
  expect(shows(0.5, 0.0, up)).toBe(true)
  for (const u of [0.25, 0.36, 0.64, 0.75]) for (const v of [-0.05, 0, 0.02]) expect(shows(u, v, up)).toBe(false)
})
test('behind the round corners at the hem there is shirt or dress, not the empty tile', () => {
  const dress = piece('dress', 600, 1400), layers = wear([layer('dress', 0, { y: 600 }), over(1)], [dress, fleece])
  const edge = zipGap(zip, 1, 0.95, fleece.fit)
  for (const side of [-1, 1]) expect(shows(0.5 + side * (edge + 0.045), 0.948, layers, [dress, fleece], 'dress')).toBe(true)
})
test('in a V-neck cardigan the shirt fills the whole V, open or closed, and not the shoulders', () => {
  const cardigan = piece('jacket', 1000, 800, { zip: { top: { x: 0.5, y: 0.35 }, bottom: { x: 0.5, y: 0.97 } }, fit: fit({ neck: { x: 0.5, y: 0.03, width: 0.24, depth: 0.256, hood: 0 } }) })
  const open = wear([layer('top', 0), over(1)], [tee, cardigan]), shut = open.map((l) => ({ ...l, open: 0 }))
  for (const layers of [open, shut]) {
    const { open: undone } = of(layers, 'jacket')
    for (const y of [0.06, 0.12, 0.2, 0.28]) {
      const gap = zipGap(cardigan.zip!, undone, y, cardigan.fit), v = 0.12 * (1 - (y - 0.03) / 0.32) * (1 - gap / 0.5)
      for (const side of [-1, 1]) {
        expect(shows(0.5 + side * (gap + 0.9 * v), y, layers, [tee, cardigan])).toBe(true)
        expect(shows(0.5 + side * (gap + v + 0.08), y, layers, [tee, cardigan])).toBe(false)
      }
    }
  }
})
test('a longer shirt or dress goes on under the hem without a gap', () => {
  for (const over of [worn, worn.map((l) => ({ ...l, open: 0 }))])
    for (const u of [0.25, 0.35, 0.4, 0.5, 0.6, 0.7]) for (const v of [0.955, 0.96, 0.97, 0.98, 1]) expect(shows(u, v, over)).toBe(true)
})
test('trousers and small things are never cut', () => {
  expect(seenPart(of(worn, 'bottom'), worn, all)).toBeNull()
})
test('with two open layers the shirt shows in the inner one', () => {
  const layers = wear([layer('top', 0), layer('jumper', 1, { width: 640, open: 0.5 }), over(2)], all)
  expect(shows(0.5, 0.2, layers)).toBe(true)
  expect(shows(0.5, 0.75, layers)).toBe(false) // the jumper is only half open
  expect(shows(0.05, 0.5, layers, all, 'jumper')).toBe(false)
})

test('a shirt casts a soft shadow on the trousers along its hem, and never on the empty tile beside them', () => {
  const wide = wear([layer('bottom', 0, { y: 850, width: 480 }), layer('top', 1, { width: 700 })], all), shirt = of(wide, 'top')
  const shade = hemShadow(shirt, wide, all)!
  expect(shade.y).toBeCloseTo(hem(shirt, tee).y, 0)
  const waist = of(wide, 'bottom'), reach = (jeans.fit!.neck!.width * waist.width) / 2
  expect(shade.x - shade.width / 2).toBeGreaterThanOrEqual(neck(waist, jeans).x - reach - 1)
  expect(shade.x + shade.width / 2).toBeLessThanOrEqual(neck(waist, jeans).x + reach + 1)
  expect(shade.gap).toBeNull()
})
test('an open jacket casts its shadow only under its two sides, and one over nothing casts none', () => {
  const shade = hemShadow(of(worn, 'jacket'), worn, all)!
  expect(shade.gap![1] - shade.gap![0]).toBeGreaterThan(0.1)
  expect(hemShadow({ ...of(worn, 'jacket'), open: 0 }, worn, all)!.gap).toBeNull()
  expect(hemShadow(of(worn, 'bottom'), worn, all)).toBeNull()
  for (const without of [worn.filter((l) => l.itemId !== 'bottom'), worn.map((l) => (l.itemId === 'bottom' ? { ...l, x: 100, y: 300 } : l)), worn.map((l) => (l.itemId === 'top' ? { ...l, y: l.y - 260 } : l))]) {
    expect(hemShadow(of(without, 'top'), without, all)).toBeNull()
  }
  expect(hemShadow(of(worn, 'top'), worn, [{ ...tee, fit: null }, fleece, jeans])).toBeNull()
})
