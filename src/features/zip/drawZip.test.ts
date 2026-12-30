import { afterEach, expect, test, vi } from 'vitest'
import type { Zip } from '../../domain/types'
import { inside as isInside } from '../../domain/fit'
import { zipGap } from '../../domain/zip'
import { drawBack, drawFront, openRows, roundCorners } from './drawZip'

afterEach(() => void vi.unstubAllGlobals())
const HEIGHT = 1000
/** Slanted zips whose line leaves the photo above the zip. */
const slanted: Zip[] = [
  { top: { x: 0.15, y: 0.3 }, bottom: { x: 0.6, y: 0.95 } },
  { top: { x: 0, y: 0.1 }, bottom: { x: 0.5, y: 1 } },
]
const straight: Zip = { top: { x: 0.5, y: 0.02 }, bottom: { x: 0.5, y: 0.95 } }

test('a slanted zip is drawn open on every row where it should be, also when the first rows are shut', () => {
  for (const zip of slanted) for (const open of [0.3, 0.6, 1]) {
    const rows = openRows(zip, open, 800, HEIGHT)
    const expected = Array.from({ length: HEIGHT / 2 }, (_, i) => i * 2).filter((y) => zipGap(zip, open, (y + 1) / HEIGHT) > 0)
    expect(expected.length).toBeGreaterThan(100)
    expect(expected[0]).toBeGreaterThan(0)
    expect(rows.map((r) => r.y)).toEqual(expected)
  }
})
test('a straight zip is open from the top of the photo, and a closed one has no open rows', () => {
  expect(openRows(straight, 0.5, 800, HEIGHT)[0].y).toBe(0)
  for (const zip of [straight, ...slanted]) expect(openRows(zip, 0, 800, HEIGHT)).toEqual([])
})

test('the lower corners of an open front are rounded, and nothing else is', () => {
  const rows = openRows(straight, 1, 800, HEIGHT), round = roundCorners(rows, straight, 1, 800, HEIGHT, null)
  const more = round.map((r, i) => r.gap - rows[i].gap), hem = 0.95 * HEIGHT
  rows.forEach((r, i) => { if (r.y < hem - 60) expect(more[i]).toBe(0) })
  const near = rows.map((_, i) => i).filter((i) => rows[i].y > hem - 20 && rows[i].y < hem)
  near.slice(1).forEach((i) => expect(more[i]).toBeGreaterThan(more[i - 1]))
  expect(Math.max(...more)).toBeGreaterThan(15)
  const half = openRows(straight, 0.5, 800, HEIGHT)
  expect(roundCorners(half, straight, 0.5, 800, HEIGHT, null)).toEqual(half)
})

/** Writes down what is drawn, with the way it is laid over the rest. */
function recorder(width: number, height: number) {
  const calls: { name: string; mode: string; args: unknown[] }[] = [], state: Record<string, unknown> = { globalCompositeOperation: 'source-over' }
  const context = new Proxy(state, { get: (_, name: string) => state[name] ?? ((...args: unknown[]) => {
    calls.push({ name, mode: String(state.globalCompositeOperation), args })
    return { addColorStop() {} }
  }) })
  return { calls, context: context as unknown as CanvasRenderingContext2D, canvas: { width, height, getContext: () => context } as unknown as HTMLCanvasElement }
}
class Lines { points: number[][] = []; moveTo(x: number, y: number) { this.points.push([x, y]) } lineTo(x: number, y: number) { this.points.push([x, y]) } quadraticCurveTo(_: number, __: number, x: number, y: number) { this.points.push([x, y]) } closePath() {} }
const reach = (path: unknown) => {
  const xs = (path as Lines).points.map(([x]) => x)
  return [Math.min(...xs), Math.max(...xs)]
}
test('the opening is cut out of the front, between its two sides', () => {
  vi.stubGlobal('Path2D', Lines)
  const { calls, context } = recorder(800, HEIGHT), photo = recorder(800, HEIGHT).canvas
  drawFront(context, photo, straight, 1)
  const [cut] = calls.filter((c) => c.name === 'fill' && c.mode === 'destination-out')
  const [from, to] = reach(cut.args[0])
  expect(from).toBeLessThan(330)
  expect(to).toBeGreaterThan(470)
  const shut = recorder(800, HEIGHT)
  drawFront(shut.context, photo, straight, 0)
  expect(shut.calls.filter((c) => c.name === 'fill')).toEqual([])
})
test('the inside of the back is drawn behind the opening, and only there', () => {
  vi.stubGlobal('Path2D', Lines)
  const { calls, context } = recorder(800, HEIGHT), inside = recorder(800, HEIGHT).canvas
  drawBack(context, inside, straight, 1)
  const clip = calls.findIndex((c) => c.name === 'clip'), picture = calls.findIndex((c) => c.name === 'drawImage' && c.args[0] === inside)
  expect(clip).toBeGreaterThan(-1)
  expect(picture).toBeGreaterThan(clip)
  const [from, to] = reach(calls[clip].args[0])
  expect(from).toBeGreaterThan(200)
  expect(from).toBeLessThan(330)
  expect(to).toBeGreaterThan(470)
})

test('in a V-neck the inside of the back reaches up to both ends of the neckline and leaves no bare corner beside the front', () => {
  vi.stubGlobal('Path2D', Lines)
  const zip: Zip = { top: { x: 0.5, y: 0.33 }, bottom: { x: 0.5, y: 0.97 } }
  const fit = { v: 2, tilt: 0, neck: { x: 0.5, y: 0.03, width: 0.24, depth: 0.375, hood: 0 }, chest: 0.6, hem: { x: 0.5, y: 0.97, width: 0.6 } }
  for (const open of [0, 0.4, 1]) {
    const { calls, context } = recorder(800, HEIGHT)
    drawBack(context, recorder(800, HEIGHT).canvas, zip, open, false, fit)
    const back = (calls.find((c) => c.name === 'clip')!.args[0] as Lines).points.map(([x, y]) => ({ x, y }))
    for (const y of [0.04, 0.06, 0.1, 0.2, 0.3]) for (const side of [-1, 1]) {
      const gap = zipGap(zip, open, y, fit), front = gap + 0.12 * (1 - (y - 0.03) / 0.3) * (1 - gap / 0.5) // where the front begins
      expect(isInside(back, (0.5 + side * (front - 0.004)) * 800, y * HEIGHT)).toBe(true)
    }
  }
})
