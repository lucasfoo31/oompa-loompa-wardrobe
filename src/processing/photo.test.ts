import { beforeEach, expect, test, vi } from 'vitest'
import type { Backend } from '../data/backend'
import { memoryBackend } from '../data/memoryBackend'
import type { Item } from '../domain/types'
import { block, solid } from '../test/pixels'
import { SUN, WHITE, shaded, shopPicture } from '../test/shop'
import { NO_ADJUST } from './adjust'
import { type Pixels, alphaBounds } from './alpha'
import { maskFrom } from './cut'
import { queueDeps, saveEdit, treatAsShop } from './photo'
import { createQueue } from './queue'

// Only the parts that need a real canvas are replaced: a "file" here simply remembers its pixels.
const pictures = vi.hoisted(() => new WeakMap<Blob, unknown>())
vi.mock('./browser', () => {
  const file = (p: Pixels) => {
    const blob = new Blob(['picture'], { type: 'image/webp' })
    pictures.set(blob, p)
    return blob
  }
  return {
    readPixels: async (blob: Blob, longSide = 1200) => {
      const p = pictures.get(blob) as Pixels | undefined
      if (!p) throw new Error('not a picture')
      const step = Math.max(p.width, p.height) / longSide
      if (step <= 1) return { ...p, data: p.data.slice() }
      const width = Math.round(p.width / step), height = Math.round(p.height / step), data = new Uint8ClampedArray(width * height * 4)
      for (let i = 0; i < width * height; i++) {
        const x = Math.floor((i % width) * step), y = Math.floor(Math.floor(i / width) * step)
        data.set(p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4), i * 4)
      }
      return { data, width, height }
    },
    toWebp: async (p: Pixels) => file(p),
    resize: (p: Pixels) => p,
    toLabelPicture: async () => 'label picture',
  }
})
const file = (p: Pixels) => {
  const blob = new Blob(['picture'])
  pictures.set(blob, p)
  return blob
}

const COLOR: [number, number, number, number] = [90, 120, 160, 255]
const original = solid(300, 400, COLOR)
const cutout = (width = 300, height = 400) =>
  block(width, height, { x: width / 4, y: height / 4, w: width / 2, h: height / 2 })

let files: Map<string, Blob>
let backend: Backend
let deps: ReturnType<typeof queueDeps>
beforeEach(() => {
  files = new Map()
  backend = memoryBackend({ files })
  deps = queueDeps(backend, () => {})
})
const pixels = (path: string) => pictures.get(files.get(path)!) as Pixels
const current = async () => (await backend.listItems())[0]

/** Does what the queue does with a new upload. */
async function process(cut: Pixels, raw: Pixels) {
  await backend.addUpload('oompa', file(cut), file(raw))
  const item = await current()
  const { photo, problem } = await deps.processUpload(item)
  await backend.updateItem(item.id, { ...photo, status: 'check', checkReason: problem ?? 'waiting_label' })
  await deps.cleanUp(item.id)
  return { problem, item: await current(), raw: `incoming/${item.id}/original.jpg` }
}
/** What the restore brush has to work with. */
const restorable = (item: Item) => pixels(item.originalPath!)
/** Compared by hand, because printing the difference between two photos takes minutes. */
const hasOriginal = (item: Item) => {
  const { data, width, height } = restorable(item)
  return width === original.width && height === original.height && data.every((v, i) => v === original.data[i])
}

test('a normal upload becomes a cropped cut-out, with the whole original kept for the restore brush', async () => {
  const { item, problem, raw } = await process(cutout(), original)
  expect(problem).toBeNull()
  expect(item.crop!.w).toBeLessThan(170)
  expect(pixels(item.imagePath!)).toMatchObject({ width: item.width, height: item.height })
  expect(hasOriginal(item)).toBe(true)
  expect(item).toMatchObject({ altPhoto: null, photoIsShop: false })
  expect(files.has(raw)).toBe(false)
  expect(files.size).toBe(3)
})
test('a picture whose background was not removed is kept whole and marked', async () => {
  const { item, problem } = await process(solid(300, 400, COLOR), original)
  expect(problem).toBe('no_transparency')
  expect(item).toMatchObject({ width: 300, height: 400 })
  expect(hasOriginal(item)).toBe(true)
})
test('an empty cut-out shows the whole photo and is marked', async () => {
  const { item, problem } = await process(solid(300, 400, [0, 0, 0, 0]), original)
  expect(problem).toBe('empty_cutout')
  expect(item).toMatchObject({ width: 300, height: 400 })
  expect(hasOriginal(item)).toBe(true)
})
test.each([[299, 400], [150, 200], [600, 800]])('a %i by %i cut-out is fitted to its 300 by 400 original, which is kept', async (w, h) => {
  const { item, problem } = await process(cutout(w, h), original)
  expect(problem).toBeNull()
  expect(hasOriginal(item)).toBe(true)
  const { crop } = item
  expect(Math.abs(crop!.x + crop!.w / 2 - 150)).toBeLessThanOrEqual(2)
  expect(Math.abs(crop!.y + crop!.h / 2 - 200)).toBeLessThanOrEqual(2)
  expect(Math.abs(crop!.w - 153)).toBeLessThanOrEqual(6)
  expect([...pixels(item.imagePath!).data.slice(0, 3)]).toEqual(COLOR.slice(0, 3))
})
test('a cut-out with a different shape is used as it is, and the original can still be switched to and edited', async () => {
  const { item, problem, raw } = await process(cutout(200, 200), original)
  expect(problem).toBeNull()
  expect(restorable(item)).toMatchObject({ width: 200, height: 200 })
  expect(files.has(raw)).toBe(true)

  expect(item).toMatchObject({ photoIsShop: false, altIsOwn: true }) // both photos are the person's own

  await backend.switchPhoto(item.id)
  const mine = await current()
  expect(mine).toMatchObject({ width: 300, height: 400 })
  expect(hasOriginal(mine)).toBe(true)
  await backend.switchPhoto(item.id)
  expect((await current()).imagePath).toBe(item.imagePath)
})
test('a differently shaped picture with nothing cut out falls back to the real original and keeps the upload', async () => {
  for (const cut of [solid(200, 200, COLOR), solid(200, 200, [0, 0, 0, 0])]) {
    backend = memoryBackend({ files: (files = new Map()) })
    deps = queueDeps(backend, () => {})
    const { item, raw } = await process(cut, original)
    expect(hasOriginal(item)).toBe(true)
    expect(files.has(raw)).toBe(true)
  }
})
test('a photo that turned out not to be needed is removed completely, and the upload stays', async () => {
  for (const cut of [cutout(), cutout(200, 200)]) {
    backend = memoryBackend({ files: (files = new Map()) })
    deps = queueDeps(backend, () => {})
    await backend.addUpload('oompa', file(cut), file(original))
    const uploads = [...files.keys()]
    const { photo } = await deps.processUpload(await current())
    expect(files.size).toBeGreaterThan(uploads.length)
    await deps.discard(photo)
    expect([...files.keys()]).toEqual(uploads)
  }
})

const editing = async () => {
  const { item } = await process(cutout(), original)
  const zip = { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }
  await backend.updateItem(item.id, { zip })
  return current()
}
const inPhoto = (item: Item, p: { x: number; y: number }) => [item.crop!.x + p.x * item.crop!.w, item.crop!.y + p.y * item.crop!.h]

test('saving an edit keeps the zip on the same spot, keeps the original, and removes the old picture', async () => {
  const before = await editing()
  await saveEdit(backend, before, original, maskFrom(block(300, 400, { x: 20, y: 50, w: 260, h: 320 })), NO_ADJUST)
  const after = await current()
  expect(after.crop!.w).toBeGreaterThan(before.crop!.w)
  for (const end of ['top', 'bottom'] as const) {
    const [x, y] = inPhoto(after, after.zip![end]), [wasX, wasY] = inPhoto(before, before.zip![end])
    expect(x).toBeCloseTo(wasX)
    expect(y).toBeCloseTo(wasY)
  }
  expect(after.originalPath).toBe(before.originalPath)
  expect(hasOriginal(after)).toBe(true)
  expect(alphaBounds(pixels(after.imagePath!))!.w).toBe(260)
  expect(files.has(before.imagePath!)).toBe(false)
  expect(files.size).toBe(3)
})
test('a new photo is an ordinary one, and an edit leaves the mark of a perfect picture alone', async () => {
  const before = await editing()
  expect(before.clean).toBe(false)
  await backend.updateItem(before.id, { clean: true })
  await saveEdit(backend, await current(), original, maskFrom(cutout()), NO_ADJUST)
  expect((await current()).clean).toBe(true)
})
test('an edit is refused when the photo changed meanwhile, leaving everything as it was', async () => {
  const before = await editing()
  await backend.updateItem(before.id, { imagePath: 'from-the-other-phone' })
  const had = [...files.keys()]
  await expect(saveEdit(backend, before, original, maskFrom(cutout()), NO_ADJUST)).rejects.toThrow('changed')
  expect([...files.keys()]).toEqual(had)
  expect((await current()).imagePath).toBe('from-the-other-phone')
})
test('erasing everything is refused before anything is written', async () => {
  const before = await editing()
  const had = [...files.keys()]
  await expect(saveEdit(backend, before, original, new Uint8ClampedArray(300 * 400), NO_ADJUST)).rejects.toThrow('empty')
  expect([...files.keys()]).toEqual(had)
})

/** A shirt with shoulders, sleeves and a body, `aside` pixels to the right. */
function shirt(aside = 0): Pixels {
  const img = block(300, 400, { x: 90 + aside, y: 120, w: 120, h: 230 })
  for (const box of [{ x: 40 + aside, y: 120, w: 220, h: 60 }, { x: 120 + aside, y: 100, w: 60, h: 20 }])
    block(300, 400, box).data.forEach((v, i) => void (v && (img.data[i] = v)))
  return img
}
const neckInPhoto = (item: Item) => item.crop!.x + item.fit!.neck!.x * item.crop!.w
test('a new cut-out is measured, and measured again when it is edited', async () => {
  const { item } = await process(shirt(), original)
  expect(item.fit!.tilt).toBe(0)
  expect(Math.abs(neckInPhoto(item) - 150)).toBeLessThan(3)
  await saveEdit(backend, item, original, maskFrom(shirt(20)), NO_ADJUST)
  expect(Math.abs(neckInPhoto(await current()) - 170)).toBeLessThan(3)
})
test('a picture whose background was not removed is not measured', async () => {
  expect((await process(solid(300, 400, COLOR), original)).item.fit).toBeNull()
})
test('photos from before are measured once, and one that makes no sense is read only once', async () => {
  const { item } = await process(shirt(), original)
  await backend.updateItem(item.id, { fit: null, status: 'ready', type: 'top', color: 'red', checkReason: null })
  const read = vi.spyOn(backend, 'readFile'), changed = vi.fn()
  deps = queueDeps(backend, changed)
  await deps.measureOld()
  expect((await current()).fit).toEqual(item.fit)
  await deps.measureOld()
  expect(read).toHaveBeenCalledOnce()
  expect(changed).toHaveBeenCalledOnce()

  files.set(item.thumbPath!, file(solid(300, 400, COLOR)))
  await backend.updateItem(item.id, { fit: null })
  await deps.measureOld()
  await deps.measureOld()
  expect(read).toHaveBeenCalledTimes(2)
  expect((await current()).fit).toBeNull()
})
test('a measurement made by an older version is made again, and one that failed is not tried again after a restart', async () => {
  const { item } = await process(shirt(), original)
  const done = { status: 'ready' as const, type: 'top' as const, color: 'red' as const, checkReason: null }
  await backend.updateItem(item.id, { ...done, fit: { ...item.fit!, v: item.fit!.v - 1, chest: 9 } })
  await deps.measureOld()
  expect((await current()).fit).toEqual(item.fit)

  files.set(item.thumbPath!, file(solid(300, 400, COLOR)))
  await backend.updateItem(item.id, { fit: { ...item.fit!, v: 0 } })
  await deps.measureOld()
  expect((await current()).fit).toBeNull()
  const read = vi.spyOn(backend, 'readFile')
  await queueDeps(backend, () => {}).measureOld()
  expect(read).not.toHaveBeenCalled()
})
test('only clothes are measured', async () => {
  const { item } = await process(shirt(), original)
  await backend.updateItem(item.id, { status: 'ready', type: 'bag', color: 'red', checkReason: null, fit: null })
  const read = vi.spyOn(backend, 'readFile')
  await deps.measureOld()
  expect(read).not.toHaveBeenCalled()
})
test('measuring leaves an item alone that is still being worked on, and goes on after a photo that cannot be read', async () => {
  const { item } = await process(shirt(), original) // waits for its label
  await backend.updateItem(item.id, { fit: null })
  const claim = await backend.claimItem(item.id)
  await deps.measureOld()
  expect((await current()).fit).toBeNull()
  expect(await backend.updateItem(item.id, { name: 'still mine' }, { claimId: claim! })).toBe(true)

  await backend.updateItem(item.id, { status: 'ready', type: 'top', color: 'red', checkReason: null })
  const [good] = await backend.listItems()
  backend = memoryBackend({ files, items: [{ ...good, id: 'broken', thumbPath: 'gone' }, good] })
  await queueDeps(backend, () => {}).measureOld()
  expect((await backend.listItems()).map((i) => !!i.fit)).toEqual([false, true])
})

const FLOOR: [number, number, number] = [150, 110, 70]
/** How much of a saved picture has the color of the shadow. */
const shade = (item: Item) => {
  const { data } = pixels(item.imagePath!)
  let n = 0
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 127 && SUN.every((v, c) => data[i + c] === v)) n++
  return n
}
test('a shop picture is recognized, loses its shadow and is worn as it is', async () => {
  const { cutout, original } = shopPicture(shaded(WHITE)), { item, problem } = await process(cutout, original)
  expect(problem).toBeNull()
  expect(item).toMatchObject({ clean: true, photoIsShop: false, altPhoto: null })
  expect(shade(item)).toBe(0)
  expect(item.crop!.w).toBeGreaterThan(195)
})
test('the same shirt on a floor is an own photo, and nothing is taken off', async () => {
  const { cutout, original } = shopPicture(shaded(WHITE), FLOOR), { item } = await process(cutout, original)
  expect(item.clean).toBe(false)
  expect(shade(item)).toBeGreaterThan(0)
})
const PALE: [number, number, number] = [240, 215, 180]
test('a picture that was not recognized can be treated as a shop picture, and back', async () => {
  const { cutout, original } = shopPicture(shaded(WHITE), PALE), { item } = await process(cutout, original)
  expect(item.clean).toBe(false)
  await backend.updateItem(item.id, { status: 'ready', type: 'top', color: 'white', checkReason: null, zip: { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } } })
  await treatAsShop(backend, await current(), true)
  const shop = await current()
  expect(shop).toMatchObject({ clean: true, status: 'ready', type: 'top', originalPath: item.originalPath })
  expect(shop.zip).not.toBeNull()
  expect(files.size).toBe(3)

  await treatAsShop(backend, shop, false)
  expect(await current()).toEqual({ ...shop, clean: false })
})
/** A shop picture whose background is no studio, with a shadow that is still there. */
const missed = async () => {
  const { cutout, original } = shopPicture([{ x: 108, y: 108, w: 200, h: 300, color: SUN }, { x: 100, y: 100, w: 200, h: 300, color: WHITE }], PALE)
  return (await process(cutout, original)).item
}
test('treating a picture as a shop picture takes its shadow off, and keeps the zip in its place', async () => {
  const item = await missed()
  await backend.updateItem(item.id, { zip: { top: { x: 0.5, y: 0.1 }, bottom: { x: 0.5, y: 0.9 } } })
  expect(shade(item)).toBeGreaterThan(1000)
  const before = await current()
  await treatAsShop(backend, before, true)
  const after = await current()
  expect(after.crop!.w).toBeLessThan(before.crop!.w)
  expect(shade(after)).toBeLessThan(50)
  expect(inPhoto(after, after.zip!.top)[0]).toBeCloseTo(inPhoto(before, before.zip!.top)[0])
  expect(files.size).toBe(3)
})
test('going back and forth between shop picture and own photo never shaves the item', async () => {
  const item = await missed()
  await treatAsShop(backend, item, true)
  const once = await current()
  for (let i = 0; i < 3; i++) {
    await treatAsShop(backend, await current(), false)
    await treatAsShop(backend, await current(), true)
  }
  expect(await current()).toEqual(once)
})
test('a zip that the other phone added meanwhile is kept', async () => {
  const item = await missed(), zip = { top: { x: 0.4, y: 0.1 }, bottom: { x: 0.4, y: 0.9 } }
  await backend.updateItem(item.id, { zip })
  await treatAsShop(backend, item, true) // this phone does not know of the zip yet
  expect((await current()).zip).not.toBeNull()
  await backend.updateItem(item.id, { zip })
  await saveEdit(backend, { ...(await current()), zip: null }, shopPicture(shaded(WHITE), PALE).original, maskFrom(shopPicture(shaded(WHITE), PALE).cutout), NO_ADJUST)
  expect((await current()).zip).not.toBeNull()
})
test('treating a picture as a shop picture is refused when the photo changed meanwhile', async () => {
  const item = await missed()
  await backend.updateItem(item.id, { imagePath: 'from-the-other-phone' })
  const had = [...files.keys()]
  for (const on of [true, false]) await expect(treatAsShop(backend, item, on)).rejects.toThrow('changed')
  expect((await current()).clean).toBe(false)
  expect([...files.keys()]).toEqual(had)
})
/** A phone's screenshot: a shop's picture between black bars. */
function screenshot(width: number, height: number, item: { x: number; y: number; w: number; h: number }, background: [number, number, number, number]) {
  const raw = solid(width, height, background), cut = solid(width, height, [0, 0, 0, 0])
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, inside = x >= item.x && x < item.x + item.w && y >= item.y && y < item.y + item.h
    if (inside) raw.data.set([160, 40, 45, 255], i), cut.data.set([160, 40, 45, 255], i)
    else if (y < height * 0.2 || y > height * 0.9) raw.data.set([0, 0, 0, 255], i)
  }
  return { raw, cut }
}
test('an item that is small in a screenshot of a shop is read again in full detail, without the rest of the screen', async () => {
  const { raw, cut } = screenshot(800, 2000, { x: 100, y: 900, w: 600, h: 500 }, [255, 255, 255, 255]), { item, problem } = await process(cut, raw)
  expect(problem).toBeNull()
  expect(item.clean).toBe(true)
  expect(alphaBounds(pixels(item.imagePath!))!.w).toBeGreaterThan(580)
  const kept = restorable(item)
  expect(kept.height).toBeLessThan(900)
  expect([...kept.data.slice(0, 4)]).toEqual([255, 255, 255, 255]) // no black bar, so the restore brush shows only the picture
  expect(files.size).toBe(3)
})
test('when a phone has no memory for the larger read, the normal picture is used', async () => {
  const { raw, cut } = screenshot(800, 2000, { x: 100, y: 900, w: 600, h: 500 }, [255, 255, 255, 255])
  await backend.addUpload('oompa', file(cut), file(raw))
  const browser = await import('./browser'), read = browser.readPixels
  const spy = vi.spyOn(browser, 'readPixels').mockImplementation(async (blob, long) => { if (long && long > 1200) throw new Error('out of memory'); return read(blob, long) })
  const { photo, problem } = await deps.processUpload(await current())
  spy.mockRestore()
  expect(problem).toBeNull()
  expect(photo).toMatchObject({ clean: true })
})
test('a small item in a shop picture that is no screenshot keeps the whole picture', async () => {
  const raw = solid(1600, 2000, [245, 245, 245, 255]), cut = block(1600, 2000, { x: 600, y: 800, w: 400, h: 400 }), { item } = await process(cut, raw)
  expect(item.clean).toBe(true)
  expect(restorable(item)).toMatchObject({ width: 960, height: 1200 })
})
test('a small item in an own photo keeps the whole photo', async () => {
  const { raw, cut } = screenshot(800, 2000, { x: 100, y: 900, w: 600, h: 500 }, [150, 110, 70, 255]), { item } = await process(cut, raw)
  expect(item.clean).toBe(false)
  expect(restorable(item)).toMatchObject({ width: 480, height: 1200 })
})
test('a small shop picture that has no more detail is left as it is', async () => {
  const { raw, cut } = screenshot(400, 1000, { x: 50, y: 450, w: 300, h: 250 }, [255, 255, 255, 255]), { item } = await process(cut, raw)
  expect(item.clean).toBe(true)
  expect(restorable(item)).toMatchObject({ width: 400, height: 1000 })
})
test('a shop picture loses a little more of its edge than an own photo, because its light background shows', async () => {
  const width = async (background: [number, number, number]) => {
    backend = memoryBackend({ files: (files = new Map()) })
    deps = queueDeps(backend, () => {})
    const { cutout, original } = shopPicture([{ x: 100, y: 100, w: 200, h: 300, color: [38, 40, 43] }], background)
    return alphaBounds(pixels((await process(cutout, original)).item.imagePath!), 128)!.w
  }
  expect(await width([235, 236, 238])).toBeLessThan(await width(FLOOR))
})
test('the shadow is judged against the background that is really there', async () => {
  const blue: [number, number, number] = [120, 160, 220], shadow: [number, number, number] = [60, 80, 110]
  const { cutout, original } = shopPicture([{ x: 108, y: 108, w: 200, h: 300, color: shadow }, { x: 100, y: 100, w: 200, h: 300, color: WHITE }], blue), { item } = await process(cutout, original)
  expect(item.clean).toBe(false)
  await treatAsShop(backend, item, true)
  expect((await current()).crop!.w).toBeLessThan(item.crop!.w)
})

test('without automatic labels, items that wait for a type and color are left alone', async () => {
  const byHand = queueDeps({ ...backend, label: undefined }, () => {})
  await backend.addUpload('oompa', file(cutout()), file(original))
  const [item] = await byHand.listPending()
  await backend.updateItem(item.id, { status: 'check', checkReason: 'waiting_label' })
  expect(byHand.label).toBeUndefined()
  expect(await byHand.listPending()).toEqual([])
  expect(await deps.listPending()).toHaveLength(1)
})

test('a finished picture has nothing of the green left, not even hidden beside the cloth', async () => {
  const green = solid(300, 400, [63, 163, 77, 255])
  for (let y = 100; y < 300; y++) for (let x = 75; x < 225; x++) if (y > 160 || x > 110) green.data.set([26, 33, 52, 255], (y * 300 + x) * 4)
  const { item } = await process({ ...green, data: green.data.slice() }, green)
  for (const path of [item.imagePath!, item.thumbPath!]) {
    const { data, width, height } = pixels(path)
    let near = 0
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      const i = (y * width + x) * 4, isBeside = [-4, 4, -width * 4, width * 4].some((d) => data[i + d + 3] > 0)
      if (!data[i + 3] && isBeside && data[i + 1] > 1.3 * Math.max(data[i], data[i + 2])) near++
    }
    expect(near).toBe(0)
  }
})
test('the phone recognizes new clothes by itself, from the finished cut-out and without a pause', async () => {
  const seen: Pixels[] = [], recognize = async (cloth: Pixels) => { seen.push(cloth); return { type: 'jumper' as const, color: 'blue' as const, sure: true } }
  const itself = queueDeps({ ...backend, label: undefined }, () => {}, recognize)
  for (let i = 0; i < 2; i++) await backend.addUpload('oompa', file(cutout()), file(original))
  const started = Date.now()
  await createQueue(itself)()
  expect(Date.now() - started).toBeLessThan(3000)
  for (const item of await backend.listItems()) expect(item).toMatchObject({ status: 'ready', type: 'jumper', color: 'blue', checkReason: null })
  expect(seen).toHaveLength(2)
  expect(seen[0].width).toBeLessThan(original.width) // cut out
})
test('clothes that were already waiting for a type and color are recognized too, but a type someone chose is kept', async () => {
  const itself = queueDeps({ ...backend, label: undefined }, () => {}, async () => ({ type: 'top', color: 'red', sure: true }))
  const { item } = await process(cutout(), original)
  await createQueue(itself)()
  expect(await current()).toMatchObject({ status: 'ready', type: 'top', color: 'red' })
  await backend.updateItem(item.id, { type: 'dress', color: 'pink' })
  await createQueue(itself)()
  expect(await current()).toMatchObject({ type: 'dress', color: 'pink' })
})

test('a picture on a flat green background is cut out by the app itself, whatever came along as the cut-out', async () => {
  const green = solid(300, 400, [63, 163, 77, 255])
  for (let y = 100; y < 300; y++) for (let x = 75; x < 225; x++) green.data.set([26, 33, 52, 255], (y * 300 + x) * 4)
  for (const cut of [green, cutout()]) {
    const { item, problem } = await process({ ...cut, data: cut.data.slice() }, { ...green, data: green.data.slice() })
    expect(problem).toBeNull()
    expect(item).toMatchObject({ clean: true, altPhoto: null })
    expect(item.crop!.w).toBeGreaterThan(148)
    expect(item.crop!.w).toBeLessThan(175)
    await backend.removeFiles([]) // the next one is looked at alone
    files.clear()
    backend = memoryBackend({ files })
    deps = queueDeps(backend, () => {})
  }
})

test('the sleeves of tops that were measured before are looked for once, and the rest of the measurements stays as it was', async () => {
  const { item } = await process(shirt(), original), { sleeves, ...before } = item.fit!
  expect(sleeves).not.toBeUndefined()
  const old = { ...before, chest: 0.123 } // not what it would be measured as now
  await backend.updateItem(item.id, { type: 'top', color: 'red', status: 'ready', checkReason: null, fit: old })
  await deps.measureOld()
  expect((await current()).fit).toMatchObject({ ...old, chest: 0.123 })
  expect((await current()).fit!.sleeves).not.toBeUndefined()
  const read = vi.spyOn(backend, 'readFile')
  await queueDeps(backend, () => {}).measureOld()
  expect(read).not.toHaveBeenCalled()
})
