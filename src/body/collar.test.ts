import { describe, expect, it } from 'vitest'
import { collar } from './collar'
import { HALVES, paint, whole } from './drawn'
import { findLandmarks } from './landmarks'
import { cutPattern, sew } from './pattern'

function tee() {
  const d = paint(whole(HALVES.tee)), l = findLandmarks('top', d.mask, d.width, d.height)
  if ('problem' in l) throw new Error(l.problem)
  const cloth = sew(cutPattern(l, { scale: 0.00128, widen: 1, perspective: 0, rise: 0.27, sleeve: 0.58, neckline: { depth: 1.3, round: 1 } }), 0.02), position = new Float32Array(cloth.flat.length * 3), normal = new Float32Array(position.length)
  cloth.flat.forEach(([x, y], i) => { position.set([x, y, cloth.side[i] * 0.01], i * 3); normal[i * 3 + 2] = cloth.side[i] || 1 })
  return collar({ cloth, position }, normal, new Float32Array(cloth.flat.length).fill(1), 0.018)
}

describe('the collar', () => {
  it('is a closed band round the neck that stands a little off the cloth', () => {
    const c = tee(), xs = Array.from(c.position).filter((_, i) => i % 3 === 0), zs = Array.from(c.position).filter((_, i) => i % 3 === 2)
    expect(Math.max(...xs)).toBeLessThan(0.16)
    expect(Math.max(...zs)).toBeGreaterThan(0.0112)
    expect(Math.min(...zs)).toBeLessThan(-0.0112)
    expect(c.position.every(Number.isFinite)).toBe(true)
  })
  it('has ribs', () => {
    expect(new Set(Array.from(tee().shade, (s) => s.toFixed(2))).size).toBeGreaterThan(1)
  })
})
