import type { Fit, Item, ItemType, Layer, Zip } from './types'

const SHORTEST = 0.05
/** The first part of the slider lowers the zip. The rest opens the hem. */
const LOWERING = 0.9
/** A zip that ends lower than this runs through the hem. Sleeves can hang below the hem, so it is not close to 1. */
const FULL_ZIP = 0.75

const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n))
const inside = (p: { x: number; y: number }) => ({ x: clamp(p.x), y: clamp(p.y) })

/** What may open at the front: at a zip, or at buttons, like a shirt. */
export const canZip = (item: Item) => item.type === 'jacket' || item.type === 'jumper' || item.type === 'top'
/** What it opens with, for the words on the screen. */
export const frontOf = (item: Item) => (item.type === 'top' ? 'buttons' : 'zip')
export const isFullZip = (z: Zip) => normalizeZip(z).bottom.y > FULL_ZIP
/** What can be worn open over something else. A polo has buttons too, but only a few, so it goes on like any other top. */
export const goesOver = (item: Item) => canZip(item) && !!item.zip && (item.type !== 'top' || isFullZip(item.zip))

/** Puts the top above the bottom, with both inside the photo. */
export function normalizeZip(z: Zip): Zip {
  const [top, bottom] = [inside(z.top), inside(z.bottom)].sort((a, b) => a.y - b.y)
  if (bottom.y - top.y >= SHORTEST) return { top, bottom }
  const y = Math.min(top.y, 1 - SHORTEST)
  return { top: { ...top, y }, bottom: { ...bottom, y: y + SHORTEST } }
}

/** How far across the photo the zip line is at height y. It carries on straight above and below the zip. */
export function zipX(z: Zip, y: number): number {
  const { top, bottom } = normalizeZip(z)
  return clamp(top.x + ((bottom.x - top.x) * (y - top.y)) / (bottom.y - top.y))
}

/** Where the zip's slider is, for putting a handle on it. */
export function sliderAt(z: Zip, open: number): { x: number; y: number } {
  const { top, bottom } = normalizeZip(z)
  const y = top.y + (bottom.y - top.y) * clamp(open / LOWERING)
  return { x: zipX(z, y), y }
}

/** Where a finger holding the slider would be. Unlike the slider, it goes on past the end of the zip to open the hem. */
export function fingerAt(z: Zip, open: number): number {
  const { top, bottom } = normalizeZip(z)
  return top.y + ((bottom.y - top.y) * open) / LOWERING
}

/** The opposite of `fingerAt`: how open the zip is with a finger at height y. */
export function openFromDrag(z: Zip, y: number): number {
  const { top, bottom } = normalizeZip(z)
  return clamp(((y - top.y) / (bottom.y - top.y)) * LOWERING)
}

const WIDEST = 0.185 // of the body: both sides together show a good third of it
const USUAL_BODY = 0.6 // of the photo, with sleeves on both sides
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

export const CORNER = 0.05 // of the photo's width: how round the lower corners of an open front are
/** How far the hem of a full-length zip has come open, from 0 to 1. */
export const hemOpen = (z: Zip, open: number) => (isFullZip(z) ? clamp((open - LOWERING) / (1 - LOWERING)) : 0)

/** Half the width of the opening at height y, as a part of the photo's width. */
export function zipGap(z: Zip, open: number, y: number, fit: Fit | null = null): number {
  const { top, bottom } = normalizeZip(z)
  const slider = sliderAt(z, open).y
  const hem = hemOpen(z, open)
  const height = Math.max(y, top.y) // a collar above the zip opens along with it
  if (open <= 0 || (height >= slider && !hem)) return 0
  const length = bottom.y - top.y
  // On a V-neck the front starts to fall apart at the shoulders, above the zip.
  const from = fit && !fit.neck.hood ? Math.min(top.y, fit.neck.y) : top.y, down = clamp((y - from) / (bottom.y - from))
  // Cloth hangs in a curve: held together at the collar, round over the chest, and swinging out a little to the hem.
  const curve = 0.56 + 0.3 * smooth(down / 0.35) + 0.21 * smooth((down - 0.5) / 0.5)
  const above = clamp((slider - height) / length / 0.6) ** 0.75
  // A hood is one piece, so the opening closes above the neck, in a round arch.
  const hood = fit?.neck.hood ? Math.sqrt(1 - clamp((fit.neck.y - 0.02 - y) / 0.11) ** 2) : 1
  const gap = WIDEST * (fit?.chest ?? USUAL_BODY) * curve * (above + hem * (1 - above)) * hood
  const middle = zipX(z, y)
  return Math.min(gap, 0.25, 0.8 * middle, 0.8 * (1 - middle))
}

export const DEEP = 0.08 // of the photo's width
/** A neckline that goes down far enough to show what is worn underneath, also while the zip is closed. */
export const isDeep = (fit: Fit | null): fit is Fit => !!fit && !fit.neck.hood && fit.neck.depth > DEEP
/** Half the width between the two sides of the front at height y: the opening of the zip, and above it the V of a deep
 *  neckline. `shape` is the photo's width divided by its height. */
export function frontGap(z: Zip, open: number, y: number, fit: Fit | null, shape: number): number {
  const gap = zipGap(z, open, y, fit)
  if (!isDeep(fit)) return gap
  const { y: top, width, depth } = fit.neck
  return gap + (width / 2) * clamp(1 - (y - top) / (depth * shape)) * (1 - gap / zipX(z, y))
}

const CLOTHES: (ItemType | null)[] = ['top', 'dress', 'jumper', 'jacket', 'bottom']

/** Where the inside of an open jacket belongs: behind all the clothes it is worn over. */
export function backLayerZ(layer: Layer, layers: Layer[], items: Item[]): number {
  const isClothing = (id: string) => CLOTHES.includes(items.find((i) => i.id === id)?.type ?? null)
  const lowest = Math.min(layer.z, ...layers.filter((l) => isClothing(l.itemId)).map((l) => l.z))
  // Between two whole numbers, and further back for a jacket that is further out.
  return lowest - (layers.filter((l) => l.z < layer.z).length + 1) / (layers.length + 1)
}

export type Drawn = { layer: Layer; item: Item; part: 'front' | 'back' }

/** Everything to draw for an outfit, from the back to the front. Items that are gone for good are left out. */
export function drawOrder(layers: Layer[], items: Item[]): Drawn[] {
  const drawn: (Drawn & { z: number })[] = []
  for (const layer of layers) {
    const item = items.find((i) => i.id === layer.itemId)
    if (!item) continue
    drawn.push({ layer, item, part: 'front', z: layer.z })
    if (item.zip) drawn.push({ layer, item, part: 'back', z: backLayerZ(layer, layers, items) })
  }
  return drawn.sort((a, b) => a.z - b.z).map(({ layer, item, part }) => ({ layer, item, part }))
}
