import encodeWebp from '@jsquash/webp/encode'
import type { Pixels } from './alpha'

const LONG_SIDE = 1200

function draw(width: number, height: number, paint: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d', { willReadFrequently: true })!)
  return canvas
}
/** iPhones run out of canvas memory unless finished canvases are emptied. */
function release(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 0
}
function fit(width: number, height: number, longSide: number) {
  const scale = Math.min(1, longSide / Math.max(width, height))
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))] as const
}

/** Reads a photo the right way up, shrunk so its longest side is at most `longSide`. */
export async function readPixels(file: Blob, longSide = LONG_SIDE): Promise<Pixels> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const [w, h] = fit(bitmap.width, bitmap.height, longSide)
  const canvas = draw(w, h, (c) => {
    c.imageSmoothingQuality = 'high'
    c.drawImage(bitmap, 0, 0, w, h)
  })
  bitmap.close()
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, w, h)
  release(canvas)
  return pixels
}

/** A copy of a photo for another app: the right way up, not larger than needed, and without the place and time a phone hides in it. */
export async function withoutPlace(photo: File, longSide = 2000): Promise<File> {
  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' })
  const [w, h] = fit(bitmap.width, bitmap.height, longSide)
  const canvas = draw(w, h, (c) => {
    c.imageSmoothingQuality = 'high'
    c.drawImage(bitmap, 0, 0, w, h)
  })
  bitmap.close()
  const copy = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.92))
  release(canvas)
  if (!copy) throw new Error('This photo could not be read')
  return new File([copy], 'clothes.jpg', { type: 'image/jpeg' })
}

const imageData = (p: Pixels) => new ImageData(new Uint8ClampedArray(p.data), p.width, p.height)

export function resize(pixels: Pixels, longSide: number): Pixels {
  const [w, h] = fit(pixels.width, pixels.height, longSide)
  if (w === pixels.width && h === pixels.height) return pixels
  const full = draw(pixels.width, pixels.height, (c) => c.putImageData(imageData(pixels), 0, 0))
  const small = draw(w, h, (c) => {
    c.imageSmoothingQuality = 'high'
    c.drawImage(full, 0, 0, w, h)
  })
  const out = small.getContext('2d')!.getImageData(0, 0, w, h)
  release(full)
  release(small)
  return out
}

/** Uses its own encoder, because iPhone Safari cannot be relied on to make WebP files. `exact` keeps the hidden pixels as they
 *  are: otherwise the encoder makes up its own, and a rim of the old background comes back (see `spreadColor`). */
export async function toWebp(pixels: Pixels, quality: number): Promise<Blob> {
  return new Blob([await encodeWebp(imageData(pixels), { quality, exact: 1 })], { type: 'image/webp' })
}

/** The picture sent for labeling: only the cut-out, on a flat background. */
export async function toLabelPicture(cutout: Pixels): Promise<string> {
  const small = resize(cutout, 512)
  const layer = draw(small.width, small.height, (c) => c.putImageData(imageData(small), 0, 0))
  const flat = draw(small.width, small.height, (c) => {
    c.fillStyle = '#C8D0D8'
    c.fillRect(0, 0, small.width, small.height)
    c.drawImage(layer, 0, 0)
  })
  const url = flat.toDataURL('image/jpeg', 0.85)
  release(layer)
  release(flat)
  return url.slice(url.indexOf(',') + 1)
}
