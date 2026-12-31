import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, createContext, useContext, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { showLayers, useBackend } from '../../data/hooks'
import { outfitName } from '../../domain/outfitFilters'
import type { Item, Layer, Outfit } from '../../domain/types'
import { useSay } from '../../ui/Say'
import { addItem, removeItem, swapItem } from '../canvas/arrange'
import { ChangedError, DeletedError, sameLayers, storeOutfit, whenStored } from '../canvas/storeOutfit'

/** What an outfit looks like, and the taps that led there, for Undo. */
type Work = { layers: Layer[]; past: { before: Layer[]; after: Layer[] }[] }
type Edits = {
  now: Work
  /** What is surely in the database. */
  saved: Work
  /** How many saves have not been answered yet. */
  sending: number
}
const NOTHING: Work['past'] = []
type Change = (outfit: Outfit, now: Work) => void
const Context = createContext<{ change: Change; pastOf: (id: string) => Work['past'] } | null>(null)

function whyNot(error: unknown, outfit: Outfit): string {
  const name = outfitName(outfit)
  if (error instanceof DeletedError) return `${name} was deleted on the other phone, so your change was not saved.`
  if (error instanceof ChangedError) return `${name} was changed on the other phone, so your change was not saved. Try again.`
  return `Your change to ${name} didn't save. Try again.`
}

/** Saves accessories that are put on or taken off, one after another. It stays while pages open and close, so a change
 *  shows everywhere at once, and one that fails is put back and pointed out wherever the person is by then. */
export function AccessoryEdits({ children }: { children: ReactNode }) {
  const backend = useBackend()
  const queries = useQueryClient()
  const all = useRef(new Map<string, Edits>())
  const { say, unsay } = useSay()
  const failed = useRef<string | null>(null)
  const { pathname } = useLocation()
  useEffect(() => unsay('accessories'), [pathname, unsay]) // the page that showed it is closed
  useEffect(() => whenStored((id) => void (failed.current === id && unsay('accessories'))), [unsay])

  const change: Change = (outfit, now) => {
    const { id, owner, name, note, seasons, favorite } = outfit
    const before = all.current.get(id)
    const edits = before?.sending ? before : { now, saved: { layers: outfit.layers, past: before?.now.past ?? NOTHING }, sending: 0 }
    edits.now = now
    edits.sending++
    all.current.set(id, edits)
    showLayers(queries, backend, id, now.layers, true)

    const answered = (error?: unknown) => {
      if (!error) edits.saved = now
      if (--edits.sending) return // a later tap holds this one too, so only the last one counts
      if (error) {
        edits.now = edits.saved
        failed.current = id
        say({ about: 'accessories', text: whyNot(error, outfit), failed: true })
      }
      showLayers(queries, backend, id, edits.now.layers, false)
      void queries.invalidateQueries()
    }
    storeOutfit(
      backend, { id, owner, name, note, seasons, favorite, layers: now.layers },
      () => ({ ...outfit, layers: edits.saved.layers }), { small: true },
    ).then(() => answered(), answered)
  }
  return (
    <Context.Provider value={{ change, pastOf: (id) => all.current.get(id)?.now.past ?? NOTHING }}>
      {children}
    </Context.Provider>
  )
}

/** Putting accessories on and off an outfit, swapping pieces, opening zips and buttons, and undoing that. */
export function useAccessories(outfit: Outfit, items: Item[]) {
  const { change, pastOf } = useContext(Context)!
  const { layers } = outfit
  // Only from where this phone left off: what the other one did since cannot be undone here.
  const past = pastOf(outfit.id), at = past.findLastIndex((step) => sameLayers(step.after, layers))
  const go = (after: Layer[]) => change(outfit, { layers: after, past: [...past.slice(0, at + 1), { before: layers, after }] })
  const toggle = (item: Item) => go(layers.some((l) => l.itemId === item.id) ? removeItem(layers, item.id, items) : addItem(layers, item, items))
  const swap = (id: string, other: Item) => go(swapItem(layers, id, other, items))
  function setOpen(itemId: string, open: number) {
    if (layers.some((l) => l.itemId === itemId && l.open !== open)) go(layers.map((l) => (l.itemId === itemId ? { ...l, open } : l)))
  }
  return { toggle, swap, setOpen, undo: at < 0 ? undefined : () => change(outfit, { layers: past[at].before, past: past.slice(0, at) }) }
}
