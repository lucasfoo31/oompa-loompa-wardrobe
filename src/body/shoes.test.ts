import { describe, expect, it } from 'vitest'
import { BODY } from './shape'
import { shoe } from './shoes'

describe('the shoes', () => {
  it.each(Object.entries(BODY))('are a shoe size that fits the foot and stand on the floor (%s)', (_, shape) => {
    const { part } = shoe(shape), side = (c: number) => { const v = part.position.filter((_, i) => i % 3 === c); return [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))] }
    const [back, front] = side(2), [low, high] = side(1)
    expect(front - back).toBeGreaterThan(shape.foot * 1.05)
    expect(front - back).toBeLessThan(shape.foot * 1.2)
    expect(low).toBeGreaterThan(-0.002)
    expect(low).toBeLessThan(0.003)
    expect(high).toBeGreaterThan(shape.foot * 0.35)
  })

  it('has a thick sole that is solid from side to side, and room for the foot above it', () => {
    const { field } = shoe(BODY.loompa)
    for (const x of [-0.03, 0, 0.03]) expect(field(x, 0.018, 0.1)).toBeLessThan(0)
    expect(field(0, 0.1, 0)).toBeGreaterThan(0)
    expect(field(0, 0.05, 0.13)).toBeLessThan(0)
  })
})
