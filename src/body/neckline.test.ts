import { describe, expect, it } from 'vitest'
import { HALVES, paint, whole } from './drawn'
import { findLandmarks } from './landmarks'
import { findNeckline } from './neckline'

/** A tee photo where the inside of the back is a little darker than the front, with a neck opening of the given shape. */
function photo(depth: number, round: number, contrast = 30) {
  const d = paint(whole(HALVES.tee)), l = findLandmarks('top', d.mask, d.width, d.height)
  if ('problem' in l) throw new Error(l.problem)
  const wide = (l.sides[0].neck[0] - l.sides[1].neck[0]) / 2, y0 = (l.sides[0].neck[1] + l.sides[1].neck[1]) / 2, data = new Uint8ClampedArray(d.width * d.height * 4)
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) {
    const i = y * d.width + x
    if (!d.mask[i]) continue
    const [px, py] = l.fromPhoto([x, y]), t = px / wide, inside = Math.abs(t) < 1 && py - y0 < depth * wide * Math.sqrt(1 - t * t) ** round
    data.set([200 - (inside ? contrast : 0), 200 - (inside ? contrast : 0), 195, 255], i * 4)
  }
  return findNeckline({ data, width: d.width, height: d.height }, l)
}

describe('the neck opening', () => {
  it('is found where the inside of the back stops', () => {
    expect(photo(1.4, 1).depth).toBeCloseTo(1.4, 0.7)
    expect(photo(1.1, 1).depth).toBeLessThan(1.3)
  })
  it('is known to be a V when it is one', () => {
    const v = photo(1.9, 1.9), crew = photo(1.3, 1)
    expect(v.depth).toBeGreaterThan(1.65)
    expect(v.round).toBeGreaterThan(crew.round)
  })
  it('falls back to a normal crew neck when nothing can be seen', () => {
    const n = photo(1.4, 1, 0)
    expect(n.depth).toBeGreaterThan(1.1)
    expect(n.depth).toBeLessThan(1.5)
    expect(n.round).toBe(1)
  })
})
