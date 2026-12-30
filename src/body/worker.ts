import type { Pixels } from '../processing/alpha'
import { drop, keep, recall } from './cache'
import type { Order } from './order'
import type { Dressed } from './parts'
import { type Bare, type Photos, bare, dress } from './work'

/** `bareOnly` makes and saves the bare bodies and nothing else. */
export type Ask = { id: number; orders: Order[]; bareOnly?: boolean }
export type Answer = { id: number; figures: Dressed[] } | { id: number; failed: string }

const LONG_SIDE = 1000
async function read(photo: Blob): Promise<Pixels> {
  const bitmap = await createImageBitmap(photo), k = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height)), w = Math.max(1, Math.round(bitmap.width * k)), h = Math.max(1, Math.round(bitmap.height * k))
  const c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!
  c.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return c.getImageData(0, 0, w, h)
}
/** The cloth pictures are never see-through, so JPEG keeps them small without an extra library. */
async function pack({ data, width, height }: Pixels): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height)
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0)
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.93 })
}

let mannequin: { key: string; bare: Bare } | null = null
type Later = (() => Promise<void>)[]
/** Saved at once, before any dressing, so a phone that runs out of time has less to do on the next try. */
async function body(order: Order): Promise<Bare> {
  const mayKeep = order.key !== null // the demo closet shares the phone's storage with the real one
  if (mannequin?.key === order.bareKey) return mannequin.bare
  const old = mayKeep ? await recall('bodies', order.bareKey) : null, made = old ?? bare(order)
  mannequin = { key: order.bareKey, bare: made }
  if (!old && mayKeep) await keep('bodies', order.bareKey, made)
  return made
}

async function saved(key: string): Promise<Dressed | null> {
  const kept = await recall('figures', key)
  if (!kept) return null
  try {
    return { ...kept, garments: await Promise.all(kept.garments.map(async (g) => ({ ...g, sheets: (await Promise.all(g.sheets.map(read))) as [Pixels, Pixels] }))) }
  } catch { await drop('figures', key); return null }
}

async function figure(order: Order, after: Later): Promise<Dressed> {
  const { key } = order, kept = key ? await saved(key) : null
  if (kept) return kept
  const from = await body(order)
  let readable = true
  const failed = () => { readable = false; return null }
  const photos = await Promise.all(order.clothes.map(async (c): Promise<Photos | null> => {
    const front = await read(c.image).catch(failed), back = c.back ? await read(c.back).catch(failed) : null
    return front && { front, back: back ?? undefined } // without its back photo, a garment gets a made-up back
  }))
  const { figure: f, sure } = dress(order, from, photos)
  if (key && sure && readable) after.push(async () => keep('figures', key, { ...f, garments: await Promise.all(f.garments.map(async (g) => ({ ...g, sheets: await Promise.all(g.sheets.map(pack)) }))) }))
  return f
}

self.onmessage = async ({ data: { id, orders, bareOnly } }: MessageEvent<Ask>) => {
  try {
    const figures: Dressed[] = [], after: Later = []
    for (const o of orders) if (bareOnly) await body(o); else figures.push(await figure(o, after))
    self.postMessage({ id, figures } satisfies Answer)
    // Saving comes after answering, so nobody waits for it. Trouble there is no trouble for the picture.
    for (const job of after) await job().catch(() => {})
  } catch (e) {
    self.postMessage({ id, failed: e instanceof Error ? e.message : String(e) } satisfies Answer)
  }
}
