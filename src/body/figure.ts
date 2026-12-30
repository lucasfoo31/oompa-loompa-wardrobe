import { type Field, type V3, mix, smooth } from './field'
import { bodyField, handField, headField, skeleton } from './mannequin'
import type { Mannequin, Part } from './parts'
import type { Pose } from './poses'
import type { BodyShape } from './shape'
import { shoe } from './shoes'
import { type Surface, surface } from './surface'

const plain = (s: Surface): Part => ({ ...s, shade: new Float32Array(s.position.length / 3).fill(1) })

/** Moves a part made around 0 to its place: `down` is where its own downward direction should point. */
export function placed(part: Part, at: V3, mirror: boolean, down: V3, turn = 0): Part {
  const l = Math.hypot(...down), y: V3 = [-down[0] / l, -down[1] / l, -down[2] / l]
  // Keep "forward" as close to the body's front as possible.
  const dot = y[2], f = Math.hypot(-y[0] * dot, -y[1] * dot, 1 - y[2] * dot), z: V3 = [(-y[0] * dot) / f, (-y[1] * dot) / f, (1 - y[2] * dot) / f]
  const across: V3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]], c = Math.cos(turn), n = Math.sin(turn)
  const x = across.map((v, i) => v * c - z[i] * n) as V3
  z.forEach((v, i) => { z[i] = v * c + across[i] * n })
  const move = (from: Float32Array, base: V3) => {
    const to = new Float32Array(from.length)
    for (let i = 0; i < from.length; i += 3) {
      const px = mirror ? -from[i] : from[i]
      for (let c = 0; c < 3; c++) to[i + c] = base[c] + x[c] * px + y[c] * from[i + 1] + z[c] * from[i + 2]
    }
    return to
  }
  const index = part.index.slice()
  if (mirror) for (let i = 0; i < index.length; i += 3) { const k = index[i]; index[i] = index[i + 1]; index[i + 1] = k }
  return { ...part, position: move(part.position, at), normal: move(part.normal, [0, 0, 0]), index }
}

/** `head` is made around 0, where it joins the neck. Pass another one to swap it, or null to leave the neck open for a head made elsewhere. */
export function mannequin(shape: BodyShape, pose: Pose, head: Field | null = headField(shape)): Mannequin {
  const s = skeleton(shape, pose), whole = bodyField(shape, s, false), out = shape.shoulders / 2 + shape.arm + 0.1
  const [nx, top, nz] = s.neck
  // The neck turns into the head over a few centimetres, so there is no line where they meet.
  const upper: Field = (x, y, z) => {
    if (y < top - 0.03) return whole(x, y, z)
    if (!head) return Math.max(whole(x, y, z), y - top)
    const k = smooth((y - top + 0.03) / 0.06)
    return k === 1 ? head(x - nx, y - top, z - nz) : mix(whole(x, y, z), head(x - nx, y - top, z - nz), k)
  }
  const body = surface(upper, [-out, 0.05, -0.55], [out, head ? s.headTop + 0.03 : top + 0.03, 0.55], 0.0085)
  const hand = plain(surface(handField(shape), [-0.05, -0.21, -0.06], [0.05, 0.004, 0.08], 0.003))
  const hands = [s.left, s.right].map((l, i) => placed(hand, l.wrist, i === 1, [l.wrist[0] - l.elbow[0], l.wrist[1] - l.elbow[1], l.wrist[2] - l.elbow[2]]))
  const { part } = shoe(shape), shoes = [s.left, s.right].map((l, i) => {
    const turned = placed(part, [l.ankle[0], 0, l.ankle[2]], i === 1, [0, -1, 0], l.toe)
    return { ...turned, color: part.color }
  })
  return { parts: [plain(body), ...hands], shoes }
}
