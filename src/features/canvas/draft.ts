import { useCallback, useEffect, useReducer } from 'react'
import type { Backend } from '../../data/backend'
import { useBackend } from '../../data/hooks'
import type { Layer, ProfileId, Season } from '../../domain/types'

export type Details = { name: string; note: string; seasons: Season[]; favorite: boolean }
export const NO_DETAILS: Details = { name: '', note: '', seasons: [], favorite: false }
/** An outfit being made. It has its id from the start, so saving it again after a lost answer never makes two.
 *  `fromSwipe` is what the rows held when it was fine-tuned from them. */
export type Draft = Details & { id: string; owner?: ProfileId; layers: Layer[]; fromSwipe?: { id: string } }

// Unfinished work is kept on the phone. The demo shares the address with the real closet, so it keeps its own.
const PREFIX = 'draft-'
const placeFor = (backend: Backend) => (backend.persistent ? localStorage : sessionStorage)

/** `start` is what the work began from, so it can be told apart from what someone else changed meanwhile. */
type Kept<T> = {
  draft: T; start: T
  /** Whose outfit it became, once a new one was saved. From then on `start` is what was saved. */
  savedFor?: ProfileId
}

function read<T extends object>(backend: Backend, name: string, like?: T): Kept<T> | null {
  try {
    const kept = JSON.parse(placeFor(backend).getItem(PREFIX + name)!)
    const fits = (part: Record<string, unknown>) => !!part && Object.entries(like ?? {}).every(([key, value]) =>
      value === undefined || (typeof part[key] === typeof value && Array.isArray(part[key]) === Array.isArray(value)))
    return kept && fits(kept.draft) && fits(kept.start) ? kept : null
  } catch {
    return null
  }
}
function write(backend: Backend, name: string, kept: Kept<object> | null) {
  try {
    if (kept) placeFor(backend).setItem(PREFIX + name, JSON.stringify(kept))
    else placeFor(backend).removeItem(PREFIX + name)
  } catch { /* The phone is full or blocks storage. The draft lasts as long as the screen is open. */ }
}
const draftKeys = (backend: Backend) => Object.keys(placeFor(backend)).filter((key) => key.startsWith(PREFIX))
export const hasDraft = (backend: Backend, name: string) => read(backend, name) !== null
export const dropDraft = (backend: Backend, name: string) => write(backend, name, null)
export function hasAnyDraft(backend: Backend) {
  try {
    return draftKeys(backend).length > 0
  } catch {
    return false
  }
}
export function forgetDrafts(backend: Backend) {
  try {
    for (const key of draftKeys(backend)) placeFor(backend).removeItem(key)
  } catch { /* Storage is blocked, so nothing was kept either. */ }
}

/** Compares what is in two drafts, whatever order it was written in. */
export function isSame(a: unknown, b: unknown): boolean {
  const text = (value: unknown) => JSON.stringify(value, (_, inner) =>
    (inner && typeof inner === 'object' && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([x], [y]) => (x < y ? -1 : 1))) : inner))
  return text(a) === text(b)
}

/** After `sent` was saved: clears the kept draft, unless it was changed meanwhile or is another outfit by now. */
export function draftSaved(backend: Backend, name: string, sent: { id: string }, savedFor?: ProfileId) {
  const kept = read<{ id: string }>(backend, name)
  if (kept?.draft.id !== sent.id) return
  write(backend, name, isSame(kept.draft, sent) ? null : { draft: kept.draft, start: sent, savedFor: savedFor ?? kept.savedFor })
}

/** What Undo puts back: a few fields, or the whole work after starting over with another outfit. */
type Past<T> = { patch: Partial<T> } | { whole: Kept<T> }
type State<T> = Kept<T> & { past: Past<T>[]; step: string | null }
type Action<T> =
  | { do: 'change'; patch: Partial<T>; step: string | null }
  | { do: 'keep'; patch: Partial<T> }
  | { do: 'settle' } | { do: 'undo' } | { do: 'start over'; fresh?: T }
  | { do: 'rebase'; start: T; savedFor: ProfileId } | { do: 'take'; draft: T; isStep: boolean }

function reduce<T extends { id: string }>(state: State<T>, action: Action<T>): State<T> {
  const { draft, start, past, step } = state
  switch (action.do) {
    case 'change': {
      const before = Object.fromEntries(Object.keys(action.patch).map((key) => [key, draft[key as keyof T]])) as Partial<T>
      if (isSame(before, action.patch)) return state
      const goesOn = action.step !== null && action.step === step
      return { ...state, draft: { ...draft, ...action.patch }, past: goesOn ? past : [...past, { patch: before }], step: action.step }
    }
    case 'keep': return { ...state, draft: { ...draft, ...action.patch } }
    case 'settle': return step === null ? state : { ...state, step: null }
    case 'undo': {
      const last = past.at(-1)
      if (!last) return state
      const before = 'whole' in last ? last.whole : { draft: { ...draft, ...last.patch }, start, savedFor: state.savedFor }
      return { ...before, past: past.slice(0, -1), step: null }
    }
    case 'start over': return action.fresh
      ? { draft: action.fresh, start: action.fresh, past: [...past, { whole: { draft, start, savedFor: state.savedFor } }], step: null }
      : { ...state, draft: start, past: [...past, { patch: draft }], step: null }
    case 'rebase': {
      // A save can end after its outfit was started over. Then only the way back to it changes.
      const saved = { start: action.start, savedFor: action.savedFor }
      return {
        ...state, ...(draft.id === saved.start.id && saved),
        past: past.map((step) => ('whole' in step && step.whole.draft.id === saved.start.id ? { whole: { ...step.whole, ...saved } } : step)),
      }
    }
    case 'take': return { ...state, draft: action.draft, start: action.draft, past: action.isStep ? [...past, { patch: draft }] : past, step: null }
  }
}

/** Work that is kept on the phone until it is saved or started over. `start` counts only when the screen opens. */
export function useDraft<T extends { id: string }>(name: string, start: T) {
  const backend = useBackend()
  const [state, act] = useReducer(reduce<T>, null, () => ({ ...(read(backend, name, start) ?? { draft: start, start }), past: [], step: null }))
  const { draft, past, savedFor } = state
  const changed = !isSame(draft, state.start)
  useEffect(() => write(backend, name, changed ? { draft, start: state.start, savedFor } : null), [backend, name, draft, changed, state.start, savedFor])
  return {
    draft,
    start: state.start,
    savedFor,
    changed,
    /** True from the first to the last movement of one drag, pinch or pull. */
    moving: state.step !== null,
    canUndo: past.length > 0,
    /** Changes with the same `step`, up to the next `settle`, are undone together. */
    change: useCallback((patch: Partial<T>, step: string | null = null) => act({ do: 'change', patch, step }), []),
    /** Changes something that Undo leaves alone, like a name. */
    keep: useCallback((patch: Partial<T>) => act({ do: 'keep', patch }), []),
    settle: useCallback(() => act({ do: 'settle' }), []),
    undo: useCallback(() => act({ do: 'undo' }), []),
    /** Goes back to the start, or on to `fresh`: another outfit, with its own id. */
    startOver: useCallback((fresh?: T) => act({ do: 'start over', fresh }), []),
    /** Says that `sent` was saved, and for whom. Works after the screen was closed too. */
    saved: useCallback((sent: T, savedFor: ProfileId) => {
      draftSaved(backend, name, sent, savedFor)
      act({ do: 'rebase', start: sent, savedFor })
    }, [backend, name]),
    /** Goes on from another version, one that was saved somewhere else. What could be undone before still can. */
    take: useCallback((theirs: T, isStep = true) => act({ do: 'take', draft: theirs, isStep }), []),
  }
}
