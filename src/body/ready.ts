// Small jobs around the body view that the app may do at any time. No three.js and no React here.
import type { ProfileId } from '../domain/types'
import { STORAGE } from './cache'
import { Dresser } from './dresser'
import { orderOf } from './order'
import type { BodyShape } from './shape'

/** Makes and saves someone's bare body while the app has nothing else to do, so their first outfit is quicker. Never fails. */
export async function prepareBody(profile: ProfileId, shape?: BodyShape): Promise<void> {
  if (typeof Worker === 'undefined') return
  const dresser = new Dresser()
  await dresser.dress([orderOf({ profile, clothes: [] }, shape && { [profile]: shape })], { bareOnly: true }).catch(() => {})
  dresser.stop()
}

/**
 * Deletes every saved figure and body from this phone, for logging out. Work in progress is stopped first, so nothing is saved afterwards.
 * Gives false when the phone would not delete them within a few seconds.
 */
export function forgetFigures(): Promise<boolean> {
  for (const d of [...Dresser.all]) d.stop('forgotten')
  if (typeof indexedDB === 'undefined') return Promise.resolve(true)
  return new Promise((done) => {
    const wait = setTimeout(() => done(false), 5000), end = (ok: boolean) => { clearTimeout(wait); done(ok) }
    const r = indexedDB.deleteDatabase(STORAGE)
    r.onsuccess = () => end(true)
    r.onerror = () => end(false)
    // When another tab holds on to it, the phone finishes the moment that tab lets go.
  })
}
