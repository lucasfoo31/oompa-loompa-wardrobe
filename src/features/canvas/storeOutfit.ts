import type { Backend, OutfitDraft } from '../../data/backend'
import type { Layer, Outfit, ProfileId } from '../../domain/types'
import type { Draft } from './draft'

/** The other phone changed the outfit after this one last read it. Nothing was saved. */
export class ChangedError extends Error {
  constructor(readonly theirs: Outfit) {
    super('Changed on the other phone')
  }
}
/** The outfit was deleted, and a small edit is no reason to bring it back. Nothing was saved. */
export class DeletedError extends Error {}
export class NothingLeftError extends Error {}

const PATIENCE = 20_000 // milliseconds

/** What a draft looks like once it is saved. */
export const outfitOf = (draft: Draft, active: ProfileId) => ({
  id: draft.id, owner: draft.owner ?? active, name: draft.name.trim() || null, note: draft.note.trim() || null,
  seasons: draft.seasons, favorite: draft.favorite, layers: draft.layers,
})

type Content = Pick<OutfitDraft, 'owner' | 'name' | 'note' | 'seasons' | 'layers'>
const near = (a: number, b: number) => Math.abs(a - b) < 0.01 // the database rounds
const sameLayer = (a: Layer, b: Layer) => near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.rotation, b.rotation) && a.z === b.z && near(a.open, b.open)

export const sameLayers = (a: Layer[], b: Layer[]) =>
  a.length === b.length && a.every((l) => b.some((o) => o.itemId === l.itemId && sameLayer(l, o)))

/** The same outfit to look at. A heart does not count, and neither do pieces that are not in `known`. Only what people
 *  see is compared, because the database rounds numbers and adds fields of its own. */
export function sameOutfit(a: Content, b: Content, known: Set<string>): boolean {
  const left = (outfit: Content) => outfit.layers.filter((l) => known.has(l.itemId))
  return a.owner === b.owner && (a.name ?? '').trim() === (b.name ?? '').trim() && (a.note ?? '').trim() === (b.note ?? '').trim()
    && [...a.seasons].sort().join() === [...b.seasons].sort().join()
    && sameLayers(left(a), left(b))
}

type Base = Content & { favorite?: boolean }
type Options = {
  /** For a tap that changes one thing: it never brings back a deleted outfit, and its base is what the database surely held. */
  small?: boolean
}

/** What this phone knows of an outfit: the last version that was confirmed, and what it sent since. A save that seemed lost can still arrive. */
const known = new Map<string, { confirmed?: Content; sent: Content[] }>()
const knownOf = (id: string) => known.get(id) ?? { sent: [] }
const listeners = new Set<(id: string) => void>()
/** Calls back with the id of every outfit that was saved. Returns a way to stop. */
export function whenStored(tell: (id: string) => void): () => void {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
let queue: Promise<unknown> = Promise.resolve()
/** Waits until every save that was started has ended, well or not. */
export const outfitsStored = () => queue.then(() => {}, () => {})

/** Saves an outfit without the pieces that are gone for good, and brings it back if it was deleted meanwhile.
 *  With `base`, the copy the changes were made to, it refuses to save over anything newer. It can be a function, for what is
 *  only known when it is this save's turn. One save runs at a time, and one without an answer gives up, so it never holds up the next. */
export function storeOutfit(backend: Backend, outfit: OutfitDraft & { id: string }, base?: Base | (() => Base), options: Options = {}): Promise<void> {
  const turn = queue.catch(() => {}).then(() => new Promise<void>((done, failed) => {
    let waiting = true
    const timer = setTimeout(() => {
      waiting = false
      failed(new Error('No answer'))
    }, PATIENCE)
    store(backend, outfit, typeof base === 'function' ? base() : base, options, () => waiting).then(done, failed).finally(() => clearTimeout(timer))
  }))
  queue = turn
  return turn
}

async function store(backend: Backend, outfit: OutfitDraft & { id: string }, base: Base | undefined, { small }: Options, stillWaiting: () => boolean) {
  const { id } = outfit
  if (small) known.set(id, { ...knownOf(id), confirmed: base })
  const [items, outfits] = await Promise.all([backend.listItems(), base ? backend.listOutfits() : []])
  if (!stillWaiting()) return // too late: the person was told that it failed
  const there = new Set(items.map((item) => item.id))
  const now = outfits.find((o) => o.id === id)
  if (small && (!now || now.deletedAt)) throw new DeletedError()
  // An answer that got lost leaves this phone's own save there, which is not a change by the other one.
  const { confirmed, sent } = knownOf(id)
  const mine = [base, confirmed, ...sent, outfit].filter((o) => !!o)
  if (now && !mine.some((o) => sameOutfit(now, o, there))) throw new ChangedError(now)

  const layers = outfit.layers.filter((layer) => there.has(layer.itemId))
  if (!layers.length) throw new NothingLeftError()
  const favorite = now && base?.favorite === outfit.favorite ? now.favorite : outfit.favorite
  known.set(id, { confirmed, sent: [...sent, outfit] })
  await backend.saveOutfit({ ...outfit, layers, favorite })
  const later = knownOf(id).sent
  known.set(id, { confirmed: outfit, sent: later.slice(later.indexOf(outfit) + 1) })
  if (!small && stillWaiting()) await backend.updateOutfit(id, { deletedAt: null })
  for (const tell of listeners) tell(id)
}
