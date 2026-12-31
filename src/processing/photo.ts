import type { Backend } from '../data/backend'
import { CLOTHES } from '../domain/fit'
import { FIT_VERSION } from '../domain/outline'
import { findSleeves, measure } from '../domain/sleeves'
import type { Adjust, Item, Photo, Zip } from '../domain/types'
import { NO_ADJUST } from './adjust'
import { type Pixels, alphaBounds, hasTransparency, padCrop, spreadColor, trimEdge } from './alpha'
import { readPixels, resize, toLabelPicture, toWebp } from './browser'
import { cropPixels, cutPhoto, maskFrom, moveZip, placeMask, scaleMask } from './cut'
import { composite } from './mask'
import type { Recognize } from '../recognize/recognizer'
import type { QueueDeps } from './queue'
import { borderColor, isScreenshot, studioColor, takeShadow } from './shop'
import { cutScreen } from './screen'

const EDGE = 2 // pixels of floor color to trim, at the saved size
const LONG_SIDE = 1200 // of a picture as it is normally read
const MOST = 2600 // as large as a phone can still handle at once

/** Saves a finished cut-out. Every save gets new file names, so phones never show an old copy. */
export async function savePhoto(
  backend: Backend, itemId: string, original: Pixels, mask: Uint8ClampedArray,
  keep: { adjust: Adjust | null; zip: Zip | null; originalPath?: string; clean?: boolean },
): Promise<Photo | null> {
  const cut = cutPhoto(original, mask, keep.adjust ?? NO_ADJUST)
  if (!cut) return null
  const base = `items/${itemId}/${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`
  const photo: Photo = {
    imagePath: `${base}-image.webp`, thumbPath: `${base}-thumb.webp`,
    originalPath: keep.originalPath ?? `${base}-original.webp`,
    width: cut.image.width, height: cut.image.height, crop: cut.crop, zip: keep.zip, adjust: keep.adjust, fit: measure(cut.image),
    clean: keep.clean ?? false,
  }
  await backend.writeFile(photo.imagePath, await toWebp(spreadColor(cut.image), 88))
  await backend.writeFile(photo.thumbPath, await toWebp(spreadColor(resize(cut.image, 400)), 80))
  if (!keep.originalPath) await backend.writeFile(photo.originalPath, await toWebp(original, 70))
  return photo
}

/** Saves the photo editor's work over an item's current photo. */
export async function saveEdit(backend: Backend, item: Item, original: Pixels, mask: Uint8ClampedArray, adjust: Adjust): Promise<void> {
  const photo = await savePhoto(backend, item.id, original, mask, { adjust, zip: null, originalPath: item.originalPath!, clean: item.clean })
  if (!photo) throw new Error('empty')
  const wasBroken = item.checkReason === 'no_transparency' || item.checkReason === 'empty_cutout'
  // The other phone may have set the zip while this one was busy. It belongs to the same photo, so it is kept.
  const now = (await backend.listItems().catch(() => [])).find((i) => i.id === item.id && i.imagePath === item.imagePath)
  const zip = now ? now.zip : item.zip
  const saved = await backend.updateItem(item.id, {
    ...photo,
    zip: zip && moveZip(zip, item.crop!, photo.crop),
    ...(wasBroken && { checkReason: 'waiting_label' as const }), // now it can be labeled like any other item
  }, { imagePath: item.imagePath! })
  if (!saved) {
    await backend.removeFiles([photo.imagePath, photo.thumbPath]).catch(() => {})
    throw new Error('changed')
  }
  // The old versions are no longer used. If this fails, they only take up a little space.
  await backend.removeFiles([item.imagePath!, item.thumbPath!]).catch(() => {})
}

/**
 * A screenshot of a shop shows the item small, with bars and words around it. This reads the files again, larger, and
 * keeps only the part around the item. Null when the item is large enough already, or the files hold no more detail.
 */
async function closeUp(files: { cutout: Blob; original: Blob }, seen: Pixels): Promise<Pixels | null> {
  if (!isScreenshot(seen)) return null
  const around = (img: Pixels) => padCrop(alphaBounds(img)!, img.width, img.height, 0.15)
  const box = around(seen), long = Math.max(seen.width, seen.height), share = Math.max(box.w, box.h) / long
  if (share > 0.7) return null
  const original = await readPixels(files.original, Math.min(MOST, Math.round(LONG_SIDE / share)))
  if (Math.max(original.width, original.height) <= long) return null
  const cutout = await readPixels(files.cutout, Math.max(original.width, original.height))
  const cut = composite(original, scaleMask(maskFrom(cutout), cutout.width, cutout.height, original.width, original.height))
  return cropPixels(cut, around(cut))
}

/**
 * For the few pictures that were not recognized, or wrongly. Only the shadow is taken off, once. Taking the mark away
 * leaves the picture as it is.
 */
export async function treatAsShop(backend: Backend, item: Item, shop: boolean): Promise<void> {
  if (shop) {
    const original = await readPixels(await backend.readFile(item.originalPath!))
    const cut = composite(original, placeMask(await readPixels(await backend.readFile(item.imagePath!)), item.crop!, original.width, original.height))
    if (takeShadow(cut, borderColor(original, maskFrom(cut)))) return saveEdit(backend, { ...item, clean: true }, original, maskFrom(cut), item.adjust ?? NO_ADJUST)
  }
  if (!(await backend.updateItem(item.id, { clean: shop }, { imagePath: item.imagePath! }))) throw new Error('changed')
}

/** True when two pictures differ in size but not in shape, give or take 1%. */
const sameShape = (a: Pixels, b: Pixels) => Math.abs((a.width * b.height) / (a.height * b.width) - 1) <= 0.01

const uploads = (id: string) => ({ cutout: `incoming/${id}/cutout.png`, original: `incoming/${id}/original.jpg` })
const TRIED = 'unmeasured' // photos whose outline says nothing, kept on the phone so they are not read at every start
function tried(): string[] {
  try {
    const { v, paths } = JSON.parse(localStorage.getItem(TRIED)!)
    return v === FIT_VERSION ? paths : []
  } catch { return [] }
}
function keepTried(paths: string[]) {
  try { localStorage.setItem(TRIED, JSON.stringify({ v: FIT_VERSION, paths })) } catch { /* Then they are read again next time. */ }
}
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** With `recognize` the phone finds type and color by itself. Otherwise the backend may guess them, if that is switched on. */
export function queueDeps(backend: Backend, onChange: () => void, recognize?: Recognize): QueueDeps {
  const keepUpload = new Set<string>(), guess = backend.label
  const label = recognize ?? (guess && (async (cloth: Pixels) => guess(await toLabelPicture(cloth))))
  return {
    async listPending() {
      const items = await backend.listItems()
      return items.filter((i) => !i.deletedAt && (i.status === 'incoming' || (label && i.checkReason === 'waiting_label')))
    },
    claim: (id) => backend.claimItem(id),
    release: (id, claimId) => backend.releaseItem(id, claimId),
    async processUpload(item) {
      const paths = uploads(item.id)
      const files = { cutout: await backend.readFile(paths.cutout), original: await backend.readFile(paths.original) }
      const cutout = await readPixels(files.cutout), original = await readPixels(files.original)
      const green = cutScreen(original) // made shop-ready by an AI, which was asked for this background
      if (green) {
        const photo = await savePhoto(backend, item.id, composite(green, new Uint8ClampedArray(green.width * green.height).fill(255)), maskFrom(green), { adjust: null, zip: null, clean: true })
        if (photo) return { photo, problem: null }
      }
      const fits = sameShape(cutout, original)
      if (!fits) keepUpload.add(item.id)

      const save = (from: Pixels, mask: Uint8ClampedArray, clean = false) => savePhoto(backend, item.id, from, mask, { adjust: null, zip: null, clean })
      const wholePhoto = async () => (await save(original, new Uint8ClampedArray(original.width * original.height).fill(255)))!
      if (!hasTransparency(cutout)) return { photo: await wholePhoto(), problem: 'no_transparency' }

      // A cut-out with another shape cannot be laid over the original, so it has to be its own background.
      let from = fits ? original : cutout
      let trimmed = composite(from, scaleMask(maskFrom(cutout), cutout.width, cutout.height, from.width, from.height))
      const studio = fits ? studioColor(original, maskFrom(trimmed)) : null
      if (studio) {
        const close = await closeUp(files, trimmed).catch(() => null) // a phone without the memory for it uses what it has
        if (close) {
          trimmed = close
          from = composite(close, new Uint8ClampedArray(close.width * close.height).fill(255))
        }
        takeShadow(trimmed, studio)
        trimEdge(trimmed, EDGE) // twice for a shop's, because a light background shows beside dark clothes
      }
      trimEdge(trimmed, EDGE)
      const photo = await save(from, maskFrom(trimmed), !!studio)
      if (!photo) return { photo: await wholePhoto(), problem: 'empty_cutout' }
      // The original then waits beside it as a second photo, where the item page can switch to it.
      return { photo: fits ? photo : { ...photo, altPhoto: await wholePhoto(), altIsOwn: true }, problem: null }
    },
    label: label && (async (item) => label(await readPixels(await backend.readFile(item.imagePath!)))),
    async updateItem(id, patch, claimId) {
      const saved = await backend.updateItem(id, patch, { claimId })
      onChange()
      return saved
    },
    discard: (photo) => backend.removeFiles(
      [photo, photo.altPhoto].flatMap((p) => (p ? [p.imagePath, p.thumbPath, p.originalPath] : []))),
    async cleanUp(id) {
      if (!keepUpload.has(id)) await backend.removeFiles(Object.values(uploads(id)))
    },
    pause: () => wait(recognize ? 0 : 5000),
    async measureOld() {
      const items = await backend.listItems()
      const failed = tried().filter((path) => items.some((i) => i.thumbPath === path))
      let found = false
      for (const { id, type, status, checkReason, deletedAt, fit, imagePath, thumbPath } of items) {
        // Clothes were measured before anyone looked for sleeves. Only those are added, so nothing in an outfit moves.
        const onlySleeves = fit?.v === FIT_VERSION && type === 'top' && fit.sleeves === undefined
        if ((fit?.v === FIT_VERSION && !onlySleeves) || deletedAt || !imagePath || !thumbPath || !CLOTHES.includes(type) || failed.includes(thumbPath)) continue
        if (status === 'incoming' || (label && checkReason === 'waiting_label')) continue // the queue is still working on it
        try {
          const picture = await readPixels(await backend.readFile(thumbPath))
          const measured = onlySleeves ? { ...fit!, sleeves: findSleeves(picture, fit!) } : measure(picture)
          if (!measured) failed.push(thumbPath)
          if (measured || fit) found = (await backend.updateItem(id, { fit: measured }, { imagePath })) || found
        } catch (error) {
          console.warn(`Could not measure item ${id}`, error)
        }
        await wait(50) // so the phone stays quick
      }
      keepTried(failed)
      if (found) onChange()
    },
  }
}
