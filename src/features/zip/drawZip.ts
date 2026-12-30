import type { Fit, Zip } from '../../domain/types'
import { CORNER, frontGap, hemOpen, isDeep, isFullZip, normalizeZip, zipGap, zipX } from '../../domain/zip'

const STEP = 2 // rows drawn at a time
const USUAL_CHEST = 0.6 // of the photo

type Row = { y: number; zip: number; gap: number }

/** The rows of the photo where the zip is open, in pixels. The line of a slanted zip can leave the photo above the
 *  zip, so the first open row is not always the top one. */
export function openRows(zip: Zip, open: number, width: number, height: number, fit: Fit | null = null): Row[] {
  const rows: Row[] = []
  for (let y = 0; y < height; y += STEP) {
    const at = (y + STEP / 2) / height
    const gap = zipGap(zip, open, at, fit) * width
    if (!gap && rows.length) break // everything lower is still zipped
    if (gap) rows.push({ y, zip: zipX(zip, at) * width, gap })
  }
  return rows
}
/** The same rows with the lower corners of the front cut round, as cloth that hangs loose has no sharp ones. */
export function roundCorners(rows: Row[], zip: Zip, open: number, width: number, height: number, fit: Fit | null): Row[] {
  const size = CORNER * width * hemOpen(zip, open), end = normalizeZip(zip).bottom.y
  if (!size) return rows
  const hem = (fit && Math.abs(fit.hem.y - end) > 0.05 ? fit.hem.y : end) * height
  return rows.map((r) => {
    const up = Math.min(1, Math.max(0, (hem - r.y) / size)) // 0 at the hem, 1 where the corner starts
    return { ...r, gap: r.gap + size * (1 - Math.sqrt(1 - (1 - up) ** 2)) }
  })
}

/** The rows between the two sides of the front: the open zip, and the V of a deep neckline above it. */
function frontRows(zip: Zip, open: number, width: number, height: number, fit: Fit | null): Row[] {
  if (!isDeep(fit)) return openRows(zip, open, width, height, fit)
  return Array.from({ length: Math.ceil(height / STEP) }, (_, i) => {
    const y = i * STEP, at = (y + STEP / 2) / height
    return { y, zip: zipX(zip, at) * width, gap: frontGap(zip, open, at, fit, width / height) * width }
  }).filter(({ gap }) => gap > 0)
}

/** A line along one folded edge, `beside` pixels away from it onto the cloth. */
function trace(c: CanvasRenderingContext2D, rows: Row[], side: -1 | 1, beside = 0) {
  rows.forEach(({ y, zip, gap }, i) => (i ? c.lineTo(zip + side * (gap + beside), y + STEP / 2) : c.moveTo(zip + side * (gap + beside), y)))
}
/** The shape of the opening. */
function opening(rows: Row[], height: number): Path2D {
  const path = new Path2D()
  if (!rows.length) return path
  const last = rows.at(-1)!, end = last.y + 2 * STEP >= height ? height : last.y + STEP
  rows.forEach(({ y, zip, gap }, i) => (i ? path.lineTo(zip - gap, y + STEP / 2) : path.moveTo(zip - gap, y)))
  path.lineTo(last.zip - last.gap, end)
  path.lineTo(last.zip + last.gap, end)
  rows.toReversed().forEach(({ y, zip, gap }, i) => path.lineTo(zip + gap, i === rows.length - 1 ? y : y + STEP / 2))
  path.closePath()
  return path
}

/** The front of the item, with each side folded back from the zip line. The opening is left clear. */
export function drawFront(c: CanvasRenderingContext2D, photo: HTMLCanvasElement, zip: Zip, open: number, fit: Fit | null = null) {
  const { width, height } = photo
  const rows = openRows(zip, open, width, height, fit)
  const first = rows.length ? rows[0].y : 0
  const shut = rows.length ? rows.at(-1)!.y + STEP : 0
  c.clearRect(0, 0, width, height)
  if (first > 0) c.drawImage(photo, 0, 0, width, first, 0, 0, width, first)
  for (const { y, zip: middle, gap } of rows) {
    // One pixel too wide, for the smooth edge that is cut below.
    c.drawImage(photo, 0, y, middle, STEP, 0, y, middle - gap + 1, STEP)
    c.drawImage(photo, middle, y, width - middle, STEP, middle + gap - 1, y, width - middle - gap + 1, STEP)
  }
  if (shut < height) c.drawImage(photo, 0, shut, width, height - shut, 0, shut, width, height - shut)
  if (rows.length < 2) return

  const { top, bottom } = normalizeZip(zip)
  const edges = roundCorners(rows, zip, open, width, height, fit)
  // Where the edges meet inside a hood, their lines would cross.
  const apart = edges.filter(({ y, gap }) => gap > 0.035 * width || y > (fit?.neck.y ?? 0) * height)
  const line = (color: string | CanvasGradient, lineWidth: number, beside = 0, along = apart) => {
    c.strokeStyle = color
    c.lineWidth = lineWidth * width
    c.beginPath()
    trace(c, along, -1, beside * width)
    trace(c, along, 1, beside * width)
    c.stroke()
  }
  c.save()
  c.lineJoin = 'round'
  c.globalCompositeOperation = 'destination-out'
  c.fill(opening(edges, height))

  // The band along the zip: cloth that is folded back turns away from the light, and is stitched down beside the edge.
  // Everything is so thin that the cloth keeps its own color, on black as well.
  c.globalCompositeOperation = 'source-atop'
  for (const w of [0.05, 0.03]) line('rgba(0,0,0,.045)', w)
  line('rgba(0,0,0,.09)', 0.0025, 0.019)
  line('rgba(255,255,255,.05)', 0.004, 0.0225)
  line('rgba(255,255,255,.06)', 0.006, 0.007)
  line('rgba(0,0,0,.16)', 0.004)

  // The soft shadow on the clothes underneath. It is built from a few see-through lines, because Safari on iOS 17
  // cannot blur a drawing. It is deepest under the collar and the chest, and nearly gone at the hem.
  c.globalCompositeOperation = 'destination-over'
  if (!fit?.neck.hood) { // never on what is behind the collar
    const under = new Path2D(), { left, right, curve } = rim(frontRows(zip, open, width, height, fit).find((r) => r.y >= (fit?.neck.y ?? top.y) * height) ?? rows[0], fit, width, height)
    under.moveTo(left.x, left.y)
    curve(under)
    const lower = 0.14 * width // from here on the shoulders cover both sides
    for (const [x, y] of [[right.x, right.y + lower], [width, right.y + lower], [width, height], [0, height], [0, left.y + lower], [left.x, left.y + lower]]) under.lineTo(x, y)
    under.closePath()
    c.clip(under)
  }
  const fallen = roundCorners(frontRows(zip, open, width, height, fit), zip, open, width, height, fit)
  const chest = (fit?.chest ?? USUAL_CHEST) * width, collar = (fit?.neck.y ?? top.y) * height, end = bottom.y * height
  const fade = (from: number, to: number, stops: [at: number, dark: number][]) => {
    const gradient = c.createLinearGradient(0, from, 0, to)
    for (const [at, dark] of stops) gradient.addColorStop(at, `rgba(0,0,0,${dark})`)
    return gradient
  }
  const shadow = fade(collar, end, [[0, 0], [0.1, 0.03], [0.3, 0.026], [0.6, 0.01], [0.85, 0.002], [1, 0]])
  for (let i = 1; i <= 14; i++) line(shadow, 0.0055 * i, 0, fallen)
  if (!fit?.neck.hood && open > 0) {
    // And the one of the collar on the neckline.
    c.fillStyle = fade(collar + 0.07 * chest, collar + 0.34 * chest, [[0, 0], [0.2, 0.2], [0.45, 0.1], [1, 0]])
    c.fill(opening(fallen.filter(({ y }) => y >= collar + 0.05 * chest), height))
  }
  c.restore()
}

/** Fills `inside` with the cloth of the item's back, seen from the inside: a piece of its own front without the zip.
 *  `inside` must be another canvas, because copying strips of a canvas onto itself makes the browser copy all of it every time. */
export function makeInside(photo: HTMLCanvasElement, inside: HTMLCanvasElement, zip: Zip, fit: Fit | null = null) {
  const { width, height } = photo
  if (inside.width !== width || inside.height !== height) {
    inside.width = width
    inside.height = height
  }
  const c = inside.getContext('2d')!, { top, bottom } = normalizeZip(zip)
  c.clearRect(0, 0, width, height)
  // The left side of the front as we look at it, because the other one often has a logo. The collar is drawn from
  // the chest too, for the photo's own collar is too narrow.
  const beside = 0.025 * width, wide = Math.min(0.42 * (fit?.chest ?? USUAL_CHEST) * width, zipX(zip, (top.y + bottom.y) / 2) * width) - beside
  const from = top.y * height, length = (bottom.y - top.y) * height
  for (let y = 0; y < height; y += STEP) {
    const middle = zipX(zip, y / height) * width, part = Math.min(1, Math.max(0, (y - from) / length))
    c.drawImage(photo, middle - beside - wide, from + (0.2 + 0.72 * part) * length, wide, 1, middle - 0.75 * wide, y, 1.5 * wide, STEP)
  }
  const depth = c.createLinearGradient(0, from, 0, from + 0.3 * length)
  depth.addColorStop(0, 'rgba(0,0,0,.16)')
  depth.addColorStop(0.35, 'rgba(0,0,0,.46)')
  depth.addColorStop(1, 'rgba(0,0,0,.42)')
  c.globalCompositeOperation = 'source-atop'
  c.fillStyle = depth
  c.fillRect(0, 0, width, height)
  if (!fit?.neck) { // then only the photo itself says where the collar ends
    c.globalCompositeOperation = 'destination-in'
    c.drawImage(photo, 0, 0)
  }
  c.globalCompositeOperation = 'source-over'
}

/** A plain light T-shirt, for showing an item on its own. */
function drawShirt(c: CanvasRenderingContext2D, zip: Zip, width: number, height: number, fit: Fit | null) {
  const { top, bottom } = normalizeZip(zip)
  const u = width * (fit?.chest ?? USUAL_CHEST) * 0.95, neck = ((fit?.neck.y ?? top.y) - top.y) * height + 0.1 * u
  const hem = isFullZip(zip) ? (bottom.y - top.y) * height * 0.95 : height
  const shirt = new Path2D()
  shirt.moveTo(-0.2 * u, neck)
  shirt.quadraticCurveTo(0, neck + 0.17 * u, 0.2 * u, neck)
  shirt.lineTo(0.5 * u, neck + 0.12 * u)
  shirt.lineTo(0.5 * u, hem)
  shirt.lineTo(-0.5 * u, hem)
  shirt.lineTo(-0.5 * u, neck + 0.12 * u)
  shirt.closePath()
  const collar = new Path2D()
  collar.moveTo(-0.215 * u, neck + 0.01 * u)
  collar.quadraticCurveTo(0, neck + 0.215 * u, 0.215 * u, neck + 0.01 * u)
  c.save()
  c.translate(top.x * width, top.y * height)
  c.rotate(-Math.atan2((bottom.x - top.x) * width, (bottom.y - top.y) * height))
  c.fillStyle = '#f7f6f3'
  c.fill(shirt)
  c.lineWidth = Math.max(1, width * 0.003)
  c.strokeStyle = 'rgba(0,0,0,.2)'
  c.stroke(shirt)
  c.stroke(collar)
  c.restore()
}

/** The top edge of the back, behind the collar: from one end of the neckline to the other, hanging through a little.
 *  Folding the front back takes its ends along. */
function rim({ y, zip, gap }: Row, fit: Fit | null, width: number, height: number, down = 0) {
  const neck = fit?.neck, turned = ((fit?.tilt ?? 0) * Math.PI) / 180
  // A little inside the ends, so nothing sticks out where the collar is rounded, and as low as the front dips there.
  const part = 0.85 * Math.min(1, gap / (0.03 * width)), reach = neck ? part * (neck.width / 2) * width : 0
  const at = neck ? { x: neck.x * width, y: neck.y * height + ((1 - part ** 2) * Math.min(neck.depth, 0.06) + 0.004) * width } : { x: zip, y }
  // At a deep neckline the ends are where the two sides of the front begin.
  if (isDeep(fit)) at.y = fit.neck.y * height + 0.004 * width
  const x = (side: -1 | 1) => {
    if (isDeep(fit)) return zip + side * (gap + 2)
    const end = at.x + side * reach * Math.cos(turned), edge = zip + side * gap
    const moved = side < 0 ? end * ((zip - gap) / zip) : width - (width - end) * ((width - zip - gap) / (width - zip))
    return side < 0 ? Math.min(moved, edge - 2) : Math.max(moved, edge + 2)
  }
  const [left, right] = [x(-1), x(1)], tilt = Math.tan(turned)
  const points = { left: { x: left, y: at.y + (left - at.x) * tilt + down }, right: { x: right, y: at.y + (right - at.x) * tilt + down } }
  const curve = (path: Path2D) => path.quadraticCurveTo((left + right) / 2, (points.left.y + points.right.y) / 2 + 0.27 * (right - left), points.right.x, points.right.y)
  return { ...points, curve }
}

/** The inside of the item's back, only where the opening shows it. */
export function drawBack(c: CanvasRenderingContext2D, inside: HTMLCanvasElement, zip: Zip, open: number, shirt = false, fit: Fit | null = null) {
  const { width, height } = inside
  c.clearRect(0, 0, width, height)
  if (shirt && open <= 0) return // an item on its own and closed is just its photo
  const rows = frontRows(zip, open, width, height, fit)
  if (rows.length < 2) return
  const hood = !fit?.neck || fit.neck.hood, at = fit?.neck.y ?? normalizeZip(zip).top.y
  const end = ((fit?.hem.y ?? normalizeZip(zip).bottom.y) - 0.015) * height
  const collar = rows.find((r) => r.y >= at * height) ?? rows[0], back = new Path2D()
  let lower = rows.filter((r) => r.y < end)
  if (!hood) {
    const { left, right, curve } = rim(collar, fit, width, height), lap = ((fit?.neck.depth ?? 0) + 0.03) * width
    lower = lower.filter((r) => r.y > Math.max(left.y, right.y) + lap)
    back.moveTo(left.x, left.y + lap)
    back.lineTo(left.x, left.y)
    curve(back)
    back.lineTo(right.x, right.y + lap)
  } else if (lower.length) back.moveTo(lower[0].zip, lower[0].y)
  // A little wider than the opening, so no gap shows along the folded edges.
  lower.forEach((r) => back.lineTo(r.zip + r.gap + 2, r.y))
  const last = lower.at(-1)
  if (last) back.quadraticCurveTo(last.zip, last.y - 0.02 * width, last.zip - last.gap - 2, last.y) // the back hangs a little higher in the middle
  lower.toReversed().forEach((r) => back.lineTo(r.zip - r.gap - 2, r.y))
  back.closePath()
  c.save()
  c.clip(back)
  c.drawImage(inside, 0, 0)
  if (!hood) {
    const stroke = (down: number, color: string, lineWidth: number) => {
      const path = new Path2D(), { left, curve } = rim(collar, fit, width, height, down * width)
      path.moveTo(left.x, left.y)
      curve(path)
      c.strokeStyle = color
      c.lineWidth = lineWidth * width
      c.stroke(path)
    }
    stroke(0.001, 'rgba(255,255,255,.16)', 0.008) // light on the fold of the collar
    stroke(0.045, 'rgba(0,0,0,.16)', 0.003) // the seam under it
  }
  if (shirt) drawShirt(c, zip, width, height, fit)
  c.restore()
}
