import { describe, expect, it } from 'vitest'
import type { ItemType } from '../domain/types'
import { HALVES, paint, whole } from './drawn'
import { type Landmarks, findLandmarks } from './landmarks'
import type { P2 } from './outline'

const find = (type: ItemType, half: P2[], tilt = 0, change?: (p: P2, left: boolean) => P2) => {
  const drawn = paint(whole(half, change), tilt)
  return { ...drawn, found: findLandmarks(type, drawn.mask, drawn.width, drawn.height) }
}
const close = (found: P2, wanted: P2, within = 16) => expect(Math.hypot(found[0] - wanted[0], found[1] - wanted[1]), `${found} should be near ${wanted}`).toBeLessThan(within)
const good = (l: ReturnType<typeof findLandmarks>): Landmarks => { if ('problem' in l) throw new Error(l.problem); return l }

describe('finding the fitting points', () => {
  it.each([0, 7, -9])('finds neck, cuffs, armpits and hem of a T-shirt lying at %s degrees', (tilt) => {
    const { found, at } = find('top', HALVES.tee, tilt), l = good(found)
    expect(l.kind).toBe('top')
    expect(l.sleeve).toBe('short')
    l.sides.forEach((side, i) => {
      const s = i ? -1 : 1
      close(l.toPhoto(side.neck), at([80 * s, 0]))
      close(l.toPhoto(side.cuff![0]), at([330 * s, 160]))
      close(l.toPhoto(side.cuff![1]), at([268 * s, 250]))
      close(l.toPhoto(side.armpit!), at([215 * s, 205]))
      close(l.toPhoto(side.hem), at([212 * s, 560]))
    })
  })

  it('copes with one sleeve lying lower than the other', () => {
    const { found, at } = find('top', HALVES.tee, 3, ([x, y], left) => (left && x < -240 ? [x + 34, y + 62] : [x, y])), l = good(found)
    close(l.toPhoto(l.sides[1].cuff![0]), at([-296, 222]), 20)
    close(l.toPhoto(l.sides[1].armpit!), at([-215, 205]), 20)
  })

  it.each(['jumper', 'jacket'] as const)('finds long sleeves on a %s', (type) => {
    const { found, at } = find(type, HALVES.longSleeve, -4), l = good(found)
    expect(l.sleeve).toBe('long')
    close(l.toPhoto(l.sides[0].cuff![0]), at([330, 540]))
    close(l.toPhoto(l.sides[0].cuff![1]), at([262, 556]))
    close(l.toPhoto(l.sides[0].armpit!), at([205, 230]), 20)
  })

  it('works out the armpit when a long sleeve lies against the body', () => {
    const touching: P2[] = [[0, 12], [78, 0], [180, 45], [265, 180], [330, 540], [262, 556], [210, 420], [208, 580], [0, 586]]
    const { found, at } = find('jacket', touching), l = good(found)
    expect(l.sleeve).toBe('long')
    close(l.toPhoto(l.sides[0].armpit!), at([212, 210]), 24)
  })

  it.each([['jumper', 'hanging', 0], ['top', 'hanging', 3], ['jacket', 'longHanging', 0], ['jumper', 'longHanging', -4]] as const)('finds the sleeves of a %s that a shop laid down %s beside the body', (type, name, tilt) => {
    const half = HALVES[name], { found, at } = find(type, half, tilt), l = good(found)
    expect(l.sleeve).toBe('long')
    for (const [i, s] of [[0, 1], [1, -1]] as const) {
      close(l.toPhoto(l.sides[i].neck), at([78 * s, 0]))
      close(l.toPhoto(l.sides[i].cuff![0]), at([half[5 - (name === 'hanging' ? 0 : 1)][0] * s, half[5 - (name === 'hanging' ? 0 : 1)][1]]), 20)
      close(l.toPhoto(l.sides[i].cuff![1]), at([half[6 - (name === 'hanging' ? 0 : 1)][0] * s, half[6 - (name === 'hanging' ? 0 : 1)][1]]), 20)
      close(l.toPhoto(l.sides[i].armpit!), at([212 * s, 205]), 36)
      close(l.toPhoto(l.sides[i].hem), at([(name === 'hanging' ? 208 : 204) * s, name === 'hanging' ? 548 : 532]), 20)
    }
  })

  it('finds a cuff that is folded over and so narrow that it hardly shows', () => {
    const folded: P2[] = [[0, 12], [78, 0], [180, 45], [262, 180], [300, 400], [238, 562], [219, 548], [212, 526], [208, 550], [0, 552]]
    const { found, at } = find('jumper', folded), l = good(found)
    expect(l.sleeve).toBe('long')
    for (const [side, s] of [[l.sides[0], 1], [l.sides[1], -1]] as const) {
      close(l.toPhoto(side.cuff![0]), at([238 * s, 562]), 14)
      close(l.toPhoto(side.cuff![1]), at([219 * s, 548]), 14)
    }
  })

  it('does not take the space under a cropped top for the space between two legs', () => {
    const { found, at } = find('jumper', HALVES.cropped), l = good(found)
    expect(l.sleeve).toBe('long')
    l.sides.forEach((side, i) => close(l.toPhoto(side.hem), at([178 * (i ? -1 : 1), 445]), 20))
  })

  it('accepts one hanging cuff that is folded to half the width of the other', () => {
    const { found } = find('jumper', HALVES.hanging, 0, ([x, y], left) => (left && y > 560 && x < -280 ? [x + 46, y] : [x, y]))
    expect(good(found).sleeve).toBe('long')
  })

  it.each([0, 4])('takes a wide standing collar for a collar, not for a hood (tilted %s)', (tilt) => {
    const { found, at } = find('jacket', HALVES.collared, tilt), l = good(found)
    expect(l.hanging).toBe(false)
    l.sides.forEach((side, i) => close(l.toPhoto(side.neck), at([88 * (i ? -1 : 1), 0]), 20))
  })

  it.each([['slit', 0], ['slit', 4], ['longSlit', 0], ['longSlit', 4]] as const)('does not take the slits of a long sleeveless top for sleeves (%s, tilted %s)', (name, tilt) => {
    const l = good(find('top', HALVES[name], tilt).found)
    expect(l).toMatchObject({ sleeve: 'none', hanging: false })
  })

  it.each([0, 5, -5])('finds short sleeves that lie against the body (tilted %s)', (tilt) => {
    const { found, at } = find('top', HALVES.closedTee, tilt), l = good(found)
    expect(l).toMatchObject({ sleeve: 'short', hanging: false })
    for (const [side, s] of [[l.sides[0], 1], [l.sides[1], -1]] as const) {
      close(l.toPhoto(side.cuff![0]), at([330 * s, 160]))
      close(l.toPhoto(side.cuff![1]), at([214 * s, 262]))
      close(l.toPhoto(side.armpit!), at([213 * s, 217]), 20)
      close(l.toPhoto(side.hem), at([212 * s, 560]))
    }
  })

  it.each([0, 4])('dresses a shirt whose tail curves down (tilted %s)', (tilt) => {
    const { found, at } = find('top', HALVES.shirtTail, tilt), l = good(found)
    expect(l).toMatchObject({ sleeve: 'long', hanging: true })
    l.sides.forEach((side, i) => close(l.toPhoto(side.armpit!), at([212 * (i ? -1 : 1), 170]), 40))
  })

  it('measures a hoodie from the neck, not from the top of its hood', () => {
    const { found, at } = find('jumper', HALVES.hooded, 3), l = good(found)
    expect(l.sleeve).toBe('long')
    for (const [side, s] of [[l.sides[0], 1], [l.sides[1], -1]] as const) {
      close(l.toPhoto(side.neck), at([70 * s, 62]), 24)
      close(l.toPhoto(side.armpit!), at([190 * s, 225]), 40)
      close(l.toPhoto(side.cuff![0]), at([310 * s, 640]), 20)
    }
  })

  it.each([0, 4, -4])('measures a hoodie from the neck when its hood stands up (tilted %s)', (tilt) => {
    const { found, at } = find('jumper', HALVES.hoodUp, tilt), l = good(found)
    expect(l).toMatchObject({ sleeve: 'long', hanging: true })
    l.sides.forEach((side, i) => {
      const s = i ? -1 : 1
      close(l.toPhoto(side.neck), at([77 * s, 158]), 24)
      close(l.toPhoto(side.armpit!), at([168 * s, 310]), 40)
      close(l.toPhoto(side.cuff![0]), at([250 * s, 690]), 20)
    })
  })

  it('does not take a wavy hem for sleeves', () => {
    const wavy = (half: P2[]): P2[] => [...half.slice(0, -2), [212, 560], [165, 566], [120, 545], [70, 568], [0, 560]]
    for (const [half, sleeve] of [[HALVES.tee, 'short'], [HALVES.vest, 'none']] as const) expect(good(find('top', wavy(half)).found).sleeve).toBe(sleeve)
  })

  it('sees that a vest has no sleeves', () => {
    const { found, at } = find('top', HALVES.vest, 4), l = good(found)
    expect(l.sleeve).toBe('none')
    close(l.toPhoto(l.sides[0].cuff![0]), at([128, 12]), 20)
    close(l.toPhoto(l.sides[0].armpit!), at([175, 190]), 24)
  })

  it.each([['trousers', 6], ['shorts', -5]] as const)('finds waist, hems and crotch of %s', (name, tilt) => {
    const half = HALVES[name], { found, at } = find('bottom', half, tilt), l = good(found)
    expect(l.kind).toBe('trousers')
    close(l.toPhoto(l.sides[0].neck), at(half[1]))
    close(l.toPhoto(l.sides[0].cuff![0]), at(half[half.length - 4]))
    close(l.toPhoto(l.sides[0].cuff![1]), at(half[half.length - 3]))
    close(l.toPhoto(l.crotch!), at([0, 228]), 20)
  })

  it('finds a skirt, which has no legs', () => {
    const { found, at } = find('bottom', HALVES.skirt, 5), l = good(found)
    expect(l.kind).toBe('skirt')
    close(l.toPhoto(l.sides[0].neck), at([90, 0]))
    close(l.toPhoto(l.sides[0].hem), at([190, 420]))
  })

  it('finds the long body of a dress', () => {
    const { found, at } = find('dress', HALVES.dress), l = good(found)
    expect(l.kind).toBe('top')
    close(l.toPhoto(l.sides[0].hem), at([260, 860]))
    close(l.toPhoto(l.sides[0].armpit!), at([140, 160]), 24)
  })

  it('says it cannot dress shapes that make no sense for their type', () => {
    const blob: P2[] = Array.from({ length: 40 }, (_, i) => [Math.cos(i / 6.4) * 250, Math.sin(i / 6.4) * 200 + 300])
    const lopsided: P2[] = [[-300, 0], [-100, 0], [320, 420], [250, 560], [-260, 300]]
    for (const type of ['top', 'jumper', 'bottom', 'dress'] as const) {
      const a = paint(blob), b = paint(lopsided)
      expect(findLandmarks(type, a.mask, a.width, a.height)).toHaveProperty('problem')
      expect(findLandmarks(type, b.mask, b.width, b.height)).toHaveProperty('problem')
    }
    expect(findLandmarks('top', new Uint8Array(100), 10, 10)).toHaveProperty('problem')
    const jeans = paint(whole(HALVES.trousers))
    expect(findLandmarks('top', jeans.mask, jeans.width, jeans.height)).toHaveProperty('problem')
    expect(findLandmarks('shoes', jeans.mask, jeans.width, jeans.height)).toHaveProperty('problem')
  })
})

describe('dresses with a waist', () => {
  it.each([[0], [5]])('finds the sleeves above the waist, not the waist itself (tilted %s)', (tilt) => {
    const d = paint(whole(HALVES.waistDress), tilt), l = findLandmarks('dress', d.mask, d.width, d.height)
    if ('problem' in l) throw new Error(l.problem)
    expect(l.sleeve).toBe('short')
    const near = l.toPhoto(l.sides[0].armpit!), want = d.at([150, 160])
    expect(Math.hypot(near[0] - want[0], near[1] - want[1])).toBeLessThan(24)
  })
  it('knows a slip dress has no sleeves', () => {
    const d = paint(whole(HALVES.slip)), l = findLandmarks('dress', d.mask, d.width, d.height)
    if ('problem' in l) throw new Error(l.problem)
    expect(l.sleeve).toBe('none')
  })
})
