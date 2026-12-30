import type { CalendarEntry, Item, Label, Outfit, Profile, ProfileId } from '../domain/types'

export type OnlyIf = { claimId?: string; imagePath?: string }
/** An outfit to save. With an `id` it replaces that outfit, layers included. */
export type OutfitDraft = Omit<Outfit, 'id' | 'createdAt' | 'deletedAt' | 'tryOns'> & { id?: string }

export function needSeason(outfit: OutfitDraft) {
  if (!outfit.seasons.length) throw new Error('Choose at least one season.')
}

/** The login works, but this account does not belong to the wardrobe. */
export class NoAccessError extends Error {
  name = 'NoAccessError'
}

/** Everything the app needs from storage. The real one is Supabase; the demo one lives in memory. */
export type Backend = {
  /** True when lists are worth keeping on the phone, to browse without a connection. */
  persistent?: boolean
  /** Says false when the login ends by itself, and true when it works again after a pause. */
  watchLogin?(changed: (loggedIn: boolean) => void): () => void
  isLoggedIn(): Promise<boolean>
  logIn(email: string, password: string): Promise<void>
  logOut(): Promise<void>
  listItems(): Promise<Item[]>
  listOutfits(): Promise<Outfit[]>
  listProfiles(): Promise<Profile[]>
  /** With `only`, saves nothing and returns false unless the claim or photo is still the current one.
   *  A save without a claim ends any claim, so the queue never overwrites what a person chose. */
  updateItem(id: string, patch: Partial<Item>, only?: OnlyIf): Promise<boolean>
  /** Returns a claim id, or null when the other phone is already working on the item. */
  claimItem(id: string): Promise<string | null>
  releaseItem(id: string, claimId: string): Promise<void>
  addUpload(owner: ProfileId, cutout: Blob, original: Blob): Promise<void>
  replacePhoto(itemId: string, fromId: string, slot: 'main' | 'back'): Promise<void>
  switchPhoto(itemId: string): Promise<void>
  /** Returns the outfit's id. Refuses an outfit with no season, or with an item that is gone for good. */
  saveOutfit(outfit: OutfitDraft): Promise<string>
  updateOutfit(id: string, patch: { favorite?: boolean; deletedAt?: string | null }): Promise<void>
  listCalendar(): Promise<CalendarEntry[]>
  /** The entry brings its own id, so trying again after a lost answer never puts it there twice. */
  addEntry(entry: CalendarEntry): Promise<void>
  removeEntry(id: string): Promise<void>
  /** Where someone's full-body photo is, or null for none. */
  saveBodyPhoto(owner: ProfileId, path: string | null): Promise<void>
  saveTryOn(outfitId: string, profile: ProfileId, path: string | null): Promise<void>
  /** Guesses type and color. Not there when people choose those themselves; then no picture goes anywhere for it. */
  label?(imageBase64: string): Promise<Label | 'limit' | 'unavailable'>
  readFile(path: string): Promise<Blob>
  writeFile(path: string, file: Blob): Promise<void>
  removeFiles(paths: string[]): Promise<void>
}
