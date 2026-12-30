import { expect, test } from 'vitest'
import { makeItem } from '../test/makeItem'
import { asSeen, onCanvas, seenPart } from './fit'
import { CANVAS, heightOf, layOut, placeCombo } from './placement'
import { type Item, type ItemType, type Layer, isAccessory } from './types'

const zip = { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }
/** Sizes measured from real cut-outs: a T-shirt, baggy jeans and a zipped fleece laid flat. The rest are drawn. */
const piece = (type: ItemType, width: number, height: number, patch: Partial<Item> = {}) => makeItem({ id: type, type, width, height, ...patch })
const top = piece('top', 819, 825)
const jeans = piece('bottom', 807, 1073)
const shorts = piece('bottom', 380, 280, { id: 'shorts' })
const fleece = piece('jacket', 1010, 830, { zip }), coat = { ...fleece, zip: null }
const jumper = piece('jumper', 1010, 830, { zip }), pullover = { ...jumper, zip: null }
const dress = piece('dress', 420, 620)
const shoes = piece('shoes', 465, 210)
const watch = piece('watch', 200, 800), ring = piece('jewellery', 300, 280, { id: 'ring' }), necklace = piece('jewellery', 194, 1240)
const shades = piece('sunglasses', 480, 150), belt = piece('belt', 900, 120), cap = piece('hat', 520, 300), scarf = piece('scarf', 300, 900)
const bag = piece('bag', 420, 510), other = piece('other', 300, 300)
const accessories = [watch, ring, necklace, shades, belt, cap, scarf, bag, other]

type Box = ReturnType<typeof boxes>[number]
/** What each piece covers, turned pieces included. */
function boxes(items: Item[], layers: Layer[] = layOut(items)) {
  return layers.map((l) => {
    const item = items.find((i) => i.id === l.itemId)!
    let w = l.width, h = heightOf(l.width, item)
    if (l.rotation % 180) [w, h] = [h, w]
    return { id: item.id, item, z: l.z, open: l.open, x: l.x, y: l.y, w, h, left: l.x - w / 2, right: l.x + w / 2, top: l.y - h / 2, bottom: l.y + h / 2 }
  })
}
const place = (items: Item[], id: string) => boxes(items).find((b) => b.id === id)!
const across = (a: Box, b: Box) => Math.min(a.right, b.right) - Math.max(a.left, b.left)
const down = (a: Box, b: Box) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
const touch = (a: Box, b: Box) => across(a, b) > 1 && down(a, b) > 1
/** A tile is 3 by 4, with the canvas in the middle of it. */
const TILE = (CANVAS.w * 4) / 3
const inTile = (y: number) => (y + (TILE - CANVAS.h) / 2) / TILE

test('a T-shirt lies over the waistband of the jeans, in the upper middle, and is about half as wide as the picture', () => {
  const outfit = [top, jeans, shoes]
  const [t, b] = [place(outfit, 'top'), place(outfit, 'bottom')]
  expect(t.w).toBeGreaterThan(460)
  expect(t.w).toBeLessThan(540)
  expect(Math.abs(t.x - 500)).toBeLessThan(60)
  expect(b.x).toBe(t.x)
  expect((t.bottom - b.top) / TILE).toBeGreaterThan(0.035)
  expect((t.bottom - b.top) / TILE).toBeLessThan(0.065)
  expect(t.z).toBeGreaterThan(b.z)
  expect(b.h).toBeGreaterThan(t.h * 1.25)
})
test('an outfit fills its tile: 86 to 88% of the height or 84% of the width, unless it would have to grow by more than 1.3 times', () => {
  for (const outfit of [[top, jeans], [top, jeans, shoes], [fleece, top, jeans], [coat, top, jeans, shoes], [dress, shoes], [top, jeans, watch, ring, bag, shoes]]) {
    const all = boxes(outfit)
    const h = (Math.max(...all.map((b) => b.bottom)) - Math.min(...all.map((b) => b.top))) / TILE, w = (Math.max(...all.map((b) => b.right)) - Math.min(...all.map((b) => b.left))) / CANVAS.w
    expect(Math.max(h / 0.86, w / 0.835)).toBeGreaterThan(1)
    expect(h).toBeLessThan(0.881)
    expect(w).toBeLessThan(0.915)
  }
  expect(place([top], 'top').w).toBeCloseTo(420 * 1.3, -1)
  expect(place([top, jeans], 'top').w / place([top, jeans], 'bottom').w).toBeCloseTo(420 / 460, 1) // sizes next to each other stay
})
test('trousers end near the bottom of a tile, and shorts a little below its middle', () => {
  expect(inTile(place([top, jeans, shoes], 'bottom').bottom)).toBeGreaterThan(0.9)
  expect(inTile(place([top, jeans, shoes], 'bottom').bottom)).toBeLessThan(0.95)
  expect(inTile(place([top, shorts, shoes], 'shorts').bottom)).toBeGreaterThan(0.6)
  expect(inTile(place([top, shorts, shoes], 'shorts').bottom)).toBeLessThan(0.75)
})
test('a short top does not leave a gap at the waist', () => {
  const outfit = [piece('top', 900, 500), jeans]
  expect(place(outfit, 'top').bottom).toBeGreaterThan(place(outfit, 'bottom').top)
})
test('shoes lie partly over the outer edge of the right hem of trousers, never in the middle', () => {
  for (const legs of [jeans, piece('bottom', 450, 1073)]) {
    const [b, s] = [place([top, legs, shoes], 'bottom'), place([top, legs, shoes], 'shoes')]
    expect(s.left).toBeGreaterThan(b.x)
    expect(s.left).toBeLessThan(b.right)
    expect(s.right).toBeGreaterThan(b.right)
    expect(Math.abs(s.bottom - b.bottom)).toBeLessThan(40)
    expect(s.z).toBeGreaterThan(b.z)
  }
})
test('shoes go in the middle under shorts and dresses, with clear space between', () => {
  for (const outfit of [[top, shorts, shoes], [dress, shoes]]) {
    const above = boxes(outfit).filter((b) => b.id !== 'shoes'), s = place(outfit, 'shoes')
    expect(s.x).toBe(above[0].x)
    expect(s.top - Math.max(...above.map((b) => b.bottom))).toBeGreaterThan(60)
  }
})
test('a jacket with a zip goes wide open over the top and covers it', () => {
  const outfit = [fleece, top, jeans]
  const [outer, inner] = [place(outfit, 'jacket'), place(outfit, 'top')]
  expect(outer).toMatchObject({ x: inner.x, open: 1 })
  expect(outer.z).toBeGreaterThan(inner.z)
  expect(outer.left).toBeLessThan(inner.left)
  expect(outer.right).toBeGreaterThan(inner.right)
  expect(outer.top).toBeLessThan(inner.top)
  expect(outer.bottom).toBeGreaterThan(inner.bottom)
})
test('with nothing under it a jacket is closed and in the middle, like a top', () => {
  expect(place([fleece, jeans], 'jacket').open).toBe(0)
  expect(place([pullover, jeans], 'jumper').x).toBe(500)
})
test('a second layer without a zip goes left of the top and a little higher, its sleeve behind the top', () => {
  for (const second of [coat, pullover, piece('jacket', 500, 900)]) {
    const outfit = [second, top, jeans, shoes]
    const [outer, inner, legs] = [place(outfit, second.id), place(outfit, 'top'), place(outfit, 'bottom')]
    expect(outer.x).toBeLessThan(inner.left)
    expect(outer.top).toBeLessThan(inner.top)
    expect(outer.z).toBeLessThan(inner.z)
    expect(across(outer, inner)).toBeGreaterThan(20)
    expect(across(outer, inner)).toBeLessThan(inner.w * 0.3)
    expect(legs.x).toBe(inner.x)
    expect(Math.abs((outer.left + inner.right) / 2 - 500)).toBeLessThan(60)
  }
})
test('a jacket goes above a jumper, and moves along with it when only the jumper has no zip', () => {
  const both = [fleece, jumper, top]
  expect(place(both, 'jacket').z).toBeGreaterThan(place(both, 'jumper').z)
  expect(new Set(boxes(both).map((b) => b.x)).size).toBe(1)
  const beside = [fleece, pullover, top]
  expect(place(beside, 'jacket').x).toBe(place(beside, 'jumper').x)
  expect(place(beside, 'top').x).toBeGreaterThan(place(beside, 'jumper').x)
})
test('small things are a tidy group left of the bottoms, level with the thighs, and long ones stand up', () => {
  for (const legs of [jeans, shorts]) {
    const outfit = [top, legs, shoes, watch, ring, shades, belt]
    const b = place(outfit, legs.id)
    for (const id of ['watch', 'ring', 'sunglasses', 'belt']) {
      expect(place(outfit, id).right).toBeLessThan(b.left)
      expect(place(outfit, id).y).toBeGreaterThan(b.top)
    }
    for (const id of ['watch', 'belt']) expect(place(outfit, id).h).toBeGreaterThan(place(outfit, id).w)
  }
  const lying = piece('watch', 800, 200)
  expect(layOut([top, jeans, lying]).find((l) => l.itemId === 'watch')!.rotation).toBe(90)
})
test('a bag hangs at the right by the hand and only touches the clothes', () => {
  for (const clothes of [[top, jeans], [top, shorts], [dress], [fleece, top, jeans]]) {
    const outfit = [...clothes, shoes, bag]
    const b = place(outfit, 'bag')
    const beside = boxes(outfit).filter((o) => o.id !== 'bag' && o.id !== 'shoes')
    expect(b.x).toBeGreaterThan(Math.max(...beside.map((o) => o.x)) + 100)
    for (const o of beside) if (touch(b, o)) expect(Math.min(across(b, o), down(b, o))).toBeLessThan(40)
  }
})
test('under a long open coat the bag keeps its size and its place by the hand', () => {
  const wide = piece('bottom', 900, 1073, { id: 'wide' })
  const usual = place([top, jeans, bag], 'bag')
  for (const long of [500, 600, 700]) for (const legs of [wide, jeans, piece('bottom', 450, 1073)]) for (const feet of [[], [shoes]]) {
    const outfit = [piece('jacket', long, 1000, { zip }), top, legs, bag, ...feet]
    const b = place(outfit, 'bag'), t = place(outfit, legs.id)
    expect(b.h).toBeGreaterThan(usual.h * 0.8)
    expect(b.top).toBeGreaterThan(t.top - 40)
    expect(b.y).toBeLessThan(t.y) // the upper part of the trousers
  }
})
test('a hat is in the upper left and a scarf beside the top', () => {
  const outfit = [cap, scarf, top, jeans, shoes]
  const t = place(outfit, 'top')
  expect(place(outfit, 'hat').right).toBeLessThan(t.left)
  expect(place(outfit, 'hat').y).toBeLessThan(t.y)
  expect(place(outfit, 'scarf').left).toBeGreaterThan(t.right)
  expect(down(place(outfit, 'scarf'), t)).toBeGreaterThan(t.h / 2)
})
test('a long coat next to a T-shirt is clearly longer, and a short jacket is about as long', () => {
  const beside = (jacket: Item) => place([jacket, top, jeans], 'jacket').h / place([jacket, top, jeans], 'top').h
  expect(beside(piece('jacket', 600, 1000))).toBeGreaterThan(1.35)
  expect(beside(coat)).toBeLessThan(1.1)
})
test('a dress takes the place of a top', () => {
  expect(placeCombo({ dress, top, shoes }).map((l) => l.itemId).sort()).toEqual(['dress', 'shoes'])
})

const slim = piece('bottom', 450, 1073), jorts = piece('bottom', 1000, 1000), tank = piece('top', 500, 700), crop = piece('top', 900, 500)
const longCoat = piece('jacket', 600, 1000), maxi = piece('dress', 350, 1000)
const LAYERS: Item[][] = [[], [fleece], [coat], [longCoat], [{ ...longCoat, zip }], [pullover], [jumper], [pullover, coat], [pullover, fleece], [jumper, fleece]]
const MIDDLES: Item[][] = [[top], [tank], [crop], [dress], [maxi], []].flatMap((t) => [[], [jeans], [slim], [shorts], [jorts]].map((b) => [...t, ...b]))
/** Every way to take some of the accessories, from none to all nine. */
const SOME: Item[][] = Array.from({ length: 2 ** accessories.length }, (_, n) => accessories.filter((_, i) => n & (1 << i)))
function* outfits() {
  let n = 0
  for (const middle of MIDDLES) for (const layers of LAYERS) for (const feet of [[], [shoes]])
    for (let i = 0; i < 24; i++) yield [...middle, ...layers, ...feet, ...SOME[(n += 37) % SOME.length]]
}
test('in thousands of outfits nothing is cut off, and small things never lie on anything', () => {
  let count = 0
  for (const outfit of outfits()) {
    const all = boxes(outfit), name = all.map((b) => b.id).join()
    count++
    if (all.length !== outfit.length || new Set(all.map((b) => b.z)).size !== all.length) throw new Error(`a piece is missing: ${name}`)
    for (const b of all) {
      if (b.left < 40 || b.right > CANVAS.w - 40 || b.top < 40 || b.bottom > CANVAS.h - 40) throw new Error(`${b.id} is too close to the edge: ${name}`)
      if (Math.max(b.w, b.h) < (outfit.length > 7 ? 35 : 60)) throw new Error(`${b.id} is too small to see: ${name}`)
      if (!isAccessory(b.item.type!)) continue
      for (const o of all) {
        if (o === b || !touch(o, b)) continue
        const slightly = (o.id === 'bag' || b.id === 'bag') && Math.min(across(o, b), down(o, b)) < 40
        if (!slightly) throw new Error(`${b.id} lies on ${o.id}: ${name}`)
      }
    }
  }
  expect(count).toBeGreaterThan(5000)
})
test('the whole group is in the middle, not at one side', () => {
  for (const outfit of outfits()) {
    const all = boxes(outfit)
    const [from, to] = [Math.min(...all.map((b) => b.left)), Math.max(...all.map((b) => b.right))]
    if (all.length && Math.abs((from + to) / 2 - 500) > 41) throw new Error(`off to one side: ${all.map((b) => b.id).join()}`)
  }
})
test('two of a kind lie next to each other, inside the picture', () => {
  for (const two of [[top, { ...tank, id: 'two' }], [jeans, { ...slim, id: 'two' }], [shoes, { ...shoes, id: 'two' }], [bag, { ...bag, id: 'two' }], [coat, { ...coat, id: 'two' }]]) {
    const [a, b] = boxes([...two])
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(80)
    for (const p of [...boxes([...two]), ...boxes([top, jeans, shoes, ...two].filter((i, n, all) => all.indexOf(i) === n))]) {
      expect(p.left).toBeGreaterThanOrEqual(40)
      expect(p.right).toBeLessThanOrEqual(CANVAS.w - 40)
    }
  }
})
test('an item without a known size or type can still be placed', () => {
  expect(layOut([makeItem({ width: null, height: null })])[0].width).toBeGreaterThan(0)
  expect(layOut([makeItem({ type: null, width: null })])[0].width).toBeGreaterThan(0)
  expect(layOut([])).toEqual([])
})

/** The same clothes with their outlines measured: a hood, a neckline beside the middle, a zip beside that, and photos taken at an angle. */
const measured = (item: Item, n: number): Item => {
  if (isAccessory(item.type!) || item.type === 'shoes') return item
  const tilt = [0, 0, 4, -8, 15][n % 5], x = 0.5 + [0, 0.03, -0.04][n % 3], hood = item.type === 'jacket' && n % 4 === 1, y = hood ? 0.25 : 0.04
  return { ...item, zip: item.zip && { top: { x: x - 0.02, y }, bottom: { x: 0.5, y: 0.97 } },
    fit: { v: 1, tilt, neck: { x, y, width: 0.2, depth: 0.02, hood: hood ? 0.2 : 0 }, chest: 0.55, hem: { x: 0.5, y: 0.96, width: 0.55 } } }
}
/** What a garment covers, without the empty corners of a tilted photo. */
function seen(items: Item[]) {
  return layOut(items).map((l) => {
    const item = items.find((i) => i.id === l.itemId)!
    const { w, h } = asSeen(l, item) ?? (l.rotation % 180 ? { w: heightOf(l.width, item), h: l.width } : { w: l.width, h: heightOf(l.width, item) })
    return { id: item.id, item, z: l.z, open: l.open, x: l.x, y: l.y, w, h, left: l.x - w / 2, right: l.x + w / 2, top: l.y - h / 2, bottom: l.y + h / 2 }
  })
}
test('measured clothes stay in the picture too, and small things never lie on them', () => {
  let n = 0
  for (const plain of outfits()) {
    const outfit = plain.map((item, i) => measured(item, n + i)), all = seen(outfit), name = all.map((b) => b.id).join() + ` number ${n}`
    n++
    for (const b of all) {
      if (b.left < 40 || b.right > CANVAS.w - 40 || b.top < 40 || b.bottom > CANVAS.h - 40) throw new Error(`${b.id} is too close to the edge: ${name}`)
      if (!isAccessory(b.item.type!)) continue
      for (const o of all) {
        if (o === b || !touch(o, b)) continue
        const slightly = (o.id === 'bag' || b.id === 'bag') && Math.min(across(o, b), down(o, b)) < 40
        if (!slightly) throw new Error(`${b.id} lies on ${o.id}: ${name}`)
      }
    }
  }
  expect(n).toBeGreaterThan(5000)
})
test('measured clothes are laid straight, the shirt is dressed in the open jacket, and it reaches over the waistband', () => {
  for (let n = 0; n < 60; n++) {
    const outfit = [top, jeans, n % 2 ? fleece : { ...longCoat, zip }, shoes].map((item, i) => measured(item, n + i * 7)), layers = layOut(outfit)
    for (const l of layers) expect(l.rotation + (outfit.find((i) => i.id === l.itemId)!.fit?.tilt ?? 0)).toBeCloseTo(0)
    const of = (id: string) => [layers.find((l) => l.itemId === id)!, outfit.find((i) => i.id === id)!] as const
    expect(seenPart(of('top')[0], layers, outfit)).not.toBeNull()
    expect(of('jacket')[0].open).toBe(1)
    const [hem, waist] = [of('top')[1].fit!.hem, of('bottom')[1].fit!.neck!]
    const lap = (onCanvas(hem.x, hem.y, ...of('top')).y - onCanvas(waist.x, waist.y, ...of('bottom')).y) / TILE
    expect(lap).toBeGreaterThan(0.034)
    expect(lap).toBeLessThan(0.075)
  }
})

const FRONT = { top: { x: 0.5, y: 0.12 }, bottom: { x: 0.5, y: 0.96 } }
test('a shirt with buttons is worn open over another top, whichever was chosen first', () => {
  const vest = piece('top', 500, 800, { id: 'vest' }), shirt = piece('top', 900, 950, { id: 'shirt', zip: FRONT }), jeans = piece('bottom', 550, 900)
  for (const items of [[vest, shirt, jeans], [shirt, vest, jeans]]) {
    const layers = layOut(items), at = (id: string) => layers.find((l) => l.itemId === id)!
    expect(at('shirt').open).toBeGreaterThan(0)
    expect(at('shirt').z).toBeGreaterThan(at('vest').z)
    expect(Math.abs(at('shirt').x - at('vest').x)).toBeLessThan(5)
    expect(at('shirt').width).toBeGreaterThan(at('vest').width)
  }
})
test('a shirt with buttons is closed when it is worn alone or under a jumper', () => {
  const shirt = piece('top', 900, 950, { id: 'shirt', zip: FRONT }), jeans = piece('bottom', 550, 900)
  expect(layOut([shirt, jeans]).find((l) => l.itemId === 'shirt')!.open).toBe(0)
  expect(layOut([shirt, piece('jumper', 900, 900), jeans]).find((l) => l.itemId === 'shirt')!.open).toBe(0)
})
test('a jacket goes over an open shirt, and both stay open', () => {
  const layers = layOut([piece('top', 500, 800, { id: 'vest' }), piece('top', 900, 950, { id: 'shirt', zip: FRONT }), piece('jacket', 950, 950, { zip: FRONT })])
  expect([...layers].sort((a, b) => a.z - b.z).map((l) => l.itemId)).toEqual(['vest', 'shirt', 'jacket'])
  expect(layers.filter((l) => l.open > 0).map((l) => l.itemId).sort()).toEqual(['jacket', 'shirt'])
})

test('a polo with a few buttons is not opened over another top', () => {
  const polo = piece('top', 900, 950, { id: 'polo', zip: { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.3 } } }), tee = piece('top', 500, 800, { id: 'tee' })
  const layers = layOut([tee, polo]), at = (id: string) => layers.find((l) => l.itemId === id)!
  expect(at('polo').open).toBe(0)
  expect(Math.abs(at('polo').x - at('tee').x)).toBeGreaterThan(100) // side by side, like two T-shirts
})
