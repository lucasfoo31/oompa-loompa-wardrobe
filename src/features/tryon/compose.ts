import type { Backend } from '../../data/backend'
import { loadPhoto } from '../../data/hooks'
import { heightOf, CANVAS } from '../../domain/placement'
import { neckHole, piecesOf } from '../../domain/base'
import type { Item, Layer } from '../../domain/types'
import { drawOrder } from '../../domain/zip'
import { drawBack, drawFront, makeInside } from '../zip/drawZip'

/** What the other app is asked to do. The picture has both parts in one, because not every app takes two. */
export const PROMPT = 'This picture has two parts. On the left is a photo of me. On the right are clothes, laid out flat. ' +
  'Make one new photo of me wearing those clothes and accessories. Keep my face, hair, body and pose the same. ' +
  'Keep the real colors, logos and details of the clothes. Show only the new photo.'

function canvas(width: number, height: number): HTMLCanvasElement {
  const made = document.createElement('canvas')
  made.width = width
  made.height = height
  return made
}
/** iPhones run out of canvas memory unless finished canvases are emptied. */
const empty = (...done: HTMLCanvasElement[]) => done.forEach((one) => void (one.width = one.height = 0))

async function picture(backend: Backend, path: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(await loadPhoto(backend, path))
  try {
    return await new Promise((done, failed) => {
      const image = new Image()
      image.onload = () => done(image)
      image.onerror = () => failed(new Error('Not a picture'))
      image.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** One piece as it lies in the outfit, with its zip as far open as there. */
function drawPiece(image: HTMLImageElement, item: Item, layer: Layer, part: 'front' | 'back', width: number, height: number): HTMLCanvasElement {
  const plain = canvas(width, height)
  plain.getContext('2d')!.drawImage(image, 0, 0, width, height)
  if (!item.zip) return plain
  const piece = canvas(width, height), c = piece.getContext('2d')!
  if (part === 'front') drawFront(c, plain, item.zip, layer.open, item.fit)
  else {
    const inside = canvas(width, height)
    makeInside(plain, inside, item.zip, item.fit)
    drawBack(c, inside, item.zip, layer.open, false, item.fit)
    empty(inside)
  }
  empty(plain)
  return piece
}

/** The person on the left and the outfit on the right, on white, ready to send. Nothing leaves the phone here. */
export async function tryOnPicture(backend: Backend, personPath: string, layers: Layer[], items: Item[]): Promise<File> {
  const drawn = drawOrder(layers, items).filter(({ item }) => item.imagePath)
  const paths = [...new Set(drawn.map(({ item }) => item.imagePath!))]
  const [person, ...photos] = await Promise.all([personPath, ...paths].map((path) => picture(backend, path)))
  const left = Math.round((person.naturalWidth / person.naturalHeight) * CANVAS.h)
  const all = canvas(left + CANVAS.w, CANVAS.h), c = all.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, all.width, all.height)
  c.imageSmoothingQuality = 'high'
  c.drawImage(person, 0, 0, left, CANVAS.h)
  c.beginPath()
  c.rect(left, 0, CANVAS.w, CANVAS.h) // a piece that sticks out never covers the person
  c.clip()
  for (const { layer, item, part } of drawn) {
    const width = Math.round(layer.width), height = Math.max(1, Math.round(heightOf(layer.width, item)))
    const piece = drawPiece(photos[paths.indexOf(item.imagePath!)], item, layer, part, width, height), hole = neckHole(layer, layers, items)
    if (hole) {
      const p = piece.getContext('2d')!
      p.globalCompositeOperation = 'destination-out'
      p.beginPath()
      p.ellipse(hole.x * width, hole.y * height, hole.across * width, hole.down * height, 0, 0, 2 * Math.PI)
      p.fill()
    }
    for (const { layer: at, seen } of piecesOf(layer, layers, items)) {
      const w = at.width, h = heightOf(at.width, item)
      c.save()
      c.translate(left + at.x, at.y)
      c.rotate((at.rotation * Math.PI) / 180)
      c.translate(-w / 2, -h / 2)
      if (seen) {
        c.beginPath()
        seen.forEach(({ x, y }, i) => (i ? c.lineTo(x * w, y * h) : c.moveTo(x * w, y * h)))
        c.clip()
      }
      c.drawImage(piece, 0, 0, w, h)
      c.restore()
    }
    empty(piece)
  }
  // JPEG, because every app can open it.
  const file = await new Promise<Blob | null>((done) => all.toBlob(done, 'image/jpeg', 0.9))
  empty(all)
  if (!file) throw new Error('The picture could not be made')
  return new File([file], 'try-on.jpg', { type: 'image/jpeg' })
}
