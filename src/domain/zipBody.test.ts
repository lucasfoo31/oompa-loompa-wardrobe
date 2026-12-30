import { expect, test } from 'vitest'
import type { Zip } from './types'
import { type Body, LEAN, axisX, isSlanted, moveEnd, ontoBody, slideZip, straighten } from './zipBody'

/** A body that leans a little to the right, from collar to hem. */
const body: Body = { axis: { top: { x: 0.48, y: 0.05 }, bottom: { x: 0.52, y: 0.95 } }, half: 0.2, neck: 0.1 }
const zip = body.axis
const lean = (z: Zip) => z.bottom.x - z.top.x
function expectSensible(z: Zip) {
  expect(z.top.y).toBeGreaterThanOrEqual(0.05)
  expect(z.bottom.y).toBeLessThanOrEqual(0.95)
  expect(z.bottom.y - z.top.y).toBeGreaterThan(0.2)
  // From 6% the other way to 6% more than the garment itself.
  expect(lean(z)).toBeGreaterThanOrEqual(-LEAN - 1e-9)
  expect(lean(z)).toBeLessThanOrEqual(0.04 + LEAN + 1e-9)
  expect(z.top.y).toBeLessThan(0.3) // a zip starts at the collar, not halfway down
  for (const p of [z.top, z.bottom]) expect(Math.abs(p.x - axisX(body, p.y))).toBeLessThan(body.half * 0.7) // and never reaches a shoulder
}

test('sliding moves the whole zip sideways and keeps it on the body', () => {
  const moved = slideZip(zip, body, 0.05)
  expect(moved.top.x).toBeCloseTo(0.53)
  expect(moved.bottom.x).toBeCloseTo(0.57)
  expect(moved.top.y).toBe(zip.top.y)
  for (const far of [-1, 1]) {
    expectSensible(slideZip(zip, body, far))
    expect(lean(slideZip(zip, body, far))).toBeCloseTo(lean(zip))
  }
})
test('an end can be moved to make the zip shorter, but never past the other end', () => {
  const half = moveEnd(zip, body, 'bottom', { x: axisX(body, 0.4), y: 0.4 })
  expect(half.bottom.y).toBeCloseTo(0.4)
  expect(half.top).toEqual(zip.top)
  expectSensible(moveEnd(zip, body, 'bottom', { x: 0.5, y: 0 }))
  expectSensible(moveEnd(zip, body, 'top', { x: 0.5, y: 1 }))
  expectSensible(moveEnd(zip, body, 'bottom', { x: 0.5, y: 2 }))
})
test('no way of dragging an end makes a diagonal', () => {
  let z = zip
  for (const [end, x, y] of [['top', 0, 0], ['bottom', 1, 1], ['top', 1, 0.6], ['bottom', 0, 0.2], ['top', -3, 0.3]] as const) {
    z = moveEnd(z, body, end, { x, y })
    expectSensible(z)
  }
})
test('a zip saved before there were limits is brought back onto the body', () => {
  for (const saved of [
    { top: { x: 0.5, y: 0 }, bottom: { x: 0.02, y: 0.7 } }, { top: { x: 0, y: 0 }, bottom: { x: 1, y: 1 } },
    { top: { x: 0.9, y: 0.9 }, bottom: { x: 0.9, y: 0.88 } }, { top: { x: 0.1, y: 1 }, bottom: { x: 0.4, y: 0 } },
  ]) for (const mended of [ontoBody(saved, body), straighten(saved, body)]) expectSensible(mended)
})
test('a saved zip that is on the garment is never moved, not even by touching its handles', () => {
  for (const saved of [
    { top: { x: 0.5, y: 0.06 }, bottom: { x: 0.53, y: 0.5 } }, { top: { x: 0.36, y: 0.05 }, bottom: { x: 0.62, y: 0.95 } },
    { top: { x: 0.5, y: 0.4 }, bottom: { x: 0.5, y: 0.95 } }, { top: { x: 0.62, y: 0.06 }, bottom: { x: 0.62, y: 0.9 } },
  ]) {
    expect(ontoBody(saved, body)).toEqual(saved)
    for (const same of [slideZip(saved, body, 0), moveEnd(saved, body, 'top', saved.top), moveEnd(saved, body, 'bottom', saved.bottom)]) {
      expect(same.top).toEqual({ x: expect.closeTo(saved.top.x), y: saved.top.y })
      expect(same.bottom).toEqual({ x: expect.closeTo(saved.bottom.x), y: saved.bottom.y })
    }
  }
})
test('a zip can always be put straight down, also when the garment was thought to be tilted', () => {
  const tilted: Body = { axis: { top: { x: 0.35, y: 0.1 }, bottom: { x: 0.65, y: 0.9 } }, half: 0.18, neck: 0.15 }
  let straight = tilted.axis
  for (const [end, y] of [['bottom', 0.9], ['top', 0.1], ['bottom', 0.9]] as const) straight = moveEnd(straight, tilted, end, { x: 0.5, y })
  expect(straight.top.x).toBeCloseTo(0.5)
  expect(straight.bottom.x).toBeCloseTo(0.5)
})
test('only a zip that is meant to be slanted can lean far, and it stays on the body', () => {
  const pull = (slanted: boolean) => moveEnd(moveEnd(zip, body, 'bottom', { x: 1, y: 0.95 }, slanted), body, 'top', { x: 0, y: 0.05 }, slanted)
  expect(lean(pull(false))).toBeCloseTo(0.1)
  expect(isSlanted(pull(false), body)).toBe(false)
  expect(lean(pull(true))).toBeGreaterThan(0.2)
  expect(lean(pull(true))).toBeLessThanOrEqual(0.3)
  expect(isSlanted(pull(true), body)).toBe(true)
  for (const p of Object.values(pull(true))) expect(Math.abs(p.x - axisX(body, p.y))).toBeLessThanOrEqual(body.half + 1e-9)
  expectSensible(straighten(pull(true), body))
})
test('below a hood, the top of the zip can go lower', () => {
  const hooded = { ...body, neck: 0.35 }
  expect(moveEnd(zip, hooded, 'top', { x: 0.5, y: 0.6 }).top.y).toBeGreaterThan(0.38)
  expect(moveEnd(zip, body, 'top', { x: 0.5, y: 0.6 }).top.y).toBeLessThan(0.3)
})
