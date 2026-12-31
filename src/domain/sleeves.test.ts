import { expect, test } from 'vitest'
import { type Point, SIZE, garment, straight, turn } from '../test/garment'
import { findFit } from './outline'
import { findSleeves } from './sleeves'

const tee: Point[] = [[200, 80], [225, 110], [275, 110], [300, 80], [410, 130], [380, 200], [340, 180], [340, 420], [160, 420], [160, 180], [120, 200], [90, 130]]
const boxy: Point[] = [[200, 80], [225, 100], [275, 100], [300, 80], [360, 110], [430, 230], [340, 260], [340, 420], [160, 420], [160, 260], [70, 230], [140, 110]]
const vest: Point[] = [[180, 80], [215, 80], [230, 150], [270, 150], [285, 80], [320, 80], [340, 170], [340, 420], [160, 420], [160, 170]]
const of = (shape: Point[]) => { const photo = garment(shape); return findSleeves(photo, findFit(photo)!) }
const near = (p: { x: number; y: number }, x: number, y: number, far = 14) => {
  expect(Math.abs(p.x * SIZE - x)).toBeLessThan(far)
  expect(Math.abs(p.y * SIZE - y)).toBeLessThan(far)
}

test('finds where short sleeves leave the body, and how far out they go', () => {
  const small = of(tee)!, large = of(boxy)!
  near(small.right.pit, 340, 190, 20)
  near(small.right.tip, 410, 130)
  near(small.left.tip, 90, 130)
  near(large.left.pit, 160, 258)
  near(large.left.tip, 70, 230)
  near(large.right.tip, 430, 230)
  near(small.right.low, 380, 200, 16)
  near(large.left.low, 160, 258, 16) // this opening ends at the body
  for (const { left, right } of [small, large]) {
    expect(left.shoulder.y * SIZE).toBeLessThan(120)
    expect(right.wide * SIZE).toBeCloseTo(left.wide * SIZE, -1)
  }
  expect(small.right.wide * SIZE).toBeGreaterThan(60)
})
test('finds where long sleeves leave the body, and where their cuffs end', () => {
  const { left, right } = of(straight)!
  near(right.pit, 340, 212, 20)
  near(left.pit, 160, 212, 20)
  expect(Math.abs(right.end.y * SIZE - 380)).toBeLessThan(12)
  expect(right.end.x * SIZE).toBeGreaterThan(370)
  expect(left.end.x * SIZE).toBeLessThan(130)
})
test('a vest has no sleeves, and one that lies at an angle is not measured', () => {
  expect(of(vest)).toBeNull()
  const leaning = garment(turn(tee, 15))
  expect(findSleeves(leaning, findFit(leaning)!)).toBeNull()
})
