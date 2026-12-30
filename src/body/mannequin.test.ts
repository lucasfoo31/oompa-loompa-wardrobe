import { describe, expect, it } from 'vitest'
import { bodyField, girthAt, skeleton, trunkField } from './mannequin'
import { mannequin } from './figure'
import { POSES } from './poses'
import { BODY, type BodyShape } from './shape'

const near = (value: number, target: number, share: number) => {
  expect(value).toBeGreaterThan(target * (1 - share))
  expect(value).toBeLessThan(target * (1 + share))
}
const people = Object.entries(BODY)

describe('the mannequin', () => {
  it('has a head and neck in one smooth piece, and can be made without a head', () => {
    for (const shape of Object.values(BODY)) {
      const s = skeleton(shape, POSES.standing), whole = mannequin(shape, POSES.standing).parts[0].position, none = mannequin(shape, POSES.standing, null).parts[0].position
      const top = (p: Float32Array) => p.reduce((m, v, i) => (i % 3 === 1 ? Math.max(m, v) : m), 0), wideAt = (h: number) => { let w = 0; for (let i = 0; i < whole.length; i += 3) if (Math.abs(whole[i + 1] - h) < 0.006 && Math.abs(whole[i]) < 0.1) w = Math.max(w, whole[i]); return w }
      near(top(whole), s.headTop, 0.01)
      expect(top(none)).toBeLessThan(s.neck[1] + 0.03)
      // Across the join the neck changes width only very slowly.
      for (let h = -0.004; h < 0.03; h += 0.006) expect(Math.abs(wideAt(s.neck[1] + h) - wideAt(s.neck[1] + h + 0.006))).toBeLessThan(0.0022)
      // An adult head is about an eighth of the height.
      expect(shape.height / shape.head).toBeGreaterThan(7.5)
    }
  }, 20000)
  it.each(people)('measures what its body shape says (%s)', (_, shape) => {
    const s = skeleton(shape, POSES.standing)
    near(girthAt(shape, 'chest'), shape.chest, 0.03)
    near(girthAt(shape, 'waist'), shape.waist, 0.03)
    near(girthAt(shape, 'hip'), shape.hip, 0.03)
    near(s.headTop - s.floor, shape.height, 0.01)
    near(s.crotch - s.floor, shape.inseam, 0.02)
    for (const arm of [s.left, s.right]) {
      const length = Math.hypot(...arm.shoulder.map((v, i) => v - arm.elbow[i])) + Math.hypot(...arm.elbow.map((v, i) => v - arm.wrist[i]))
      near(length, shape.arm, 0.01)
    }
  })

  it('changes only what it is told to change', () => {
    const base = BODY.loompa, wider: BodyShape = { ...base, waist: base.waist + 0.1 }
    near(girthAt(wider, 'waist'), base.waist + 0.1, 0.03)
    near(girthAt(wider, 'hip'), base.hip, 0.03)
    expect(skeleton(wider, POSES.standing).headTop).toBeCloseTo(skeleton(base, POSES.standing).headTop, 5)
  })

  it.each(people)('is solid inside and empty outside (%s)', (_, shape) => {
    const s = skeleton(shape, POSES.standing), d = bodyField(shape, s)
    expect(d(0, s.crotch + 0.2, 0)).toBeLessThan(-0.05)
    expect(d(...s.left.elbow)).toBeLessThan(0)
    expect(d(...s.right.knee)).toBeLessThan(0)
    expect(d(0, s.crotch - 0.15, 0)).toBeGreaterThan(0)
    expect(d(0.6, 1, 0)).toBeGreaterThan(0.1)
  })

  it.each(people)('is the same on both sides when standing (%s)', (_, shape) => {
    const d = bodyField(shape, skeleton(shape, POSES.standing))
    for (const [x, y, z] of [[0.1, 1.2, 0.05], [0.2, 0.9, 0], [0.1, 0.4, -0.02]]) expect(d(x, y, z)).toBeCloseTo(d(-x, y, z), 6)
  })

  it('keeps its arms clear of a broad chest or waist', () => {
    for (const change of [{}, { chest: 1.12 }, { waist: 1 }, { chest: 1.12, waist: 1 }, { shoulders: 0.41 }]) {
      const shape = { ...BODY.loompa, ...change }, s = skeleton(shape, POSES.standing)
      expect(s.left.elbow[0] - shape.waist * 0.18, JSON.stringify(change)).toBeGreaterThan(0.055)
      expect(s.left.shoulder[0]).toBeGreaterThanOrEqual(shape.chest * 0.175)
    }
  })
  it('stands with both feet on the floor in any pose', () => {
    const s = skeleton(BODY.oompa, { ...POSES.standing, left: { ...POSES.standing.left, leg: { out: 0.1, forward: 0.4, shinOut: 0.1, shinForward: 0.1, toe: 0 } } })
    expect(Math.min(s.left.ankle[1], s.right.ankle[1])).toBeCloseTo(skeleton(BODY.oompa, POSES.standing).left.ankle[1], 3)
  })
})

it('a lean man is wider at the chest than at the hips, legs included', () => {
  const shape = { ...BODY.loompa, chest: 1.1, waist: 0.9, hip: 1.05 }, s = skeleton(shape, POSES.standing), span = s.shoulder - s.crotch
  const half = (field: ReturnType<typeof bodyField>, at: number) => { let x = 0; while (field(x, s.crotch + at * span, -0.01) < 0) x += 0.001; return x }
  // The arms hang beside the chest, so only the trunk counts there.
  expect(half(trunkField(shape, s), 0.76)).toBeGreaterThan(half(bodyField(shape, s, false), 0.1) + 0.004)
})
