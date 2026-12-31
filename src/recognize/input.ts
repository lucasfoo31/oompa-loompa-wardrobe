import { type Pixels, alphaBounds } from '../processing/alpha'

export const SIDE = 224 // what the recognizer looks at
const ROOM = 1.1 // the white around the clothes

/** A cut-out as the recognizer wants it: in the middle of a small white square, all reds first, then greens, then blues, from -1 to 1. */
export function toInput(cloth: Pixels): Float32Array<ArrayBuffer> {
  const { data, width, height } = cloth, box = alphaBounds(cloth) ?? { x: 0, y: 0, w: width, h: height }
  const step = (Math.max(box.w, box.h) * ROOM) / SIDE, left = box.x + box.w / 2 - (step * SIDE) / 2, top = box.y + box.h / 2 - (step * SIDE) / 2
  const out = new Float32Array(3 * SIDE * SIDE), looks = Math.max(1, Math.ceil(step)) // each small pixel is the mean of what lies under it
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const sum = [0, 0, 0]
    for (let v = 0; v < looks; v++) for (let u = 0; u < looks; u++) {
      const px = Math.floor(left + (x + (u + 0.5) / looks) * step), py = Math.floor(top + (y + (v + 0.5) / looks) * step)
      const i = px >= 0 && py >= 0 && px < width && py < height ? (py * width + px) * 4 : -1, a = i < 0 ? 0 : data[i + 3] / 255
      for (let c = 0; c < 3; c++) sum[c] += a ? data[i + c] * a + 255 * (1 - a) : 255
    }
    for (let c = 0; c < 3; c++) out[c * SIDE * SIDE + y * SIDE + x] = sum[c] / (looks * looks) / 127.5 - 1
  }
  return out
}
