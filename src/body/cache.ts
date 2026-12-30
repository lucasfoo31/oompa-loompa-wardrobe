import type { Dressed, Mannequin, Part } from './parts'
import type { Bare } from './work'

/** How many finished figures (about 10 MB each) and bare mannequins are kept on the phone. */
export const KEPT = { figures: 8, bodies: 3 }
type Shelf = keyof typeof KEPT

export function tooOld(rows: { key: string; used: number }[], most: number): string[] {
  return [...rows].sort((a, b) => b.used - a.used).slice(most).map((r) => r.key)
}

/** A finished figure as it is kept: the cloth pictures are packed small. */
export type Packed = Omit<Dressed, 'garments'> & { garments: (Omit<Dressed['garments'][number], 'sheets'> & { sheets: Blob[] })[] }
type Kept = { figures: Packed; bodies: Bare }

const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
export const STORAGE = 'worn-figures'
const PATIENCE = 1000 // milliseconds to wait for the phone's storage before working without it

let opened: Promise<IDBDatabase> | null = null
function store(): Promise<IDBDatabase> {
  return (opened ??= new Promise((ok, no) => {
    const r = indexedDB.open(STORAGE, 1)
    let late = false
    const wait = setTimeout(() => { late = true; no(new Error('storage did not open')) }, PATIENCE)
    r.onupgradeneeded = () => { for (const shelf of Object.keys(KEPT)) { r.result.createObjectStore(shelf); r.result.createObjectStore(`${shelf} used`) } }
    r.onsuccess = () => {
      clearTimeout(wait)
      const db = r.result
      if (late) return db.close()
      // Someone is deleting everything, as at logout. Let go at once, and never save from here again.
      db.onversionchange = () => { db.close(); opened = Promise.reject(new Error('forgotten')); opened.catch(() => {}) }
      ok(db)
    }
    r.onerror = () => { clearTimeout(wait); no(r.error) }
  }))
}

// Kept results only save time, so any trouble here just means doing the work again.
export async function recall<S extends Shelf>(shelf: S, key: string): Promise<Kept[S] | null> {
  try {
    const db = await store(), thing = await done(db.transaction(shelf).objectStore(shelf).get(key) as IDBRequest<Kept[S] | undefined>)
    if (!thing) return null
    if (!whole[shelf](thing)) { await drop(shelf, key); return null }
    db.transaction(`${shelf} used`, 'readwrite').objectStore(`${shelf} used`).put(Date.now(), key)
    return thing
  } catch { return null }
}

export async function drop(shelf: Shelf, key: string): Promise<void> {
  try {
    const t = (await store()).transaction([shelf, `${shelf} used`], 'readwrite')
    await Promise.all([done(t.objectStore(shelf).delete(key)), done(t.objectStore(`${shelf} used`).delete(key))])
  } catch { /* it will be written over */ }
}

const solid = (p: Part | undefined) => p?.position instanceof Float32Array && p.normal instanceof Float32Array && p.shade instanceof Float32Array && p.index instanceof Uint32Array && p.position.length > 0
const person = (m: Mannequin | undefined) => Array.isArray(m?.parts) && m.parts.every(solid) && Array.isArray(m.shoes) && m.shoes.every((s) => solid(s) && s.color instanceof Float32Array)
/** Says whether a saved thing still has everything it needs. */
const whole: { [S in Shelf]: (thing: Kept[S]) => boolean } = {
  figures: (f) => person(f.mannequin) && Array.isArray(f.garments) && f.garments.every((g) => solid(g) && g.uv instanceof Float32Array && g.split >= 0 && g.sheets?.length === 2) && Boolean(f.place) && Array.isArray(f.skipped),
  bodies: (b) => person(b.plain) && [b.body?.trunk, b.body?.solid].every((g) => g?.data instanceof Float32Array && g.data.length === g.size[0] * g.size[1] * g.size[2]),
}

export async function keep<S extends Shelf>(shelf: S, key: string, thing: Kept[S]): Promise<void> {
  try {
    const db = await store(), t = db.transaction([shelf, `${shelf} used`], 'readwrite'), things = t.objectStore(shelf), used = t.objectStore(`${shelf} used`)
    things.put(thing, key)
    used.put(Date.now(), key)
    const [keys, times] = await Promise.all([done(used.getAllKeys()), done(used.getAll())])
    for (const old of tooOld(keys.map((k, i) => ({ key: String(k), used: Number(times[i]) })), KEPT[shelf])) { things.delete(old); used.delete(old) }
  } catch { /* no room, or private browsing */ }
}
