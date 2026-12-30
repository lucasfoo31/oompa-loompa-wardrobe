import type { Pixels } from '../processing/alpha'

/** What the worker hands to the screen: plain lists of numbers, ready to draw. */
export type Part = {
  position: Float32Array
  normal: Float32Array
  index: Uint32Array
  /** How much open air each point sees, 0 to 1. Gives the soft dark under hems and inside sleeves. */
  shade: Float32Array
  uv?: Float32Array
}
/** One garment. `sheets` are the pictures for its front and back panels, `split` is where the back starts in `index`. */
export type Garment = Part & { uv: Float32Array; split: number; sheets: [Pixels, Pixels] }
export type Mannequin = { parts: Part[]; shoes: (Part & { color: Float32Array })[] }
export type Dressed = {
  mannequin: Mannequin
  garments: Garment[]
  place: { x: number; z: number; turn: number }
  /** Ids of clothes whose outline made no sense. */
  skipped: string[]
}
