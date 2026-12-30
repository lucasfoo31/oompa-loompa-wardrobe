import type { ProfileId } from '../domain/types'

/**
 * One person's build, in metres, measured the way a tailor does: girths go all the way round.
 * Everything else (mannequin, shoes, poses, where clothes sit) is worked out from these numbers.
 */
export type BodyShape = {
  /** Decides the outline of the torso, not its size. */
  build: 'man' | 'woman'
  /** Barefoot, to the top of the head. */
  height: number
  /** Crotch to floor, barefoot. */
  inseam: number
  /** Shoulder to wrist. */
  arm: number
  /** Straight across, from the outside of one shoulder to the other. */
  shoulders: number
  /** Chin to the top of the shoulder. */
  neckLength: number
  neck: number
  chest: number
  waist: number
  hip: number
  thigh: number
  calf: number
  upperArm: number
  wrist: number
  /** Chin to the top of the head. */
  head: number
  /** Length of the bare foot. */
  foot: number
}

/** Average builds, used until the app passes a person's own numbers to `WornView`. Those never belong in this file. */
export const BODY: Record<ProfileId, BodyShape> = {
  loompa: {
    build: 'man', height: 1.77, inseam: 0.81, arm: 0.575, shoulders: 0.465, neckLength: 0.1, neck: 0.38,
    chest: 0.99, waist: 0.84, hip: 0.98, thigh: 0.56, calf: 0.375, upperArm: 0.31, wrist: 0.17, head: 0.23, foot: 0.265,
  },
  oompa: {
    build: 'woman', height: 1.65, inseam: 0.755, arm: 0.525, shoulders: 0.4, neckLength: 0.093, neck: 0.32,
    chest: 0.89, waist: 0.72, hip: 0.96, thigh: 0.55, calf: 0.355, upperArm: 0.275, wrist: 0.152, head: 0.216, foot: 0.24,
  },
}
export type Shapes = Partial<Record<ProfileId, BodyShape | undefined>>

const FIELDS: (keyof BodyShape)[] = ['build', 'height', 'inseam', 'arm', 'shoulders', 'neckLength', 'neck', 'chest', 'waist', 'hip', 'thigh', 'calf', 'upperArm', 'wrist', 'head', 'foot']
/** The numbers in a fixed order, for naming saved results. */
export const numbersOf = (s: BodyShape) => FIELDS.map((f) => s[f])
