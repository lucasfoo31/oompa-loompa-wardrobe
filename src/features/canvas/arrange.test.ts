import { expect, test } from 'vitest'
import { onCanvas, seenPart } from '../../domain/fit'
import { CANVAS, heightOf, layOut, placeCombo } from '../../domain/placement'
import type { Fit, Item, ItemType, Layer } from '../../domain/types'
import { makeItem } from '../../test/makeItem'
import { LONG, SHORT } from '../../test/sleeves'
import { addItem, isTidy, moveInPile, pieceAt, pieceToPinch, pinched, removeItem, swapItem, swapsFor, tidyUp, within, zipIsFree } from './arrange'

type Spot = { x: number; y: number }
const piece = (type: ItemType, width = 800, height = 1000, patch: Partial<Item> = {}) => makeItem({ id: type, type, width, height, ...patch })
const layer = (itemId: string, patch: Partial<Layer> = {}): Layer => ({ itemId, x: 500, y: 600, width: 400, rotation: 0, z: 0, open: 0, ...patch })
const zip = { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }
const tee = piece('top'), jeans = piece('bottom', 600, 1000), shoes = piece('shoes', 1000, 600), shades = piece('sunglasses', 900, 300)
const bag = piece('bag', 800, 1000), coat = piece('jacket', 1000, 1000, { zip }), necklace = piece('jewellery', 194, 1240)

test('a piece can never be moved out of sight', () => {
  for (const [x, y] of [[-9000, 600], [9000, 600], [500, -9000], [500, 9000]]) {
    const moved = within({ ...layer('top'), x, y }, tee)
    expect(moved.x).toBeGreaterThanOrEqual(0)
    expect(moved.x).toBeLessThanOrEqual(CANVAS.w)
    expect(moved.y).toBeGreaterThanOrEqual(0)
    expect(moved.y).toBeLessThanOrEqual(CANVAS.h)
  }
})
test('the longer side of a piece stays between 80 and 1500, so a thin necklace keeps its size', () => {
  const longer = (l: Layer, item: Item) => Math.max(l.width, heightOf(l.width, item))
  expect(within(layer('jewellery', { width: 47 }), necklace).width).toBe(47)
  for (const item of [necklace, shades, tee]) {
    expect(longer(within(layer(item.id, { width: 0.01 }), item), item)).toBeCloseTo(80)
    expect(longer(within(layer(item.id, { width: 99999 }), item), item)).toBeCloseTo(1500)
  }
})
test('two fingers move, resize and turn a piece, but a small twist while resizing leaves it straight', () => {
  const from = layer('top', { rotation: 0 })
  expect(pinched(from, tee, { scale: 1.5, turn: 5, dx: 30, dy: -40 })).toMatchObject({ width: 600, rotation: 0, x: 530, y: 560 })
  expect(pinched(from, tee, { scale: 1, turn: 38, dx: 0, dy: 0 }).rotation).toBeCloseTo(30)
  expect(pinched(layer('top', { rotation: 40 }), tee, { scale: 1, turn: -46, dx: 0, dy: 0 }).rotation).toBe(0) // close to straight is straight
  expect(pinched(layer('top', { rotation: 170 }), tee, { scale: 1, turn: 38, dx: 0, dy: 0 }).rotation).toBeCloseTo(-160)
})
test('added pieces land where a flat lay has them, in any order, so nothing hides the rest', () => {
  const all = [shades, coat, bag, shoes, jeans, tee]
  const build = (order: Item[]) => order.reduce<Layer[]>((layers, item) => addItem(layers, item, all), [])
  const one = build(all), other = build([...all].reverse())
  for (const layers of [one, other]) {
    expect([...layers].sort((a, b) => a.z - b.z).map((l) => l.itemId).slice(0, 4)).toEqual(['bottom', 'shoes', 'top', 'jacket'])
    expect(new Set(layers.map((l) => l.z)).size).toBe(6)
    expect(layers.every((l) => Number.isInteger(l.z))).toBe(true)
    expect(at(layers, 'top').y).toBeLessThan(at(layers, 'bottom').y)
    expect(at(layers, 'bottom').y).toBeLessThan(at(layers, 'shoes').y)
    expect(Math.abs(at(layers, 'bag').x - 500)).toBeGreaterThan(250)
    expect(Math.abs(at(layers, 'sunglasses').x - 500)).toBeGreaterThan(250)
    expect(at(layers, 'jacket').open).toBe(1)
  }
  for (const id of all.map((i) => i.id)) expect({ ...at(one, id), z: 0 }).toEqual({ ...at(other, id), z: 0 })
})
test('a second piece of the same kind, or a jacket that cannot open, lands beside what is there', () => {
  const tee2 = piece('top', 800, 1000, { id: 'tee2' })
  const [a, b] = addItem(addItem([], tee, [tee, tee2]), tee2, [tee, tee2])
  expect(Math.abs(a.x - b.x)).toBeGreaterThan(100)
  const [under, over] = addItem(addItem([], tee, [tee, pullover]), pullover, [tee, pullover])
  expect(Math.abs(under.x - over.x)).toBeGreaterThan(100)
})
const watch = piece('watch', 200, 800), pullover = piece('jumper', 1010, 830)
const everything = [tee, jeans, shoes, shades, bag, coat, necklace, watch, pullover]
const at = (layers: Layer[], id: string) => layers.find((l) => l.itemId === id)!
const box = (l: Layer, item: Item) => ({ left: l.x - l.width / 2, right: l.x + l.width / 2, top: l.y - heightOf(l.width, item) / 2, bottom: l.y + heightOf(l.width, item) / 2 })
test('adding pieces one by one gives the same outfit as laying them all out at once', () => {
  const pieces = [watch, tee, pullover, jeans, shades, shoes]
  const built = pieces.reduce<Layer[]>((layers, item) => addItem(layers, item, everything), [])
  const sorted = (layers: Layer[]) => [...layers].map((l) => ({ ...l, z: 0 })).sort((a, b) => a.itemId.localeCompare(b.itemId))
  expect(sorted(built)).toEqual(sorted(layOut(pieces)))
})
test('once a piece was moved by hand, adding or removing another never moves it or the rest', () => {
  const start = layOut([tee, jeans, shoes]).map((l) => (l.itemId === 'top' ? { ...l, x: l.x - 40, rotation: 5 } : l))
  for (const added of [watch, bag, pullover]) {
    const layers = addItem(start, added, everything)
    for (const l of start) expect({ ...at(layers, l.itemId), z: 0 }).toEqual({ ...l, z: 0 })
    for (const l of start) expect(at(removeItem(layers, added.id, everything), l.itemId)).toMatchObject({ x: l.x, y: l.y, width: l.width })
  }
})
test('a small thing added to an outfit made by hand lands on nothing else, inside the picture', () => {
  const byHand = [layer('bottom', { x: 330, y: 760, width: 420 }), layer('top', { x: 360, y: 300, width: 430, z: 1 })]
  let layers = byHand
  for (const small of [watch, shades, necklace]) {
    layers = addItem(layers, small, everything)
    const b = box(at(layers, small.id), small)
    expect(Math.min(b.left, b.top)).toBeGreaterThan(20)
    expect(b.right).toBeLessThan(CANVAS.w - 20)
    for (const l of layers.filter((o) => o.itemId !== small.id)) {
      const o = box(l, everything.find((i) => i.id === l.itemId)!)
      expect(b.right <= o.left || b.left >= o.right || b.bottom <= o.top || b.top >= o.bottom).toBe(true)
    }
  }
})
test('taking a piece off a tidy outfit closes the gap, and a zip pulled by hand stays as it is', () => {
  const pair = layOut([tee, pullover, jeans, shoes])
  expect(removeItem(pair, 'jumper', everything)).toEqual(layOut([tee, jeans, shoes]))
  const pulled = layOut([tee, coat, jeans]).map((l) => (l.itemId === 'jacket' ? { ...l, open: 0.9 } : l))
  expect(at(addItem(pulled, shoes, everything), 'jacket').open).toBe(0.9)
  expect(at(removeItem(pulled, 'bottom', everything), 'jacket').open).toBe(0.9)
})
test('Tidy up lays everything out by the rules, keeps the zip, and leaves pieces that are gone alone', () => {
  const mess = [layer('jacket', { x: 100, open: 0.8, z: 0 }), layer('gone', { z: 1 }), layer('top', { rotation: 30, z: 2 }), layer('bottom', { width: 90, z: 3 })]
  expect(isTidy(mess, everything)).toBe(false)
  const tidy = tidyUp(mess, everything)
  expect(isTidy(tidy, everything)).toBe(true)
  expect(at(tidy, 'jacket')).toMatchObject({ x: at(tidy, 'top').x, open: 0.8 })
  expect(at(tidy, 'gone')).toMatchObject({ x: 500, y: 600, width: 400 })
  expect(new Set(tidy.map((l) => l.z)).size).toBe(4)
})
/** The same mix every time, so a failure can be looked into. */
function random(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
}
const someFit = (next = random(3)) => Array.from({ length: 50 }, (): Fit => ({ v: 1, tilt: Math.floor(next() * 31) - 15, neck: { x: 0.44 + next() * 0.12, y: 0.02 + next() * 0.25, width: 0.2, depth: 0.02, hood: next() > 0.7 ? 0.2 : 0 }, chest: 0.4 + next() * 0.3, hem: { x: 0.5, y: 0.96, width: 0.55 } }))
test('Tidy up is done after one press, whatever is on the canvas: many of a kind, in any order and place', () => {
  const fits = someFit()
  const next = random(7), of = (n: number) => Math.floor(next() * n)
  const kinds: [ItemType, number, number][] = [['top', 800, 800], ['top', 500, 700], ['dress', 400, 700], ['jumper', 1000, 830], ['jacket', 600, 1000], ['jacket', 1000, 830],
    ['bottom', 700, 1000], ['bottom', 900, 700], ['shoes', 1000, 500], ['hat', 500, 300], ['scarf', 300, 900], ['bag', 400, 500], ['watch', 200, 800], ['watch', 800, 200], ['jewellery', 300, 280], ['other', 300, 300]]
  for (let round = 0; round < 6000; round++) {
    const all = Array.from({ length: 1 + of(8) }, (_, i) => {
      const [type, w, h] = kinds[of(kinds.length)]
      return piece(type, w + of(3) * 20, h, { id: `${type}${i}`, zip: (type === 'jacket' || type === 'jumper') && of(2) ? zip : null, fit: round % 2 ? fits[of(50)] : null })
    })
    const mess = all.map((item, z) => layer(item.id, { x: of(1000), y: of(1250), width: 100 + of(500), rotation: of(360) - 180, z }))
    const tidy = tidyUp(mess, all)
    const what = all.map((i) => i.id + (i.zip ? ' with zip' : '')).join()
    if (!isTidy(tidy, all)) throw new Error(`not tidy after Tidy up: ${what}`)
    expect(tidyUp(tidy, all)).toEqual(tidy)
    const one = all.reduce<Layer[]>((layers, item) => addItem(layers, item, all), [])
    if (!isTidy(one, all)) throw new Error(`not tidy after adding one by one: ${what}`)
  }
})
test('two tops with two of another kind are tidy at once, and the top on the right stays on the right', () => {
  const two = piece('top', 500, 700, { id: 'two' })
  for (const [one, other] of [[jeans, piece('bottom', 450, 1000, { id: 'slim' })], [watch, { ...watch, id: 'watch2' }], [shoes, { ...shoes, id: 'boots' }], [bag, { ...bag, id: 'tote' }]] as const) {
    const all = [tee, two, one, other]
    const mess = all.map((item, z) => layer(item.id, { x: item === two ? 800 : 200 + z * 10, z }))
    const tidy = tidyUp(mess, all)
    expect(isTidy(tidy, all)).toBe(true)
    expect(at(tidy, 'two').x).toBeGreaterThan(at(tidy, 'top').x)
    expect(tidyUp(tidy, all)).toEqual(tidy)
  }
})
test('two tops laid out by the rules count as tidy, and so does what the database rounded', () => {
  const two = piece('top', 500, 700, { id: 'two' }), all = [...everything, two]
  const layers = layOut([tee, two, jeans])
  expect(isTidy(layers, all)).toBe(true)
  expect(isTidy([...layers].sort((a, b) => a.z - b.z).map((l) => ({ ...l, x: Math.fround(l.x + 0.1) })), all)).toBe(true)
})
const fit: Fit = { v: 1, tilt: 5, neck: { x: 0.5, y: 0.03, width: 0.25, depth: 0.02, hood: 0 }, chest: 0.6, hem: { x: 0.5, y: 0.97, width: 0.6 } }
const shirt = { ...tee, fit }, parka = { ...coat, fit }
test('a shirt and an open jacket fit into each other, whichever is added first', () => {
  const all = [shirt, parka], at = (layers: Layer[], id: string) => ({ ...layers.find((l) => l.itemId === id)!, z: 0 })
  const one = addItem(addItem([], shirt, all), parka, all), other = addItem(addItem([], parka, all), shirt, all)
  for (const layers of [one, other]) expect(seenPart(layers.find((l) => l.itemId === 'top')!, layers, all)).not.toBeNull()
  expect(at(one, 'top')).toEqual(at(other, 'top'))
  const both = placeCombo({ top: shirt, jacket: parka })
  for (const l of both) expect(at(one, l.itemId)).toEqual({ ...l, z: 0 })
  expect(at(one, 'jacket')).toEqual({ ...at(other, 'jacket'), open: 1 })
})
test('what was placed by hand stays there, and the new piece goes to it', () => {
  const all = [shirt, parka], byHand = { x: 430, y: 520, width: 500, rotation: -20 }
  for (const [first, second] of [[shirt, parka], [parka, shirt]]) {
    const layers = addItem([{ ...addItem([], first, all)[0], ...byHand }], second, all)
    expect(layers.find((l) => l.itemId === first.id)).toMatchObject(byHand)
    expect(layers.find((l) => l.itemId === second.id)!.rotation).toBeCloseTo(-20)
    expect(seenPart(layers.find((l) => l.itemId === 'top')!, layers, all)).not.toBeNull()
  }
})
test('a closed jacket that was moved by hand opens when a shirt comes under it', () => {
  const all = [shirt, parka], jacket = { ...addItem([], parka, all)[0], x: 400 }
  expect(jacket.open).toBe(0)
  const layers = addItem([jacket], shirt, all)
  expect(at(layers, 'jacket')).toMatchObject({ x: 400, open: 1 })
  expect(at(addItem([{ ...jacket, open: 0.4 }], shirt, all), 'jacket').open).toBe(0.4)
})
test('an item is never added twice', () => {
  const layers = addItem([], tee, [tee])
  expect(addItem(layers, tee, [tee])).toBe(layers)
})
test('adding a piece keeps an order chosen by hand', () => {
  const layers = [layer('top', { z: 0 }), layer('bottom', { z: 1 })] // the shirt was tucked in
  const order = addItem(layers, shoes, [tee, jeans, shoes]).sort((a, b) => a.z - b.z).map((l) => l.itemId)
  expect(order.indexOf('top')).toBeLessThan(order.indexOf('bottom'))
})

const everywhere = () => true
test('a tap finds the piece on top, also when it is turned', () => {
  const layers = [layer('top', { z: 0 }), layer('sunglasses', { z: 1, width: 300, rotation: 90 })]
  expect(pieceAt({ x: 500, y: 600 }, layers, [tee, shades], everywhere)).toBe('sunglasses')
  expect(pieceAt({ x: 500, y: 730 }, layers, [tee, shades], everywhere)).toBe('sunglasses') // turned, so it is tall now
  expect(pieceAt({ x: 640, y: 600 }, layers, [tee, shades], everywhere)).toBe('top')
  expect(pieceAt({ x: 5, y: 5 }, layers, [tee, shades], everywhere)).toBeNull()
})
test('a tap through the empty part of a photo finds the piece underneath', () => {
  const layers = [layer('bottom', { z: 0, width: 600 }), layer('jacket', { z: 1, width: 600 })]
  const cloth = (id: string, u: number, v: number) => id !== 'jacket' || !(u > 0.4 && u < 0.6 && v > 0.4 && v < 0.6)
  expect(pieceAt({ x: 500, y: 600 }, layers, [jeans, coat], cloth)).toBe('bottom')
  expect(pieceAt({ x: 650, y: 600 }, layers, [jeans, coat], cloth)).toBe('jacket')
})
test('a tap beside a jacket never finds the part of the shirt that the jacket hides', () => {
  const layers = placeCombo({ top: shirt, jacket: parka }), jacket = layers.find((l) => l.itemId === 'jacket')!
  const gap = (id: string, u: number) => id !== 'jacket' || u > 0.7 // cloth on the right side only
  const at = (u: number, v: number) => pieceAt(onCanvas(u, v, jacket, parka), layers, [shirt, parka], gap)
  expect(at(0.5, 0.5)).toBe('top') // in the opening
  expect(at(0.3, 0.5)).toBeNull()
  expect(pieceAt(onCanvas(0.3, 0.5, jacket, parka), layers.filter((l) => l !== jacket), [shirt, parka], gap)).toBe('top')
})
test('a small piece is easy to hit: a thin necklace counts beside its chain too', () => {
  const layers = [layer('top', { z: 0, width: 600 }), layer('jewellery', { z: 1, width: 47 })]
  expect(pieceAt({ x: 545, y: 600 }, layers, [tee, necklace], (id) => id === 'top')).toBe('jewellery')
  expect(pieceAt({ x: 640, y: 600 }, layers, [tee, necklace], everywhere)).toBe('top')
})
test('two fingers take the chosen piece when they are around it, even when it is small', () => {
  const layers = [layer('top', { z: 0, width: 600 }), layer('sunglasses', { z: 1, width: 150, x: 400 })]
  const take = (chosen: string | null, ...fingers: [Spot, Spot]) => pieceToPinch(fingers, chosen, layers, [tee, shades], everywhere)
  expect(take('sunglasses', { x: 330, y: 560 }, { x: 530, y: 720 })).toBe('sunglasses')
  expect(take('sunglasses', { x: 650, y: 700 }, { x: 750, y: 700 })).toBe('top')
  expect(take('sunglasses', { x: 5, y: 5 }, { x: 15, y: 15 })).toBe('sunglasses')
  expect(take(null, { x: 5, y: 5 }, { x: 15, y: 15 })).toBeNull()
})
test('two fingers on a jacket take the jacket, not the shirt showing between them', () => {
  const layers = [layer('top', { z: 0, width: 600 }), layer('jacket', { z: 1, width: 600 })]
  const cloth = (id: string, u: number) => id !== 'jacket' || u < 0.4 || u > 0.6
  expect(pieceToPinch([{ x: 300, y: 600 }, { x: 700, y: 600 }], null, layers, [tee, coat], cloth)).toBe('jacket')
  expect(pieceToPinch([{ x: 495, y: 600 }, { x: 505, y: 600 }], null, layers, [tee, coat], cloth)).toBe('top')
})
test('a zip is out of the way when something lies over it, like sunglasses on the collar', () => {
  const jacket = layer('jacket', { width: 600, z: 0 }), all = [coat, shades, tee] // its zip starts at y 300
  expect(zipIsFree(jacket, coat, [jacket], all)).toBe(true)
  expect(zipIsFree(jacket, coat, [jacket, layer('sunglasses', { width: 170, y: 330, z: 1 })], all)).toBe(false)
  expect(zipIsFree(jacket, coat, [jacket, layer('sunglasses', { width: 170, y: 800, z: 1 })], all)).toBe(true)
  expect(zipIsFree({ ...jacket, rotation: 90 }, coat, [{ ...jacket, rotation: 90 }, layer('sunglasses', { width: 170, x: 780, y: 600, z: 1 })], all)).toBe(false)
  expect(zipIsFree(jacket, coat, [{ ...jacket, z: 1 }, layer('top', { z: 0 })], all)).toBe(true)
})

test('a piece moves past the next one it overlaps, over any that lie elsewhere', () => {
  const layers = [layer('top', { z: 0 }), layer('shoes', { z: 1, y: 1150 }), layer('jacket', { z: 2 }), layer('sunglasses', { z: 3, x: 60, y: 60, width: 100 })]
  const all = [tee, shoes, coat, shades]
  const order = (ls: Layer[]) => [...ls].sort((a, b) => a.z - b.z).map((l) => l.itemId)
  const forward = moveInPile(layers, all, 'top', 'forward', everywhere)!
  expect(order(forward)).toEqual(['shoes', 'jacket', 'top', 'sunglasses'])
  expect(order(moveInPile(forward, all, 'top', 'back', everywhere)!)).toEqual(['shoes', 'top', 'jacket', 'sunglasses'])
  expect(forward.every((l) => Number.isInteger(l.z))).toBe(true)
})
test('there is nowhere to move when nothing overlaps, or only the empty corners of two photos do', () => {
  const layers = [layer('top', { z: 0 }), layer('jacket', { z: 1, x: 850, y: 1000 }), layer('shoes', { z: 2, y: 1240, width: 100, x: 50 })]
  const all = [tee, coat, shoes]
  expect(moveInPile(layers, all, 'jacket', 'forward', everywhere)).toBeNull()
  expect(moveInPile(layers, all, 'top', 'back', everywhere)).toBeNull()
  expect(moveInPile(layers, all, 'top', 'forward', everywhere)).not.toBeNull()
  expect(moveInPile(layers, all, 'top', 'forward', (_, u, v) => Math.hypot(u - 0.5, v - 0.5) < 0.45)).toBeNull()
})

test('a shirt with buttons goes over a dress that was moved by hand, and a polo stays under a shirt', () => {
  const dress = piece('dress', 700, 1200), open = piece('top', 900, 950, { id: 'open', zip }), polo = piece('top', 900, 950, { id: 'polo', zip: { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.3 } } })
  const all = [dress, open, polo], moved = (item: Item) => layOut([item]).map((l) => ({ ...l, x: l.x + 60 }))
  const order = (layers: Layer[]) => [...layers].sort((a, b) => a.z - b.z).map((l) => l.itemId)
  expect(order(addItem(moved(dress), open, all))).toEqual(['dress', 'open'])
  expect(order(addItem(moved(open), polo, all))).toEqual(['polo', 'open'])
})

test('swapping a piece in a tidy outfit gives the same picture as choosing the new one from the start', () => {
  const other = piece('bottom', 800, 1000, { id: 'shorts' }), all = [tee, jeans, other, shoes, shades]
  const swapped = swapItem(layOut([tee, jeans, shoes, shades]), 'bottom', other, all), chosen = layOut([tee, other, shoes, shades])
  for (const l of chosen) expect(swapped.find((s) => s.itemId === l.itemId)).toMatchObject({ x: l.x, y: l.y, width: l.width, rotation: l.rotation })
  expect(swapped).toHaveLength(4)
  expect(isTidy(swapped, all)).toBe(true)
})
test('a swapped jacket stays as open as the old one was, and what is under it stays', () => {
  const parka2 = piece('jacket', 900, 1000, { id: 'parka2', zip }), all = [tee, coat, parka2]
  const pulled = placeCombo({ top: tee, jacket: coat }).map((l) => (l.itemId === 'jacket' ? { ...l, open: 0.25 } : l))
  const swapped = swapItem(pulled, 'jacket', parka2, all)
  expect(swapped.find((l) => l.itemId === 'parka2')!.open).toBe(0.25)
  expect(swapped.map((l) => l.itemId).sort()).toEqual(['parka2', 'top'])
})
test('in an outfit that was arranged by hand only the swapped piece changes, and it goes where the old one was', () => {
  const other = piece('bottom', 620, 1000, { id: 'chinos' }), all = [tee, jeans, other]
  const byHand = layOut([tee, jeans]).map((l) => (l.itemId === 'bottom' ? { ...l, x: l.x + 90, width: l.width * 1.2, rotation: 10 } : l))
  const swapped = swapItem(byHand, 'bottom', other, all), was = byHand.find((l) => l.itemId === 'bottom')!, now = swapped.find((l) => l.itemId === 'chinos')!
  expect(swapped.find((l) => l.itemId === 'top')).toEqual(byHand.find((l) => l.itemId === 'top'))
  expect(now).toMatchObject({ rotation: 10, z: was.z })
  expect(Math.abs(now.x - was.x)).toBeLessThan(5)
  expect(now.width / was.width).toBeCloseTo(layOut([tee, other]).find((l) => l.itemId === 'chinos')!.width / layOut([tee, jeans]).find((l) => l.itemId === 'bottom')!.width, 1)
})
test('a piece that is worn already cannot be put on twice', () => {
  const layers = layOut([tee, jeans])
  expect(swapItem(layers, 'top', jeans, [tee, jeans])).toBe(layers)
})
test('swaps are the same kind of clothes, the own closet first, without what is worn or deleted', () => {
  const mine = piece('bottom', 600, 1000, { id: 'mine', color: 'black' }), theirs = piece('bottom', 600, 1000, { id: 'theirs', owner: 'loompa', color: 'white' })
  const gone = piece('bottom', 600, 1000, { id: 'gone', deletedAt: '2026-12-20T00:00:00Z' }), waiting = piece('bottom', 600, 1000, { id: 'waiting', status: 'check' })
  const all = [tee, jeans, theirs, mine, gone, waiting, shoes]
  expect(swapsFor(jeans, layOut([tee, jeans]), all, 'oompa').map((i) => i.id)).toEqual(['mine', 'theirs'])
  expect(swapsFor(shoes, layOut([tee, shoes]), all, 'oompa')).toEqual([])
})
test('a shirt worn open over a top can become a jumper or another open shirt, and one worn alone another top', () => {
  const open = piece('top', 900, 950, { id: 'open', zip }), linen = piece('top', 900, 950, { id: 'linen', zip }), jumper = piece('jumper', 900, 900)
  const all = [tee, open, linen, jumper, jeans], ids = (layers: Layer[]) => swapsFor(open, layers, all, 'oompa').map((i) => i.id).sort()
  expect(ids(layOut([tee, open, jeans]))).toEqual(['jumper', 'linen'])
  expect(ids(layOut([open, jeans]))).toEqual(['linen', 'top'])
})

const cut = (chest: number, hem: number, sleeves = SHORT): Fit => ({ v: 3, tilt: 0, neck: { x: 0.5, y: 0.02, width: 0.3, depth: 0.03, hood: 0 }, chest, hem: { x: 0.5, y: 0.97, width: hem }, sleeves })
const short = piece('top', 740, 810, { id: 'short', fit: cut(0.56, 0.57) }), thermal = piece('top', 807, 850, { id: 'thermal', fit: cut(0.8, 0.59, LONG) })
test('a thermal that is added goes under the T-shirt, and a T-shirt over the thermal, also when things were moved by hand', () => {
  const all = [short, thermal, jeans]
  for (const [first, second] of [[short, thermal], [thermal, short]]) {
    const tidy = layOut([first, jeans]), byHand = tidy.map((l) => (l.itemId === first.id ? { ...l, x: l.x + 60, y: l.y - 30 } : l))
    for (const layers of [tidy, byHand]) {
      const done = addItem(layers, second, all), at = (id: string) => done.find((l) => l.itemId === id)!
      expect(at('thermal').z).toBe(at('short').z - 1)
      expect(Math.abs(at('thermal').x - at('short').x)).toBeLessThan(12)
      if (layers === byHand) expect(at(first.id)).toMatchObject({ x: byHand.find((l) => l.itemId === first.id)!.x, open: 0 })
    }
  }
})
test('an outfit with a thermal is tidy, and taking the thermal off leaves the rest', () => {
  const all = [short, thermal, jeans, shoes], layers = layOut(all)
  expect(isTidy(layers, all)).toBe(true)
  expect(removeItem(layers, 'thermal', all).map((l) => l.itemId).sort()).toEqual(['bottom', 'shoes', 'short'])
})
test('a thermal under a T-shirt swaps with other thermals, and the T-shirt with other T-shirts', () => {
  const all = [short, thermal, { ...short, id: 'short2' }, { ...thermal, id: 'thermal2' }], layers = layOut([short, thermal])
  expect(swapsFor(thermal, layers, all, 'oompa').map((i) => i.id)).toEqual(['thermal2'])
  expect(swapsFor(short, layers, all, 'oompa').map((i) => i.id)).toEqual(['short2'])
  expect(swapsFor(short, layOut([short]), all, 'oompa').map((i) => i.id).sort()).toEqual(['short2', 'thermal', 'thermal2'])
})
