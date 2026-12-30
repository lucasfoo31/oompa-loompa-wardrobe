import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { todayLocal } from '../domain/dates'
import type { CalendarEntry, Layer, Outfit } from '../domain/types'
import type { Backend } from './backend'
import { keepList, savedList } from './offline'
import { shapesOf } from './shapes'

const BackendContext = createContext<Backend | null>(null)
export const BackendProvider = BackendContext.Provider

export function useBackend(): Backend {
  const backend = useContext(BackendContext)
  if (!backend) throw new Error('BackendProvider is missing')
  return backend
}

/** Shows the copy saved on this phone at once, if there is one, and always loads the newest list as well. */
const showSaved = <Name extends 'items' | 'outfits' | 'profiles' | 'calendar'>(backend: Backend, name: Name) =>
  ({ initialData: () => (backend.persistent ? savedList(name) : undefined), initialDataUpdatedAt: 0 })

export function useItems() {
  const backend = useBackend()
  const load = () => backend.listItems()
  return useQuery({ queryKey: ['items'], queryFn: () => (backend.persistent ? keepList('items', load) : load()), ...showSaved(backend, 'items') })
}

/** Layers on their way to the database, by outfit. A list that loads meanwhile shows them too. */
const onTheWay = new WeakMap<Backend, Map<string, Layer[]>>()
const withLayers = (outfits: Outfit[], changed: Map<string, Layer[]>) =>
  outfits.map((o) => (changed.has(o.id) ? { ...o, layers: changed.get(o.id)! } : o))
/** Shows other layers for an outfit on every page at once, before (`sending`) or after the database has answered. */
export function showLayers(queries: QueryClient, backend: Backend, id: string, layers: Layer[], sending: boolean) {
  const changed = onTheWay.get(backend) ?? new Map<string, Layer[]>()
  onTheWay.set(backend, changed)
  if (sending) changed.set(id, layers)
  else changed.delete(id)
  queries.setQueryData<Outfit[]>(['outfits'], (list) => list && withLayers(list, new Map([[id, layers]])))
}
export function useOutfits() {
  const backend = useBackend()
  const load = () => backend.listOutfits()
  const loadAll = async () => {
    const outfits = await (backend.persistent ? keepList('outfits', load) : load())
    return withLayers(outfits, onTheWay.get(backend) ?? new Map())
  }
  return useQuery({ queryKey: ['outfits'], queryFn: loadAll, ...showSaved(backend, 'outfits') })
}

/** Days on their way to the database, by id, with null for one being taken off. A list that loads meanwhile shows them too. */
const daysOnTheWay = new WeakMap<Backend, Map<string, CalendarEntry | null>>()
const withDays = (days: CalendarEntry[], changed: Map<string, CalendarEntry | null>) =>
  [...days.filter((day) => !changed.has(day.id)), ...[...changed.values()].filter((day) => !!day)]
    .sort((a, b) => (a.id < b.id ? -1 : 1)) // like the database, so two outfits on one day do not change places by themselves
/** Shows a day everywhere at once, before (`sending`) or after the database has answered. */
export function showDay(queries: QueryClient, backend: Backend, id: string, day: CalendarEntry | null, sending: boolean) {
  const changed = daysOnTheWay.get(backend) ?? new Map<string, CalendarEntry | null>()
  daysOnTheWay.set(backend, changed)
  if (sending) changed.set(id, day)
  else changed.delete(id)
  queries.setQueryData<CalendarEntry[]>(['calendar'], (days) => days && withDays(days, new Map([[id, day]])))
}
/** Both people's calendars, all days. */
export function useCalendar() {
  const backend = useBackend()
  const load = () => backend.listCalendar()
  const loadAll = async () => {
    const days = await (backend.persistent ? keepList('calendar', load) : load())
    return withDays(days, daysOnTheWay.get(backend) ?? new Map())
  }
  return useQuery({ queryKey: ['calendar'], queryFn: loadAll, ...showSaved(backend, 'calendar') })
}

export function useProfiles() {
  const backend = useBackend()
  const load = () => backend.listProfiles()
  return useQuery({ queryKey: ['profiles'], queryFn: () => (backend.persistent ? keepList('profiles', load) : load()), ...showSaved(backend, 'profiles') })
}

/** Both people's bodies for the 3D model. `waiting` is true while they may still arrive, so nobody is dressed twice. */
export function useShapes() {
  const { data, isPending, fetchStatus } = useProfiles()
  return { shapes: useMemo(() => shapesOf(data ?? []), [data]), waiting: isPending && fetchStatus === 'fetching' }
}

/** Runs a change, then reloads everything it could have touched. */
export function useChange<Input>(change: (backend: Backend, input: Input) => Promise<unknown>, onDone?: () => void) {
  const backend = useBackend()
  const queries = useQueryClient()
  return useMutation({
    mutationFn: (input: Input) => change(backend, input),
    onSuccess: async () => {
      await queries.invalidateQueries()
      onDone?.()
    },
  })
}

function watchDay(changed: () => void) {
  // An app that slept overnight wakes up on another day.
  const timer = setInterval(changed, 30_000)
  document.addEventListener('visibilitychange', changed)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', changed)
  }
}
/** Today as YYYY-MM-DD, also after midnight. */
export const useToday = () => useSyncExternalStore(watchDay, () => todayLocal())

function watchConnection(changed: () => void) {
  addEventListener('online', changed)
  addEventListener('offline', changed)
  return () => {
    removeEventListener('online', changed)
    removeEventListener('offline', changed)
  }
}
export const useOnline = () => useSyncExternalStore(watchConnection, () => navigator.onLine)

const loaded = new Map<string, Promise<string>>()

/** Photos never change once saved, so each is downloaded once and then kept on the phone. */
export async function loadPhoto(backend: Backend, path: string): Promise<Blob> {
  // Only the real closet keeps photos on the phone. The demo shares the same address, so it must not touch them.
  // A phone that is full or blocks storage still shows the photo; it just has to load it again next time.
  const store = backend.persistent && 'caches' in globalThis ? await caches.open('photos').catch(() => null) : null
  const key = `/photo/${encodeURIComponent(path)}`
  let file = await (await store?.match(key))?.blob()
  if (!file) {
    file = await backend.readFile(path)
    await store?.put(key, new Response(file)).catch(() => {})
  }
  return file
}

/** Removes the copies on this phone of pictures in `folder` that are no longer used, also when the other phone deleted them. */
export async function forgetUnused(backend: Backend, folder: string, used: string[]) {
  for (const path of loaded.keys()) if (path.startsWith(folder) && !used.includes(path)) loaded.delete(path)
  if (!backend.persistent || !('caches' in globalThis)) return
  const store = await caches.open('photos')
  for (const { url } of await store.keys()) {
    const path = decodeURIComponent(url.slice(url.indexOf('/photo/') + '/photo/'.length))
    if (path.startsWith(folder) && !used.includes(path)) await store.delete(url)
  }
}

/** A photo, or whether it failed to load. A new `attempt` tries again. */
export function useImageOrFailure(path: string | null, attempt = 0): { url?: string; failed?: boolean } {
  const backend = useBackend()
  const [image, setImage] = useState<{ url?: string; failed?: boolean }>({})
  useEffect(() => {
    setImage({})
    if (!path) return
    let current = true
    if (!loaded.has(path)) loaded.set(path, loadPhoto(backend, path).then((file) => URL.createObjectURL(file)))
    loaded.get(path)!.then(
      (url) => current && setImage({ url }),
      () => {
        loaded.delete(path) // offline and not saved yet: try again next time
        if (current) setImage({ failed: true })
      },
    )
    return () => void (current = false)
  }, [backend, path, attempt])
  return image
}
export const useImage = (path: string | null) => useImageOrFailure(path).url

export async function forgetPhotos(backend: Backend) {
  loaded.clear()
  if (backend.persistent && 'caches' in globalThis) await caches.delete('photos')
}
