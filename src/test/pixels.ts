import type { Pixels } from '../processing/alpha'

export function solid(width: number, height: number, rgba: [number, number, number, number]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < data.length; i += 4) data.set(rgba, i)
  return { data, width, height }
}
export function block(width: number, height: number, box: { x: number; y: number; w: number; h: number }): Pixels {
  const img = solid(width, height, [0, 0, 0, 0])
  for (let y = box.y; y < box.y + box.h; y++)
    for (let x = box.x; x < box.x + box.w; x++) img.data.set([200, 100, 50, 255], (y * width + x) * 4)
  return img
}
export const at = (img: Pixels, x: number, y: number) => [...img.data.slice((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)]
