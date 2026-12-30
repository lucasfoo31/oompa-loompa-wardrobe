import { useQueryClient } from '@tanstack/react-query'
import { type ReactNode, createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { showDay, useBackend } from '../../data/hooks'
import { changeSaved } from '../../data/offline'
import { dayName } from '../../domain/calendarDays'
import { todayLocal } from '../../domain/dates'
import { dayId } from '../../domain/dayId'
import { PROFILE_NAMES } from '../../domain/names'
import { outfitName } from '../../domain/outfitFilters'
import type { CalendarEntry, Outfit, ProfileId } from '../../domain/types'
import { useSay } from '../../ui/Say'
import { outfitsStored } from '../canvas/storeOutfit'

type Change = {
  entry: CalendarEntry
  /** Whether the outfit is put on the day or taken off. */
  put: boolean
  /** True when it goes there for the first time, rather than back to where it was. */
  isNew?: boolean
  done: () => string; failed: string
  undo?: Change
}
type Days = {
  add: (owner: ProfileId, date: string, outfit: Outfit) => void
  remove: (entry: CalendarEntry) => void
  /** The ids of the days being saved. */
  saving: ReadonlySet<string>
}
const Context = createContext<Days | null>(null)
// All in ms.
const PATIENCE = 20_000
const CHECK = 8_000
const SLOW = 1_500

class GoneError extends Error {}
const wornIn = (outfit: Outfit) => [...outfit.layers].sort((a, b) => a.z - b.z).map((l) => l.itemId)
const called = (date: string) => (date === todayLocal() ? 'today' : dayName(date))
const within = <T,>(work: Promise<T>, ms: number) => {
  let timer: ReturnType<typeof setTimeout>
  return Promise.race([work, new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error('No answer')), ms)))]).finally(() => clearTimeout(timer))
}

/** Puts outfits on days and takes them off, one change after another. A change shows everywhere at once, says what
 *  happened with Undo, and is put back when it cannot be saved. It lives above the pages, so closing one loses nothing. */
export function DayChanges({ children }: { children: ReactNode }) {
  const backend = useBackend()
  const queries = useQueryClient()
  const { say, unsay } = useSay()
  const queue = useRef<Promise<void>>(Promise.resolve())
  /** By day: how many changes are on their way, and what is surely in the database. */
  const open = useRef(new Map<string, { left: number; saved: CalendarEntry | null }>())
  /** By day: what someone wanted last, and what could not be saved. */
  const wanted = useRef(new Map<string, Change>()), failures = useRef(new Map<string, { change: Change; gone: boolean }>())
  const [saving, setSaving] = useState<ReadonlySet<string>>(new Set())
  const isSaving = saving.size > 0
  useEffect(() => {
    if (!isSaving) return
    const timer = setTimeout(() => say({ about: 'saving', text: 'Saving…', stays: true }), SLOW)
    return () => {
      clearTimeout(timer)
      unsay('saving')
    }
  }, [isSaving, say, unsay])

  const days = useMemo(() => {
    /** Saves what the outfit is made of now, not what this phone last saw: a change to it may be on its way, or come from the other phone. */
    async function store({ entry, isNew }: Change, stillWaiting: () => boolean): Promise<CalendarEntry> {
      let now = entry
      if (entry.outfitId && (isNew || entry.date >= todayLocal())) {
        const outfit = (await backend.listOutfits()).find((o) => o.id === entry.outfitId)
        if (isNew && (!outfit || outfit.deletedAt)) throw new GoneError()
        now = outfit ? { ...entry, itemIds: wornIn(outfit) } : { ...entry, outfitId: null }
      }
      if (!stillWaiting()) throw new Error('Too late') // the person was told that it failed
      await backend.addEntry(now)
      return now
    }
    const reload = () => void queries.invalidateQueries({ queryKey: ['calendar'] })

    /** One message for everything that failed, however much it is. */
    function tellFailures() {
      const all = [...failures.current.values()], again = all.filter((f) => !f.gone)
      if (!all.length) return unsay('failed days')
      say({
        about: 'failed days', failed: true,
        text: all.length > 1 ? `${all.length} changes to the calendar were not saved.` : `${all[0].change.failed}${all[0].gone ? ' It was deleted on the other phone.' : ''}`,
        action: again.length ? { label: 'Try again', run: () => { failures.current.clear(); again.forEach((f) => make(f.change)) } } : undefined,
        onClose: () => failures.current.clear(),
      })
    }
    /** An answer that came after nobody waited for it any more. What was wanted last wins. */
    function cameLate(change: Change) {
      const { id } = change.entry, last = wanted.current.get(id)
      if (last && last !== change) return make(last, true)
      failures.current.delete(id)
      tellFailures()
      reload()
    }

    function make(change: Change, quiet = false) {
      const { entry, put, done, undo } = change, { id } = entry
      const mine = open.current.get(id) ?? { left: 0, saved: queries.getQueryData<CalendarEntry[]>(['calendar'])?.find((d) => d.id === id) ?? null }
      mine.left++
      open.current.set(id, mine)
      wanted.current.set(id, change)
      setSaving(new Set(open.current.keys()))
      if (failures.current.delete(id)) tellFailures()
      showDay(queries, backend, id, put ? entry : null, true)

      queue.current = queue.current.then(async () => {
        if (put) await outfitsStored()
        let waiting = true, error: unknown
        const work: Promise<CalendarEntry | null> = put ? store(change, () => waiting) : backend.removeEntry(id).then(() => null)
        try {
          mine.saved = await within(work, PATIENCE)
        } catch (e) {
          waiting = false
          error = e
          void work.then(() => cameLate(change), () => {})
          // Often only the answer was lost, and the change is there.
          const now = await within(backend.listCalendar(), CHECK).catch(() => null)
          if (now) mine.saved = now.find((d) => d.id === id) ?? null
          if (now && !!mine.saved === put) error = undefined
        }
        if (!error && backend.persistent) changeSaved('calendar', (rows) => [...rows.filter((row) => row.id !== id), ...(mine.saved ? [mine.saved] : [])])
        const isLast = !--mine.left
        if (isLast) {
          open.current.delete(id)
          showDay(queries, backend, id, mine.saved, false)
          setSaving(new Set(open.current.keys()))
        }
        if (error && isLast) {
          failures.current.set(id, { change, gone: error instanceof GoneError })
          tellFailures()
        } else if (!error && !quiet) say({ about: 'day', text: done(), action: undo && { label: 'Undo', run: () => make(undo) } })
        reload()
      })
    }
    return {
      add(owner: ProfileId, date: string, outfit: Outfit) {
        const entry = { id: dayId(owner, date, outfit.id), owner, date, outfitId: outfit.id, itemIds: wornIn(outfit) }
        make({
          entry, put: true, isNew: true, done: () => `Added to ${PROFILE_NAMES[owner]}'s calendar for ${called(date)}`, failed: `${outfitName(outfit)} was not added for ${dayName(date)}.`,
          undo: { entry, put: false, done: () => 'Taken off again', failed: `${outfitName(outfit)} was not taken off ${dayName(date)}.` },
        })
      },
      remove: (entry: CalendarEntry) => make({
        entry, put: false, done: () => `Removed from ${called(entry.date)}`, failed: `It was not removed from ${dayName(entry.date)}.`,
        undo: { entry, put: true, done: () => 'Put back', failed: `It was not put back on ${dayName(entry.date)}.` },
      }),
    }
  }, [backend, queries, say, unsay])

  return <Context.Provider value={useMemo(() => ({ ...days, saving }), [days, saving])}>{children}</Context.Provider>
}

export function useDays(): Days {
  const days = useContext(Context)
  if (!days) throw new Error('DayChanges is missing')
  return days
}
