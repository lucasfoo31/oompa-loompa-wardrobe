import { expect, test } from 'vitest'
import { type Pixels, alphaBounds, hasTransparency, padCrop, trimEdge, spreadColor } from './alpha'
import { block, solid } from '../test/pixels'

test('finds the box around the visible part', () => {
  expect(alphaBounds(block(100, 100, { x: 10, y: 40, w: 20, h: 30 }))).toEqual({ x: 10, y: 40, w: 20, h: 30 })
})
test('an empty cut-out has no box', () => {
  expect(alphaBounds(solid(10, 10, [0, 0, 0, 0]))).toBeNull()
})
test('ignores faint specks', () => {
  expect(alphaBounds(solid(10, 10, [9, 9, 9, 15]))).toBeNull()
})
test('tells a cut-out from an ordinary photo', () => {
  expect(hasTransparency(solid(20, 20, [1, 2, 3, 255]))).toBe(false)
  expect(hasTransparency(block(20, 20, { x: 5, y: 5, w: 5, h: 5 }))).toBe(true)
})
test('padding stays inside the picture', () => {
  expect(padCrop({ x: 1, y: 40, w: 50, h: 60 }, 100, 100, 0.02)).toEqual({ x: 0, y: 38, w: 52, h: 62 })
})
test('trimming removes the outer pixels and leaves the middle alone', () => {
  const img = block(60, 60, { x: 10, y: 10, w: 40, h: 40 })
  trimEdge(img, 2)
  const alpha = (x: number, y: number) => img.data[(y * 60 + x) * 4 + 3]
  expect(alpha(10, 30)).toBeLessThan(128)
  expect(alpha(11, 30)).toBeLessThan(200)
  expect(alpha(30, 30)).toBe(255)
  expect(alpha(5, 30)).toBe(0)
})
test('trimming treats the edge of the picture as an edge only where the item stops', () => {
  const img = solid(20, 20, [5, 5, 5, 255])
  trimEdge(img, 2)
  expect(img.data[3]).toBe(255)
})

type Shape = (x: number, y: number) => boolean
const draw = (width: number, height: number, shape: Shape, alpha = 255) => {
  const img = solid(width, height, [0, 0, 0, 0])
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (shape(x, y)) img.data.set([200, 100, 50, alpha], (y * width + x) * 4)
  return img
}
const inBlock: Shape = (x, y) => x >= 20 && x < 80 && y >= 60 && y < 110
const trimmed = (img: Pixels) => {
  trimEdge(img, 2)
  return (x: number, y: number) => img.data[(y * img.width + x) * 4 + 3]
}

test('a 3 px strap stays whole, joined to its bag, while the bag still loses its rim', () => {
  const alpha = trimmed(draw(120, 120, (x, y) => inBlock(x, y) || (x >= 48 && x < 51 && y >= 5 && y < 60)))
  for (let y = 5; y < 70; y++) for (let x = 48; x < 51; x++) expect(alpha(x, y), `${x},${y}`).toBe(255)
  for (const [x, y] of [[20, 85], [79, 85], [30, 60], [70, 60], [50, 109]]) expect(alpha(x, y), `${x},${y}`).toBeLessThan(128)
})
test('a 3 px chain on its own stays whole', () => {
  const alpha = trimmed(draw(120, 40, (x, y) => x >= 10 && x < 110 && y >= 20 && y < 23))
  for (let x = 10; x < 110; x++) for (let y = 20; y < 23; y++) expect(alpha(x, y)).toBe(255)
  expect(alpha(50, 19)).toBe(0)
})
test('a thin diagonal line stays whole', () => {
  const line: Shape = (x, y) => x >= 10 && x < 90 && Math.abs(x - y) <= 1
  const alpha = trimmed(draw(100, 100, line))
  for (let x = 10; x < 90; x++) for (let y = x - 1; y <= x + 1; y++) expect(alpha(x, y)).toBe(255)
})
test('parts of every width survive, not only the ones that would vanish completely', () => {
  for (let w = 1; w <= 12; w++) {
    const alpha = trimmed(draw(120, 120, (x, y) => inBlock(x, y) || (x >= 40 && x < 40 + w && y >= 5 && y < 60)))
    for (let y = 8; y < 60; y++) expect(Math.max(...Array.from({ length: w }, (_, i) => alpha(40 + i, y))), `width ${w}, row ${y}`).toBeGreaterThan(160)
  }
})
test('a thin part with a soft edge or a faint shadow around it survives', () => {
  const soft = draw(100, 60, (x, y) => x >= 5 && x < 95 && y >= 20 && y < 40, 25)
  for (let x = 5; x < 95; x++) for (let y = 28; y < 31; y++) soft.data[(y * 100 + x) * 4 + 3] = 255
  const alpha = trimmed(soft)
  for (let x = 8; x < 92; x++) expect(alpha(x, 29)).toBe(255)
})
test('a strap is not cut where it gets thin for a moment', () => {
  const alpha = trimmed(draw(120, 60, (x, y) => x >= 10 && x < 110 && y >= 20 && y < (x >= 58 && x < 62 ? 23 : 28)))
  for (let x = 14; x < 106; x++) expect(Math.max(alpha(x, 21), alpha(x, 22), alpha(x, 24)), `column ${x}`).toBeGreaterThan(160)
})
test('small bumps on an ordinary edge are trimmed with it', () => {
  const alpha = trimmed(draw(120, 120, (x, y) => inBlock(x, y) || (y >= 58 && y < 60 && x > 25 && x < 75 && x % 9 < 3)))
  for (let x = 26; x < 75; x++) for (let y = 58; y < 61; y++) expect(alpha(x, y), `${x},${y}`).toBeLessThan(128)
})
test('stray specks do not come back', () => {
  const alpha = trimmed(draw(120, 120, (x, y) => inBlock(x, y) || (x >= 5 && x < 8 && y >= 5 && y < 8)))
  expect(alpha(6, 6)).toBeLessThan(16)
})
test('sharp corners and round shapes are trimmed all the way round', () => {
  const diamond = trimmed(draw(120, 120, (x, y) => Math.abs(x - 60) + Math.abs(y - 60) <= 40))
  expect(diamond(60, 20)).toBe(0)
  expect(diamond(40, 40)).toBeLessThan(128)
  const inCircle: Shape = (x, y) => Math.hypot(x - 60, y - 60) <= 40
  const circle = trimmed(draw(120, 120, inCircle))
  for (let a = 0; a < 360; a += 5) {
    const x = Math.round(60 + 39.5 * Math.cos((a * Math.PI) / 180)), y = Math.round(60 + 39.5 * Math.sin((a * Math.PI) / 180))
    expect(circle(x, y), `at ${a} degrees`).toBeLessThan(128)
  }
})
test('a full-size photo with a long chain is trimmed quickly', () => {
  const img = draw(1200, 1200, (x, y) => (x > 300 && x < 900 && y > 500 && y < 1150) || Math.abs(Math.hypot(x - 600, y - 400) - 350) < 1.6)
  const start = performance.now()
  trimEdge(img, 2)
  expect(performance.now() - start).toBeLessThan(1000)
})

const boxAfter = (img: Pixels) => { trimEdge(img, 2); return alphaBounds(img)! }
const speck = (img: Pixels, x: number, y: number, w: number, h: number, alpha: number) => {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) img.data[(j * img.width + i) * 4 + 3] = alpha
  return img
}
test('a stray hair far from the item does not stretch its box', () => {
  const item = () => draw(1200, 1200, (x, y) => x >= 100 && x < 500 && y >= 100 && y < 600)
  const clean = boxAfter(item())
  for (const [w, h, alpha] of [[1, 8, 30], [1, 8, 255], [3, 12, 255], [2, 200, 30], [4, 4, 255]])
    expect(boxAfter(speck(item(), 1000, 1100, w, h, alpha)), `${w}x${h} at ${alpha}`).toEqual(clean)
})
test('a faint hair is dropped beside a small item too', () => {
  const item = () => draw(300, 300, (x, y) => x >= 20 && x < 120 && y >= 20 && y < 120)
  expect(boxAfter(speck(item(), 240, 200, 1, 8, 30))).toEqual(boxAfter(item()))
})
test('a faint chain with nothing stronger in the picture stays', () => {
  const alpha = trimmed(draw(300, 40, (x, y) => x >= 10 && x < 290 && y >= 20 && y < 22, 90))
  for (let x = 10; x < 290; x++) expect(alpha(x, 20)).toBe(90)
})
test('a chain broken into short pieces stays, on its own and beside a pendant', () => {
  const pieces: Shape = (x, y) => x >= 20 && x < 560 && y >= 40 && y < 43 && x % 12 < 8
  const pendant: Shape = (x, y) => x >= 200 && x < 500 && y >= 100 && y < 400
  for (const shape of [pieces, (x: number, y: number) => pieces(x, y) || pendant(x, y)]) {
    const alpha = trimmed(draw(600, 420, shape))
    for (let x = 24; x < 556; x++) if (pieces(x, 41)) expect(alpha(x, 41), `column ${x}`).toBe(255)
  }
})
test('a strap that is interrupted for a moment stays, right up to its loose end', () => {
  const alpha = trimmed(draw(600, 600, (x, y) => (x >= 50 && x < 550 && y >= 200 && y < 550) || (x >= 300 && x < 303 && y >= 170 && y < 200 && (y < 180 || y >= 185))))
  for (let y = 170; y < 180; y++) expect(alpha(301, y), `row ${y}`).toBe(255)
})

test('hidden pixels beside the cloth take its color, so nothing of the old background comes through when a picture is made smaller', () => {
  const img = block(40, 40, { x: 15, y: 15, w: 10, h: 10 })
  for (let i = 0; i < 1600; i++) if (!img.data[i * 4 + 3]) img.data.set([63, 163, 77, 0], i * 4)
  const out = spreadColor(img)
  expect([...out.data.slice((20 * 40 + 14) * 4, (20 * 40 + 14) * 4 + 4)]).toEqual([200, 100, 50, 0])
  expect([...out.data.slice((20 * 40 + 8) * 4, (20 * 40 + 8) * 4 + 4)]).toEqual([200, 100, 50, 0])
  expect([...out.data.slice((20 * 40 + 20) * 4, (20 * 40 + 20) * 4 + 4)]).toEqual([200, 100, 50, 255])
  expect([...img.data.slice((20 * 40 + 14) * 4, (20 * 40 + 14) * 4 + 4)]).toEqual([63, 163, 77, 0]) // the picture it was given stays as it was
})
