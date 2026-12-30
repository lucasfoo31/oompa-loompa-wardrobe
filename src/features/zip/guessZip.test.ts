import { expect, test } from 'vitest'
import { type Point, SIZE, garment, straight, turn } from '../../test/garment'
import type { Zip } from '../../domain/types'
import { moveEnd, slideZip } from '../../domain/zipBody'
import { guessZip } from './guessZip'

const COLLAR: Point = [250, 82], HEM: Point = [250, 419]
const longSleeves: Point[] = [[205, 80], [295, 80], [370, 125], [400, 470], [355, 475], [340, 210], [340, 420], [160, 420], [160, 210], [145, 475], [100, 470], [130, 125]]
/** The left sleeve lies out to the side and the right one hangs against the body for a while. */
const uneven: Point[] = [[205, 80], [295, 80], [380, 130], [410, 400], [365, 405], [345, 300], [340, 300], [340, 420], [160, 420], [160, 230], [40, 280], [25, 235], [125, 130]]

/** How far the zip is from where it should be, in parts of the photo's width. */
function expectNear(zip: { top: { x: number; y: number }; bottom: { x: number; y: number } }, top: Point, bottom: Point, within = 0.03) {
  for (const [got, want] of [[zip.top, top], [zip.bottom, bottom]] as const) {
    expect(Math.abs(got.x - want[0] / SIZE)).toBeLessThan(within)
    expect(Math.abs(got.y - want[1] / SIZE)).toBeLessThan(within)
  }
}

test('a straight jacket has its zip from the middle of the collar to the middle of the hem', () => {
  expectNear(guessZip(garment(straight)).zip, COLLAR, HEM, 0.01)
})
test('sleeves that hang lower than the hem do not pull the zip down or aside', () => {
  expectNear(guessZip(garment(longSleeves)).zip, COLLAR, HEM, 0.01)
})
test('sleeves lying differently on each side do not pull the zip off the body', () => {
  expectNear(guessZip(garment(uneven)).zip, COLLAR, HEM, 0.03)
})
test('the zip follows a jacket that lies tilted', () => {
  for (const degrees of [-12, 5, 12]) for (const shape of [straight, longSleeves]) {
    const [top, bottom] = turn([COLLAR, HEM], degrees)
    expectNear(guessZip(garment(turn(shape, degrees))).zip, top, bottom)
  }
})
test('a clear line close to the middle is taken as the zip', () => {
  const { zip, body } = guessZip(garment(straight, [[264, 80], [259, 420]]))
  expectNear(zip, [264, 82], [259, 419], 0.008)
  expectNear(body.axis, COLLAR, HEM, 0.01)
})
test('a line far from the middle, a faint one or a crooked one is not', () => {
  for (const line of [[[310, 80], [310, 420]], [[290, 80], [215, 420]]] as [Point, Point][])
    expectNear(guessZip(garment(straight, line)).zip, COLLAR, HEM, 0.012)
  expectNear(guessZip(garment(straight, [[262, 80], [262, 420]], 2)).zip, COLLAR, HEM, 0.01)
})
test('says how wide the body is, without the sleeves', () => {
  expect(guessZip(garment(straight)).body.half).toBeCloseTo(90 / SIZE, 1)
  expect(guessZip(garment(longSleeves)).body.half).toBeLessThan(0.21)
})
test('a picture with no outline still gets a zip down the middle', () => {
  const zip = { top: { x: 0.5, y: 0 }, bottom: { x: 0.5, y: 1 } }
  expect(guessZip({ data: new Uint8ClampedArray(40 * 40 * 4), width: 40, height: 40 }).zip).toEqual(zip)
  expect(guessZip({ data: new Uint8ClampedArray(4).fill(255), width: 1, height: 1 }).zip.bottom.y).toBeGreaterThan(0)
})

const mirror = (points: Point[]): Point[] => points.map(([x, y]) => [SIZE - x, y])
/** Jackets that lie upright but uneven. The zip of every one runs from (250, 80 or so) to (250, 420). */
const awkward: Record<string, Point[]> = {
  'one sleeve against the body, the other apart':
    [[205, 80], [295, 80], [375, 130], [430, 370], [380, 380], [340, 210], [340, 420], [160, 420], [160, 390], [112, 385], [125, 130]],
  'one sleeve against the body, the other out to the side':
    [[205, 80], [295, 80], [375, 130], [480, 260], [450, 300], [340, 220], [340, 420], [160, 420], [160, 390], [112, 385], [125, 130]],
  'both sleeves against the body': [[205, 80], [295, 80], [375, 130], [388, 385], [340, 390], [340, 420], [160, 420], [160, 390], [112, 385], [125, 130]],
  'a hood flopped to one side':
    [[215, 95], [120, 85], [110, 20], [230, 12], [295, 80], [375, 130], [430, 370], [380, 380], [340, 210], [340, 420], [160, 420], [160, 210], [120, 380], [70, 370], [125, 130]],
  'a hem wider than the chest': [[205, 80], [295, 80], [375, 130], [440, 330], [395, 345], [330, 200], [365, 420], [135, 420], [170, 200], [105, 345], [60, 330], [125, 130]],
}
const upright: Zip = { top: { x: 0.5, y: 0.17 }, bottom: { x: 0.5, y: 0.838 } }
/** The closest that "Move it" gets to a zip, sliding it and pulling its ends the way a person would. */
function reach(from: ReturnType<typeof guessZip>, want: Zip) {
  let { zip } = from
  for (let i = 0; i < 6; i++) {
    zip = slideZip(zip, from.body, (want.top.x + want.bottom.x - zip.top.x - zip.bottom.x) / 2)
    zip = moveEnd(zip, from.body, 'bottom', want.bottom)
    zip = moveEnd(zip, from.body, 'top', want.top)
  }
  return zip
}
const off = (a: Zip, b: Zip) => Math.max(Math.abs(a.top.x - b.top.x), Math.abs(a.bottom.x - b.bottom.x))

for (const [name, shape] of Object.entries(awkward)) {
  test(`${name}: the guess runs straight down the middle, and "Move it" reaches the zip`, () => {
    for (const outline of [shape, mirror(shape)]) {
      const guess = guessZip(garment(outline))
      expect(off(guess.zip, upright)).toBeLessThan(0.04)
      expect(Math.abs(guess.zip.top.x - guess.zip.bottom.x)).toBeLessThan(0.02)
      expect(off(reach(guess, upright), upright)).toBeLessThan(0.01)
    }
  })
}
test('a jacket lying at a steep angle is followed too', () => {
  for (const degrees of [-30, -20, 20, 30]) {
    const [top, bottom] = turn([COLLAR, HEM], degrees)
    const want = { top: { x: top[0] / SIZE, y: top[1] / SIZE }, bottom: { x: bottom[0] / SIZE, y: bottom[1] / SIZE } }
    const guess = guessZip(garment(turn(straight, degrees)))
    expectNear(guess.zip, top, bottom, 0.04)
    expect(off(reach(guess, want), want)).toBeLessThan(0.01)
  }
})
test('a hood is not part of the zip, and the top can be put where the hood ends', () => {
  const hood: Point[] = [[205, 170], [195, 90], [215, 30], [285, 30], [305, 90], [295, 170], [375, 200], [430, 420], [380, 430], [340, 270], [340, 470], [160, 470], [160, 270], [120, 430], [70, 420], [125, 200]]
  const guess = guessZip(garment(hood))
  expectNear(guess.zip, [250, 170], [250, 469], 0.05)
  const want = { top: { x: 0.5, y: 0.38 }, bottom: { x: 0.5, y: 0.93 } }
  expect(reach(guess, want).top.y).toBeCloseTo(0.38)
})
