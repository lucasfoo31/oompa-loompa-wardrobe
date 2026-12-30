import type { Adjust, Crop, Zip } from '../domain/types'
import { applyAdjust } from './adjust'
import { type Pixels, alphaBounds, padCrop } from './alpha'
import { composite } from './mask'

const MARGIN = 0.02

export function maskFrom(cutout: Pixels): Uint8ClampedArray {
  const mask = new Uint8ClampedArray(cutout.width * cutout.height)
  for (let i = 0; i < mask.length; i++) mask[i] = cutout.data[i * 4 + 3]
  return mask
}

/** Stretches a mask to another size, blending between neighbors so its edge stays soft. */
export function scaleMask(mask: Uint8ClampedArray, width: number, height: number, toWidth: number, toHeight: number): Uint8ClampedArray {
  if (width === toWidth && height === toHeight) return mask
  const steps = (from: number, to: number) => Array.from({ length: to }, (_, i) => {
    const at = Math.min(from - 1, Math.max(0, ((i + 0.5) * from) / to - 0.5))
    return { low: Math.floor(at), high: Math.min(from - 1, Math.floor(at) + 1), part: at % 1 }
  })
  const columns = steps(width, toWidth)
  const out = new Uint8ClampedArray(toWidth * toHeight)
  steps(height, toHeight).forEach((row, y) => columns.forEach((column, x) => {
    const across = (line: number) => mask[line * width + column.low] * (1 - column.part) + mask[line * width + column.high] * column.part
    out[y * toWidth + x] = across(row.low) * (1 - row.part) + across(row.high) * row.part
  }))
  return out
}

/** Rebuilds the full-size mask from a saved cut-out, so the brush can work on the whole photo. */
export function placeMask(image: Pixels, crop: Crop, width: number, height: number): Uint8ClampedArray {
  const mask = new Uint8ClampedArray(width * height)
  for (let y = 0; y < Math.min(image.height, height - crop.y); y++)
    for (let x = 0; x < Math.min(image.width, width - crop.x); x++)
      mask[(y + crop.y) * width + x + crop.x] = image.data[(y * image.width + x) * 4 + 3]
  return mask
}

export function cropPixels(img: Pixels, { x, y, w, h }: Crop): Pixels {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let row = 0; row < h; row++) {
    const from = ((y + row) * img.width + x) * 4
    data.set(img.data.subarray(from, from + w * 4), row * w * 4)
  }
  return { data, width: w, height: h }
}

/** Always starts from the original photo, so edits can be changed or undone without losing quality. */
export function cutPhoto(original: Pixels, mask: Uint8ClampedArray, adjust: Adjust): { image: Pixels; crop: Crop } | null {
  const cut = composite(original, mask)
  const bounds = alphaBounds(cut)
  if (!bounds) return null
  const crop = padCrop(bounds, original.width, original.height, MARGIN)
  return { image: applyAdjust(cropPixels(cut, crop), adjust), crop }
}

/** Zip points are stored as fractions of the cut-out, so they move when its edges do. */
export function moveZip(zip: Zip, from: Crop, to: Crop): Zip {
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  const move = (p: Zip['top']) => ({
    x: clamp((from.x + p.x * from.w - to.x) / to.w),
    y: clamp((from.y + p.y * from.h - to.y) / to.h),
  })
  return { top: move(zip.top), bottom: move(zip.bottom) }
}
