import type { Pixels } from './alpha'

export type Stroke = { x: number; y: number; r: number; mode: 'erase' | 'restore' }

const SOLID = 0.8 // the outer fifth of the brush fades out

export function paint(mask: Uint8ClampedArray, width: number, height: number, stroke: Stroke): void {
  const { x, y, r, mode } = stroke
  for (let py = Math.max(0, Math.floor(y - r)); py <= Math.min(height - 1, Math.ceil(y + r)); py++) {
    for (let px = Math.max(0, Math.floor(x - r)); px <= Math.min(width - 1, Math.ceil(x + r)); px++) {
      const distance = Math.hypot(px - x, py - y)
      if (distance >= r) continue
      const cover = Math.min(1, (r - distance) / (r * (1 - SOLID)))
      const i = py * width + px
      mask[i] = mode === 'erase' ? Math.min(mask[i], 255 * (1 - cover)) : Math.max(mask[i], 255 * cover)
    }
  }
}

export function composite(original: Pixels, mask: Uint8ClampedArray): Pixels {
  const data = new Uint8ClampedArray(original.data)
  for (let i = 0; i < mask.length; i++) data[i * 4 + 3] = mask[i]
  return { data, width: original.width, height: original.height }
}
