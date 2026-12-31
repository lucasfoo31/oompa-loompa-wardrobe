import { notifyManager } from '@tanstack/react-query'
import { useDrag } from '@use-gesture/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useBackend, useChange, useOnline } from '../../data/hooks'
import { PROFILE_NAMES, describeItem } from '../../domain/names'
import { outfitName, pieceCount, seasonNames } from '../../domain/outfitFilters'
import { accessoriesFor, closetSections } from '../../domain/sections'
import type { Item, Outfit } from '../../domain/types'
import { Heart } from '../../ui/Heart'
import { Sheet } from '../../ui/Sheet'
import { WearButtons } from '../calendar/WearButtons'
import { CANVAS } from '../../domain/placement'
import { pieceAt, swapsFor } from '../canvas/arrange'
import { clothUnderFinger } from '../canvas/cloth'
import { hasDraft } from '../canvas/draft'
import { storeOutfit } from '../canvas/storeOutfit'
import { AccessoryRow } from '../closet/AccessoryRow'
import { ItemPicture } from '../closet/ItemGrid'
import { ItemSheet } from '../closet/ItemSheet'
import { useProfile } from '../profile/ProfileContext'
import { TryOn } from '../tryon/TryOn'
import { useAccessories } from './AccessoryEdits'
import type { BodyView } from './Gallery'
import { FrontSliders } from './FrontSliders'
import { OutfitPreview } from './OutfitPreview'
import { SwapSheet } from './SwapSheet'

type View = 'simple' | 'body' | 'try'
const VIEW = 'outfit-view'
function lastView(): View {
  try {
    return localStorage.getItem(VIEW) === 'body' ? 'body' : 'simple'
  } catch {
    return 'simple'
  }
}
function rememberView(view: View) {
  try {
    localStorage.setItem(VIEW, view)
  } catch { /* Storage is blocked. It opens on Simple next time. */ }
}

const SWAPPED = 'triedSwap'
/** True until someone has tapped a piece once, so the hint does not stay forever. */
function isNewHere(): boolean {
  try {
    return !localStorage.getItem(SWAPPED)
  } catch {
    return false
  }
}
function notNewHere() {
  try {
    localStorage.setItem(SWAPPED, 'yes')
  } catch { /* Storage is blocked. */ }
}

/** An outfit's page. It stays open while going through the outfits in `steps`. */
export function OutfitSheet({ outfit, items, steps, bodyView, onStep, onClose }: {
  outfit: Outfit; items: Item[]
  /** The ids of the outfits to go through, in order. */
  steps: string[]
  bodyView?: BodyView
  onStep: (id: string) => void
  onClose: () => void
}) {
  const [deleting, setDeleting] = useState(false)
  const [itemId, setItemId] = useState<string | null>(null)
  const [swapId, setSwapId] = useState<string | null>(null)
  const [view, setView] = useState(lastView)
  const [came, setCame] = useState<-1 | 0 | 1>(0)
  const item = items.find((i) => i.id === itemId)
  const swapping = items.find((i) => i.id === swapId && outfit.layers.some((l) => l.itemId === i.id))
  const at = steps.indexOf(outfit.id)
  const step = (way: -1 | 1) => {
    const to = at < 0 ? undefined : steps[at + way]
    return to === undefined ? undefined : () => { setCame(way); onStep(to) }
  }
  function show(next: View) {
    setView(next)
    if (next !== 'try') rememberView(next)
  }

  const backend = useBackend()
  const online = useOnline()
  const { toggle, swap, setOpen, undo } = useAccessories(outfit, items)
  /** A zip or buttons while a finger is on the slider. */
  const [sliding, setSliding] = useState<{ outfit: string; itemId: string; open: number } | null>(null)
  function letGo(itemId: string, open: number) {
    const last = { outfit: outfit.id, itemId, open }
    setSliding(last)
    setOpen(itemId, open)
    notifyManager.schedule(() => setSliding((now) => (now === last ? null : now))) // once the saved one is on the screen, or it would jump back for a moment
  }
  const layers = sliding?.outfit === outfit.id ? outfit.layers.map((l) => (l.itemId === sliding.itemId ? { ...l, open: sliding.open } : l)) : outfit.layers
  const worn = outfit.layers.map((l) => l.itemId)
  const { length: pieces } = items.filter((i) => worn.includes(i.id))
  const accessories = accessoriesFor(outfit.owner, items, worn)
  const unsaved = hasDraft(backend, outfit.id)
  const locked = outfit.deletedAt ? 'Restore this outfit to change it.' : !online ? "You're offline, so these can't be changed now."
    : unsaved ? 'Save or undo your changes on the canvas first.' : undefined
  if (sliding && (locked || sliding.outfit !== outfit.id)) setSliding(null) // cut off, so nothing was saved
  const isLast = (i: Item) => pieces === 1 && worn.includes(i.id)
  const pressed = useStepFocus()

  if (deleting) return <DeleteOutfit outfit={outfit} onCancel={() => setDeleting(false)} onDone={onClose} />
  const name = outfitName(outfit), place = steps.length > 1 && at >= 0 ? `${at + 1} of ${steps.length}` : null
  const previous = step(-1), next = step(1)
  /** A tap on a piece. In a deleted outfit there is nothing to swap. */
  function tap(id: string) {
    if (outfit.deletedAt) return setItemId(id)
    notNewHere()
    setSwapId(id)
  }
  const undoButton = undo && <button className="look-undo" disabled={!!locked} onClick={(e) => { pressed(e.currentTarget); undo() }}>Undo</button>
  const simple = <SwipePicture key={outfit.id} came={came} previous={previous} next={next} onTap={(x, y, picture) => {
    const id = pieceAt({ x: x * CANVAS.w, y: y * CANVAS.h }, layers, items, clothUnderFinger(picture))
    if (id) tap(id)
  }}><OutfitPreview layers={layers} items={items} label={name} /></SwipePicture>
  // Only what belongs to one outfit starts afresh with the next one. The body view, the buttons and the focus stay.
  return (
    <>
      <Sheet title={name} onClose={onClose} full>
        {bodyView && (
          <div className="chips views" role="group" aria-label="View">
            <button className="chip" aria-pressed={view === 'simple'} onClick={() => show('simple')}>Simple</button>
            <button className="chip" aria-pressed={view === 'body'} onClick={() => show('body')}>Body</button>
            {!outfit.deletedAt && <button className="chip" aria-pressed={view === 'try'} onClick={() => show('try')}>Try on</button>}
          </div>
        )}
        <div className="outfit-look">
          {/* An item page over this one may show the model too, and a phone has room for only one. */}
          {bodyView && view === 'try' && !outfit.deletedAt ? <TryOn key={outfit.id} outfit={outfit} items={items} /> : bodyView && view === 'body' ? (item ? <div className="worn-wait" /> : bodyView(outfit, items, simple)) : simple}
          {view !== 'try' && <PageHeart key={`heart ${outfit.id}`} outfit={outfit} />}
          {view !== 'try' && undoButton}
        </div>
        {view === 'simple' && !outfit.deletedAt && isNewHere() && <p className="hint center">Tap a piece to swap it.</p>}
        {place && (
          <div className="steps-row">
            <button className="quiet" disabled={!previous} onClick={(e) => { pressed(e.currentTarget); previous?.() }}>Previous</button>
            <p>{place}</p>
            <button className="quiet" disabled={!next} onClick={(e) => { pressed(e.currentTarget); next?.() }}>Next</button>
          </div>
        )}
        <p className="unseen" role="status">{came !== 0 && place && `${name}, ${place}`}</p>
        {!outfit.deletedAt && <WearButtons key={`wear ${outfit.id}`} outfit={outfit} />}
        {outfit.deletedAt && <p className="notice">This outfit was deleted. You can restore it from <Link to="/trash">Recently deleted</Link>.</p>}
        <FrontSliders
          key={`fronts ${outfit.id}`} layers={layers} items={items} off={!!locked} why={accessories.length ? undefined : locked}
          onSlide={(itemId, open) => setSliding({ outfit: outfit.id, itemId, open })} onSet={letGo}
        />
        <AccessoryRow
          items={accessories} worn={worn} onToggle={toggle} isOff={(i) => !!locked || isLast(i)}
          why={locked ?? (accessories.some(isLast) ? 'An outfit needs at least one piece.' : undefined)}
        />
        <OutfitDetails key={outfit.id} outfit={outfit} items={items} unsaved={unsaved} onItem={tap} onDelete={() => setDeleting(true)} />
      </Sheet>
      {swapping && (
        <SwapSheet
          item={swapping} others={swapsFor(swapping, outfit.layers, items, outfit.owner)} why={locked} onClose={() => setSwapId(null)}
          onSwap={(other) => { setSwapId(null); swap(swapping.id, other) }} onSee={() => { setSwapId(null); setItemId(swapping.id) }}
        />
      )}
      {item && <ItemSheet key={item.id} item={item} onClose={() => setItemId(null)} />}
    </>
  )
}

/** A button that turns off or goes away while it has the focus would lose it. Then the page takes the focus instead. */
function useStepFocus() {
  const last = useRef<{ button: HTMLElement; page: HTMLElement | null } | null>(null)
  useEffect(() => {
    if (!last.current) return
    const { button, page } = last.current, now = document.activeElement
    if (now !== button && now !== document.body) last.current = null // the person went on to something else
    else if (!button.isConnected || button.matches(':disabled')) {
      last.current = null
      page?.focus({ preventScroll: true })
    }
  })
  return (button: HTMLElement) => void (last.current = { button, page: button.closest<HTMLElement>('.sheet') })
}

function PageHeart({ outfit }: { outfit: Outfit }) {
  const online = useOnline()
  const heart = useChange<boolean>((b, favorite) => b.updateOutfit(outfit.id, { favorite }))
  return (
    <>
      <button className="tile-heart" aria-label="Favorite" aria-pressed={outfit.favorite} disabled={!online || heart.isPending} onClick={() => heart.mutate(!outfit.favorite)}>
        <Heart full={outfit.favorite} />
      </button>
      {heart.isError && <p className="look-problem" role="alert">That didn't save. Try again.</p>}
    </>
  )
}

function OutfitDetails({ outfit, items, unsaved, onItem, onDelete }: {
  outfit: Outfit; items: Item[]; unsaved: boolean; onItem: (id: string) => void; onDelete: () => void
}) {
  const { active } = useProfile()
  const online = useOnline()
  const goTo = useNavigate()
  const all = items.filter((i) => outfit.layers.some((l) => l.itemId === i.id))
  const pieces = [...closetSections(all).flatMap((section) => section.items), ...all.filter((i) => !i.type)]
  // The copy has one id, so trying again after a lost answer never makes a second copy.
  const [copyId] = useState(() => crypto.randomUUID() as string)
  const copy = useChange<void>((b) => storeOutfit(b, {
    id: copyId, owner: active, name: `${outfitName(outfit)} (copy)`, note: outfit.note, seasons: outfit.seasons, favorite: false, layers: outfit.layers,
  }), () => goTo(`/outfits/${copyId}`))
  return (
    <>
      <section>
        <h2 className="pieces-title">{pieceCount(outfit, items)}</h2>
        <ul className="rows">
          {pieces.map((piece) => (
            <li key={piece.id}>
              <button className="row" onClick={() => onItem(piece.id)}>
                <span className="tile small"><ItemPicture path={piece.thumbPath} alt="" /></span>
                <span><strong>{describeItem(piece)}</strong><small>{piece.deletedAt ? 'Recently deleted' : piece.brand ?? ''}</small></span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <dl className="facts">
        <div><dt>Season</dt><dd>{seasonNames(outfit)}</dd></div>
        <div><dt>Whose</dt><dd>{PROFILE_NAMES[outfit.owner]}</dd></div>
        {outfit.note && <div><dt>Note</dt><dd>{outfit.note}</dd></div>}
      </dl>
      {unsaved && <p className="notice">You have changes you have not saved.</p>}
      <Link className="button" to={`/canvas/${encodeURIComponent(outfit.id)}`}>{unsaved ? 'Continue editing' : 'Edit'}</Link>
      <div className="actions">
        <button disabled={!online || !pieces.length || copy.isPending} onClick={() => copy.mutate()}>Duplicate</button>
        <button className="danger" disabled={!online} onClick={onDelete}>Delete</button>
      </div>
      {copy.isError && <p role="alert">That didn't save. Try again.</p>}
    </>
  )
}

const FAR = 60 // pixels
/** The picture follows a finger sideways, and goes on to the outfit before or after it. */
function SwipePicture({ came, previous, next, onTap, children }: {
  came: number; previous?: () => void; next?: () => void
  /** Where in the picture, from 0 to 1. */
  onTap: (x: number, y: number, picture: HTMLElement) => void
  children: React.ReactNode
}) {
  const [dx, setDx] = useState(0)
  const bind = useDrag(({ last, canceled, movement: [x], swipe: [flick] }) => {
    const go = x > 0 ? previous : next
    if (!last) return setDx(go ? x : x / 4)
    setDx(0)
    if (!canceled && (Math.abs(x) > FAR || flick)) go?.()
  }, { axis: 'x', filterTaps: true })
  /** On the click, which is the last a finger does. A page opened any sooner would get that click, and choose what is under it.
   *  After a swipe the drag keeps the click to itself. */
  function tapped(e: React.MouseEvent<HTMLElement>) {
    const picture = e.currentTarget.querySelector<HTMLElement>('.outfit'), box = picture?.getBoundingClientRect()
    if (box) onTap((e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height, picture!)
  }
  return (
    <figure className="outfit-view" data-came={came} {...bind()} onClick={tapped}>
      <div style={{ transform: dx ? `translateX(${dx}px)` : undefined }}>{children}</div>
    </figure>
  )
}

function DeleteOutfit({ outfit, onCancel, onDone }: { outfit: Outfit; onCancel: () => void; onDone: () => void }) {
  const online = useOnline()
  const remove = useChange<void>((backend) => backend.updateOutfit(outfit.id, { deletedAt: new Date().toISOString() }), onDone)
  return (
    <Sheet title={`Delete ${outfitName(outfit)}?`} onClose={onCancel}>
      <p>It stays in Recently deleted for 30 days, and you can restore it from there. The clothes stay in your closet.</p>
      {remove.isError && <p role="alert">That didn't delete. Try again.</p>}
      <div className="actions">
        <button onClick={onCancel}>Keep it</button>
        <button className="danger" disabled={!online || remove.isPending} onClick={() => remove.mutate()}>Delete outfit</button>
      </div>
    </Sheet>
  )
}
