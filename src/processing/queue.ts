import type { Item, Label, Photo } from '../domain/types'

/** A photo to put on an item, sometimes with a second one of the person's own beside it to switch to. */
export type NewPhoto = Photo & Partial<Pick<Item, 'altPhoto' | 'altIsOwn'>>

export type QueueDeps = {
  /** Items that are new, or still waiting for a label. */
  listPending(): Promise<Item[]>
  /** Null when the other phone is already working on it. */
  claim(id: string): Promise<string | null>
  release(id: string, claimId: string): Promise<void>
  processUpload(item: Item): Promise<{ photo: NewPhoto; problem: 'no_transparency' | 'empty_cutout' | null }>
  /** Not there when people choose type and color themselves. */
  label?(item: Item): Promise<Label | 'limit' | 'unavailable'>
  /** False when the claim has ended, because a person or the other phone changed the item. */
  updateItem(id: string, patch: Partial<Item>, claimId: string): Promise<boolean>
  /** Removes the raw upload once the finished photo is safely saved. */
  cleanUp(id: string): Promise<void>
  /** Removes a finished photo that turned out not to be needed. */
  discard(photo: NewPhoto): Promise<void>
  /** Keeps labeling under the free service's per-minute limit. */
  pause(): Promise<void>
  /** Looks once at the outlines of photos that were saved before outlines were looked at. */
  measureOld(): Promise<void>
}

const MAX_ATTEMPTS = 3
const MAX_MISSES = 3 // labeling is probably down after this many failures in a row

export function createQueue(deps: QueueDeps): () => Promise<void> {
  let running: Promise<void> | null = null

  async function runAll() {
    let labeled = 0
    let misses = 0
    let canLabel = !!deps.label

    async function work(item: Item, claimId: string) {
      if (item.status === 'incoming') {
        const { photo, problem } = await deps.processUpload(item)
        const patch = { ...photo, status: 'check' as const, checkReason: problem ?? ('waiting_label' as const) }
        if (!(await deps.updateItem(item.id, patch, claimId))) return deps.discard(photo)
        item = { ...item, ...patch }
        // The photo is safe now. A leftover upload only takes up a little space.
        await deps.cleanUp(item.id).catch(() => {})
      }
      if (item.checkReason !== 'waiting_label' || !canLabel || !deps.label) return
      if (labeled++ > 0) await deps.pause()
      const label = await deps.label(item)
      if (label === 'limit' || label === 'unavailable') {
        canLabel = label === 'unavailable' && ++misses < MAX_MISSES
        return
      }
      misses = 0
      await deps.updateItem(item.id, {
        type: label.type,
        color: label.color,
        status: label.sure ? 'ready' : 'check',
        checkReason: label.sure ? null : 'unsure',
      }, claimId)
    }

    async function finish(item: Item) {
      const claimId = await deps.claim(item.id)
      if (!claimId) return
      try {
        await work(item, claimId)
      } catch (error) {
        // The upload stays untouched and is tried again next time, until it has clearly failed for good.
        // Look first: the photo may have been saved just before the connection dropped, and then only the label is missing.
        if (item.status === 'incoming' && item.attempts + 1 >= MAX_ATTEMPTS) {
          const now = (await deps.listPending()).find((i) => i.id === item.id)
          if (now?.status === 'incoming') await deps.updateItem(item.id, { status: 'check', checkReason: 'failed' }, claimId)
        }
        throw error
      } finally {
        await deps.release(item.id, claimId).catch(() => {}) // it runs out by itself after two minutes
      }
    }

    for (const item of await deps.listPending())
      await finish(item).catch((error) => console.warn(`Could not finish item ${item.id}`, error))
    await deps.measureOld()
  }

  return () => (running ??= runAll().finally(() => (running = null)))
}
