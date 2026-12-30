import { expect, test } from 'vitest'
import { type Point, SIZE, garment, straight, turn } from '../test/garment'
import { solid } from '../test/pixels'
import { findFit } from './outline'

/** Two shoulder points with the neckline between them, short sleeves, and a hem from (160, 420) to (340, 420). */
const tee: Point[] = [[200, 80], [225, 110], [275, 110], [300, 80], [410, 130], [380, 200], [340, 180], [340, 420], [160, 420], [160, 180], [120, 200], [90, 130]]
const trousers: Point[] = [[190, 60], [310, 60], [350, 440], [270, 440], [250, 160], [230, 440], [150, 440]]
const flared: Point[] = [[200, 60], [300, 60], [370, 440], [285, 440], [250, 170], [215, 440], [130, 440]]
/** As drawn for the demo: wide legs far apart. */
const wideLegs: Point[] = [[150, 57], [350, 57], [392, 443], [288, 443], [252, 175], [213, 443], [108, 443]]
const hoody: Point[] = [[205, 170], [195, 90], [215, 30], [285, 30], [305, 90], [295, 170], [375, 200], [430, 420], [380, 430], [340, 270], [340, 470], [160, 470], [160, 270], [120, 430], [70, 420], [125, 200]]
const part = (n: number) => n / SIZE

test('a shirt has its neckline, its width and its hem measured', () => {
  const fit = findFit(garment(tee))!
  expect(fit.tilt).toBe(0)
  expect(fit.neck!.x).toBeCloseTo(0.5, 2)
  expect(Math.abs(fit.neck!.y - part(80))).toBeLessThan(0.01)
  expect(Math.abs(fit.neck!.width - part(110))).toBeLessThan(0.06)
  expect(Math.abs(fit.neck!.depth - part(30))).toBeLessThan(0.015)
  expect(Math.abs(fit.chest - part(180))).toBeLessThan(0.02)
  expect(fit.hem.x).toBeCloseTo(0.5, 2)
  expect(Math.abs(fit.hem.y - part(420))).toBeLessThan(0.01)
  expect(Math.abs(fit.hem.width - part(180))).toBeLessThan(0.02)
})
test('the tilt is found to within a degree or so, and the places turn along', () => {
  for (const shape of [tee, straight, trousers, flared]) for (const degrees of [-15, -7, 4, 15]) {
    const fit = findFit(garment(turn(shape, degrees)))!
    expect(Math.abs(fit.tilt - degrees)).toBeLessThan(1.3)
  }
  const [[x, y]] = turn([[250, 80]], 15), { neck } = findFit(garment(turn(tee, 15)))!
  expect(Math.abs(neck!.x - part(x))).toBeLessThan(0.015)
  expect(Math.abs(neck!.y - part(y))).toBeLessThan(0.015)
})
test('straight trousers with legs far apart stay straight', () => {
  expect(findFit(garment(wideLegs))!.tilt).toBe(0)
  expect(findFit(garment(turn(wideLegs, 10)))!.tilt).toBeGreaterThan(8.9)
})
test('a collar has its neckline at the top of the collar, and a hood at the shoulders', () => {
  expect(Math.abs(findFit(garment(straight))!.neck!.y - part(80))).toBeLessThan(0.01)
  expect(Math.abs(findFit(garment(hoody))!.neck!.y - part(185))).toBeLessThan(0.05)
  expect([straight, hoody].map((shape) => findFit(garment(shape))!.neck!.hood)).toEqual([0, expect.closeTo(0.29, 1)])
})
// Everyday clothes, each with the height of its neckline and the depth of the dip in it.
const mirrored = (half: Point[]): Point[] => [...half, ...half.map(([x, y]): Point => [500 - x, y]).reverse()]
const everyday: Record<string, [Point[], top: number, depth: number]> = {
  'a tank': [mirrored([[250, 160], [225, 150], [215, 80], [190, 80], [180, 150], [155, 175], [155, 420]]), 80, 80],
  'a strappy top': [mirrored([[250, 170], [205, 160], [203, 70], [196, 70], [190, 165], [160, 190], [160, 420]]), 70, 100],
  'a deep V-neck': [mirrored([[250, 245], [205, 80], [120, 120], [90, 220], [125, 235], [160, 190], [160, 420]]), 80, 165],
  'a turtleneck': [mirrored([[210, 60], [205, 125], [120, 160], [80, 400], [115, 410], [160, 250], [160, 440]]), 60, 0],
  'a wide crop top': [mirrored([[250, 185], [200, 170], [70, 210], [60, 270], [110, 275], [120, 250], [120, 340]]), 170, 15],
  'a dress with straps': [mirrored([[250, 130], [215, 120], [210, 50], [200, 50], [195, 125], [185, 140], [195, 230], [100, 460]]), 50, 80],
}
for (const [name, [shape, top, depth]] of Object.entries(everyday)) test(`${name} has its neckline at the top, and no hood`, () => {
  for (const degrees of [0, 8]) {
    const { neck } = findFit(garment(turn(shape, degrees)))!, [[, y]] = turn([[250, top]], degrees)
    expect(neck.hood).toBe(0)
    expect(Math.abs(neck.y - part(y))).toBeLessThan(0.02)
    expect(Math.abs(neck.depth - part(depth))).toBeLessThan(0.04)
  }
})
test('a deep neckline is as wide as the opening between its sides, not as the shoulders beside it', () => {
  for (const [name, wide] of [['a deep V-neck', 90], ['a tank', 70]] as const) expect(Math.abs(findFit(garment(everyday[name][0]))!.neck.width - part(wide))).toBeLessThan(0.025)
})
test('a top without shoulders has its neckline in the middle of its upper edge', () => {
  const { neck } = findFit(garment([[160, 80], [250, 95], [340, 80], [340, 420], [160, 420]]))!
  expect(neck.x).toBeCloseTo(0.5, 1)
  expect(Math.abs(neck.y - part(95))).toBeLessThan(0.015)
})
test('a tilted jacket with one sleeve folded over the body is still laid straight', () => {
  const folded: Point[] = [[205, 80], [295, 80], [375, 130], [430, 370], [380, 380], [340, 210], [340, 420], [160, 420], [160, 215], [125, 130]]
  const lowSleeve: Point[] = [[205, 80], [295, 80], [375, 130], [430, 370], [380, 380], [340, 210], [340, 420], [160, 420], [160, 330], [135, 300], [125, 130]]
  for (const shape of [folded, lowSleeve]) for (const degrees of [-12, 8, 12]) expect(Math.abs(findFit(garment(turn(shape, degrees)))!.tilt - degrees)).toBeLessThan(2.5)
})
test('a swept skirt or curved legs do not make a garment look tilted', () => {
  const swept: Point[] = [[200, 60], [300, 60], [310, 200], [420, 430], [330, 445], [170, 425], [190, 200]]
  const further: Point[] = [[200, 60], [300, 60], [312, 200], [460, 420], [400, 445], [200, 430], [185, 200]]
  const legs: Point[] = [[190, 60], [310, 60], [345, 250], [430, 430], [350, 450], [262, 200], [280, 445], [200, 445], [175, 250]]
  for (const shape of [swept, further, legs, further.map(([x, y]): Point => [500 - x, y])]) expect(findFit(garment(shape))!.tilt).toBe(0)
})
test('a photo with nothing cut out, an empty one and a crooked blob are not measured', () => {
  expect(findFit(solid(300, 400, [90, 90, 90, 255]))).toBeNull()
  expect(findFit(solid(300, 400, [0, 0, 0, 0]))).toBeNull()
  expect(findFit(garment([[50, 50], [120, 40], [180, 300], [450, 380], [440, 460], [60, 330]]))).toBeNull()
})
