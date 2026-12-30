import { todayLocal } from '../domain/dates'
import type { CalendarEntry, Item, Outfit, Photo, Profile } from '../domain/types'
import { type Backend, needSeason } from './backend'

const PHOTO_KEYS = ['imagePath', 'thumbPath', 'originalPath', 'width', 'height', 'crop', 'zip', 'adjust', 'fit', 'clean'] as const
const photoOf = (item: Item) =>
  item.imagePath ? (Object.fromEntries(PHOTO_KEYS.map((key) => [key, item[key]])) as Photo) : null

/** Keeps everything in memory. Used by the demo closet and by tests; nothing is saved. */
export function memoryBackend(seed: { items?: Item[]; outfits?: Outfit[]; calendar?: CalendarEntry[]; profiles?: Profile[]; files?: Map<string, Blob>; loggedIn?: boolean; persistent?: boolean } = {}): Backend {
  const items = new Map((seed.items ?? []).map((item) => [item.id, item]))
  const outfits = new Map((seed.outfits ?? []).map((outfit) => [outfit.id, outfit]))
  const calendar = new Map((seed.calendar ?? []).map((entry) => [entry.id, entry]))
  const profiles = new Map((seed.profiles ?? [{ id: 'oompa', shape: null }, { id: 'loompa', shape: null }]).map((profile) => [profile.id, profile]))
  const files = seed.files ?? new Map<string, Blob>()
  const claims = new Map<string, string>()
  let loggedIn = seed.loggedIn ?? true
  const need = (id: string) => {
    const item = items.get(id)
    if (!item) throw new Error('Item not found')
    return item
  }
  return {
    persistent: seed.persistent,
    isLoggedIn: async () => loggedIn,
    logIn: async (_email, password) => {
      if (password === 'wrong') throw new Error('Invalid login credentials')
      loggedIn = true
    },
    logOut: async () => void (loggedIn = false),
    listItems: async () => [...items.values()],
    listOutfits: async () => structuredClone([...outfits.values()]),
    listProfiles: async () => [...profiles.values()],
    async updateItem(id, patch, only) {
      const item = need(id)
      if (only?.claimId && claims.get(id) !== only.claimId) return false
      if (only?.imagePath && item.imagePath !== only.imagePath) return false
      items.set(id, { ...item, ...patch })
      if (!only?.claimId) claims.delete(id)
      return true
    },
    async claimItem(id) {
      const item = need(id)
      if (claims.has(id) || (item.status !== 'incoming' && item.checkReason !== 'waiting_label')) return null
      if (item.status === 'incoming') items.set(id, { ...item, attempts: item.attempts + 1 })
      const claimId = crypto.randomUUID()
      claims.set(id, claimId)
      return claimId
    },
    async releaseItem(id, claimId) {
      if (claims.get(id) === claimId) claims.delete(id)
    },
    async addUpload(owner, cutout, original) {
      const id = crypto.randomUUID()
      files.set(`incoming/${id}/cutout.png`, cutout)
      files.set(`incoming/${id}/original.jpg`, original)
      items.set(id, {
        id, owner, type: null, color: null, name: null, brand: null, note: null, cut: null, imagePath: null, thumbPath: null,
        originalPath: null, width: null, height: null, crop: null, zip: null, adjust: null, fit: null, clean: false, altPhoto: null, photoIsShop: false, altIsOwn: false, backPhoto: null,
        status: 'incoming', checkReason: null, attempts: 0, createdAt: new Date().toISOString(), deletedAt: null,
      })
    },
    async replacePhoto(itemId, fromId, slot) {
      if (itemId === fromId) throw new Error('Choose a different photo')
      const item = need(itemId), from = photoOf(need(fromId))
      if (!from) throw new Error('That photo is not ready yet')
      if ([...outfits.values()].some((o) => o.layers.some((l) => l.itemId === fromId)) || [...calendar.values()].some((e) => e.itemIds.includes(fromId))) throw new Error('That photo belongs to an item used in an outfit')
      items.set(itemId, slot === 'back' ? { ...item, backPhoto: from } : {
        ...item, ...from, photoIsShop: true, altIsOwn: false, altPhoto: item.photoIsShop ? item.altPhoto : photoOf(item),
      })
      items.delete(fromId)
    },
    async switchPhoto(itemId) {
      const item = need(itemId)
      if (!item.altPhoto) throw new Error('This item has only one photo')
      items.set(itemId, { ...item, ...item.altPhoto, altPhoto: photoOf(item), photoIsShop: !item.photoIsShop && !item.altIsOwn })
    },
    async saveOutfit({ id = crypto.randomUUID(), owner, name, note, seasons, favorite, layers }) {
      needSeason({ owner, name, note, seasons, favorite, layers })
      layers.forEach((l) => need(l.itemId))
      if (new Set(layers.map((l) => l.itemId)).size < layers.length) throw new Error('An outfit can hold each item once')
      if (!layers.every((l) => Number.isInteger(l.z))) throw new Error('A layer needs a whole number for its order')
      if (!layers.every((l) => l.open >= 0 && l.open <= 1)) throw new Error('A zip opens from 0 to 1')
      const { createdAt, deletedAt, tryOns } = outfits.get(id) ?? { createdAt: new Date().toISOString(), deletedAt: null }
      outfits.set(id, structuredClone({ id, owner, name, note, seasons, favorite, layers, createdAt, deletedAt, ...(tryOns && { tryOns }) }))
      const today = todayLocal(), itemIds = [...layers].sort((a, b) => a.z - b.z).map((l) => l.itemId)
      for (const entry of calendar.values()) if (entry.outfitId === id && entry.date >= today) calendar.set(entry.id, { ...entry, itemIds })
      return id
    },
    async updateOutfit(id, patch) {
      const outfit = outfits.get(id)
      if (!outfit) throw new Error('Outfit not found')
      outfits.set(id, { ...outfit, ...patch })
    },
    listCalendar: async () => structuredClone([...calendar.values()]),
    async addEntry(entry) {
      if (entry.outfitId && !outfits.has(entry.outfitId)) throw new Error('Outfit not found')
      calendar.set(entry.id, structuredClone(entry))
    },
    removeEntry: async (id) => void calendar.delete(id),
    async saveBodyPhoto(owner, path) {
      profiles.set(owner, { ...(profiles.get(owner) ?? { id: owner, shape: null }), bodyPhotoPath: path })
    },
    async saveTryOn(outfitId, profile, path) {
      const outfit = outfits.get(outfitId)
      if (!outfit) throw new Error('Outfit not found')
      const others = (outfit.tryOns ?? []).filter((t) => t.profile !== profile)
      outfits.set(outfitId, { ...outfit, tryOns: path ? [...others, { profile, resultPath: path }] : others })
    },
    label: async () => 'unavailable',
    async readFile(path) {
      return files.get(path) ?? new Blob([''])
    },
    writeFile: async (path, file) => void files.set(path, file),
    removeFiles: async (paths) => paths.forEach((path) => files.delete(path)),
  }
}
