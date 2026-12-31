import { goesOnBase, isBase, underTee } from './base'
import { asSeen, wear, widthOver } from './fit'
import { type Item, type ItemType, type Layer, isAccessory } from './types'
import { goesOver } from './zip'

/** An outfit's own units. Layer x and y are the middle of an item; its height follows from its photo. */
export const CANVAS = { w: 1000, h: 1250 }
/** What the swipe rows can hold. A dress takes the place of a top. */
export type Combo = { jacket?: Item; jumper?: Item; top?: Item; /** What is worn under a T-shirt. */ base?: Item; dress?: Item; bottom?: Item; shoes?: Item }

// The most room each kind of item gets. About 6 units are 1 cm, so clothes keep their real sizes next to
// each other. Small accessories are drawn larger than life so they can be seen.
const ROOM: Record<ItemType, [width: number, height: number]> = {
  top: [420, 470], jumper: [520, 480], jacket: [540, 540], dress: [500, 720], bottom: [470, 612], shoes: [250, 190],
  bag: [230, 270], hat: [210, 170], scarf: [150, 380],
  sunglasses: [150, 100], jewellery: [120, 230], watch: [90, 240], belt: [150, 250], other: [150, 200],
}
const SHORTS: [number, number] = [380, 320]

const EDGE = 45 // nothing comes closer to the edge of the picture
const TOP = 110, TOP_WITH_SHORTS = 75 // where the shoulders are
const LEGS_END = 1120
const TUCK = 60 // how far a waistband goes under the top
const FILLS = { w: 0.84 * CANVAS.w, h: 0.88 * (CANVAS.w * 4) / 3 } // how much of a tile, 3 by 4, an outfit takes up
const MOST = 1.3 // how much larger it is made for that
const LIFT = 30 // a second layer sits a little higher
const UNDER = 110 // clear space between clothes and shoes
const GAP = 28 // around small things

const photoShape = (item: Item) => (item.width && item.height ? item.width / item.height : 1)
export const heightOf = (width: number, item: Item) => width / photoShape(item)
/** How large an item looks when its photo is one unit wide, so clothes photographed at an angle come out as large as others. */
const look = (item: Item) => asSeen({ itemId: item.id, x: 0, y: 0, width: 1, rotation: 0, z: 0, open: 0 }, item) ?? { w: 1, h: heightOf(1, item) }
const shape = (item: Item) => look(item).w / look(item).h

const isShort = (item: Item) => item.type === 'bottom' && shape(item) > 0.9 // shorts and short skirts
/** Something long that was photographed lying down, like a watch, is stood up. */
const liesDown = (item: Item) => (item.type === 'watch' || item.type === 'belt' || item.type === 'jewellery') && shape(item) > 1.8

/** A piece while it is being placed. x is counted from the middle of the clothes; w and h are as it is seen, when its
 *  photo is `wide` and turned by `turn` degrees. */
type Placed = { item: Item; x: number; y: number; w: number; h: number; wide: number; turn: number; open: number }
const left = (p: Placed) => p.x - p.w / 2, right = (p: Placed) => p.x + p.w / 2
const top = (p: Placed) => p.y - p.h / 2, bottom = (p: Placed) => p.y + p.h / 2
const around = (pieces: Placed[]) => ({
  left: Math.min(...pieces.map(left)), right: Math.max(...pieces.map(right)),
  top: Math.min(...pieces.map(top)), bottom: Math.max(...pieces.map(bottom)),
})

function sized(item: Item, scale = 1): Placed {
  const [width, usual] = isShort(item) ? SHORTS : ROOM[item.type ?? 'other']
  const height = item.type === 'jacket' ? usual + Math.min(140, Math.max(0, (0.85 - shape(item)) * 560)) : usual // a narrow photo is a long coat
  const seen = liesDown(item) ? 1 / shape(item) : shape(item)
  const w = Math.min(width, height * seen) * scale
  return { item, x: 0, y: 0, w, h: w / seen, wide: liesDown(item) ? w / seen : w / look(item).w, turn: liesDown(item) ? 90 : 0, open: 0 }
}
const putTop = (p: Placed, y: number) => void (p.y = y + p.h / 2)

/** Small things in one column, or in two with the tall ones outside. Placed around 0, 0. */
function group(items: Item[]): Placed[] {
  const cells = items.map((item) => sized(item)).sort((a, b) => b.h - a.h)
  const isTall = (p: Placed) => p.h > 1.5 * p.w
  const columns: Placed[][] = cells.length < 2 || (cells.length === 2 && !cells.some(isTall)) ? [cells] : [[], []]
  const tall = (column: Placed[]) => column.reduce((sum, p) => sum + p.h + GAP, -GAP)
  for (const cell of columns.length > 1 ? cells : []) columns[tall(columns[0]) <= tall(columns[1]) ? 0 : 1].push(cell)
  const widths = columns.map((column) => Math.max(0, ...column.map((p) => p.w)))
  let x = -(widths.reduce((sum, w) => sum + w + GAP, -GAP)) / 2
  columns.forEach((column, i) => {
    let y = -tall(column) / 2
    for (const p of column) {
      p.x = x + widths[i] / 2
      p.y = y + p.h / 2
      y += p.h + GAP
    }
    x += widths[i] + GAP
  })
  return cells
}

/** Lays pieces out like a magazine does: the top in the upper middle, bottoms right under it, shoes at the hem,
 *  a second layer beside the top, and small things in a tidy group at the side. The order they come in does not matter
 *  much: it only decides which of two of a kind comes first. */
export function layOut(items: Item[]): Layer[] {
  // A thermal goes with its T-shirt, and never takes a place of its own.
  const tee = items.find(goesOnBase), base = tee && (items.slice(0, items.indexOf(tee)).findLast(isBase) ?? items.find(isBase))
  if (!base || !tee) return layOutOuter(items)
  return layOutOuter(items.filter((i) => i !== base), { base, tee })
}
function layOutOuter(items: Item[], below?: { base: Item; tee: Item }): Layer[] {
  const of = (...types: (ItemType | null)[]) => items.filter((i) => types.includes(i.type))
  const [main, ...moreBottoms] = of('bottom').map((i) => sized(i))
  const [shoes, ...moreShoes] = of('shoes').map((i) => sized(i))
  const [hat, ...moreHats] = of('hat'), [scarf, ...moreScarves] = of('scarf'), [bag, ...moreBags] = of('bag')
  const small = [...items.filter((i) => !i.type || (isAccessory(i.type) && !['hat', 'scarf', 'bag'].includes(i.type))), ...moreHats, ...moreScarves, ...moreBags]

  // From the inside out. A piece with a zip opens over what is under it; one without starts a new pile beside it.
  const piles: Placed[][] = []
  const worn = [...of('dress'), ...of('top').filter((i) => !goesOver(i)), ...of('top').filter(goesOver), ...of('jumper'), ...of('jacket')]
  const besides = worn.filter((item, i) => i && !goesOver(item)).length
  for (const item of worn) {
    const pile = piles.at(-1)
    if (goesOver(item) && pile) {
      const inner = pile.at(-1)!, over = sized(item)
      const needed = widthOver(item, inner.item, inner.wide)
      const covering = needed ? needed * look(item).w : Math.max(inner.w * 1.3, (inner.h + 2.7 * LIFT) * shape(item)) // unmeasured, it covers the whole photo
      over.w = Math.min(760, 820 * shape(item), Math.max(over.w, covering))
      over.h = over.w / shape(item)
      over.wide = over.w / look(item).w
      over.open = 0.5
      pile.push(over)
    } else piles.push([sized(item, !piles.length ? 1 : besides > 1 ? 0.8 : 0.9)])
  }
  const [center = []] = piles
  const [inner] = center, wide = around(center)

  // Down the middle.
  const short = !!main && isShort(main.item)
  let start = short ? TOP_WITH_SHORTS : TOP
  if (main && !short && inner && inner.item.type !== 'dress') {
    const meets = LEGS_END - main.h + TUCK - inner.h // where the shoulders would be if the legs ended at the usual place
    start = Math.max(TOP_WITH_SHORTS, meets + Math.min(0, TOP - meets) / 3)
  } else if (!main) {
    const height = inner ? inner.h + (shoes ? UNDER + shoes.h : 0) : 0
    start = piles.length > 1 && small.length ? TOP : Math.max(TOP_WITH_SHORTS, (CANVAS.h - height) / 2 - 15) // small things go under the second layer
  } else if (!inner) start = (CANVAS.h - main.h - (short && shoes ? UNDER + shoes.h : 0)) / 2 - 15
  center.forEach((p, i) => putTop(p, start - i * LIFT))
  const hem = inner ? bottom(inner) : start + TUCK
  if (main) putTop(main, Math.min(hem - TUCK, Math.max(start, LEGS_END - main.h)))
  if (main && short) putTop(main, hem - TUCK)

  let outside = center.length ? wide.left : 0
  piles.slice(1).forEach((pile, i) => {
    const w = Math.max(...pile.map((p) => p.w))
    const x = outside + Math.min(110, w * 0.24, (wide.right - wide.left) * 0.45) - w / 2
    pile.forEach((p, j) => {
      p.x = x
      putTop(p, start - (i + 1 + j) * LIFT)
    })
    outside = x - w / 2
  })
  let hip = main
  for (const p of moreBottoms) {
    p.x = left(hip) + 60 - p.w / 2
    putTop(p, top(main))
    hip = p
  }
  const clothes = [main, ...moreBottoms, ...piles.flat()].filter((p) => !!p)
  dress([main, ...moreBottoms, ...piles.flat()].filter((p) => !!p))
  // Under its T-shirt, now that the T-shirt has its place. From here on its sleeves need room too.
  for (const pile of below ? piles : []) {
    const at = pile.findIndex((p) => p.item === below!.tee), tee = pile[at]
    if (!tee) continue
    const l = underTee({ itemId: tee.item.id, x: tee.x, y: tee.y, width: tee.wide, rotation: tee.turn, z: 0, open: 0 }, tee.item, below!.base)
    pile.splice(at, 0, { item: below!.base, x: l.x, y: l.y, w: 0, h: 0, wide: l.width, turn: l.rotation, open: 0, ...asSeen(l, below!.base) })
  }
  Object.assign(wide, around(center))
  const beside = main ?? inner // what hands, shoes and small things go by
  /** A coat that hangs far over the trousers. Hands stay where they are, and things go beside whichever is wider. */
  const inCoat = !!main && Math.max(...center.map(bottom)) > top(main) + 0.4 * main.h

  // Shoes at the outer edge of the right hem, or under short things with space between.
  const long = !!main && !short
  if (shoes) {
    const floor = clothes.length ? Math.max(...[...center, main].filter((p) => !!p).map(bottom)) : 0
    if (long) {
      shoes.x = right(main) + 0.1 * shoes.w
      putTop(shoes, bottom(main) + 12 - shoes.h)
    } else putTop(shoes, clothes.length ? floor + UNDER : (CANVAS.h - shoes.h) / 2)
    moreShoes.forEach((p, i) => {
      if (long && !i) p.x = left(main) - 0.1 * p.w
      else p.x = (i % 2 ? -1 : 1) * Math.ceil((i + 1) / 2) * (shoes.w + GAP)
      p.y = bottom(shoes) - p.h / 2
    })
  }
  const pairs = [shoes, ...moreShoes].filter((p) => !!p)
  const done = [...clothes, ...pairs]

  const extras: Placed[] = []
  if (hat) {
    const p = sized(hat)
    const row = piles.length > 1 ? piles.at(-1)! : null
    if (row) {
      p.x = row[0].x
      putTop(p, around(row).top - 12 - p.h)
    } else if (inner) {
      p.x = wide.left - 20 - p.w / 2
      putTop(p, start - LIFT)
    } else if (main) {
      p.x = left(main) - 20 - p.w / 2
      putTop(p, top(main) - p.h)
    }
    extras.push(p)
  }
  let handHeight = beside ? (inCoat ? top(main!) + 40 : main ? Math.max(...center.map(bottom), top(main) + TUCK) - 20 : top(beside) + beside.h * 0.45) : 0
  if (scarf) {
    const p = sized(scarf)
    putTop(p, inner ? start + 10 : beside ? top(beside) : 0)
    p.x = Math.max(...piles.flat().map(right), inner ? wide.right : 0, beside && bottom(p) > top(beside) ? right(beside) : 0) + 18 + p.w / 2
    extras.push(p)
    handHeight = Math.max(handHeight, bottom(p) + 18)
  }
  if (bag) {
    const p = sized(bag)
    if (beside) {
      // Without bottoms it hangs by the dress, under a jacket that ends higher, or else by whatever is widest.
      const cover = Math.max(...center.slice(1).map(bottom), 0) - 20, isBelow = cover > 0 && cover + p.h / 2 < bottom(beside)
      const edge = inCoat ? Math.max(right(beside), wide.right) : main || isBelow || center.length < 2 ? right(beside) : wide.right
      if (!main && isBelow) handHeight = Math.max(handHeight, cover)
      p.x = edge - 25 + p.w / 2
      const floor = Math.min(...pairs.filter((s) => right(s) > left(p)).map(top), CANVAS.h)
      const fits = Math.min(1, Math.max(0.45, (floor - 15 - handHeight) / p.h))
      shrink(p, fits)
      p.x = edge - 25 + p.w / 2
      putTop(p, handHeight)
    }
    extras.push(p)
  }
  if (!beside) spread([...pairs, ...extras])

  if (small.length) {
    const cells = group(small)
    if (beside || extras.length || pairs.length) {
      const size = around(cells), w = size.right - size.left, h = size.bottom - size.top
      const all = [...done, ...extras]
      const end = beside ? Math.min(left(hip ?? beside), ...(main && !inCoat ? [] : [wide.left]), ...(main ? [] : pairs.map(left))) - 30 : around(all).left - 30
      // Under whatever sticks out to the side, like a sleeve or a jacket next to the top.
      const above = all.filter((p) => left(p) < end && right(p) > end - w && top(p) < (beside ?? p).y).map(bottom)
      const below = all.filter((p) => left(p) < end && right(p) > end - w && top(p) >= (beside ?? p).y).map(top)
      const highest = Math.max(EDGE, ...above.map((y) => y + GAP)), lowest = Math.min(LEGS_END, ...below.map((y) => y - GAP))
      const fits = Math.min(1, Math.max(0.5, (lowest - highest) / h))
      const thighs = beside ? top(beside) + beside.h * (short ? 0.5 : main ? 0.42 : 0.55) : around(all).top + (around(all).bottom - around(all).top) / 2
      const y = Math.max(highest + (h * fits) / 2, Math.min(lowest - (h * fits) / 2, thighs))
      for (const p of cells) {
        p.x = end - (w * fits) / 2 + p.x * fits
        p.y = y + p.y * fits
        shrink(p, fits)
      }
    } else for (const p of cells) p.y += CANVAS.h / 2
    extras.push(...cells)
  }

  const pieces = [...moreBottoms.reverse(), main, ...pairs, ...piles.slice(1).reverse().flat(), ...center, ...extras].filter((p) => !!p)
  if (!pieces.length) return []
  fit(pieces, clothes, long ? shoes : undefined, main?.x)
  return pieces.map(({ item, x, y, wide, turn, open }, z) => (
    { itemId: item.id, x: Math.round(x), y: Math.round(y), width: Math.round(wide), rotation: turn, z, open }))
}

const shrink = (p: Placed, by: number) => void Object.assign(p, { w: p.w * by, h: p.h * by, wide: p.wide * by })

/** Lays the clothes straight and dresses the shirt in the open jacket, by what is known of their outlines. */
function dress(clothes: Placed[]) {
  const layers = clothes.map((p, z) => ({ itemId: p.item.id, x: p.x, y: p.y, width: p.wide, rotation: p.turn, z, open: p.open }))
  wear(layers, clothes.map((p) => p.item)).forEach((l, i) => Object.assign(clothes[i], {
    x: l.x, y: l.y, wide: l.width, turn: l.rotation, open: l.open, ...asSeen(l, clothes[i].item),
  }))
}

/** Shoes, a hat, a scarf or a bag without any clothes: next to each other. */
function spread(pieces: Placed[]) {
  let x = 0
  for (const p of pieces) {
    p.x = x + p.w / 2
    p.y = CANVAS.h / 2
    x += p.w + GAP
  }
}

/** Moves everything into the picture. The clothes count three times as much as the whole group for what the middle is, and the whole group
 *  grows until it fills the picture, or shrinks when it is too wide or too tall. */
function fit(pieces: Placed[], clothes: Placed[], atHem?: Placed, legs = 0) {
  const room = { w: CANVAS.w - 2 * EDGE, h: CANVAS.h - 2 * EDGE }
  if (atHem) {
    // Under the hem a little further, when that lets the clothes be in the middle, but never past the middle of the legs.
    const { left: from, right: to } = around(pieces), others = around(pieces.filter((p) => p !== atHem)).right
    const { left: low, right: high } = around(clothes)
    const over = Math.max(to - from - room.w, to - (low + high) / 2 - room.w / 2)
    atHem.x -= Math.max(0, Math.min(over, 0.3 * atHem.w, to - others, left(atHem) - legs - 10))
  }
  const all = around(pieces), core = clothes.length ? around(clothes) : all
  const w = all.right - all.left, h = all.bottom - all.top
  const scale = Math.min(MOST, Math.max(1, Math.min(FILLS.w / w, FILLS.h / h)), room.w / w, room.h / h)
  const middle = (all.left + all.right) / 8 + (core.left + core.right) * 3 / 8
  const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
  const group = ((all.left + all.right) / 2) * scale // never far from the middle, whatever hangs at one side
  const x = clamp(clamp(CANVAS.w / 2 - middle * scale, CANVAS.w / 2 - group - 40, CANVAS.w / 2 - group + 40), EDGE - all.left * scale, CANVAS.w - EDGE - all.right * scale)
  const from = scale !== 1 ? CANVAS.h / 2 - ((all.top + all.bottom) / 2) * scale : 0
  const y = clamp(from, EDGE - all.top * scale, CANVAS.h - EDGE - all.bottom * scale)
  for (const p of pieces) {
    Object.assign(p, { x: x + p.x * scale, y: y + p.y * scale })
    shrink(p, scale)
  }
}

/** Lays out what was chosen in the rows. */
export function placeCombo({ jacket, jumper, base, top: shirt, dress, bottom: legs, shoes }: Combo, accessories: Item[] = []): Layer[] {
  return layOut([dress ?? shirt, base, jumper, jacket, legs, shoes, ...accessories].filter((item) => !!item))
}
