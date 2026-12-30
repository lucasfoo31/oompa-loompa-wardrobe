import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useBackend, useItems, useOnline, useOutfits } from '../../data/hooks'
import type { Item, Layer, Outfit, ProfileId } from '../../domain/types'
import { ItemDrawer } from './ItemDrawer'
import { SaveSheet } from './SaveSheet'
import { Stage } from './Stage'
import { Tools } from './Tools'
import { addItem, isTidy, removeItem, tidyUp } from './arrange'
import { roughCloth } from './cloth'
import { outfitOf, sameOutfit } from './storeOutfit'
import { type Draft, NO_DETAILS, draftSaved, hasDraft, useDraft } from './draft'

/** What Create hands over when an outfit is fine-tuned. */
export type CanvasStart = Partial<Draft>

/** The address decides what opens: `/canvas` for a new outfit, `/canvas/an-id` to edit one. */
export function CanvasPage() {
  const { id } = useParams()
  return <Opening key={id ?? 'new'} outfitId={id} />
}

function Opening({ outfitId }: { outfitId?: string }) {
  const backend = useBackend()
  const items = useItems(), outfits = useOutfits()
  const initial = (useLocation().state as { start?: CanvasStart } | null)?.start
  const [opened, setOpened] = useState(false)
  const outfit = outfits.data?.find((o) => o.id === outfitId)

  const ready = !!items.data && (!outfitId || !!outfit || (!!outfits.data && hasDraft(backend, outfitId)))
  // Once open it stays open, whatever the other phone does to the outfit.
  if (ready && !opened) setOpened(true)
  if (opened && items.data) return <CanvasBuilder items={items.data} outfit={outfit} outfitId={outfitId} initial={initial} />
  if (items.isError || outfits.isError) return <p className="empty" role="alert">Couldn't open this. Check your connection and try again. <Link to="/outfits">Outfits</Link></p>
  if (!items.data || !outfits.data) return <p className="empty">Opening…</p>
  return <div className="empty"><p>This outfit is gone.</p><Link className="footnote" to="/outfits">See your outfits</Link></div>
}

function startFrom(outfit: Outfit | undefined, id: string | undefined, initial: CanvasStart | undefined): Draft {
  const fresh = { ...NO_DETAILS, id: id ?? crypto.randomUUID(), layers: [] }
  if (!outfit) return { ...fresh, ...initial }
  const { owner, name, note, seasons, favorite, layers } = outfit
  return { ...fresh, owner, name: name ?? '', note: note ?? '', seasons, favorite, layers }
}

function CanvasBuilder({ items, outfit, outfitId, initial }: { items: Item[]; outfit?: Outfit; outfitId?: string; initial?: CanvasStart }) {
  const backend = useBackend()
  const online = useOnline()
  const goTo = useNavigate()
  const [start] = useState(() => startFrom(outfit, outfitId, initial))
  const { draft, start: base, savedFor, changed, moving, canUndo, change, keep, settle, undo, startOver, saved, take } = useDraft<Draft>(outfitId ?? 'new', start)
  const [chosenId, setChosen] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const stage = useRef<HTMLDivElement>(null)

  const { layers } = draft
  const chosen = layers.find((l) => l.itemId === chosenId), item = items.find((i) => i.id === chosenId)
  const visible = layers.filter((l) => items.some((i) => i.id === l.itemId))
  const setLayers = (next: Layer[], step?: string) => change({ layers: next }, step ?? null)
  // Pieces that are gone for good are not touched here; they are left out when the outfit is saved.
  const update = (changed: Layer[], step?: string) => setLayers(layers.map((l) => changed.find((c) => c.itemId === l.itemId) ?? l), step)

  // The part of the screen that was used goes away here, so the focus goes to where the person carries on.
  const page = useRef<HTMLDivElement>(null)
  const focusNext = useRef<string[]>([])
  useEffect(() => {
    const [next] = focusNext.current.flatMap((what) => page.current!.querySelector<HTMLElement>(what) ?? [])
    focusNext.current = []
    next?.focus({ preventScroll: true })
  }, [chosenId])
  const pieceFrame = (id: string) => `[data-piece="${CSS.escape(id)}"]`
  function done(id: string) {
    focusNext.current = [pieceFrame(id)]
    setChosen(null)
  }
  function remove(id: string) {
    focusNext.current = [`[data-offers="${CSS.escape(id)}"]`, '[data-offers]']
    setLayers(removeItem(layers, id, items))
    setChosen(null)
  }

  /** A new outfit that was saved once exists by now, so starting over begins another one. */
  const startAgain = () => startOver(!outfitId && savedFor ? startFrom(undefined, undefined, undefined) : undefined)

  function pick(picked: Item) {
    if (layers.some((l) => l.itemId === picked.id)) {
      focusNext.current = [pieceFrame(picked.id)]
      setChosen(picked.id)
    }
    else setLayers(addItem(layers, picked, items))
  }
  function stored(owner: ProfileId) {
    saved(draft, owner)
    if (draft.fromSwipe) draftSaved(backend, 'swipe', draft.fromSwipe)
  }

  // A newer copy from the other phone is taken over, as long as nothing was changed here.
  const seen = useRef(outfit)
  useEffect(() => {
    if (!outfit || outfit === seen.current) return
    seen.current = outfit
    // This phone's own save comes back too. A piece this phone has not heard of yet does make a difference.
    const known = new Set([...items, ...outfit.layers.map((l) => ({ id: l.itemId }))].map((i) => i.id))
    if (!changed && !sameOutfit(outfitOf(draft, outfit.owner), outfit, known)) take(startFrom(outfit, outfitId, undefined), false)
  }, [outfit, changed, take, outfitId, draft, items])

  return (
    <div className="builder" ref={page}>
      <header className="builder-bar">
        <Link className="back" to={outfitId ? `/outfits/${encodeURIComponent(outfitId)}` : '/create'}>Close</Link>
        <h1>{outfitId ? 'Edit outfit' : 'New outfit'}</h1>
        <button type="button" disabled={!canUndo} onClick={undo}>Undo</button>
        <button type="button" className="primary" disabled={!online || !visible.length} onClick={() => setSaving(true)}>Save</button>
      </header>
      <Stage
        stage={stage} layers={layers} items={items} chosen={chosen ? chosenId : null} onChoose={setChosen} onSettle={settle}
        onChange={(layer, step) => update([layer], step)}
      />
      {chosen && item && (
        <Tools
          visible={visible} items={items} layer={chosen} item={item} cloth={roughCloth(stage.current)} moving={moving} onChange={update}
          onDone={() => done(item.id)} onRemove={() => remove(item.id)}
        />
      )}
      {/* Only hidden, so the filters are as they were when it comes back. */}
      <div hidden={!!chosen}><ItemDrawer items={items} used={layers.map((l) => l.itemId)} onPick={pick} /></div>
      {!chosen && (
        <div className="canvas-more">
          <button type="button" className="quiet" disabled={!visible.length || moving || isTidy(layers, items)} onClick={() => setLayers(tidyUp(layers, items))}>Tidy up</button>
          {changed && <button type="button" className="quiet" onClick={startAgain}>{outfitId ? 'Undo all changes' : 'Start over'}</button>}
        </div>
      )}
      <SaveSheet
        open={saving} draft={{ ...draft, owner: draft.owner ?? savedFor }} base={outfitId ? base : savedFor && { ...base, owner: base.owner ?? savedFor }} items={items} onChange={keep} onClose={() => setSaving(false)}
        onStored={stored} onSaved={() => goTo(`/outfits/${draft.id}`, { replace: true })}
        onTheirs={(theirs) => take(startFrom(theirs, theirs.id, undefined))}
      />
    </div>
  )
}
