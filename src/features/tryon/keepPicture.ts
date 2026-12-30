import type { Backend } from '../../data/backend'
import type { ProfileId } from '../../domain/types'
import { readPixels, toWebp } from '../../processing/browser'

const LONG_SIDE = 1600

/** Where a picture of someone is, asked of the database itself: the other phone may have changed it since this one looked. */
type Place = { now: () => Promise<string | null>; set: (path: string | null) => Promise<void>; folder: string }
const bodyPhoto = (backend: Backend, who: ProfileId): Place => ({
  folder: `people/${who}`,
  now: async () => (await backend.listProfiles()).find((p) => p.id === who)?.bodyPhotoPath ?? null,
  set: (path) => backend.saveBodyPhoto(who, path),
})
const tryOn = (backend: Backend, outfitId: string, who: ProfileId): Place => ({
  folder: `tryons/${outfitId}`,
  now: async () => (await backend.listOutfits()).find((o) => o.id === outfitId)?.tryOns?.find((t) => t.profile === who)?.resultPath ?? null,
  set: (path) => backend.saveTryOn(outfitId, who, path),
})

// A file that cannot be removed right now, or that a lost connection left behind, is removed by the daily clean-up. It
// looks for pictures of people that nothing uses, so nothing here has to guess.

/** Saves a picture and then says where it is. It is made anew from its pixels, so the place it was taken is not in it. */
async function keep(backend: Backend, place: Place, file: File) {
  const path = `${place.folder}/${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.webp`
  await backend.writeFile(path, await toWebp(await readPixels(file, LONG_SIDE), 85))
  const old = await place.now()
  await place.set(path).catch(async (error) => {
    if ((await place.now().catch(() => null)) !== path) throw error // otherwise only the answer was lost
  })
  if (old) await backend.removeFiles([old]).catch(() => {})
}

async function drop(backend: Backend, place: Place, shown: string) {
  const now = await place.now()
  await place.set(null).catch(async (error) => {
    if ((await place.now().catch(() => shown)) !== null) throw error // otherwise only the answer was lost
  })
  await backend.removeFiles([...new Set([shown, now ?? shown])]).catch(() => {})
}

export const keepBodyPhoto = (backend: Backend, who: ProfileId, file: File) => keep(backend, bodyPhoto(backend, who), file)
export const keepTryOn = (backend: Backend, outfitId: string, who: ProfileId, file: File) => keep(backend, tryOn(backend, outfitId, who), file)
export const deleteBodyPhoto = (backend: Backend, who: ProfileId, shown: string) => drop(backend, bodyPhoto(backend, who), shown)
export const deleteTryOn = (backend: Backend, outfitId: string, who: ProfileId, shown: string) => drop(backend, tryOn(backend, outfitId, who), shown)
