import type { Sleeves } from '../domain/types'

// Measured from real cut-outs.
/** A T-shirt whose sleeves hang down. */
export const SHORT: Sleeves = {
  left: { shoulder: { x: 0.23, y: 0.11 }, pit: { x: 0.22, y: 0.52 }, tip: { x: 0.02, y: 0.46 }, low: { x: 0.18, y: 0.52 }, mid: { x: 0.1, y: 0.49 }, end: { x: 0.1, y: 0.49 }, wide: 0.17 },
  right: { shoulder: { x: 0.77, y: 0.12 }, pit: { x: 0.79, y: 0.53 }, tip: { x: 0.98, y: 0.48 }, low: { x: 0.83, y: 0.53 }, mid: { x: 0.9, y: 0.5 }, end: { x: 0.9, y: 0.5 }, wide: 0.16 },
}
/** A T-shirt whose sleeves point outward. */
export const OUTWARD: Sleeves = {
  left: { shoulder: { x: 0.22, y: 0.12 }, pit: { x: 0.21, y: 0.45 }, tip: { x: 0.02, y: 0.27 }, low: { x: 0.11, y: 0.45 }, mid: { x: 0.07, y: 0.36 }, end: { x: 0.07, y: 0.36 }, wide: 0.17 },
  right: { shoulder: { x: 0.78, y: 0.12 }, pit: { x: 0.79, y: 0.44 }, tip: { x: 0.97, y: 0.27 }, low: { x: 0.9, y: 0.44 }, mid: { x: 0.94, y: 0.36 }, end: { x: 0.94, y: 0.36 }, wide: 0.17 },
}
/** A thermal. */
export const LONG: Sleeves = {
  left: { shoulder: { x: 0.22, y: 0.1 }, pit: { x: 0.2, y: 0.8 }, tip: { x: 0.02, y: 0.84 }, low: { x: 0.14, y: 0.96 }, mid: { x: 0.15, y: 0.5 }, end: { x: 0.1, y: 0.96 }, wide: 0.14 },
  right: { shoulder: { x: 0.78, y: 0.1 }, pit: { x: 0.79, y: 0.8 }, tip: { x: 0.98, y: 0.83 }, low: { x: 0.86, y: 0.96 }, mid: { x: 0.85, y: 0.5 }, end: { x: 0.9, y: 0.96 }, wide: 0.13 },
}
