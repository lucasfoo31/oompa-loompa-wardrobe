import type { Adjust } from '../domain/types'
import type { Pixels } from './alpha'

export const NO_ADJUST: Adjust = { warmth: 0, brightness: 0, strength: 0 }

export function applyAdjust(img: Pixels, { warmth, brightness, strength }: Adjust): Pixels {
  const data = new Uint8ClampedArray(img.data)
  if (warmth || brightness || strength) {
    const gamma = 2 ** -brightness
    const curve = Float32Array.from({ length: 256 }, (_, v) => 255 * (v / 255) ** gamma)
    for (let i = 0; i < data.length; i += 4) {
      const r = curve[data[i]] * (1 + 0.25 * warmth)
      const g = curve[data[i + 1]]
      const b = curve[data[i + 2]] * (1 - 0.25 * warmth)
      const grey = 0.299 * r + 0.587 * g + 0.114 * b
      data[i] = grey + (r - grey) * (1 + strength)
      data[i + 1] = grey + (g - grey) * (1 + strength)
      data[i + 2] = grey + (b - grey) * (1 + strength)
    }
  }
  return { data, width: img.width, height: img.height }
}
