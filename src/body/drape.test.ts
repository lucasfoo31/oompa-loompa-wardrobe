import { describe, expect, it } from 'vitest'
import { HALVES, paint, whole } from './drawn'
import { type Settled, dressOn, wearer } from './drape'
import { sample } from './field'
import { findLandmarks } from './landmarks'
import type { P2 } from './outline'
import { type Cutting, cutPattern } from './pattern'
import { POSES } from './poses'
import { BODY } from './shape'
import { garmentScale } from './sizing'
import type { ItemType, ProfileId } from '../domain/types'

function wear(type: ItemType, half: P2[], who: ProfileId, owner: ProfileId = who, more: Partial<Cutting> = {}): { settled: Settled; body: ReturnType<typeof wearer> } {
  const d = paint(whole(half)), l = findLandmarks(type, d.mask, d.width, d.height)
  if ('problem' in l) throw new Error(l.problem)
  const pattern = cutPattern(l, { scale: garmentScale(type, l, BODY[owner]), widen: 1, perspective: 0, rise: 0.27, sleeve: 0.58, neckline: { depth: 1, round: 1 }, ...more }), body = wearer(BODY[who], POSES.standing)
  return { settled: dressOn(pattern, type, body), body }
}
const heights = (s: Settled, rim: string) => s.cloth.rim.flatMap((r, i) => (r === rim ? [s.position[i * 3 + 1]] : []))
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length

describe('clothes on the body', () => {
  it.each(['loompa', 'oompa'] as const)('rest on the outside of the body and do not stretch (%s)', (who) => {
    for (const [type, half] of [['top', HALVES.tee], ['bottom', HALVES.trousers]] as const) {
      const { settled: { cloth, position: p }, body } = wear(type, half, who)
      let under = 0
      for (let i = 0; i < p.length; i += 3) if (sample(body.solid, p[i], p[i + 1], p[i + 2]) < -0.004) under++
      expect(under / (p.length / 3)).toBeLessThan(0.01)
      const strain: number[] = []
      for (let i = 0; i < cloth.front.length; i += 3) {
        const a = cloth.front[i], b = cloth.front[i + 1], rest = Math.hypot(cloth.flat[a][0] - cloth.flat[b][0], cloth.flat[a][1] - cloth.flat[b][1])
        strain.push(Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) / rest)
      }
      strain.sort((a, b) => a - b)
      // Cloth gives a little over the shoulders and hips, but most of it must keep its size.
      expect(strain[Math.floor(strain.length * 0.5)]).toBeLessThan(1.03)
      expect(strain[Math.floor(strain.length * 0.9)]).toBeLessThan(1.22)
    }
  }, 30000)

  it('hang where they should: tee over the waistband, trousers down to the shoes', () => {
    const tee = wear('top', HALVES.tee, 'loompa'), jeans = wear('bottom', HALVES.trousers, 'loompa'), { crotch, shoulder } = tee.body.skeleton
    expect(mean(heights(tee.settled, 'hem'))).toBeGreaterThan(crotch - 0.12)
    expect(mean(heights(tee.settled, 'hem'))).toBeLessThan(crotch + 0.08)
    expect(Math.min(...heights(tee.settled, 'neck'))).toBeGreaterThan(shoulder - 0.09)
    expect(mean(heights(jeans.settled, 'waist'))).toBeGreaterThan(mean(heights(tee.settled, 'hem')) + 0.08)
    expect(mean(heights(jeans.settled, 'cuff'))).toBeLessThan(0.12)
  }, 30000)

  it('keep the arms inside long sleeves', () => {
    const { settled: { cloth, position: p }, body } = wear('jumper', HALVES.longSleeve, 'loompa'), { elbow, wrist } = body.skeleton.left
    const cuffs = cloth.rim.flatMap((r, i) => (r === 'cuff' && p[i * 3] > 0 ? [i] : [])), at = [0, 1, 2].map((c) => mean(cuffs.map((i) => p[i * 3 + c])))
    const along = Math.min(1, Math.max(0, (at[1] - elbow[1]) / (wrist[1] - elbow[1]))), on = [0, 1, 2].map((c) => elbow[c] + (wrist[c] - elbow[c]) * along)
    expect(Math.hypot(at[0] - on[0], at[2] - on[2])).toBeLessThan(0.035)
    expect(at[1]).toBeLessThan(elbow[1] - 0.1)
  }, 30000)

  it('end above the shoe when the legs are slim, and above the floor when a skirt is long', () => {
    for (const [half, rim] of [[HALVES.slim, 'cuff'], [HALVES.longSkirt, 'hem']] as const) {
      const low = Math.min(...heights(wear('bottom', half, 'oompa').settled, rim))
      expect(low, rim).toBeGreaterThan(0.045)
      expect(low, rim).toBeLessThan(0.2)
    }
  }, 30000)

  it('keep a dress on the shoulders', () => {
    for (const half of [HALVES.waistDress, HALVES.slip]) {
      const { settled, body } = wear('dress', half, 'oompa')
      expect(Math.max(...heights(settled, 'neck'))).toBeGreaterThan(body.skeleton.shoulder - 0.05)
      expect(Math.min(...heights(settled, 'hem'))).toBeGreaterThan(0.03)
    }
  }, 30000)

  it('still fit when the body changes shape', () => {
    const kept = { ...BODY.loompa }
    try {
      for (const change of [{ chest: 1.12, waist: 0.98 }, { height: 1.7, inseam: 0.78 }, { shoulders: 0.52 }]) {
        Object.assign(BODY.loompa, kept, change)
        const { settled: { cloth, position: p }, body } = wear('top', HALVES.tee, 'loompa'), { shoulder, elbow } = body.skeleton.left
        const cuffs = cloth.rim.flatMap((r, i) => (r === 'cuff' && p[i * 3] > 0 ? [i] : [])), at = [0, 1, 2].map((c) => mean(cuffs.map((i) => p[i * 3 + c])))
        const along = (at[1] - shoulder[1]) / (elbow[1] - shoulder[1]), on = [0, 1, 2].map((c) => shoulder[c] + (elbow[c] - shoulder[c]) * along)
        expect(Math.hypot(at[0] - on[0], at[2] - on[2]), JSON.stringify(change)).toBeLessThan(0.05)
        expect(along).toBeGreaterThan(0.4)
      }
    } finally { Object.assign(BODY.loompa, kept) }
  }, 60000)

  it('leave a flared skirt alone when the sleeves turn with the arms', () => {
    const { settled: { cloth, position: p } } = wear('dress', HALVES.waistDress, 'oompa', 'oompa', { widen: 1.06, perspective: 0.1 }), hem = Math.min(...cloth.flat.map((f) => f[1]))
    // The side seams of the skirt hang on the outside of the legs.
    const seam = cloth.side.flatMap((s, i) => (s === 0 && cloth.flat[i][1] < hem * 0.55 ? [Math.abs(p[i * 3]) / Math.abs(cloth.flat[i][0])] : []))
    expect(Math.min(...seam)).toBeGreaterThan(0.6)
  }, 30000)

  it.each(['loompa', 'oompa'] as const)('keep boxy and cropped tops on the shoulders, and let them be short (%s)', (who) => {
    const own = wear('top', HALVES.tee, who), usual = mean(heights(own.settled, 'hem'))
    for (const share of [0.98, 0.77]) {
      const short = HALVES.tee.map(([x, y]): P2 => [x, y > 300 ? share * 430 + (y - 560) : y]), { settled, body } = wear('top', short, who)
      expect(Math.max(...heights(settled, 'neck')), `${share}`).toBeGreaterThan(body.skeleton.shoulder - 0.03)
      expect(mean(heights(settled, 'hem')), `${share}`).toBeGreaterThan(usual + 0.05)
    }
  }, 60000)
  it.each(['jumper', 'jacket'] as const)('keep a boxy %s on the shoulders', (type) => {
    for (const who of ['loompa', 'oompa'] as const) for (const share of [1.02, 0.95]) {
      const { settled, body } = wear(type, HALVES.longSleeve.map(([x, y]): P2 => [x, y > 570 ? y - 574 + share * 414 : y]), who, who, { widen: 1.06 })
      expect(Math.max(...heights(settled, 'neck')), `${who} ${share}`).toBeGreaterThan(body.skeleton.shoulder - 0.03)
    }
  }, 60000)
  it('keep the waist where it was when the picture is a tenth too slim', () => {
    const slim = HALVES.trousers.map(([x, y]): P2 => [x * 0.9, y]), at = (half: P2[], who: ProfileId) => mean(heights(wear('bottom', half, who).settled, 'waist'))
    for (const who of ['loompa', 'oompa'] as const) expect(Math.abs(at(slim, who) - at(HALVES.trousers, who))).toBeLessThan(0.025)
  }, 30000)

  it('look bigger on the smaller person when borrowed', () => {
    const own = wear('top', HALVES.tee, 'oompa'), his = wear('top', HALVES.tee, 'oompa', 'loompa')
    expect(mean(heights(his.settled, 'hem'))).toBeLessThan(mean(heights(own.settled, 'hem')) - 0.04)
  }, 30000)
})
