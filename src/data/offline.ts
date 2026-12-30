import type { CalendarEntry, Item, Outfit, Profile } from '../domain/types'

// The last lists that loaded are kept on the phone, so the closet opens without a connection.
type Lists = { items: Item[]; outfits: Outfit[]; profiles: Profile[]; calendar: CalendarEntry[] }
type Row = Record<string, unknown>

const VERSION = 1 // raise this when Item or Outfit changes so much that screens cannot show an older copy
const key = (name: string) => `saved-${name}`
const hasText = (row: Row, ...names: string[]) => names.every((name) => typeof row[name] === 'string')
const looksRight = {
  items: (row: Row) => hasText(row, 'id', 'owner', 'status', 'createdAt'),
  outfits: (row: Row) => hasText(row, 'id', 'owner') && Array.isArray(row.layers) && Array.isArray(row.seasons),
  profiles: (row: Row) => hasText(row, 'id'),
  calendar: (row: Row) => hasText(row, 'id', 'owner', 'date') && Array.isArray(row.itemIds),
}

let logouts = 0
let loads = 0
const newestKept = { items: 0, outfits: 0, profiles: 0, calendar: 0 }

export function savedList<Name extends keyof Lists>(name: Name): Lists[Name] | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key(name))!)
    return saved.version === VERSION && saved.rows.every(looksRight[name]) ? saved.rows : undefined
  } catch {
    return undefined // nothing saved, or it cannot be read: it loads from the internet instead
  }
}

/** Loads a list and keeps a copy, unless someone logged out or a newer list was kept while it was loading. */
export async function keepList<Name extends keyof Lists>(name: Name, load: () => Promise<Lists[Name]>): Promise<Lists[Name]> {
  const before = logouts, turn = ++loads
  const rows = await load()
  if (before === logouts && turn > newestKept[name]) {
    newestKept[name] = turn
    try {
      localStorage.setItem(key(name), JSON.stringify({ version: VERSION, rows }))
    } catch { /* The phone is full or blocks storage. Only browsing offline suffers. */ }
  }
  return rows
}

/** Changes the copy without loading, for something that was surely saved. Without a copy it does nothing. */
export function changeSaved<Name extends keyof Lists>(name: Name, change: (rows: Lists[Name]) => Lists[Name]) {
  const rows = savedList(name)
  if (!rows) return
  try {
    localStorage.setItem(key(name), JSON.stringify({ version: VERSION, rows: change(rows) }))
  } catch { /* The phone is full. It comes right the next time the list loads. */ }
}

export function forgetLists() {
  logouts++
  try {
    for (const name of Object.keys(looksRight)) localStorage.removeItem(key(name))
  } catch { /* Storage is blocked, so nothing was saved either. */ }
}
