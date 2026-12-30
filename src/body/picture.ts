import type { Pixels } from '../processing/alpha'

/** A picture as three float layers plus where the garment is. */
export type Picture = { w: number; h: number; rgb: [Float32Array, Float32Array, Float32Array]; on: Uint8Array }

export function toPixels(p: Picture): Pixels {
  const data = new Uint8ClampedArray(p.w * p.h * 4)
  for (let i = 0; i < p.on.length; i++) { for (let c = 0; c < 3; c++) data[i * 4 + c] = p.rgb[c][i]; data[i * 4 + 3] = 255 }
  return { data, width: p.w, height: p.h }
}

function boxes(src: Float32Array, w: number, h: number, r: number): Float32Array {
  let a = src
  for (let pass = 0; pass < 2; pass++) {
    const across = new Float32Array(w * h), down = new Float32Array(w * h)
    for (let y = 0; y < h; y++) for (let x = -r, s = 0, o = y * w; x < w; x++) { if (x + r < w) s += a[o + x + r]; if (x - r - 1 >= 0) s -= a[o + x - r - 1]; if (x >= 0) across[o + x] = s }
    for (let x = 0; x < w; x++) for (let y = -r, s = 0; y < h; y++) { if (y + r < h) s += across[(y + r) * w + x]; if (y - r - 1 >= 0) s -= across[(y - r - 1) * w + x]; if (y >= 0) down[y * w + x] = s }
    a = down
  }
  return a
}

/** A soft version of a layer that ignores everything outside the garment. Large blurs run on a small copy. */
export function blur(src: Float32Array, on: Uint8Array, w: number, h: number, radius: number): Float32Array {
  const q = Math.max(1, Math.floor(radius / 5)), sw = Math.ceil(w / q), sh = Math.ceil(h / q), sum = new Float32Array(sw * sh), weight = new Float32Array(sw * sh)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (on[i]) { const o = ((y / q) | 0) * sw + ((x / q) | 0); sum[o] += src[i]; weight[o]++ } }
  const r = Math.max(1, Math.round(radius / q / 1.6)), a = boxes(sum, sw, sh, r), b = boxes(weight, sw, sh, r), out = new Float32Array(w * h)
  for (let o = 0; o < a.length; o++) a[o] = b[o] > 1e-3 ? a[o] / b[o] : 0
  if (q === 1) { for (let i = 0; i < out.length; i++) if (on[i]) out[i] = a[i]; return out }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x
    if (!on[i]) continue
    const fx = Math.max(0, Math.min(sw - 1.001, (x + 0.5) / q - 0.5)), fy = Math.max(0, Math.min(sh - 1.001, (y + 0.5) / q - 0.5)), ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, o = iy * sw + ix, right = ix + 1 < sw ? 1 : 0, below = iy + 1 < sh ? sw : 0
    // Written out in full because it runs for every pixel.
    const p = b[o] > 1e-3 ? (1 - u) * (1 - v) : 0, q2 = b[o + right] > 1e-3 ? u * (1 - v) : 0, r2 = b[o + below] > 1e-3 ? (1 - u) * v : 0, s2 = b[o + right + below] > 1e-3 ? u * v : 0, t = p + q2 + r2 + s2
    out[i] = t > 0 ? (a[o] * p + a[o + right] * q2 + a[o + below] * r2 + a[o + right + below] * s2) / t : 0
  }
  return out
}

/** Lets the garment's color run on past its edge, so no background shows at the seams. */
export function spill(p: Picture) {
  const levels = [{ w: p.w, h: p.h, rgb: p.rgb as Float32Array[], on: Float32Array.from(p.on) }]
  while (Math.max(levels[0].w, levels[0].h) > 2) {
    const f = levels[0], w = Math.ceil(f.w / 2), h = Math.ceil(f.h / 2), rgb = [0, 1, 2].map(() => new Float32Array(w * h)), on = new Float32Array(w * h)
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const i = y * f.w + x; if (f.on[i]) { const o = (y >> 1) * w + (x >> 1); on[o]++; for (let c = 0; c < 3; c++) rgb[c][o] += f.rgb[c][i] } }
    for (let o = 0; o < on.length; o++) if (on[o]) { for (let c = 0; c < 3; c++) rgb[c][o] /= on[o]; on[o] = 1 }
    levels.unshift({ w, h, rgb, on })
  }
  for (let k = 1; k < levels.length; k++) {
    const up = levels[k - 1], f = levels[k]
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const i = y * f.w + x; if (!f.on[i]) { const o = (y >> 1) * up.w + (x >> 1); for (let c = 0; c < 3; c++) f.rgb[c][i] = up.rgb[c][o] } }
  }
}
