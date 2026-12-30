import { describe, expect, it } from 'vitest'
import { type Clothing, CannotDress, type Fitted, hang, wearer } from './dress'
import { HALVES, paint, whole } from './drawn'
import { sample } from './field'
import type { P2 } from './outline'
import { POSES } from './poses'
import { BODY, type BodyShape } from './shape'
import type { ItemType } from '../domain/types'

type RGB = [number, number, number]
/** A drawn tee. `ink` gets the place on the garment: x to the right in the picture, y down from the neck. */
function photo(ink: (x: number, y: number) => RGB, half: P2[] = HALVES.tee) {
  const d = paint(whole(half)), data = new Uint8ClampedArray(d.width * d.height * 4)
  for (let y = 0; y < d.height; y++) for (let x = 0; x < d.width; x++) { const i = y * d.width + x; if (d.mask[i]) data.set([...ink(x - 450, y - 120), 255], i * 4) }
  return { data, width: d.width, height: d.height }
}
const tee = (more: Partial<Clothing> = {}): Clothing => ({ type: 'top', color: 'multicolor', owner: BODY.loompa, shopPhoto: true, front: photo(() => [40, 160, 60]), ...more })
/** The color of the cloth at the point of the mesh nearest to a place on the body. */
function colorAt({ mesh, sheets }: Fitted, at: [number, number, number], back: boolean): RGB {
  let best = Infinity, uv: P2 = [0, 0]
  for (let t = back ? mesh.split : 0; t < (back ? mesh.index.length : mesh.split); t++) {
    const i = mesh.index[t], d = Math.hypot(mesh.position[i * 3] - at[0], mesh.position[i * 3 + 1] - at[1], mesh.position[i * 3 + 2] - at[2])
    if (d < best) { best = d; uv = [mesh.uv[i * 2], mesh.uv[i * 2 + 1]] }
  }
  const s = back ? sheets.back : sheets.front, o = (Math.round(uv[1] * (s.height - 1)) * s.width + Math.round(uv[0] * (s.width - 1))) * 4
  return [s.data[o], s.data[o + 1], s.data[o + 2]]
}

describe('one garment on the body', () => {
  it('shows the real back photo, the right way round', () => {
    // From behind, the picture's left is the wearer's left (+x).
    const worn = hang(tee({ back: photo((x) => (x < 0 ? [220, 30, 30] : [30, 30, 220])) }), wearer(BODY.loompa, POSES.standing))
    const left = colorAt(worn, [0.1, 1.2, -0.14], true), right = colorAt(worn, [-0.1, 1.2, -0.14], true), front = colorAt(worn, [0.1, 1.2, 0.14], false)
    expect(left[0]).toBeGreaterThan(left[2] + 80)
    expect(right[2]).toBeGreaterThan(right[0] + 80)
    expect(front[1]).toBeGreaterThan(front[0] + 60)
  }, 20000)
  it('makes up a back when the back photo is no use', () => {
    const blob = photo(() => [220, 30, 30], [[0, 200], [30, 200], [30, 260], [0, 260]]), worn = hang(tee({ back: blob }), wearer(BODY.loompa, POSES.standing)), c = colorAt(worn, [0.1, 1.2, -0.14], true)
    expect(c[1]).toBeGreaterThan(c[0] + 60)
  }, 20000)
  it('says so when straps are too thin to hang well', () => {
    expect(() => hang({ ...tee(), type: 'dress', front: photo(() => [1, 2, 3], HALVES.slip) }, wearer(BODY.oompa, POSES.standing))).toThrow('straps')
  }, 20000)
  it('says so when the outline makes no sense', () => {
    expect(() => hang(tee({ front: photo(() => [1, 2, 3], [[0, 200], [300, 200], [300, 260], [0, 260]]) }), wearer(BODY.loompa, POSES.standing))).toThrow(CannotDress)
  }, 20000)
})

describe('a top that will not stay up', () => {
  it('is refused instead of shown round the waist', () => {
    const wide: P2[] = [[0, 12], [80, 0], [175, 40], [330, 160], [268, 250], [215, 205], [212, 560], [0, 566]], body = wearer(BODY.oompa, POSES.standing)
    // Shoulders out of reach stand in for any top that has slid down.
    const slight = { ...body, skeleton: { ...body.skeleton, shoulder: body.skeleton.shoulder + 0.2 } }
    expect(() => hang(tee({ front: photo(() => [40, 160, 60], wide) }), slight)).toThrow('shoulders')
  }, 20000)
})

describe('how tight a top is', () => {
  /** Width and depth of the garment's body at a height, without its sleeves. */
  function size({ mesh }: Fitted, y: number) {
    const p = mesh.position, xs: number[] = [], zs: number[] = []
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1] - y) < 0.012 && Math.abs(p[i]) < 0.24) { xs.push(p[i]); zs.push(p[i + 2]) }
    return { wide: Math.max(...xs) - Math.min(...xs), deep: Math.max(...zs) - Math.min(...zs) }
  }
  const on = (more: Partial<Clothing>, who = BODY.loompa) => hang(tee(more), wearer(who, POSES.standing))
  const cuffs = ({ mesh }: Fitted) => { let far = 0; for (let i = 0; i < mesh.position.length; i += 3) if (mesh.position[i + 1] > 1.1) far = Math.max(far, Math.abs(mesh.position[i])); return far }
  it('follows what its owner said, from tight to baggy', () => {
    const [tight, normal, baggy] = (['tight', null, 'baggy'] as const).map((cut) => on({ cut })), waist = [tight, normal, baggy].map((f) => size(f, 1.1))
    expect(waist[0].wide).toBeLessThan(waist[1].wide - 0.015)
    expect(waist[1].wide + waist[1].deep).toBeLessThan(waist[2].wide + waist[2].deep - 0.02)
    expect(cuffs(tight)).toBeLessThan(cuffs(baggy) - 0.01)
  }, 30000)
  it('hangs straight down from the chest unless it is tight, and never stands out like a tent', () => {
    const worn = on({}), waist = size(worn, 1.1), hem = size(worn, 0.95)
    expect(waist.wide).toBeGreaterThan(hem.wide)
    expect(hem.deep).toBeLessThan(0.3)
  }, 20000)
  it.each([['strong arms', { ...BODY.loompa, upperArm: 0.42 }, BODY.loompa], ['clothes of someone smaller', { ...BODY.loompa, upperArm: 0.42 }, BODY.oompa]])('goes round the arms: %s', (_, who, owner) => {
    const body = wearer(who, POSES.standing), whole = hang(tee({ owner: who }), wearer(who, POSES.standing)), under = hang(tee({ owner: who }), body, true), worn = hang(tee({ type: 'jumper', owner, front: photo(() => [90, 90, 90], HALVES.longSleeve) }), body)
    let inside = 0, all = 0
    for (let i = 0; i < worn.mesh.position.length; i += 3) { const [x, y, z] = worn.mesh.position.subarray(i, i + 3); if (Math.abs(x) > 0.2 && y > 1.05 && y < 1.35) { all++; if (sample(body.solid, x, y, z) < -0.006) inside++ } }
    expect(all).toBeGreaterThan(500)
    expect(inside / all).toBeLessThan(0.01)
    // The sleeves of the tee underneath are out of sight, so they are left out.
    expect(cuffs(under)).toBeLessThan(cuffs(whole) - 0.02)
  }, 30000)
  it.each(['tight', null, 'baggy'] as const)('stays on its owner whatever its shape (%s)', (cut) => {
    const shapes: [ItemType, P2[]][] = [['top', HALVES.vest], ['jumper', HALVES.longSleeve], ['top', HALVES.tee.map(([x, y]): P2 => [x, y > 300 ? y - 160 : y])]]
    for (const owner of [BODY.loompa, BODY.oompa]) for (const [type, half] of shapes) expect(() => hang(tee({ type, owner, cut, front: photo(() => [40, 160, 60], half) }), wearer(owner, POSES.standing)), `${owner.build} ${type}`).not.toThrow()
  }, 60000)
  it('has sleeves that end near the wrist of someone smaller', () => {
    const low = (who: BodyShape) => { const body = wearer(who, POSES.standing), { mesh: { position: p } } = hang(tee({ type: 'jumper', owner: { ...BODY.loompa, arm: 0.66 }, front: photo(() => [90, 90, 90], HALVES.longSleeve) }), body); let y = 9; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) > body.skeleton.left.wrist[0] - 0.02) y = Math.min(y, p[i + 1]); return body.skeleton.left.wrist[1] - y }
    expect(low(BODY.oompa)).toBeLessThan(0.09)
  }, 20000)
  it('is never black inside', () => {
    expect(Math.min(...on({}).mesh.shade)).toBeGreaterThan(0.3)
  }, 20000)
})

describe('a shirt with buttons', () => {
  const front = (more: Partial<Clothing>) => {
    const p = hang(tee(more), wearer(BODY.loompa, POSES.standing)).mesh.position
    let middle = 0 // cloth in the middle of the chest, in front
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 0.03 && p[i + 1] > 1.05 && p[i + 1] < 1.25 && p[i + 2] > 0.05) middle++
    return middle
  }
  it('hangs open when it is open, like a jacket', () => {
    expect(front({ open: 0 })).toBeGreaterThan(5)
    expect(front({ open: 1 })).toBe(0)
  })
})
