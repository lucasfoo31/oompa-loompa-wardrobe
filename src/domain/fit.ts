import type { Item, ItemType, Layer } from './types'
import { CORNER, frontGap, hemOpen, normalizeZip, zipGap, zipX, goesOver } from './zip'

type Point = { x: number; y: number }

/** Where a place in an item's photo, from 0 to 1 across and down, is on the canvas. */
export function onCanvas(u: number, v: number, layer: Layer, item: Item): Point {
  const turned = (layer.rotation * Math.PI) / 180
  const dx = (u - 0.5) * layer.width, dy = (v - 0.5) * tall(layer, item)
  return { x: layer.x + dx * Math.cos(turned) - dy * Math.sin(turned), y: layer.y + dx * Math.sin(turned) + dy * Math.cos(turned) }
}
/** The opposite of `onCanvas`. */
export function inPhoto(p: Point, layer: Layer, item: Item) {
  const turned = (-layer.rotation * Math.PI) / 180
  const dx = p.x - layer.x, dy = p.y - layer.y
  return {
    u: (dx * Math.cos(turned) - dy * Math.sin(turned)) / layer.width + 0.5,
    v: (dx * Math.sin(turned) + dy * Math.cos(turned)) / tall(layer, item) + 0.5,
  }
}
export const shape = (item: Item) => (item.width && item.height ? item.width / item.height : 1)
const tall = (layer: Layer, item: Item) => layer.width / shape(item)
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

const OVER: (ItemType | null)[] = ['jumper', 'jacket']
const UNDER: (ItemType | null)[] = ['top', 'dress', ...OVER]
export const CLOTHES: (ItemType | null)[] = [...UNDER, 'bottom']

/** Moves a layer so that a place in its photo lands on a point. */
export function pin(layer: Layer, item: Item, at: Point, to: Point): Layer {
  const now = onCanvas(at.x, at.y, layer, item)
  return { ...layer, x: layer.x + to.x - now.x, y: layer.y + to.y - now.y }
}
/** Lays a garment straight by its own tilt, with its own middle where the middle of its photo was. */
function straight(layer: Layer, item: Item): Layer {
  const { fit } = item
  if (!fit || !CLOTHES.includes(item.type)) return layer
  const at = fit.neck
  return pin({ ...layer, rotation: layer.rotation - fit.tilt }, item, at, { x: layer.x, y: onCanvas(at.x, at.y, layer, item).y })
}

const ROOM = 0.9 // how wide a shirt is in a jacket
const LENGTH = 0.93 // how long it is, if it is about as long as the jacket
const MOST = 0.12 // how much smaller or larger it may be made for that
/** How far the neckline of what is worn sits below the top of the collar, in parts of the outer layer's chest. */
const BELOW_COLLAR = 0.125

/** A zip that starts further from the middle of the collar is a slanted one, and says nothing about the middle. */
const SLANT = 0.05

/** Trousers and skirts show their own fit: the waist tells how big the rest is. */
export const canChooseCut = (type: ItemType | null) => type !== null && type !== 'bottom' && CLOTHES.includes(type)
const canGoUnder = (item: Item) => UNDER.includes(item.type) && !!item.fit
const canGoOver = (item: Item) => goesOver(item) && !!item.fit
/** Where the neckline of something worn underneath is. A jumper's hood stays outside; anything else goes in up to its very top. */
function neckOf(item: Item): Point {
  const { neck, tilt } = item.fit!, up = OVER.includes(item.type) ? 0 : neck.hood, turned = (tilt * Math.PI) / 180
  return { x: neck.x + up * Math.sin(turned), y: neck.y - up * Math.cos(turned) * shape(item) }
}

/** Where the neckline of what is worn under `outer` belongs. */
function throat(outer: Layer, over: Item): Point {
  const { neck, chest, tilt } = over.fit!, down = BELOW_COLLAR * chest, turned = (tilt * Math.PI) / 180
  const y = neck.y + down * Math.cos(turned) * shape(over)
  const line = zipX(over.zip!, y), x = Math.abs(line - neck.x) < SLANT ? line : neck.x - (down * Math.sin(turned))
  return onCanvas(x, y, outer, over)
}

/** Turns a layer the way another garment lies. */
const alike = (layer: Layer, item: Item, other: Layer, like: Item): Layer => ({ ...layer, rotation: other.rotation + like.fit!.tilt - item.fit!.tilt })

/** Moves an open jacket over what it is worn on: its zip over the middle, its collar just above the neckline.
 *  Null when one of the two has no measurements. */
export function putOver(outer: Layer, over: Item, inner: Layer, under: Item): Layer | null {
  if (!canGoOver(over) || !canGoUnder(under)) return null
  const to = onCanvas(neckOf(under).x, neckOf(under).y, inner, under)
  const turned = alike(outer, over, inner, under), now = throat(turned, over)
  return { ...turned, x: turned.x + to.x - now.x, y: turned.y + to.y - now.y }
}
/** The same the other way round: moves a shirt under an open jacket that stays where it is. */
export function putUnder(inner: Layer, under: Item, outer: Layer, over: Item): Layer | null {
  if (!canGoOver(over) || !canGoUnder(under)) return null
  return pin(alike(inner, under, outer, over), under, neckOf(under), throat(outer, over))
}

/** From the neckline, or another point, down to the hem. */
function lengthOf(layer: Layer, item: Item, from = onCanvas(neckOf(item).x, neckOf(item).y, layer, item)): number {
  const { hem } = item.fit!, turned = ((layer.rotation + item.fit!.tilt) * Math.PI) / 180, to = onCanvas(hem.x, hem.y, layer, item)
  return (to.y - from.y) * Math.cos(turned) - (to.x - from.x) * Math.sin(turned)
}

/** How wide a jacket's photo must be to take a shirt whose photo is `width` wide. Null when one of the two is not measured. */
export const widthOver = (over: Item, under: Item, width: number): number | null =>
  (canGoOver(over) && canGoUnder(under) ? (width * (1 - MOST) * under.fit!.chest) / (ROOM * over.fit!.chest) : null)

/** How wide and tall a garment looks once it is straight. A photo of something tilted has empty corners that do not count. */
export function asSeen(layer: Layer, item: Item): { w: number; h: number } | undefined {
  if (!item.fit || !CLOTHES.includes(item.type)) return undefined
  const turned = (Math.abs(item.fit.tilt) * Math.PI) / 180, w = layer.width, h = tall(layer, item)
  const across = (a: number, b: number) => clamp((a * Math.cos(turned) - b * Math.sin(turned)) / Math.cos(2 * turned), 0.7 * a, a)
  return { w: across(w, h), h: across(h, w) }
}

/** Finishes a new layout: lays every garment straight, and dresses what lies under an open jacket or jumper in it.
 *  A layer that is `open` lies over the one below it with the same middle. Trousers stay right for the shirt, because
 *  the shirt's hem stays where it is and the outer layers come to the shirt. */
export function wear(layers: Layer[], items: Item[]): Layer[] {
  const itemOf = (l: Layer) => items.find((i) => i.id === l.itemId)
  const order = [...layers].sort((a, b) => a.z - b.z)
  const under = (l: Layer) => (l.open > 0
    ? order.findLast((o) => o.z < l.z && Math.abs(o.x - l.x) < 1 && UNDER.includes(itemOf(o)?.type ?? null)) : undefined)
  const next = new Map(order.map((l) => [l.itemId, itemOf(l) ? straight(l, itemOf(l)!) : l]))
  const pairs = order.flatMap((outer) => {
    const inner = under(outer)
    return inner ? [{ outer: outer.itemId, inner: inner.itemId, over: itemOf(outer)!, under: itemOf(inner)! }] : []
  })

  // Sizes from the outside in, because the outermost layer keeps its size.
  for (const { outer, inner, over, under } of pairs.toReversed()) {
    next.set(outer, { ...next.get(outer)!, open: pairs.some((p) => p.inner === outer) ? HALF : 1 })
    if (!canGoOver(over) || !canGoUnder(under)) continue
    const now = next.get(inner)!, jacket = next.get(outer)!
    const byWidth = (ROOM * jacket.width * over.fit!.chest) / under.fit!.chest
    const byLength = (LENGTH * lengthOf(jacket, over, throat(jacket, over)) * now.width) / lengthOf(now, under)
    const wanted = under.type === 'dress' ? byWidth : Math.min(byWidth, byLength)
    const width = now.width * clamp(wanted / now.width, 1 - MOST, 1 + MOST), { hem } = under.fit!
    next.set(inner, pin({ ...now, width }, under, hem, onCanvas(hem.x, hem.y, now, under)))
  }
  // The layout goes by the edges of photos. A shirt that ends higher in its photo is let down over the waistband.
  const legs = order.find((l) => itemOf(l)?.type === 'bottom' && itemOf(l)!.fit)
  const shirt = order.find((l) => legs && Math.abs(l.x - legs.x) < 1 && UNDER.includes(itemOf(l)?.type ?? null))
  if (legs && shirt && itemOf(shirt)!.fit) {
    const at = (l: Layer, { x, y }: Point) => onCanvas(x, y, next.get(l.itemId)!, itemOf(l)!).y
    const waist = itemOf(legs)!.fit!.neck, down = at(legs, waist) + TUCK - at(shirt, itemOf(shirt)!.fit!.hem)
    if (down > 0) next.set(shirt.itemId, { ...next.get(shirt.itemId)!, y: next.get(shirt.itemId)!.y + down })
  }
  // Places from the inside out.
  for (const { outer, inner, over, under } of pairs) next.set(outer, putOver(next.get(outer)!, over, next.get(inner)!, under) ?? next.get(outer)!)
  return layers.map((l) => next.get(l.itemId)!)
}
const HALF = 0.5 // for a zipped layer under another one
const TUCK = 53 // how far a waistband goes under a shirt

const APART = 0.2 // of the outer layer's chest
const TURNED = 15 // degrees
/** True while `inner` lies in `outer` the way it is worn, give or take a little. */
function isWorn(inner: Layer, under: Item, outer: Layer, over: Item): boolean {
  if (!canGoOver(over) || !canGoUnder(under)) return false
  const lean = (l: Layer, { fit }: Item) => l.rotation + fit!.tilt
  const apart = ((((lean(inner, under) - lean(outer, over)) % 360) + 540) % 360) - 180
  const width = outer.width * over.fit!.chest, ratio = (inner.width * under.fit!.chest) / width
  const at = onCanvas(neckOf(under).x, neckOf(under).y, inner, under), to = throat(outer, over)
  return Math.abs(apart) <= TURNED && ratio > 0.5 && ratio < 1.4 && Math.hypot(at.x - to.x, at.y - to.y) < APART * width
}

const STEPS = 40
const FAR = 3 // photo widths, so further than anything reaches
const LAP = 0.01 // how far the shirt goes on under the edges, in parts of the outer photo's width
/** What can be seen of a layer that is worn under a jacket: what is in the opening, and what is longer than the jacket.
 *  An outline in the layer's own photo, or null when all of it can be seen. */
export function seenPart(layer: Layer, layers: Layer[], items: Item[]): Point[] | null {
  const itemOf = (l: Layer) => items.find((i) => i.id === l.itemId), under = itemOf(layer)
  if (!under?.fit) return null
  const outer = layers.filter((l) => l.z > layer.z && itemOf(l) && isWorn(layer, under, l, itemOf(l)!)).sort((a, b) => a.z - b.z)[0]
  if (!outer) return null
  const over = itemOf(outer)!, fit = over.fit!, zip = normalizeZip(over.zip!), turned = (fit.tilt * Math.PI) / 180
  /** A place beside and below a point, along the garment. */
  const beside = (p: Point, across: number, down = 0): Point =>
    ({ x: p.x + across * Math.cos(turned) - down * Math.sin(turned), y: p.y + (across * Math.sin(turned) + down * Math.cos(turned)) * shape(over) })
  const hem = beside(fit.hem, 0, -2 * LAP), hemAt = (x: number) => hem.y + (x - hem.x) * Math.tan(turned) * shape(over)
  /** One side of the opening, from above the collar down to just above the hem. */
  const edge = (side: -1 | 1) => {
    const points = Array.from({ length: STEPS + 1 }, (_, i) => {
      const y = fit.neck.y + ((hem.y - fit.neck.y) * i) / STEPS, gap = frontGap(zip, outer.open, y, fit, shape(over))
      const corner = y > hem.y - CORNER * shape(over) - 0.02 ? CORNER * hemOpen(zip, outer.open) : 0
      return { x: zipX(zip, y) + side * (gap ? gap + LAP + corner : 0), y }
    }).filter((p) => p.y < hemAt(p.x))
    const last = points.at(-1)!
    return [...points, { x: last.x, y: hemAt(last.x) }]
  }
  // Above the collar only what comes up between its two sides shows, or a whole hood.
  const [left, right] = [edge(-1), edge(1)], isHooded = OVER.includes(under.type) && !!under.fit.neck.hood
  const above = (side: -1 | 1, p: Point) => (!isHooded ? [beside(p, 0, -FAR)] : side < 0 ? [beside(fit.neck, -FAR), beside(fit.neck, -FAR, -FAR)] : [beside(fit.neck, FAR, -FAR), beside(fit.neck, FAR)])
  // A skirt may be wider than the jacket's hem. Sleeves that are longer than the jacket stay hidden.
  const reach = under.type === 'dress' ? FAR : fit.hem.width / 2
  return [
    ...above(-1, left[0]), ...above(1, right[0]), ...right,
    beside(hem, reach), beside(hem, reach, FAR), beside(hem, -reach, FAR), beside(hem, -reach), ...left.reverse(),
  ].map(({ x, y }) => {
    const p = onCanvas(x, y, outer, over), { u, v } = inPhoto(p, layer, under)
    return { x: u, y: v }
  })
}

/** A soft shadow along a hem: the middle of its upper edge, and where across it, from 0 to 1, an open jacket has none. */
export type Shade = { x: number; y: number; width: number; rotation: number; gap: [number, number] | null }
/** The shadow that a top or jacket casts on the trousers under it. It is no wider than the trousers, so the tile stays clean. */
export function hemShadow(layer: Layer, layers: Layer[], items: Item[]): Shade | null {
  const itemOf = (l: Layer) => items.find((i) => i.id === l.itemId), item = itemOf(layer)
  if (!item?.fit || !UNDER.includes(item.type)) return null
  const rotation = layer.rotation + item.fit.tilt, { hem } = item.fit, at = onCanvas(hem.x, hem.y, layer, item)
  for (const l of layers) {
    const legs = itemOf(l), waist = legs?.fit?.neck
    if (legs?.type !== 'bottom' || !waist || l.z > layer.z || Math.abs(l.rotation + legs.fit!.tilt - rotation) > TURNED) continue
    const top = onCanvas(waist.x, waist.y, l, legs), end = onCanvas(legs.fit!.hem.x, legs.fit!.hem.y, l, legs)
    if (at.y < top.y || at.y > end.y) continue
    const half = [(hem.width * layer.width) / 2, (waist.width * l.width) / 2]
    const from = Math.max(at.x - half[0], top.x - half[1]), to = Math.min(at.x + half[0], top.x + half[1])
    if (to <= from) continue
    const loose = item.zip ? zipGap(item.zip, layer.open, hem.y - 0.03, item.fit) : 0
    const side = (way: -1 | 1) => clamp((onCanvas(zipX(item.zip!, hem.y) + way * (loose + 0.6 * CORNER), hem.y, layer, item).x - from) / (to - from), 0, 1)
    return { x: (from + to) / 2, y: at.y, width: to - from, rotation, gap: loose ? [side(-1), side(1)] : null }
  }
  return null
}

/** Whether a point is inside an outline. */
export function inside(outline: Point[], x: number, y: number): boolean {
  return outline.reduce((yes, a, i) => {
    const b = outline[(i + 1) % outline.length]
    return a.y > y !== b.y > y && x < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y) ? !yes : yes
  }, false)
}
