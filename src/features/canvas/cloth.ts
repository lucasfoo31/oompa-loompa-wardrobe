import type { Cloth } from './arrange'

const FAINT = 60 // of 255
type Shown = HTMLImageElement | HTMLCanvasElement

const shownIn = (stage: HTMLElement | null, id: string) =>
  stage?.querySelector<Shown>(`[data-item="${CSS.escape(id)}"][data-part="front"] :is(img, canvas)`)
const sizeOf = (shown: Shown) => (shown instanceof HTMLImageElement ? [shown.naturalWidth, shown.naturalHeight] : [shown.width, shown.height])

/** Draws a part of a picture in a few pixels, and says which of them hold cloth. */
function look(shown: Shown, x: number, y: number, w: number, h: number, size: number): boolean[] | null {
  const spot = document.createElement('canvas')
  spot.width = spot.height = size
  const c = spot.getContext('2d')
  if (!c) return null
  c.drawImage(shown, x, y, w, h, 0, 0, size, size)
  const { data } = c.getImageData(0, 0, size, size)
  return Array.from({ length: size * size }, (_, i) => data[i * 4 + 3] > FAINT)
}

/** For a finger: looks in the picture on the screen, so an open zip or the gap beside a sleeve lets it through. */
export const clothUnderFinger = (stage: HTMLElement | null): Cloth => (id, u, v) => {
  const shown = shownIn(stage, id)
  if (!shown) return true // still loading
  const [w, h] = sizeOf(shown)
  const near = (6 * w) / (shown.clientWidth || w) // 6 pixels around the finger
  return look(shown, u * w - near, v * h - near, 2 * near, 2 * near, 5)?.some(Boolean) ?? true
}

const GRID = 24
const outlines = new WeakMap<Element, { src: string; cloth: boolean[] | null }>()
/** For whole pieces: a rough outline, read once for each photo. */
export function roughCloth(stage: HTMLElement | null): Cloth {
  const read = new Map<string, boolean[] | null>()
  function outline(id: string) {
    const shown = shownIn(stage, id)
    if (!shown || !sizeOf(shown)[0]) return null
    const src = shown instanceof HTMLImageElement ? shown.src : null // a zip changes its drawing, so it is read again
    const before = outlines.get(shown)
    if (src && before?.src === src) return before.cloth
    const cloth = look(shown, 0, 0, sizeOf(shown)[0], sizeOf(shown)[1], GRID)
    if (src) outlines.set(shown, { src, cloth })
    return cloth
  }
  return (id, u, v) => {
    if (!read.has(id)) read.set(id, outline(id))
    const cell = (n: number) => Math.min(GRID - 1, Math.max(0, Math.floor(n * GRID)))
    return read.get(id)?.[cell(v) * GRID + cell(u)] ?? true
  }
}
