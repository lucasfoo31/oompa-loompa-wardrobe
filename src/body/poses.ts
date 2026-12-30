/** Angles in radians. `out` is away from the body, `forward` is to the front; 0 hangs straight down. */
export type Arm = { out: number; forward: number; foreOut: number; foreForward: number }
export type Leg = { out: number; forward: number; shinOut: number; shinForward: number; toe: number }
export type Limbs = { arm: Arm; leg: Leg }
export type Pose = {
  /** The wearer's own left and right. Seen from the front, their left is on the right. */
  left: Limbs
  right: Limbs
  lean: { forward: number; side: number }
  /** Where the person stands, in metres from the middle, and which way they face. */
  place: { x: number; z: number; turn: number }
}

const relaxed: Limbs = {
  arm: { out: 0.15, forward: -0.03, foreOut: 0.075, foreForward: 0.24 },
  leg: { out: 0.036, forward: 0.01, shinOut: 0.03, shinForward: -0.035, toe: 0.2 },
}

export const POSES = {
  standing: { left: relaxed, right: relaxed, lean: { forward: 0, side: 0 }, place: { x: 0, z: 0, turn: 0 } },
} satisfies Record<string, Pose>

export type PoseName = keyof typeof POSES
