import type { Pixels } from '../processing/alpha'

export type RGB = [number, number, number]
export type Area = { x: number; y: number; w: number; h: number; color: RGB }
export const STUDIO: RGB = [235, 236, 238]
export const SUN: RGB = [118, 111, 100] // the hard shadow a shop's lamp leaves on that background
export const WHITE: RGB = [246, 246, 246], BLACK: RGB = [38, 40, 43], GREY: RGB = [118, 118, 119]

/** A shop's picture with rectangles on a plain background, and its cut-out, which holds all of the rectangles. */
export function shopPicture(areas: Area[], background = STUDIO, noise = 0) {
  const width = 400, height = 500
  const original: Pixels = { data: new Uint8ClampedArray(width * height * 4), width, height }
  const cutout: Pixels = { data: new Uint8ClampedArray(width * height * 4), width, height }
  for (let i = 0; i < width * height; i++) {
    const x = i % width, y = (i - x) / width, wobble = noise * (((x * 7 + y * 13) % 11) / 5 - 1)
    const area = areas.filter((a) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h).at(-1)
    const pixel = [...(area?.color ?? background).map((v) => v + wobble), 255]
    original.data.set(pixel, i * 4)
    if (area) cutout.data.set(pixel, i * 4)
  }
  return { original, cutout }
}
/** A shirt of 200 by 300 with a strip of shadow, 4 pixels wide, along its right side and bottom. */
export const shaded = (color: RGB): Area[] => [
  { x: 104, y: 104, w: 200, h: 300, color: SUN },
  { x: 100, y: 100, w: 200, h: 300, color },
]
