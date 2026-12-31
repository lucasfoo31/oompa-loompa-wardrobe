import { inPhoto, inside as isInside, onCanvas, putOver, putUnder } from '../../domain/fit'
import { goesOnBase, isBase, onBase, piecesOf as piecesOfLayer, teeOver, underTee } from '../../domain/base'
import { CANVAS, heightOf, layOut } from '../../domain/placement'
import { closetSections } from '../../domain/sections'
import { type Item, type ItemType, type Layer, type ProfileId, isAccessory } from '../../domain/types'
import { goesOver, drawOrder, sliderAt } from '../../domain/zip'

export type Point = { x: number; y: number }
/** Says if there is cloth at a place in an item's photo, from 0 to 1 across and down. */
export type Cloth = (itemId: string, u: number, v: number) => boolean

const SHORTEST = 80, LONGEST = 1500 // of the longer side
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const upright = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180
const small = (type: ItemType | null) => !type || isAccessory(type)

/** Keeps a layer in sight and at a usable size. */
export function within(layer: Layer, item: Item): Layer {
  const longer = Math.max(layer.width, heightOf(layer.width, item))
  return {
    ...layer,
    x: clamp(layer.x, 0, CANVAS.w), y: clamp(layer.y, 0, CANVAS.h),
    width: (layer.width * clamp(longer, SHORTEST, LONGEST)) / longer,
    rotation: upright(layer.rotation),
  }
}

const TWIST = 8, STRAIGHT = 4 // degrees
/** Two fingers. Nobody pinches without twisting a little, so a small twist does not count. */
export function pinched(from: Layer, item: Item, { scale, turn, dx, dy }: { scale: number; turn: number; dx: number; dy: number }): Layer {
  const meant = Math.sign(turn) * Math.max(0, Math.abs(turn) - TWIST)
  const rotation = upright(from.rotation + meant)
  return within({
    ...from, x: from.x + dx, y: from.y + dy, width: from.width * scale,
    rotation: meant && Math.abs(rotation) < STRAIGHT ? 0 : rotation,
  }, item)
}

const FROM_INSIDE: (ItemType | null)[] = ['bottom', 'shoes', 'top', 'dress', 'jumper', 'jacket']
/** A shirt with buttons goes over other tops and over a dress, but under a jumper. A thermal goes under other tops. */
const rank = (item?: Item) => (!item || small(item.type) ? FROM_INSIDE.length : item.type === 'top' && goesOver(item) ? FROM_INSIDE.indexOf('dress') + 0.5 : isBase(item) ? FROM_INSIDE.indexOf('top') - 0.5 : FROM_INSIDE.indexOf(item.type))
const piecesOf = (layers: Layer[], items: Item[]) => layers.flatMap((l) => items.find((i) => i.id === l.itemId) ?? [])
const inOrder = (layers: Layer[]) => [...layers].sort((a, b) => a.z - b.z)

const SAME_PILE = 45
/** The pieces in the order that `layOut` needs to give the same picture again. It only matters for two of a kind: the first
 *  of the clothes is the one furthest right, and of the rest the one furthest back. */
function orderOnScreen(layers: Layer[], items: Item[]): Item[] {
  // A shirt and the jacket over it have the same middle, give or take how their photos were cut.
  const middle = (l: Layer) => {
    const item = items.find((i) => i.id === l.itemId), at = item?.fit?.neck
    return Math.round(at ? onCanvas(at.x, at.y, l, item!).x : l.x)
  }
  const piles: Layer[][] = []
  for (const l of [...layers].sort((a, b) => middle(b) - middle(a))) {
    const pile = piles.at(-1)
    if (pile && middle(pile.at(-1)!) - middle(l) < SAME_PILE) pile.push(l)
    else piles.push([l])
  }
  const byPlace = piles.flatMap(inOrder)
  const [clothes, rest] = [piecesOf(byPlace, items), piecesOf(inOrder(layers), items)]
  const isWorn = (item: Item) => !small(item.type) && item.type !== 'shoes'
  return [...clothes.filter(isWorn), ...rest.filter((item) => !isWorn(item))]
}

/** Lays everything out by the rules again. A zip stays as open as someone pulled it. */
export function tidyUp(layers: Layer[], items: Item[]): Layer[] {
  const tidy = layOut(orderOnScreen(layers, items)).map((l) => ({ ...l, open: layers.find((o) => o.itemId === l.itemId)!.open }))
  const gone = layers.filter((l) => !tidy.some((t) => t.itemId === l.itemId)) // not touched, and left out when the outfit is saved
  return [...tidy, ...gone].map((l, z) => ({ ...l, z }))
}
/** True while every piece is where the rules put it, so nothing that someone did by hand can get lost. */
export function isTidy(layers: Layer[], items: Item[]): boolean {
  const now = inOrder(layers.filter((l) => items.some((i) => i.id === l.itemId)))
  const near = (a: number, b: number) => Math.abs(a - b) < 1.5 // the database rounds
  return layOut(orderOnScreen(now, items)).every((t, i) => {
    const l = now[i]
    return l.itemId === t.itemId && near(l.x, t.x) && near(l.y, t.y) && near(l.width, t.width) && near(l.rotation, t.rotation)
  })
}

/** Lays `next` out by the rules. A zip that was pulled by hand stays as it is; others open when something comes under them. */
function layOutAgain(before: Layer[], next: Item[], items: Item[]): Layer[] {
  const usual = layOut(orderOnScreen(before, items))
  const tidy = layOut(next).map((l) => {
    const now = before.find((o) => o.itemId === l.itemId)
    return now && now.open !== usual.find((o) => o.itemId === l.itemId)?.open ? { ...l, open: now.open } : l
  })
  const gone = before.filter((l) => !items.some((i) => i.id === l.itemId))
  return [...tidy, ...gone].map((l, z) => ({ ...l, z }))
}

/** Adds an item where a flat lay would have it. The rest makes room, unless someone moved anything by hand: then only the new piece is placed. */
export function addItem(layers: Layer[], item: Item, items: Item[]): Layer[] {
  if (layers.some((l) => l.itemId === item.id)) return layers
  const all = [...orderOnScreen(layers, items), item]
  if (isTidy(layers, items)) return layOutAgain(layers, all, items)

  // Beside the clothes it belongs to, wherever those are now.
  const tidy = layOut(all), added = { ...tidy.find((l) => l.itemId === item.id)! }
  const clothes = piecesOf(layers, items).filter((i) => !small(i.type) && i.type !== 'shoes')
  const anchor = clothes.find((i) => i.type === (rank(item) > 1 && !small(item.type) ? 'top' : 'bottom')) ?? clothes[0]
  if (anchor) {
    const now = layers.find((l) => l.itemId === anchor.id)!, usual = tidy.find((l) => l.itemId === anchor.id)!
    added.x += now.x - usual.x
    added.y += now.y - usual.y
  }
  const order = inOrder(layers)
  const above = order.findLastIndex((l) => rank(items.find((i) => i.id === l.itemId)) <= rank(item)) + 1
  // What it is worn with stays where it is, and the new piece goes to it. A closed jacket opens, or the shirt would not be seen.
  const isWorn = (l?: Layer) => (l && ['top', 'dress', 'jumper', 'jacket'].includes(items.find((i) => i.id === l.itemId)?.type ?? '') ? l : undefined)
  const [under, over] = [isWorn(order[above - 1]), isWorn(order[above])], itemOf = (l: Layer) => items.find((i) => i.id === l.itemId)!
  const worn = small(item.type) ? null : over && isBase(item) && goesOnBase(itemOf(over)) ? underTee(over, itemOf(over), item)
    : under && goesOnBase(item) && isBase(itemOf(under)) ? onBase(under, itemOf(under), item) : (under && putOver(added, item, under, itemOf(under))) || (over && putUnder(added, item, over, itemOf(over)))
  if (worn && over && goesOver(itemOf(over)) && !over.open) order[above] = { ...over, open: 1 }
  order.splice(above, 0, within(small(item.type) ? freeSpot(added, item, layers, items) : worn || inside(added, item), item))
  return order.map((l, z) => ({ ...l, z }))
}

/** Takes an item off. The rest closes the gap, unless someone moved anything by hand. */
export function removeItem(layers: Layer[], id: string, items: Item[]): Layer[] {
  if (!isTidy(layers, items)) return layers.filter((l) => l.itemId !== id)
  return layOutAgain(layers, orderOnScreen(layers, items).filter((i) => i.id !== id), items)
}

/** Puts another piece in the place of one. Buttons and zips stay as open as they were, and what someone moved by hand stays where it is. */
export function swapItem(layers: Layer[], id: string, item: Item, items: Item[]): Layer[] {
  const old = layers.find((l) => l.itemId === id), out = items.find((i) => i.id === id)
  if (!old || !out || layers.some((l) => l.itemId === item.id)) return layers
  const before = orderOnScreen(layers, items), after = before.map((i) => (i.id === id ? item : i))
  const open = goesOver(out) && goesOver(item) ? { open: old.open } : {}
  if (isTidy(layers, items)) return layOutAgain(layers, after, items).map((l) => (l.itemId === item.id ? { ...l, ...open } : l))
  // Moved, resized and turned like the old one was, compared with where the rules put the two.
  const was = layOut(before).find((l) => l.itemId === id)!, usual = layOut(after).find((l) => l.itemId === item.id)!, scale = old.width / was.width
  const now = within({
    ...usual, ...open, z: old.z, width: usual.width * scale, rotation: upright(old.rotation + usual.rotation - was.rotation),
    x: old.x + (usual.x - was.x) * scale, y: old.y + (usual.y - was.y) * scale,
  }, item)
  return layers.map((l) => (l === old ? now : l))
}

/** What could be worn instead of a piece: the same kind of clothes, the own closet first. A shirt that is worn open over
 *  something can also become a jumper, and a jumper such a shirt, like in Create. */
export function swapsFor(item: Item, layers: Layer[], items: Item[], owner: ProfileId): Item[] {
  const own = layers.find((l) => l.itemId === item.id)
  const isOver = item.type === 'jumper' || (item.type === 'top' && goesOver(item)
    && piecesOf(layers.filter((l) => own && l.z < own.z), items).some((i) => i.type === 'top' || i.type === 'dress'))
  // A thermal under a T-shirt makes way for another one, and so does the T-shirt over it.
  const isUnder = !!own && !!teeOver(own, layers, items), hasBase = !!own && layers.some((l) => teeOver(l, layers, items)?.layer === own)
  const fits = (i: Item) => (isUnder ? isBase(i) : hasBase ? goesOnBase(i) : isOver ? i.type === 'jumper' || (i.type === 'top' && goesOver(i)) : i.type === item.type)
  const offered = items.filter((i) => item.type && fits(i) && i.status === 'ready' && !i.deletedAt && !layers.some((l) => l.itemId === i.id))
  return [true, false].flatMap((mine) => closetSections(offered.filter((i) => (i.owner === owner) === mine)).flatMap((s) => s.items))
}

/** Half the room a layer takes, also when it is turned. */
function half(layer: Layer, item: Item): { w: number; h: number } {
  const turned = (layer.rotation * Math.PI) / 180, cos = Math.abs(Math.cos(turned)), sin = Math.abs(Math.sin(turned))
  const w = layer.width / 2, h = heightOf(layer.width, item) / 2
  return { w: w * cos + h * sin, h: w * sin + h * cos }
}
const FROM_EDGE = 30
/** Moves a layer that sticks out back into the picture. */
function inside(layer: Layer, item: Item): Layer {
  const { w, h } = half(layer, item)
  const into = (n: number, size: number, room: number) => clamp(n, Math.min(room / 2, size + FROM_EDGE), Math.max(room / 2, room - size - FROM_EDGE))
  return { ...layer, x: into(layer.x, w, CANVAS.w), y: into(layer.y, h, CANVAS.h) }
}
/** The place closest to the usual one where a small thing lies on nothing else. */
function freeSpot(layer: Layer, item: Item, layers: Layer[], items: Item[]): Layer {
  const taken = layers.flatMap((l) => {
    const other = items.find((i) => i.id === l.itemId)
    return other ? [{ x: l.x, y: l.y, ...half(l, other) }] : []
  })
  const mine = half(layer, item), space = item.type === 'bag' ? -25 : 10 // a bag may touch the clothes
  const isFree = (p: Point) => taken.every((t) => Math.abs(p.x - t.x) >= t.w + mine.w + space || Math.abs(p.y - t.y) >= t.h + mine.h + space)
  const usual = inside(layer, item)
  let best = usual, distance = Infinity
  if (isFree(usual)) return usual
  for (let x = FROM_EDGE + mine.w; x <= CANVAS.w - FROM_EDGE - mine.w; x += 20)
    for (let y = FROM_EDGE + mine.h; y <= CANVAS.h - FROM_EDGE - mine.h; y += 20) {
      const away = Math.hypot(x - usual.x, y - usual.y)
      if (away < distance && isFree({ x, y })) [best, distance] = [{ ...layer, x: Math.round(x), y: Math.round(y) }, away]
    }
  return best
}

/** True inside the photo's box, made at least `least` wide and tall. */
function inBox(p: Point, layer: Layer, item: Item, least = 0) {
  const { u, v } = inPhoto(p, layer, item)
  const reach = (size: number) => Math.max(1, least / size) / 2
  return Math.abs(u - 0.5) <= reach(layer.width) && Math.abs(v - 0.5) <= reach(heightOf(layer.width, item))
}

const FINGER = 115 // about 44 pixels on a phone
/** The front piece at a point. Clothes count only where there is cloth; small things are easier to hit. */
export function pieceAt(p: Point, layers: Layer[], items: Item[], cloth: Cloth): string | null {
  const front = drawOrder(layers, items).filter((d) => d.part === 'front').reverse()
  const hit = front.find(({ layer, item }) => {
    if (small(item.type)) return inBox(p, layer, item, FINGER)
    return piecesOfLayer(layer, layers, items).some(({ layer: at, seen }) => { // the rest is hidden by what is worn over it
      const { u, v } = inPhoto(p, at, item)
      return inBox(p, at, item) && cloth(item.id, u, v) && (!seen || isInside(seen, u, v))
    })
  })
  return hit?.item.id ?? null
}

/** Which piece two fingers mean: the chosen one between them, then the one both are on, then whatever is there. */
export function pieceToPinch([a, b]: [Point, Point], chosen: string | null, layers: Layer[], items: Item[], cloth: Cloth): string | null {
  const layer = layers.find((l) => l.itemId === chosen), item = items.find((i) => i.id === chosen)
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  if (layer && item && inBox(middle, layer, item, 2 * FINGER)) return chosen
  const [one, other, between] = [a, b, middle].map((p) => pieceAt(p, layers, items, cloth))
  if (one && one === other) return one
  return between ?? one ?? other ?? (layer ? chosen : null)
}

const SAMPLES = 24
/** True when cloth lies on cloth, not only the empty corners of two photos. */
function overlap(a: Layer, b: Layer, items: Item[], cloth: Cloth): boolean {
  const itemOf = (l: Layer) => items.find((i) => i.id === l.itemId)!
  const [little, big] = a.width < b.width ? [a, b] : [b, a]
  const one = itemOf(little), other = itemOf(big)
  for (let i = 0; i < SAMPLES * SAMPLES; i++) {
    const u = ((i % SAMPLES) + 0.5) / SAMPLES, v = (Math.floor(i / SAMPLES) + 0.5) / SAMPLES
    const there = inPhoto(onCanvas(u, v, little, one), big, other)
    if (there.u >= 0 && there.u <= 1 && there.v >= 0 && there.v <= 1 && cloth(one.id, u, v) && cloth(other.id, there.u, there.v)) return true
  }
  return false
}

/** Moves a piece past the next one it touches, so there is always something to see. Null when there is none. */
export function moveInPile(layers: Layer[], items: Item[], id: string, way: 'forward' | 'back', cloth: Cloth): Layer[] | null {
  const order = [...layers].sort((a, b) => a.z - b.z)
  const from = order.findIndex((l) => l.itemId === id), step = way === 'forward' ? 1 : -1
  for (let to = from + step; order[from] && order[to]; to += step) {
    if (!overlap(order[from], order[to], items, cloth)) continue
    const [moving] = order.splice(from, 1)
    order.splice(to, 0, moving)
    return order.map((l, z) => ({ ...l, z }))
  }
  return null
}

const PULL = 95 // how far the metal pull hangs down
/** True when nothing lies over the zip's pull, so a finger there means the zip. */
export function zipIsFree(layer: Layer, item: Item, layers: Layer[], items: Item[]): boolean {
  if (!item.zip) return false
  const at = sliderAt(item.zip, layer.open), tall = heightOf(layer.width, item)
  return [0, PULL / 2, PULL].every((down) => {
    const p = onCanvas(at.x, at.y + down / tall, layer, item)
    return !layers.some((l) => {
      const other = items.find((i) => i.id === l.itemId)
      return other && other !== item && l.z > layer.z && inBox(p, l, other, FINGER)
    })
  })
}
