import type { Crop } from '../domain/types'
import type { Pixels } from './alpha'
import { type Stroke, paint } from './mask'

const MAX_UNDO = 20
type Point = { x: number; y: number }

/** One sitting in the photo editor: the original photo, the mask being painted, and its undo steps. */
export class EditSession {
  private history: Uint8ClampedArray[] = []
  constructor(readonly original: Pixels, public mask: Uint8ClampedArray) {}

  get canUndo() {
    return this.history.length > 0
  }
  /** Call once before each stroke. */
  begin() {
    this.history.push(this.mask.slice())
    if (this.history.length > MAX_UNDO) this.history.shift()
  }
  undo() {
    this.mask = this.history.pop() ?? this.mask
  }
  useWholePhoto() {
    this.begin()
    this.mask.fill(255)
  }
  /** Paints a line and returns the area that needs redrawing. */
  drag(from: Point, to: Point, r: number, mode: Stroke['mode']): Crop {
    const { width, height } = this.original
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (r / 4)))
    for (let i = 0; i <= steps; i++) {
      paint(this.mask, width, height, { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, r, mode })
    }
    const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v))
    const x = clamp(Math.floor(Math.min(from.x, to.x) - r) - 1, width)
    const y = clamp(Math.floor(Math.min(from.y, to.y) - r) - 1, height)
    return {
      x, y,
      w: clamp(Math.ceil(Math.max(from.x, to.x) + r) + 2, width) - x,
      h: clamp(Math.ceil(Math.max(from.y, to.y) + r) + 2, height) - y,
    }
  }
}
