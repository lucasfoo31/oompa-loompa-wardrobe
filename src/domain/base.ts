import { inPhoto, onCanvas, pin, seenPart, shape } from './fit'
import type { Item, Layer, Sleeve } from './types'
import { goesOver } from './zip'

type Point = { x: number; y: number }

/** The body without sleeves. Sleeves that lie against it are counted in the chest, and there the hem knows better. */
const bodyOf = ({ fit }: Item) => Math.min(fit!.chest, fit!.hem.width)
const isMeasuredTop = (item: Item) => item.type === 'top' && !!item.fit?.sleeves && !goesOver(item)
const LONG = 0.62 // of the way from the neck to the hem: short sleeves end above this
const lengthOf = ({ fit }: Item) => fit!.hem.y - fit!.neck.y
const reach = (item: Item, { end }: Sleeve) => (end.y - item.fit!.neck.y) / lengthOf(item)
/** A long-sleeved top, like a thermal. */
export const isBase = (item: Item) => isMeasuredTop(item) && Object.values(item.fit!.sleeves!).every((s) => reach(item, s) > LONG)
/** A T-shirt, which can be worn over one. */
export const goesOnBase = (item: Item) => isMeasuredTop(item) && Object.values(item.fit!.sleeves!).every((s) => reach(item, { ...s, end: s.tip }) < LONG)

const UP = 0.03 // how far the thermal's collar comes up out of the T-shirt's, in parts of the T-shirt's body
const COLLAR = 0.94 // how wide the thermal is at the collar
const SIZES = [1.18, 1.36] as const // how wide it may be so that its sleeves fill the short ones. Only collar and sleeves are ever seen
const FILLS = 0.96 // how much of a short sleeve's opening the long one fills
const PAST_HEM = 0.2 // how far the cuffs reach below the T-shirt's hem, in parts of the T-shirt's body
const HANGS = 30 // degrees from straight down: short sleeves that point further out are turned down to this, as they would hang when worn
const FALLS = 11 // the same for the long sleeves
const INWARD = 0.22 // how far from the middle of the opening to its under corner they come out, so they stay close to the body

const neckOf = (layer: Layer, item: Item) => onCanvas(item.fit!.neck.x, item.fit!.neck.y, layer, item)
const leanOf = (layer: Layer, item: Item) => layer.rotation + item.fit!.tilt
/** A point beside and below another one, along a garment that leans. */
const beside = (p: Point, lean: number, across: number, down: number): Point => {
  const turned = (lean * Math.PI) / 180
  return { x: p.x + across * Math.cos(turned) - down * Math.sin(turned), y: p.y + across * Math.sin(turned) + down * Math.cos(turned) }
}
/** How large the thermal is drawn, next to the T-shirt's body, so that its sleeves are as full as the T-shirt's. */
function sizeFor(tee: Item, base: Item): number {
  const full = (item: Item) => (item.fit!.sleeves!.left.wide + item.fit!.sleeves!.right.wide) / 2 / bodyOf(item)
  return Math.min(SIZES[1], Math.max(SIZES[0], (FILLS * full(tee)) / full(base)))
}
function under(over: Layer, tee: Item, base: Item, size: number): Layer {
  const body = over.width * bodyOf(tee), lean = leanOf(over, tee)
  const layer = { itemId: base.id, x: over.x, y: over.y, width: (size * body) / bodyOf(base), rotation: lean - base.fit!.tilt, z: over.z, open: 0 }
  return pin(layer, base, base.fit!.neck, beside(neckOf(over, tee), lean, 0, -UP * body))
}
/** Where a thermal lies under a T-shirt that stays where it is. */
export const underTee = (over: Layer, tee: Item, base: Item): Layer => under(over, tee, base, sizeFor(tee, base))
/** The other way round: where a T-shirt lies over a thermal that stays where it is. */
export function onBase(below: Layer, base: Item, tee: Item): Layer {
  const body = (below.width * bodyOf(base)) / sizeFor(tee, base), lean = leanOf(below, base)
  const layer = { itemId: tee.id, x: below.x, y: below.y, width: body / bodyOf(tee), rotation: lean - tee.fit!.tilt, z: below.z, open: 0 }
  return pin(layer, tee, tee.fit!.neck, beside(neckOf(below, base), lean, 0, UP * body))
}

const TURNED = 15 // degrees
/** True while the two lie the way they are worn, give or take a little. */
function fits(below: Layer, base: Item, over: Layer, tee: Item): boolean {
  const usual = underTee(over, tee, base), [a, b] = [neckOf(below, base), neckOf(usual, base)], ratio = below.width / usual.width
  const apart = ((((below.rotation - usual.rotation) % 360) + 540) % 360) - 180
  return Math.abs(apart) <= TURNED && ratio > 0.75 && ratio < 1.35 && Math.hypot(a.x - b.x, a.y - b.y) < 0.15 * over.width * bodyOf(tee)
}
type Pair = { layer: Layer; item: Item }
const known = (layers: Layer[], items: Item[]): Pair[] => layers.flatMap((layer) => {
  const item = items.find((i) => i.id === layer.itemId)
  return item ? [{ layer, item }] : []
})
/** The T-shirt that a thermal is worn under, if there is one. */
export function teeOver(layer: Layer, layers: Layer[], items: Item[]): Pair | undefined {
  const all = known(layers, items), base = all.find((p) => p.item.id === layer.itemId)?.item
  if (!base || !isBase(base)) return undefined
  return all.filter((p) => p.layer.z > layer.z && goesOnBase(p.item) && fits(layer, base, p.layer, p.item)).sort((a, b) => a.layer.z - b.layer.z)[0]
}

const FAR = 4, HIDDEN = 0.05 // in parts of the T-shirt's body

/** The collar of a thermal, in the T-shirt's neck. */
function collar(over: Layer, tee: Item, base: Item): Piece {
  const layer = under(over, tee, base, COLLAR), body = over.width * bodyOf(tee), half = 0.44 * tee.fit!.neck.width * over.width, from = neckOf(over, tee)
  const outline = [[half, 0], [half, 0.3 * body], [-half, 0.3 * body], [-half, 0], [-0.88 * half, -UP * body], [-0.88 * half, -FAR * body], [0.88 * half, -FAR * body], [0.88 * half, -UP * body]]
  return cutOut(layer, base, outline.map(([across, down]) => beside(from, leanOf(over, tee), across, down)))
}

const WAYS = ['left', 'right'] as const
type Way = (typeof WAYS)[number]
const outOf = (way: Way) => (way === 'left' ? -1 : 1)
/** Turns a layer around a point that stays where it is. */
function turnAbout(layer: Layer, at: Point, degrees: number): Layer {
  const { x, y } = beside(at, degrees, layer.x - at.x, layer.y - at.y)
  return { ...layer, x, y, rotation: layer.rotation + degrees }
}
/** How far a direction points outward from straight down, along a garment that leans. */
const outward = (from: Point, to: Point, lean: number, out: number) => {
  const p = beside({ x: 0, y: 0 }, -lean, to.x - from.x, to.y - from.y)
  return (Math.atan2(out * p.x, p.y) * 180) / Math.PI
}
/** The direction that a sleeve points: at right angles to its opening. */
const across = (tip: Point, low: Point, out: number): Point => {
  const wide = Math.hypot(tip.x - low.x, tip.y - low.y)
  return { x: (-out * (tip.y - low.y)) / wide, y: (out * (tip.x - low.x)) / wide }
}
/** A short sleeve as it hangs when worn: its layer, turned down at the shoulder, and its opening. */
function hanging(way: Way, over: Layer, tee: Item) {
  const { shoulder, tip, low } = tee.fit!.sleeves![way], out = outOf(way), lean = leanOf(over, tee), on = (p: Point, l = over) => onCanvas(p.x, p.y, l, tee)
  const [a, b] = [on(tip), on(low)], down = Math.max(0, outward({ x: 0, y: 0 }, across(a, b, out), lean, out) - HANGS)
  const layer = down ? turnAbout(over, on(shoulder), out * down) : over
  return { layer, isTurned: down > 0, tip: on(tip, layer), low: on(low, layer) }
}
/** The T-shirt itself, without its sleeves, and before it the sleeves, turned down. */
function hungTee(over: Layer, tee: Item): Piece[] {
  const sides = WAYS.map((way) => ({ way, ...hanging(way, over, tee) }))
  if (!sides.some((s) => s.isTurned)) return [{ layer: over, seen: null }]
  const { left, right } = tee.fit!.sleeves!, far = 2, seam = (way: Way) => {
    const { shoulder, pit } = way === 'left' ? left : right, out = outOf(way)
    return [{ x: shoulder.x, y: -far }, shoulder, { x: pit.x + out * 0.004, y: pit.y }, { x: pit.x + out * 0.012, y: pit.y + 0.05 }, { x: pit.x + out * far, y: pit.y + 0.14 }]
  }
  const sleeves = sides.map(({ way, layer }): Piece => {
    const { shoulder, pit } = way === 'left' ? left : right, out = outOf(way)
    return { layer, isSleeve: true, seen: [shoulder, { x: pit.x - out * 0.02, y: pit.y }, { x: pit.x, y: pit.y + 0.03 }, { x: pit.x + out * far, y: pit.y + 0.12 }, { x: pit.x + out * far, y: -far }, { x: shoulder.x, y: -far }] }
  })
  return [...sleeves, { layer: over, seen: [...seam('left'), { x: -far, y: far }, { x: 1 + far, y: far }, ...seam('right').reverse()] }]
}

/** One long sleeve of the thermal, going on where the short one ends. */
function sleeve(way: Way, over: Layer, tee: Item, base: Item): Piece {
  const out = outOf(way), lean = leanOf(over, tee), body = over.width * bodyOf(tee), whole = underTee(over, tee, base), { mid, end, pit } = base.fit!.sleeves![way]
  const { tip, low } = hanging(way, over, tee), at = 0.5 + INWARD, opening = { x: tip.x + (low.x - tip.x) * at, y: tip.y + (low.y - tip.y) * at }, on = (p: Point, l: Layer) => onCanvas(p.x, p.y, l, base)
  const [a, b] = [on(mid, whole), on(end, whole)], length = Math.hypot(b.x - a.x, b.y - a.y)
  // As much of it comes out as it takes to reach below the hem.
  const hem = onCanvas(tee.fit!.hem.x, tee.fit!.hem.y, over, tee), down = beside({ x: 0, y: 0 }, -lean, hem.x - opening.x, hem.y - opening.y).y + PAST_HEM * body
  const part = Math.max(0.3 * length, down / Math.cos((FALLS * Math.PI) / 180)) / length, from = { x: b.x + (a.x - b.x) * part, y: b.y + (a.y - b.y) * part }
  const layer = turnAbout({ ...whole, x: whole.x + opening.x - from.x, y: whole.y + opening.y - from.y }, opening, -out * (FALLS - outward(a, b, lean, out)))
  // Beyond the opening, and a little under the short sleeve.
  const wide = Math.hypot(low.x - tip.x, low.y - tip.y), along = { x: (tip.x - low.x) / wide, y: (tip.y - low.y) / wide }, ahead = across(tip, low, out)
  const start = { x: opening.x - ahead.x * HIDDEN * body, y: opening.y - ahead.y * HIDDEN * body }
  const { fit } = base, armpit = { x: fit!.hem.x + out * 0.47 * bodyOf(base), y: fit!.neck.y + 0.2 * lengthOf(base) }, clear = pit.x + out * 0.02 // past the last threads of the body
  const edge = (y: number): Point => (y >= pit.y ? { x: clear, y } : { x: clear + ((armpit.x - clear) * (pit.y - y)) / (pit.y - armpit.y), y })
  const inner = [on(edge(FAR), layer), on(edge(pit.y), layer), on(edge(-1), layer)], outer = { x: start.x + along.x * FAR * body, y: start.y + along.y * FAR * body }
  // Where the sleeve's inner side goes under the short sleeve.
  const [p, q] = [inner[1], inner[2]], turn = (q.x - p.x) * along.y - (q.y - p.y) * along.x, t = turn ? ((start.x - p.x) * along.y - (start.y - p.y) * along.x) / turn : 0
  const meets = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }
  return cutOut(layer, base, [meets, outer, beside(outer, lean, out * FAR * body, 2 * FAR * body), inner[0], inner[1]])
}

/** A part of a layer's photo that is drawn: where, and its outline in the photo, or null for all of it. */
export type Piece = { layer: Layer; seen: Point[] | null; /** A short sleeve that hangs over a long one. */ isSleeve?: boolean }
const cutOut = (layer: Layer, item: Item, outline: Point[]): Piece => ({ layer, seen: outline.map((p) => { const { u, v } = inPhoto(p, layer, item); return { x: u, y: v } }) })

/** What to draw of a layer. A thermal under a T-shirt is only its collar and its two sleeves, and the T-shirt's own sleeves hang down over them. Anything else is one piece. */
export function piecesOf(layer: Layer, layers: Layer[], items: Item[]): Piece[] {
  const seen = seenPart(layer, layers, items), over = teeOver(layer, layers, items)
  if (!over) {
    const tee = items.find((i) => i.id === layer.itemId)
    return tee && !seen && neckHole(layer, layers, items) ? hungTee(layer, tee) : [{ layer, seen }]
  }
  const base = items.find((i) => i.id === layer.itemId)!, neck = collar(over.layer, over.item, base)
  return seen ? [neck] : [sleeve('left', over.layer, over.item, base), sleeve('right', over.layer, over.item, base), neck] // an open jacket covers the sleeves
}

/** The hole of a T-shirt's neck while a thermal is worn in it: its middle and how far it reaches, from 0 to 1 across and down the photo.
 *  A photo shows the inside of the back there, which would hide the thermal's collar. */
export function neckHole(layer: Layer, layers: Layer[], items: Item[]): (Point & { across: number; down: number }) | null {
  const item = items.find((i) => i.id === layer.itemId)
  if (!item || !goesOnBase(item) || !layers.some((l) => l.z < layer.z && teeOver(l, layers, items)?.item.id === item.id)) return null
  const { x, y, width } = item.fit!.neck
  return { x, y, across: 0.43 * width, down: 0.5 * width * shape(item) }
}
