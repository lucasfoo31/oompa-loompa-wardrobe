import type { Color, ItemType, Label } from '../domain/types'
import type { Pixels } from '../processing/alpha'

/** What a word looks like to the recognizer: the name of a kind of clothes, or of a color on that kind. */
type Word = { type: ItemType; color?: Color; v: Float32Array }
export type PackedWord = { type: string; color?: string; v: string }

const direction = (v: Float32Array) => {
  const length = Math.hypot(...v)
  return length ? v.map((x) => x / length) : v
}
export const readWords = (packed: PackedWord[]): Word[] => packed.map(({ type, color, v }) =>
  ({ type: type as ItemType, color: color as Color | undefined, v: direction(Float32Array.from(atob(v), (c) => (c.charCodeAt(0) << 24) >> 24)) }))

/** What the pixels say. The recognizer is good at names, but it takes off-white for grey and stripes for one color. */
export type Look = {
  /** How light most of the cloth is to the eye, from 0 to 100, how colorful, and which color as an angle: 90 is yellow. */
  light: number; chroma: number; hue: number
  /** False when light and dark parts are far apart. */
  even: boolean
  /** Two clearly different colors, both on a good part of it. */
  twoTone: boolean
}
const CLOTHES: ItemType[] = ['top', 'jumper', 'bottom', 'dress', 'jacket', 'scarf']

/** The word that a picture is most like, for its kind and then for its color. It never asks anyone to check: wrong ones are changed on the item's page. */
export function chooseLabel(picture: Float32Array, look: Look, words: Word[]): Label {
  const own = direction(picture), like = (w: Word) => w.v.reduce((sum, x, i) => sum + x * own[i], 0)
  const best = (list: Word[]) => list.reduce((a, b) => (like(b) > like(a) ? b : a))
  const { type } = best(words.filter((w) => !w.color)), color = best(words.filter((w) => w.color && w.type === type)).color!
  return { type, color: look.twoTone && CLOTHES.includes(type) ? 'multicolor' : settle(color, look), sure: true }
}

/** Black, grey, white and beige only differ in light and a little warmth, and there the pixels know better. */
function settle(color: Color, { light, chroma, hue, even }: Look): Color {
  if (color === 'grey') {
    if (light < 20) return 'black'
    if (light > 62 && chroma > 8 && hue > 50 && hue < 110) return 'beige'
    if (light > 89) return 'white'
  }
  return color === 'white' && even && light < 81 ? 'grey' : color
}

type Lab = [light: number, a: number, b: number]
const linear = (v: number) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92)
const curve = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116)
/** A color as the eye sees it: equal steps look equally large. */
function toLab(red: number, green: number, blue: number): Lab {
  const [r, g, b] = [red, green, blue].map((v) => linear(v / 255))
  const x = curve((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = curve(0.2126 * r + 0.7152 * g + 0.0722 * b), z = curve((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089)
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)]
}
/** Folds and fades change the light and not the color, so light counts for half. */
const apart = (p: Lab, q: Lab) => Math.hypot((p[0] - q[0]) / 2, p[1] - q[1], p[2] - q[2])
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]
const mean = (list: Lab[]) => [0, 1, 2].map((c) => list.reduce((sum, p) => sum + p[c], 0) / list.length) as Lab

const LINES = 56 // the cloth is looked at in this many small squares along its long side
const FAR = 32, SHARE = 0.22, SPECK = 0.12

/** Finds the two colors that divide the cloth best, and says whether they are really two. Letters and logos are taken off first. */
function isTwoTone(cloth: Lab[], specks = 3): boolean {
  const center = mean(cloth), far = (from: Lab) => cloth.reduce((a, b) => (apart(b, from) > apart(a, from) ? b : a))
  let one = far(center), two = far(one), smaller = 0, most = cloth
  for (let turn = 0; turn < 8; turn++) {
    const [ones, twos] = [cloth.filter((p) => apart(p, one) <= apart(p, two)), cloth.filter((p) => apart(p, one) > apart(p, two))]
    if (!ones.length || !twos.length) return false
    one = mean(ones)
    two = mean(twos)
    smaller = Math.min(ones.length, twos.length) / cloth.length
    most = ones.length > twos.length ? ones : twos
  }
  if (smaller < SPECK && specks) return isTwoTone(most, specks - 1)
  return smaller > SHARE && apart(one, two) > FAR
}

export function lookAt({ data, width, height }: Pixels): Look {
  const size = Math.max(1, Math.max(width, height) / LINES), cloth: Lab[] = []
  for (let top = 0; top < height; top += size) for (let left = 0; left < width; left += size) {
    const sum = [0, 0, 0], step = Math.max(1, Math.floor(size / 5))
    let count = 0, all = 0
    for (let y = Math.floor(top); y < Math.min(height, top + size); y += step) for (let x = Math.floor(left); x < Math.min(width, left + size); x += step) {
      const i = (y * width + x) * 4
      all++
      if (data[i + 3] <= 250) continue
      for (let c = 0; c < 3; c++) sum[c] += data[i + c]
      count++
    }
    if (count > all / 2) cloth.push(toLab(sum[0] / count, sum[1] / count, sum[2] / count))
  }
  if (!cloth.length) return { light: 50, chroma: 0, hue: 0, even: true, twoTone: false }
  const [light, a, b] = [0, 1, 2].map((c) => middle(cloth.map((p) => p[c])))
  return {
    light, chroma: Math.hypot(a, b), hue: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
    even: cloth.reduce((sum, p) => sum + Math.abs(p[0] - light), 0) / cloth.length < 12, twoTone: isTwoTone(cloth),
  }
}
