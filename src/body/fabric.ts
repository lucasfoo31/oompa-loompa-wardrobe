import type { Pixels } from '../processing/alpha'
import type { Clothing } from './dress'
import { clamp, mix, smooth } from './field'
import type { Landmarks } from './landmarks'
import type { P2 } from './outline'
import { type Picture, blur, spill, toPixels } from './picture'

/** The pictures printed on the front and back panels. `x` and `y` are where each starts in its photo. */
export type Sheet = Pixels & { x: number; y: number }
export type Sheets = { front: Sheet; back: Sheet }
type RGB = [number, number, number]
const brightness = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b
const PAD = 6

/** Turns the photo into even, clean cloth. `scale` is metres per photo pixel. */
export function prepare(item: Clothing, mask: Uint8Array, marks: Landmarks, scale: number): Sheets {
  const { picture, x, y } = crop(item.front, mask)
  const plain = even(picture, item, armpits(marks, x, y))
  if (marks.sleeve === 'long' && !item.shopPhoto && plain > 0.4) clearSleeves(picture, marks, scale, x, y)
  const back = backOf(picture, item, marks, scale, x, y)
  spill(picture)
  spill(back)
  return { front: { ...toPixels(picture), x, y }, back: { ...toPixels(back), x, y } }
}

const armpits = (marks: Landmarks, x: number, y: number) => marks.sides.flatMap((s) => (s.armpit ? [marks.toPhoto(s.armpit)] : [])).map(([px, py]): P2 => [px - x, py - y])

/** A photo of the back only needs even light. */
export function plainSheet(item: Clothing, photo: Pixels, mask: Uint8Array, marks: Landmarks): Sheet {
  const { picture, x, y } = crop(photo, mask)
  even(picture, item, armpits(marks, x, y))
  spill(picture)
  return { ...toPixels(picture), x, y }
}

export function crop(photo: Pixels, mask: Uint8Array): { picture: Picture; x: number; y: number } {
  const W = photo.width, H = photo.height
  let x0 = W, y0 = H, x1 = 0, y1 = 0
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  x0 -= PAD; y0 -= PAD
  const w = x1 - x0 + PAD, h = y1 - y0 + PAD, rgb = [0, 1, 2].map(() => new Float32Array(w * h)) as Picture['rgb'], on = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x + x0, Y = y + y0
    if (X < 0 || Y < 0 || X >= W || Y >= H || !mask[Y * W + X]) continue
    const i = y * w + x, o = (Y * W + X) * 4
    on[i] = photo.data[o + 3] > 128 ? 1 : 0 // a filled hole has no color of its own
    for (let c = 0; c < 3; c++) rgb[c][i] = photo.data[o + c]
  }
  return { picture: { w, h, rgb, on }, x: x0, y: y0 }
}

/**
 * Takes the room's light and most of the lying-flat creases out, and keeps the color and the weave.
 * A shop photo or a clean picture has none of those, so it is left exactly as it is.
 * Returns how much the cloth is one plain color, 0 to 1.
 */
export function even(p: Picture, item: Pick<Clothing, 'color' | 'shopPhoto'>, pits: P2[] = []): number {
  if (item.shopPhoto) return 0
  const { color } = item
  const { w, h, rgb, on } = p, n = w * h, light = new Float32Array(n), warm = new Float32Array(n), cool = new Float32Array(n)
  for (let i = 0; i < n; i++) if (on[i]) {
    const l = brightness(rgb[0][i], rgb[1][i], rgb[2][i]) + 6
    light[i] = Math.log(l); warm[i] = (rgb[0][i] + 6) / l; cool[i] = (rgb[2][i] + 6) / l
  }
  removeSlope(light, on, w, h)
  const size = Math.max(w, h), wide = blur(light, on, w, h, size * 0.055), warmWide = blur(warm, on, w, h, size * 0.055), coolWide = blur(cool, on, w, h, size * 0.055), weave = blur(light, on, w, h, 2)
  const spot = blur(light, on, w, h, size * 0.012), spotWarm = blur(warm, on, w, h, size * 0.012)
  // One-color cloth can be evened out much harder than stripes or prints, whose changes are real.
  const varied = spread(spot, on) + 1.6 * spread(spotWarm, on), plain = color === 'multicolor' ? 0 : 1 - smooth((varied - 0.13) / 0.2)
  const mean = average(light, on), warmMean = average(warm, on), coolMean = average(cool, on)
  const flatten = 0.85 * plain, creases = mix(1, 0.16, plain)
  // Color that drifts slowly over one-color cloth comes from the lamp. Stitches may stand out only as far as the weave does.
  const drift = (1 - smooth((spread(spotWarm, on) - 0.05) / 0.08)) * smooth(plain * 2), hue = mix(1, 0.35, drift), fine = 3.2 * middling(light, weave, on) + (1 - plain)
  const fold = plain > 0.3 ? foldShadows(light, weave, wide, on, w, h, pits, (i) => Math.abs(warm[i] - warmMean) + Math.abs(cool[i] - coolMean)) : null
  for (let i = 0; i < n; i++) if (on[i]) {
    // A crease is a soft change of light. A sharp one, or one of color, is a print or a logo and stays.
    const print = Math.max(smooth((light[i] > wide[i] ? light[i] - wide[i] - 0.3 : wide[i] - light[i] - 0.6) / 0.25), smooth((Math.abs(warm[i] - warmWide[i]) + Math.abs(cool[i] - coolWide[i]) - 0.16) / 0.16)) * (fold ? 1 - fold[i] : 1)
    light[i] = mix(mix(wide[i], mean, flatten) + (weave[i] - wide[i]) * creases + clamp(light[i] - weave[i], -fine, fine), light[i], print)
    warm[i] = mix(mix(warmWide[i], warmMean, drift) + (warm[i] - warmWide[i]) * hue, warm[i], print)
    cool[i] = mix(mix(coolWide[i], coolMean, drift) + (cool[i] - coolWide[i]) * hue, cool[i], print)
    if (fold?.[i]) { const k = fold[i] * 0.92; light[i] = mix(light[i], mean, k); warm[i] = mix(warm[i], warmMean, k); cool[i] = mix(cool[i], coolMean, k) }
  }
  tone(p, item, { light, warm, cool, mean, warmMean, coolMean, plain })
  return plain
}

/**
 * Finds the deep shadows of folds, which are as dark as a print. The edge of a print is a sharp step; a shadow fades.
 * Folds also run in long lines beside the edge of a garment, at the shoulder above all, and gather at the armpits,
 * where logos seldom are. A logo is more of a block than a line, and often has a color of its own. A printed stripe is
 * equally dark all along, where a shadow deepens and fades: measured on photos of real clothes.
 * Gives 1 inside such a shadow, 0 elsewhere. `soft` and `wide` are the light, blurred a little and a lot.
 */
function foldShadows(light: Float32Array, soft: Float32Array, wide: Float32Array, on: Uint8Array, w: number, h: number, pits: P2[], tint: (i: number) => number): Float32Array {
  const out = new Float32Array(on.length), seen = new Uint8Array(on.length), deep = (i: number) => wide[i] - soft[i], round = [1, -1, w, -w], margin = Math.round(Math.max(w, h) * 0.035)
  const near = (i: number) => round.some((d) => { const j = i + d * margin; return j < 0 || j >= on.length || !on[j] })
  for (let first = 0; first < on.length; first++) {
    if (!on[first] || seen[first] || deep(first) < 0.22) continue
    const spot = [first], slopes: number[] = []
    let most = 0, color = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, along = 0
    seen[first] = 1
    for (let k = 0; k < spot.length; k++) {
      const i = spot[k], x = i % w
      most = Math.max(most, deep(i)); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, (i / w) | 0); y1 = Math.max(y1, (i / w) | 0)
      color += tint(i)
      if (near(i)) along++
      if (x > 0 && x < w - 1 && i >= w && i < on.length - w && round.every((d) => on[i + d])) slopes.push(Math.hypot(soft[i + 1] - soft[i - 1], soft[i + w] - soft[i - w]) / 2)
      for (const d of round) { const j = i + d; if (j >= 0 && j < on.length && Math.abs((j % w) - x) < 2 && on[j] && !seen[j] && deep(j) >= 0.22) { seen[j] = 1; spot.push(j) } }
    }
    if (most < 0.5 || !slopes.length || color / spot.length > 0.6) continue
    const long = Math.hypot(x1 - x0, y1 - y0), depths = spot.map((i) => wide[i] - light[i]).sort((a, b) => a - b), dark = depths[Math.floor(depths.length * 0.95)] * 0.7
    if (spot.length < long * long * 0.1 && depths.filter((d) => d > dark).length > spot.length * 0.42) continue
    slopes.sort((a, b) => a - b)
    const sharp = slopes[Math.floor(slopes.length * 0.9)] / most
    const beside = along > spot.length / 2 || pits.some(([x, y]) => Math.hypot((x0 + x1) / 2 - x, (y0 + y1) / 2 - y) < Math.max(w, h) * 0.11)
    const shadow = 1 - smooth((sharp - (beside && spot.length < long * long * 0.2 ? 0.31 : 0.12)) / 0.05)
    if (shadow) for (const i of spot) out[i] = shadow
  }
  // A little past its edge, where it is still darker than the cloth.
  return blur(out, on, w, h, 5).map((v) => Math.min(1, v * 2.5))
}

type Layers = { light: Float32Array; warm: Float32Array; cool: Float32Array; mean: number; warmMean: number; coolMean: number; plain: number }
/** Lifts a photo taken in a dim room to daylight. White, grey and black clothes also lose the lamp's tint. */
function tone(p: Picture, { color }: Pick<Clothing, 'color'>, { light, warm, cool, mean, warmMean, coolMean, plain }: Layers) {
  const { rgb, on } = p, neutral = color === 'white' || color === 'grey' || color === 'black' ? mix(0.35, 1, plain) : 0
  // Cloth that is dark by itself stays dark, and a photo that is bright already needs no help. Only what lies between was taken in a dim room.
  const dim = smooth((Math.exp(mean) - 66) / 50) * (color === 'grey' ? 1 : 1 - smooth((Math.exp(mean) - 136) / 35))
  let level = Math.exp(mean) - 6, lift = 0, tintWarm = 1, tintCool = 1
  if (color === 'white') { level = mix(percentile(light, on, 0.75), level, plain); lift = Math.log(236 / level); tintWarm = 1 / mix(1, warmMean, neutral); tintCool = 1 / mix(1, coolMean, neutral) }
  else {
    // Lamps make blue cloth look grey. When the item is known to be blue, that tells how yellow the light was.
    const target = color === 'black' ? Math.min(level, 34) : 255 * (level / 255) ** mix(0.8, color === 'blue' ? 0.62 : 0.76, plain)
    lift = Math.log(target / level) * (color === 'black' ? 1 : dim)
    const blue = color === 'blue' ? plain : 0
    tintWarm = mix(mix(1, mix(0.97, clamp(0.91 / warmMean, 0.84, 0.97), blue), dim), 1 / warmMean, neutral)
    tintCool = mix(mix(1, mix(1.04, clamp(1.155 / coolMean, 1.04, 1.2), blue), dim), 1 / coolMean, neutral)
  }
  const strength = neutral ? 1 : mix(1, mix(1.05, color === 'blue' ? 1.22 : 1.1, plain), dim)
  for (let i = 0; i < on.length; i++) if (on[i]) {
    // Bright spots ease towards white instead of cutting off.
    let l = Math.exp(light[i] + lift) - 6
    if (l > 225) l = 225 + 28 * (1 - Math.exp((225 - l) / 28))
    let r = l * (1 + (warm[i] * tintWarm - 1) * strength), b = l * (1 + (cool[i] * tintCool - 1) * strength), g = (l - 0.3 * r - 0.11 * b) / 0.59
    // A strong color that is too bright to show is turned down as a whole, so blue does not become cyan.
    const top = Math.max(r, g, b)
    if (top > 250) { r *= 250 / top; g *= 250 / top; b *= 250 / top }
    rgb[0][i] = Math.max(0, r); rgb[1][i] = Math.max(0, g); rgb[2][i] = Math.max(0, b)
  }
}

const average = (v: Float32Array, on: Uint8Array) => { let s = 0, n = 0; for (let i = 0; i < v.length; i++) if (on[i]) { s += v[i]; n++ } return s / (n || 1) }
const middling = (a: Float32Array, b: Float32Array, on: Uint8Array) => { const v: number[] = []; for (let i = 0; i < a.length; i += 41) if (on[i]) v.push(Math.abs(a[i] - b[i])); v.sort((p, q) => p - q); return v[Math.floor(v.length * 0.7)] ?? 0 }
const spread = (v: Float32Array, on: Uint8Array) => { const m = average(v, on); let s = 0, n = 0; for (let i = 0; i < v.length; i++) if (on[i]) { s += (v[i] - m) ** 2; n++ } return Math.sqrt(s / (n || 1)) }
const percentile = (light: Float32Array, on: Uint8Array, at: number) => { const v: number[] = []; for (let i = 0; i < light.length; i += 41) if (on[i]) v.push(light[i]); v.sort((a, b) => a - b); return Math.exp(v[Math.floor(v.length * at)] ?? 4) - 6 }

/** Fits one smooth slope of light across the whole garment and takes it out, without being fooled by dark stripes. */
function removeSlope(light: Float32Array, on: Uint8Array, w: number, h: number) {
  const terms = (x: number, y: number) => { const u = (2 * x) / w - 1, v = (2 * y) / h - 1; return [1, u, v, u * u, u * v, v * v] }, dots: { t: number[]; l: number; k: number }[] = []
  for (let y = 0; y < h; y += 6) for (let x = 0; x < w; x += 6) { const i = y * w + x; if (on[i]) dots.push({ t: terms(x, y), l: light[i], k: 1 }) }
  let fit = [0, 0, 0, 0, 0, 0]
  for (let pass = 0; pass < 4; pass++) {
    const m = Array.from({ length: 6 }, (_, r) => Array.from({ length: 7 }, (_, c) => (r === c ? dots.length * 1e-3 : 0)))
    for (const { t, l, k } of dots) for (let r = 0; r < 6; r++) { for (let c = 0; c < 6; c++) m[r][c] += k * t[r] * t[c]; m[r][6] += k * t[r] * l }
    fit = solve(m)
    for (const d of dots) { const off = Math.abs(d.l - d.t.reduce((s, v, c) => s + v * fit[c], 0)); d.k = 1 / Math.max(0.05, off) }
  }
  const slope = (x: number, y: number) => { const t = terms(x, y); return t.reduce((s, v, c) => s + v * fit[c], 0) - fit[0] - (fit[3] + fit[5]) / 3 }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (on[i]) light[i] -= clamp(slope(x, y), -0.7, 0.7) }
}
function solve(m: number[][]): number[] {
  const n = m.length
  for (let i = 0; i < n; i++) {
    let p = i
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r
    const row = m[p]; m[p] = m[i]; m[i] = row
    for (let r = 0; r < n; r++) if (r !== i) { const k = m[r][i] / m[i][i]; for (let c = i; c <= n; c++) m[r][c] -= k * m[i][c] }
  }
  return m.map((r, i) => r[n] / r[i])
}

const COLS = 72, ROWS = 90
const median = (v: number[]) => { v.sort((a, b) => a - b); return v[v.length >> 1] ?? 0 }

/**
 * Makes a believable back out of the front: the same cloth and stripes, without chest prints, buttons or the fly.
 */
function backOf(front: Picture, item: Clothing, marks: Landmarks, scale: number, x0: number, y0: number): Picture {
  const { w, h } = front, back: Picture = { w, h, rgb: front.rgb.map((c) => c.slice()) as Picture['rgb'], on: front.on.slice() }
  const [r, l] = marks.sides, top = (r.neck[1] + l.neck[1]) / 2, end = marks.kind === 'trousers' ? top + 0.34 / scale : (r.hem[1] + l.hem[1]) / 2 + 4
  const halfAt = widths(marks, top, end), at = (u: number, v: number): number => {
    const y = top + (end - top) * v, p = marks.toPhoto([u * halfAt(y), y]), px = Math.round(p[0] - x0), py = Math.round(p[1] - y0)
    return px < 0 || py < 0 || px >= w || py >= h ? -1 : py * w + px
  }
  const table = Array.from({ length: ROWS }, (_, j) => Array.from({ length: COLS }, (_, i): RGB | null => { const o = at(((i + 0.5) / COLS) * 2 - 1, (j + 0.5) / ROWS); return o < 0 || !front.on[o] ? null : [front.rgb[0][o], front.rgb[1][o], front.rgb[2][o]] }))
  const model = clothOf(table, marks.kind === 'top' ? 0.16 : 0)
  if (!model) return back // an all-over print looks the same from behind
  const grain = grainOf(front, marks, scale, x0, y0), tidy = marks.kind === 'top' ? () => 0 : details(item, marks, top, scale, grain.rough)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    if (!front.on[i]) continue
    const [sx, sy] = marks.fromPhoto([x + x0, y + y0]), v = (sy - top) / (end - top), u = sx / halfAt(sy)
    if (v > 1.06) continue
    const edge = marks.kind === 'top' ? 1 - smooth((Math.abs(u) - 0.86) / 0.14) : 1, k = edge * (marks.kind === 'top' ? 1 : 1 - smooth((v - 0.72) / 0.3))
    if (k <= 0) continue
    const c = model(clamp(u, -1, 1), clamp(v, 0, 1)), g = grain.at(x, y) + tidy(sx, sy)
    for (let q = 0; q < 3; q++) back.rgb[q][i] = mix(back.rgb[q][i], c[q] * (1 + g), k)
  }
  return back
}

/** Long sleeves lie folded in a photo, with the floor showing at the armpit. On plain cloth those folds are painted over. */
function clearSleeves(p: Picture, marks: Landmarks, scale: number, x0: number, y0: number) {
  const grain = grainOf(p, marks, scale, x0, y0), [r, l] = marks.sides, pit = (r.armpit![1] + l.armpit![1]) / 2, start = (r.neck[1] + l.neck[1]) / 2, color = [0, 1, 2].map((c) => { const v: number[] = []; for (let i = 0; i < p.on.length; i += 97) if (p.on[i]) v.push(p.rgb[c][i]); return median(v) })
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const i = y * p.w + x
    const [sx, sy] = marks.fromPhoto([x + x0, y + y0]), wide = Math.abs(sx > 0 ? r.armpit![0] : l.armpit![0]), k = smooth((Math.abs(sx) / wide - 0.8) / 0.12) * smooth((sy - mix(start, pit, 0.45)) / ((pit - start) * 0.3))
    if (k <= 0) continue
    // Folds are darker than the cloth. Anything of another color, or brighter, is a logo.
    const was = p.on[i], g = 1 + grain.at(x, y), ratio = [0, 1, 2].map((c) => p.rgb[c][i] / (color[c] + 1)), logo = was && (Math.max(...ratio) - Math.min(...ratio) > 0.35 || Math.min(...ratio) > 1.3)
    if (logo) continue
    for (let c = 0; c < 3; c++) p.rgb[c][i] = was ? mix(p.rgb[c][i], color[c] * g, k) : color[c] * g
    if (k > 0.5) p.on[i] = 1
  }
}

/** Half the width of the garment's body at each height, in photo pixels. */
function widths(marks: Landmarks, top: number, end: number): (y: number) => number {
  const N = 64, table = new Float32Array(N + 1)
  marks.sides.forEach((s) => {
    const line = marks.kind === 'top' ? s.lines.side : s.lines.outer
    for (let i = 0; i <= N; i++) {
      const y = top + ((end - top) * i) / N
      let best = line[0]
      for (const p of line) if (Math.abs(p[1] - y) < Math.abs(best[1] - y)) best = p
      table[i] += Math.abs(best[0]) / 2
    }
  })
  return (y) => { const f = clamp((y - top) / (end - top), 0, 1) * N, i = Math.min(N - 1, f | 0); return Math.max(4, mix(table[i], table[i + 1], f - i)) }
}

/** Decides what the bare cloth looks like: one color, stripes down, stripes across, or (null) an all-over print. */
function clothOf(table: (RGB | null)[][], skip: number): ((u: number, v: number) => RGB) | null {
  const rows = table.slice(Math.floor(ROWS * skip)), pick = (list: (RGB | null)[]): RGB => { const ok = list.filter((c): c is RGB => c !== null); return [0, 1, 2].map((c) => median(ok.map((p) => p[c]))) as RGB }
  const apart = (a: RGB, b: RGB) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
  const all = pick(rows.flat()), down = Array.from({ length: COLS }, (_, i) => pick(rows.map((r) => r[i]))), across = table.map((r) => pick(r))
  const miss = (f: (i: number, j: number) => RGB) => { let s = 0, n = 0; table.forEach((r, j) => r.forEach((c, i) => { if (c && j >= ROWS * skip) { s += Math.min(120, apart(c, f(i, j))); n++ } })); return s / (n || 1) }
  const flat = miss(() => all), byDown = miss((i) => down[i]), byAcross = miss((_, j) => across[j])
  const read = (line: RGB[], t: number): RGB => { const f = clamp(t * line.length - 0.5, 0, line.length - 1.001), i = f | 0; return [0, 1, 2].map((c) => mix(line[i][c], line[i + 1][c], f - i)) as RGB }
  if (skip === 0) return (_, v) => read(across, v) // trousers and skirts: keep the waistband and any fade
  if (flat < 30 || (byDown > flat * 0.62 && byAcross > flat * 0.62)) {
    const sides = rows.flatMap((r) => r.filter((_, i) => i > 3 && i < COLS - 4 && Math.abs(i / COLS - 0.5) > 0.32)), color = pick(sides)
    const uneven = sides.reduce((s, c) => s + (c ? Math.min(120, apart(c, color)) : 0), 0) / sides.length
    // Small marks at the sides as well mean a pattern all over, not a picture on the chest.
    const marked = sides.filter((c) => c && apart(c, color) > 90).length / sides.length
    return marked < 0.05 && (flat < 30 || uneven < 40) ? () => color : null
  }
  return byDown <= byAcross ? (u) => read(down, (u + 1) / 2) : (_, v) => read(across, v)
}

/** The fine weave, copied from a quiet patch of the photo so that made-up cloth does not look like plastic. */
function grainOf(p: Picture, marks: Landmarks, scale: number, x0: number, y0: number): { at: (x: number, y: number) => number; rough: number } {
  const size = Math.max(24, Math.round(0.09 / scale)), [r, l] = marks.sides, cloth = new Float32Array(p.w * p.h)
  for (let i = 0; i < cloth.length; i++) cloth[i] = brightness(p.rgb[0][i], p.rgb[1][i], p.rgb[2][i])
  const soft = blur(cloth, p.on, p.w, p.h, 3), spots: P2[] = []
  const mid = (l.hem[1] + r.hem[1]) / 2, start = (l.neck[1] + r.neck[1]) / 2
  for (let j = 0; j < 7; j++) for (let i = -3; i <= 3; i++) spots.push(marks.toPhoto([(i / 4) * Math.abs(r.hem[0]), mix(start, mid, 0.42 + j * 0.07)]))
  let best: P2 | null = null, calm = Infinity, rough = 0
  for (const [a, b] of spots) {
    const x = Math.round(a - x0 - size / 2), y = Math.round(b - y0 - size / 2)
    let low = Infinity, high = -Infinity, wild = 0, n = 0
    for (let q = 0; q < size && low !== -1; q += 3) for (let k = 0; k < size; k += 3) {
      const i = (y + q) * p.w + x + k
      if (x < 0 || y < 0 || x + size >= p.w || y + size >= p.h || !p.on[i]) { low = -1; break }
      low = Math.min(low, soft[i]); high = Math.max(high, soft[i]); wild += Math.abs(cloth[i] - soft[i]); n++
    }
    if (low !== -1 && high - low < calm) { calm = high - low; best = [x, y]; rough = wild / n }
  }
  if (!best) return { at: () => 0, rough: 0 }
  const most = rough > 2.2 ? 0.3 : 0.025, [bx, by] = best, fold = (v: number) => { const m = ((v % (size * 2)) + size * 2) % (size * 2); return m < size ? m : 2 * size - 1 - m }
  return { at: (x, y) => { const i = (by + fold(y)) * p.w + bx + fold(x); return clamp((cloth[i] - soft[i]) / (soft[i] + 8), -most, most) }, rough }
}

/** Seams a pair of trousers has at the back. Rough blue cloth is taken for denim and also gets its patch pockets. */
function details(item: Clothing, marks: Landmarks, top: number, scale: number, rough: number): (x: number, y: number) => number {
  if (marks.kind !== 'trousers') return () => 0
  const denim = item.color === 'blue' && rough > 2.2, line = (d: number, wide: number) => Math.max(0, 1 - Math.abs(d) / wide)
  return (px, py) => {
    const x = px * scale, y = (py - top) * scale, a = Math.abs(x)
    if (y < 0.036 || y > 0.33) return 0
    let g = -0.3 * line(x, 0.0022) + (denim ? 0.12 * line(a - 0.0045, 0.0014) : 0)
    if (!denim) return g
    const yoke = y - (0.1 - a * 0.22)
    g += -0.22 * line(yoke, 0.0022) + 0.12 * line(yoke + 0.0045, 0.0014)
    const bx = a - 0.098, low = 0.262 - Math.abs(bx) * 0.3, box = Math.max(Math.abs(bx) - 0.07 + (y - 0.13) * 0.06, 0.122 - y, y - low)
    return g + -0.24 * line(box, 0.0022) + 0.12 * line(box + 0.005, 0.0014) + 0.09 * line(box + 0.011, 0.0014)
  }
}
