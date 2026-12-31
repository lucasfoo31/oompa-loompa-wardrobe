import type { Color, ItemType } from '../../supabase/functions/_shared/labels'

export { COLORS, ITEM_TYPES, isAccessory, parseLabel } from '../../supabase/functions/_shared/labels'
export type { Color, ItemType, Label } from '../../supabase/functions/_shared/labels'

export type ProfileId = 'oompa' | 'loompa'
/** `shape` is typed in by hand in the database, so it may be missing or wrong: read it with `shapesOf`. */
export type Profile = { id: ProfileId; shape: unknown; bodyPhotoPath?: string | null }
/** A picture of someone wearing an outfit, made by another app and added by hand. */
export type TryOn = { profile: ProfileId; resultPath: string }
export type Season = 'summer' | 'autumn' | 'winter' | 'spring'
export type CheckReason = 'waiting_label' | 'unsure' | 'no_transparency' | 'empty_cutout' | 'failed'
export type Crop = { x: number; y: number; w: number; h: number }
/** Positions run from 0 to 1 across the cut-out. */
export type Zip = { top: { x: number; y: number }; bottom: { x: number; y: number } }
/** What a cut-out's outline says about how the garment is worn. Places run from 0 to 1 across the cut-out, like a zip.
 *  Lengths are parts of the cut-out's width, measured along the garment, which lies turned by `tilt` degrees. */
export type Fit = {
  /** Which version of the measuring made this. */
  v: number
  tilt: number
  /** The middle of the neckline, as high as its two ends, and how far it dips between them. On clothes with a hood it is
   *  where the shoulders start, and `hood` says how far the hood goes on above that. */
  neck: { x: number; y: number; width: number; depth: number; hood: number }
  /** The width of the body under the arms. Sleeves lie over the shoulders' ends, so this stands for the shoulders too. */
  chest: number
  hem: { x: number; y: number; width: number }
  /** Null for a top without two sleeves. Not there when they were not looked for yet. */
  sleeves?: Sleeves | null
}
/** One sleeve: where it is sewn on at the shoulder, where it leaves the body under the arm, the place furthest out, the under corner
 *  of a short one's opening, and the middle of its end. `mid` is the middle of a long one at half its height, and `wide` how wide it
 *  is there; for a short one that is its opening. */
export type Sleeve = Record<'shoulder' | 'pit' | 'tip' | 'low' | 'mid' | 'end', { x: number; y: number }> & { wide: number }
export type Sleeves = { left: Sleeve; right: Sleeve }
/** How someone wears a piece of clothing on purpose. A photo has no ruler in it, so only they can say. Null is the normal fit. */
export type Cut = 'tight' | 'baggy'
/** Each setting runs from -1 to 1, where 0 leaves the photo alone. */
export type Adjust = { warmth: number; brightness: number; strength: number }

export type Photo = {
  imagePath: string
  thumbPath: string
  originalPath: string
  width: number
  height: number
  crop: Crop
  zip: Zip | null
  adjust: Adjust | null
  /** Null when the outline makes no sense, or was not looked at yet. */
  fit: Fit | null
  /** True for a picture that is already perfect, like a shop's, so the 3D model wears it without correcting light and creases. */
  clean: boolean
}

export type Item = {
  id: string
  owner: ProfileId
  type: ItemType | null
  color: Color | null
  name: string | null
  brand: string | null
  note: string | null
  /** Belongs to the garment, not to a photo of it. */
  cut: Cut | null
  imagePath: string | null
  thumbPath: string | null
  originalPath: string | null
  width: number | null
  height: number | null
  crop: Crop | null
  zip: Zip | null
  adjust: Adjust | null
  fit: Fit | null
  clean: boolean
  altPhoto: Photo | null
  /** True while a shop photo is showing and `altPhoto` holds the person's own. */
  photoIsShop: boolean
  /** True while `altPhoto` is a second photo of the person's own, so no shop photo is involved. */
  altIsOwn: boolean
  backPhoto: Photo | null
  status: 'incoming' | 'ready' | 'check'
  checkReason: CheckReason | null
  /** How often a phone has started on this photo. */
  attempts: number
  createdAt: string
  deletedAt: string | null
}

/** One item placed in an outfit. `open` is the zip: 0 is closed, 1 is fully open. */
export type Layer = { itemId: string; x: number; y: number; width: number; rotation: number; z: number; open: number }

export type Outfit = {
  id: string
  owner: ProfileId
  name: string | null
  note: string | null
  seasons: Season[]
  favorite: boolean
  layers: Layer[]
  tryOns?: TryOn[]
  createdAt: string
  deletedAt: string | null
}

/** An outfit on a day in someone's calendar. `itemIds` is what was worn, kept as it was even if the outfit changes or goes later. */
export type CalendarEntry = { id: string; owner: ProfileId; date: string; outfitId: string | null; itemIds: string[] }
