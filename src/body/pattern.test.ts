import { describe, expect, it } from 'vitest'
import { HALVES, paint, whole } from './drawn'
import { triangulate } from './delaunay'
import { type Landmarks, findLandmarks } from './landmarks'
import type { P2 } from './outline'
import { cutPattern, refine, sew } from './pattern'
import { BODY } from './shape'
import { garmentScale, garmentSize } from './sizing'
import type { ItemType } from '../domain/types'

const marks = (type: ItemType, half: P2[], tilt = 0) => {
  const d = paint(whole(half), tilt), l = findLandmarks(type, d.mask, d.width, d.height)
  if ('problem' in l) throw new Error(l.problem)
  return l
}
const stretched = (l: Landmarks, k: number): Landmarks => {
  const f = ([x, y]: P2): P2 => [x * k, y]
  return { ...l, sides: l.sides.map((s) => ({ ...s, neck: f(s.neck), armpit: s.armpit && f(s.armpit), hem: f(s.hem), cuff: s.cuff && (s.cuff.map(f) as [P2, P2]), lines: Object.fromEntries(Object.entries(s.lines).map(([n, p]) => [n, p.map(f)])) as typeof s.lines })) as Landmarks['sides'] }
}

describe('the size of a garment', () => {
  it('gives a T-shirt the length and width of a real one', () => {
    // A Uniqlo U crew neck in M: 71.8 cm long and 55.9 cm wide, laid flat.
    const l = marks('top', HALVES.tee), scale = garmentScale('top', l, BODY.loompa)
    expect(560 * scale).toBeGreaterThan(0.66)
    expect(560 * scale).toBeLessThan(0.77)
    expect(430 * scale).toBeGreaterThan(0.48)
    expect(430 * scale).toBeLessThan(0.6)
  })
  it('sizes a top with hanging sleeves by those sleeves, because they hide part of its chest', () => {
    const at = (squeeze: number) => { const l = marks('jumper', HALVES.longHanging.map(([x, y]): P2 => [x < 210 && y > 400 ? x * squeeze : x, y])); return garmentScale('jumper', l, BODY.loompa) }
    expect(at(0.8) / at(1)).toBeCloseTo(1, 1)
    const l = marks('jumper', HALVES.longHanging), sleeve = l.sides[0].neck[0] + l.sides[0].lines.outer.reduce((sum, p, i, all) => sum + (i ? Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) : 0), 0)
    expect(l.hanging).toBe(true)
    expect(marks('jumper', HALVES.longSleeve).hanging).toBe(false)
    const long = sleeve * garmentScale('jumper', l, BODY.loompa)
    expect(Math.abs(long - BODY.loompa.shoulders / 2 - BODY.loompa.arm)).toBeLessThan(0.08)
  })
  it('keeps a boxy T-shirt boxy: wider for its length than a slim one, and shorter', () => {
    const slim = marks('top', HALVES.tee), boxy = stretched(slim, 1.3), a = garmentScale('top', slim, BODY.loompa), b = garmentScale('top', boxy, BODY.loompa)
    expect(430 * 1.3 * b).toBeGreaterThan(430 * a * 1.1)
    expect(560 * b).toBeLessThan(560 * a)
  })
  it('follows the owner, so clothes of the taller person are bigger', () => {
    for (const [type, half] of [['top', HALVES.tee], ['bottom', HALVES.trousers], ['jumper', HALVES.longSleeve]] as const) {
      const l = marks(type, half)
      expect(garmentScale(type, l, BODY.loompa)).toBeGreaterThan(garmentScale(type, l, BODY.oompa) * 1.05)
    }
  })
  it('gives trousers legs that reach the floor and shorts that do not', () => {
    const long = 760 * garmentScale('bottom', marks('bottom', HALVES.trousers), BODY.loompa), short = 330 * garmentScale('bottom', marks('bottom', HALVES.shorts), BODY.loompa)
    expect(long).toBeGreaterThan(1)
    expect(long).toBeLessThan(1.16)
    expect(short).toBeGreaterThan(0.4)
    expect(short).toBeLessThan(0.65)
  })
})

describe('the fit of a top', () => {
  const l = marks('top', HALVES.tee), own = BODY.loompa, wide = (s: ReturnType<typeof garmentSize>) => 430 * s.scale * s.widen * s.room
  it('goes round the chest closely, normally or widely, as its owner said', () => {
    const [tight, normal, baggy] = (['tight', null, 'baggy'] as const).map((cut) => wide(garmentSize('top', l, own, cut)) / (own.chest / 2))
    expect(tight).toBeGreaterThan(1)
    expect(tight).toBeLessThan(1.06)
    expect(normal).toBeGreaterThan(1.07)
    expect(baggy).toBeGreaterThan(1.3)
  })
  it('is wide enough for a normal fit when the picture was drawn too slim', () => {
    const slim = stretched(l, 0.8)
    expect((430 * 0.8 * ((s) => s.scale * s.widen * s.room)(garmentSize('top', slim, own, null))) / (own.chest / 2)).toBeGreaterThan(1.07)
  })
  it('has short sleeves that sit close to a strong arm, and never too narrow for whoever wears it', () => {
    const strong = { ...own, upperArm: 0.42 }, flat = (cut: 'tight' | null, wearer = strong) => garmentSize('top', l, strong, cut, wearer).snug! / (wearer.upperArm / 2)
    expect(flat('tight')).toBeCloseTo(1.03, 1)
    expect(flat(null)).toBeLessThan(1.1)
    expect(garmentSize('top', l, BODY.oompa, 'tight', strong).snug! / 0.21).toBeGreaterThanOrEqual(1.02)
    expect(garmentSize('top', l, own, 'baggy').snug).toBeNull()
  })
  it('stretches round someone bigger than its owner', () => {
    const big = { ...own, chest: 1.25 }
    expect(wide(garmentSize('top', l, BODY.oompa, 'tight', big)) / (big.chest / 2)).toBeGreaterThan(0.97)
  })
  it('gets wider at the chest and not at the neck, and its sleeves keep their length', () => {
    const cut = (room: number) => cutPattern(l, { scale: 0.00128, widen: 1, room, perspective: 0, rise: 0.31, sleeve: 0.58, neckline: { depth: 1.1, round: 1 } }).front
    const at = (p: ReturnType<typeof cut>, name: string) => p.find((e) => e.name === name)!.at, a = cut(1), b = cut(1.25)
    expect(b[0].at[0][0]).toBeCloseTo(a[0].at[0][0], 3)
    expect(at(b, 'side')[0][0] / at(a, 'side')[0][0]).toBeCloseTo(1.25, 1)
    expect(at(b, 'cuff')[0][0] - at(b, 'side')[0][0]).toBeCloseTo(at(a, 'cuff')[0][0] - at(a, 'side')[0][0], 1)
  })
  it('leaves trousers alone, because their waist tells how big the rest is', () => {
    const t = marks('bottom', HALVES.trousers)
    expect(garmentSize('bottom', t, own, 'baggy')).toEqual(garmentSize('bottom', t, own, null))
  })
})

describe('triangles', () => {
  it('cover a set of points without gaps or overlaps', () => {
    const points: P2[] = []
    for (let j = 0; j < 12; j++) for (let i = 0; i < 15; i++) points.push([i + (j & 1) / 2 + Math.sin(i * 7 + j) * 0.1, j * 0.87])
    const t = triangulate(points)
    let area = 0
    for (let i = 0; i < t.length; i += 3) {
      const [a, b, c] = [points[t[i]], points[t[i + 1]], points[t[i + 2]]], s = ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
      expect(s).toBeGreaterThan(0)
      area += s
    }
    const count = 2 * points.length - 2
    expect(t.length / 3).toBeGreaterThan(count * 0.8)
    expect(area).toBeGreaterThan(14 * 11 * 0.87 * 0.97)
    expect(area).toBeLessThan(15 * 11 * 0.87 * 1.03)
  })
})

describe('the pattern', () => {
  const made = (type: ItemType, half: P2[], tilt = 0) => {
    const l = marks(type, half, tilt), scale = garmentScale(type, l, BODY.loompa), pattern = cutPattern(l, { scale, widen: 1, perspective: 0, rise: 0.31, sleeve: 0.58, neckline: { depth: 1.1, round: 1 } })
    return { pattern, cloth: sew(pattern, 0.03), l }
  }
  it.each([['top', 'tee', 6], ['jacket', 'longSleeve', -5], ['bottom', 'trousers', 3], ['bottom', 'skirt', 0], ['dress', 'dress', 0], ['top', 'vest', 2]] as const)('is the same left and right for a %s (%s)', (type, name, tilt) => {
    const { pattern } = made(type, HALVES[name], tilt)
    for (const panel of [pattern.front, pattern.back]) {
      const all = panel.flatMap((e) => e.at)
      for (const [x, y] of all.filter((_, i) => i % 9 === 0)) expect(Math.min(...all.map((p) => Math.hypot(p[0] + x, p[1] - y)))).toBeLessThan(0.012)
    }
  })
  it('is sewn at the sides and open at the neck, cuffs and hem', () => {
    const { cloth } = made('top', HALVES.tee), use = new Map<string, number>()
    for (const t of [cloth.front, cloth.back]) for (let i = 0; i < t.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = t[i + e], b = t[i + ((e + 1) % 3)], k = a < b ? `${a},${b}` : `${b},${a}`
      use.set(k, (use.get(k) ?? 0) + 1)
    }
    const loose = [...use].filter(([, n]) => n === 1).map(([k]) => k.split(',').map(Number)), next = new Map<number, number[]>()
    for (const [a, b] of loose) { next.set(a, [...(next.get(a) ?? []), b]); next.set(b, [...(next.get(b) ?? []), a]) }
    let rings = 0
    const seen = new Set<number>()
    for (const start of next.keys()) if (!seen.has(start)) { rings++; const q = [start]; while (q.length) { const p = q.pop()!; if (seen.has(p)) continue; seen.add(p); q.push(...next.get(p)!) } }
    expect(rings).toBe(4) // neck, two cuffs, hem
    expect([...use.values()].every((n) => n <= 2)).toBe(true)
  })
  it('does not sew the front hem to the back hem', () => {
    for (const [type, name] of [['top', 'tee'], ['bottom', 'skirt'], ['dress', 'dress']] as const) {
      const { cloth } = made(type, HALVES[name]), hem = cloth.rim.flatMap((r, i) => (r === 'hem' && cloth.side[i] === 0 ? [i] : []))
      expect(hem.length, name).toBe(2) // only where the side seams end
    }
  })
  it('lays long sleeves out straight, away from the body, however they lay in the photo', () => {
    const { pattern } = made('jumper', HALVES.longSleeve), side = pattern.front.find((e) => e.name === 'side')!.at, inner = pattern.front.find((e) => e.name === 'inner')!.at, cuff = pattern.front.find((e) => e.name === 'cuff')!.at
    expect(cuff[0][0]).toBeGreaterThan(side[0][0] + 0.25)
    for (const p of inner.slice(0, -4)) expect(p[0]).toBeGreaterThan(side[0][0])
  })
  it('gives short sleeves room for an arm, even when folds make them look thin', () => {
    const thin: P2[] = [[0, 12], [80, 0], [175, 40], [310, 130], [262, 190], [215, 180], [212, 560], [0, 566]], { pattern } = made('top', thin)
    const cuff = pattern.front.find((e) => e.name === 'cuff')!.at, side = pattern.front.find((e) => e.name === 'side')!.at
    expect(Math.hypot(cuff[0][0] - cuff[63][0], cuff[0][1] - cuff[63][1])).toBeGreaterThan(side[0][0] * 0.55)
  })
  it('opens a zip: two loose edges down the front, sewn nowhere', () => {
    const { pattern } = made('jacket', HALVES.longSleeve), shut = sew(pattern, 0.024), open = refine(sew(pattern, 0.024, true))
    const loose = (c: typeof shut) => c.slit.filter(Boolean).length, hems = (c: typeof shut) => c.rim.filter((r, i) => r === 'hem' && c.side[i] === 1 && Math.abs(c.flat[i][0]) < 1e-6).length
    expect(loose(shut)).toBe(0)
    expect(loose(open)).toBeGreaterThan(40)
    expect([hems(shut) < 2, hems(open)]).toEqual([true, 2])
    for (let step = 0.02; step < 0.03; step += 0.0007) expect(hems(sew(pattern, step, true)), `${step}`).toBe(2) // odd and even numbers of points
    // No triangle joins the two halves.
    for (let t = 0; t < open.front.length; t += 3) { const s = [0, 1, 2].map((e) => open.slit[open.front[t + e]]); expect(s.includes(1) && s.includes(-1)).toBe(false) }
  }, 20000)
  it('cuts the front neck lower than the back', () => {
    const { pattern } = made('top', HALVES.tee), low = (p: typeof pattern.front) => Math.min(...p.filter((e) => e.name === 'neck').flatMap((e) => e.at.map((q) => q[1])))
    expect(low(pattern.front)).toBeLessThan(low(pattern.back) - 0.04)
    expect(low(pattern.back)).toBeLessThan(-0.008)
  })
  it('takes each point of the cloth from the matching place in the photo', () => {
    const { cloth, l } = made('top', HALVES.tee, 5), hem = l.toPhoto(l.sides[0].hem)
    let best = 9e9
    cloth.uvFront.forEach((uv) => { best = Math.min(best, Math.hypot(uv[0] - hem[0], uv[1] - hem[1])) })
    expect(best).toBeLessThan(14)
  })
})
