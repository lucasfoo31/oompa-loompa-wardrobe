import type { Backend } from '../data/backend'
import { memoryBackend } from '../data/memoryBackend'
import type { Color, Item, ItemType, ProfileId } from '../domain/types'
import { savePhoto } from '../processing/photo'
import { readPixels } from '../processing/browser'
import { maskFrom, moveZip } from '../processing/cut'

// Drawn, made-up clothes, so the app can be tried without an account or anyone's photos.
type Drawing = { owner: ProfileId; type: ItemType; color: Color; name?: string; fill: string; shape: string; lines?: string; back?: boolean; unsure?: boolean; zipped?: boolean }
const W = 600, H = 750
const TEE = 'M205 130 Q300 190 395 130 L540 215 L485 335 L430 300 L436 640 L164 640 L170 300 L115 335 L60 215Z'
const SWEATER = 'M210 120 Q300 165 390 120 L505 190 L575 590 L495 605 L440 330 L444 650 L156 650 L160 330 L105 605 L25 590 L95 190Z'
const TROUSERS = 'M180 70 L420 70 L470 690 L345 690 L302 260 L255 690 L130 690Z'
const SHORTS = 'M165 200 L435 200 L490 520 L325 530 L300 380 L275 530 L110 520Z'
const DRESS = 'M225 70 L255 70 Q300 170 345 70 L375 70 L400 300 Q420 480 510 690 L90 690 Q180 480 200 300Z'
const SHOES = 'M70 420 Q75 330 150 340 L230 400 Q290 420 285 480 L75 480Z M330 480 Q325 390 400 400 L480 460 Q540 480 535 540 L335 540Z'
const BAG = 'M130 330 L470 330 L510 650 L90 650Z M200 330 Q200 140 300 140 Q400 140 400 330 L370 330 Q370 175 300 175 Q230 175 230 330Z'
const SHADES = 'M60 330 L540 330 L530 360 Q520 470 420 470 Q330 470 320 370 L280 370 Q270 470 180 470 Q80 470 70 360Z'
const HAT = 'M170 420 Q180 220 300 220 Q420 220 430 420 Q560 430 560 480 Q300 540 40 480 Q40 430 170 420Z'
const ZIP = 'M300 140 L300 650 M170 610 L430 610 M100 540 L55 550 M500 540 L545 550'
const ZIP_ENDS = { top: { x: 300 / W, y: 140 / H }, bottom: { x: 300 / W, y: 650 / H } }

const CLOTHES: Drawing[] = [
  { owner: 'loompa', type: 'top', color: 'white', fill: '#eceae4', shape: TEE, lines: 'M205 130 Q300 215 395 130', back: true },
  { owner: 'loompa', type: 'jumper', color: 'green', name: 'Forest fleece', fill: '#50604d', shape: SWEATER, lines: ZIP, zipped: true },
  { owner: 'loompa', type: 'bottom', color: 'blue', name: 'Baggy jeans', fill: '#7f93ac', shape: TROUSERS, lines: 'M300 75 L300 255 M185 110 L415 110 M190 120 Q200 180 235 175 M410 120 Q400 180 365 175' },
  { owner: 'loompa', type: 'jacket', color: 'black', fill: '#2b2b2f', shape: SWEATER, lines: ZIP, zipped: true },
  { owner: 'loompa', type: 'shoes', color: 'white', fill: '#dedbd3', shape: SHOES, lines: 'M75 465 L285 465 M335 525 L535 525' },
  { owner: 'loompa', type: 'sunglasses', color: 'black', fill: '#1f1d1d', shape: SHADES },
  { owner: 'loompa', type: 'top', color: 'red', name: 'Football shirt', fill: '#a8322f', shape: TEE, lines: 'M165 625 L435 625 M205 130 Q300 215 395 130' },
  { owner: 'oompa', type: 'dress', color: 'red', fill: '#8f3140', shape: DRESS, lines: 'M200 300 Q300 320 400 300' },
  { owner: 'oompa', type: 'top', color: 'pink', fill: '#e6b3bd', shape: TEE, lines: 'M205 130 Q300 215 395 130' },
  { owner: 'oompa', type: 'bottom', color: 'beige', name: 'Linen shorts', fill: '#cdb999', shape: SHORTS, lines: 'M165 230 L435 230 M300 235 L300 375' },
  { owner: 'oompa', type: 'bag', color: 'brown', fill: '#7b5237', shape: BAG, lines: 'M130 420 L470 420' },
  { owner: 'oompa', type: 'hat', color: 'beige', fill: '#c9b083', shape: HAT, lines: 'M170 400 Q300 430 430 400' },
  { owner: 'oompa', type: 'jumper', color: 'purple', fill: '#8e7fa8', shape: SWEATER, lines: 'M210 120 Q300 200 390 120', unsure: true },
]

function draw(d: Drawing, floor: boolean, back = false): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext('2d')!
  if (floor) {
    c.fillStyle = '#b08d64'
    c.fillRect(0, 0, W, H)
  }
  const shape = new Path2D(d.shape)
  c.fillStyle = d.fill
  c.fill(shape)
  c.save()
  c.clip(shape)
  const light = c.createLinearGradient(0, 0, W, H)
  light.addColorStop(0, 'rgba(255,255,255,.16)')
  light.addColorStop(1, 'rgba(0,0,0,.16)')
  c.fillStyle = light
  c.fillRect(0, 0, W, H)
  c.strokeStyle = 'rgba(0,0,0,.28)'
  c.lineWidth = 4
  if (back) {
    c.fillStyle = 'rgba(0,0,0,.65)'
    c.font = '700 150px system-ui'
    c.textAlign = 'center'
    c.fillText('10', W / 2, 430)
  } else if (d.lines) c.stroke(new Path2D(d.lines))
  c.restore()
  return new Promise((done) => canvas.toBlob((blob) => done(blob!), 'image/png'))
}

export async function demoBackend(): Promise<Backend> {
  const backend = memoryBackend()
  for (const [i, d] of CLOTHES.entries()) {
    await backend.addUpload(d.owner, await draw(d, false), await draw(d, true))
    const item = (await backend.listItems()).at(-1)!
    const save = async (isBack: boolean) => {
      const mask = maskFrom(await readPixels(await draw(d, false, isBack)))
      return (await savePhoto(backend, item.id, await readPixels(await draw(d, true, isBack)), mask, { adjust: null, zip: null }))!
    }
    const photo = await save(false)
    await new Promise((next) => setTimeout(next, 2)) // file names are based on the time
    await backend.updateItem(item.id, {
      ...photo, zip: d.zipped ? moveZip(ZIP_ENDS, { x: 0, y: 0, w: W, h: H }, photo.crop) : null, type: d.type, color: d.color, name: d.name ?? null, backPhoto: d.back ? await save(true) : null,
      status: d.unsure ? 'check' : 'ready', checkReason: d.unsure ? 'unsure' : null,
      createdAt: new Date(Date.now() - i * 60_000).toISOString(),
    } satisfies Partial<Item>)
  }
  return { ...backend, label: async () => ({ type: 'top', color: 'white', sure: false }) }
}
