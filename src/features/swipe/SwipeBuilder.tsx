import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useBackend, useItems, useOnline } from '../../data/hooks'
import { goesOnBase } from '../../domain/base'
import { describeItem } from '../../domain/names'
import { placeCombo } from '../../domain/placement'
import { accessoriesFor } from '../../domain/sections'
import type { Item } from '../../domain/types'
import { Sheet } from '../../ui/Sheet'
import type { CanvasStart } from '../canvas/CanvasBuilder'
import { SaveSheet } from '../canvas/SaveSheet'
import { type Details, NO_DETAILS, dropDraft, hasDraft, useDraft } from '../canvas/draft'
import { AccessoryRow } from '../closet/AccessoryRow'
import { OutfitPreview } from '../gallery/OutfitPreview'
import { useProfile } from '../profile/ProfileContext'
import { NO_PICKS, type Picks, ROWS, type RowId, comboOf, extrasOf, rowItems, rowOf } from './combo'
import { SwipeRow } from './SwipeRow'

const OWNERS = { mine: 'Mine', theirs: 'Theirs', both: 'Both' }

export function SwipePage() {
  const { data: items, isError } = useItems()
  if (items) return <SwipeBuilder items={items} />
  return isError
    ? <p className="empty" role="alert">Couldn't load your clothes. Check your connection and try again.</p>
    : <p className="empty">Opening…</p>
}

/** `extras` are the accessories. Not there when there are none. */
type Rows = Details & { id: string; picks: Picks; extras?: string[] }
const emptyRows = (): Rows => ({ ...NO_DETAILS, id: crypto.randomUUID(), picks: NO_PICKS })

function SwipeBuilder({ items }: { items: Item[] }) {
  const { active } = useProfile()
  const backend = useBackend()
  const online = useOnline()
  const goTo = useNavigate()
  const [start] = useState(emptyRows)
  const { draft, start: base, savedFor, change, keep, settle, changed, canUndo, undo, startOver, saved } = useDraft<Rows>('swipe', start)
  const [whose, setWhose] = useState<keyof typeof OWNERS>('mine')
  const [saving, setSaving] = useState(false)
  const [asking, setAsking] = useState<CanvasStart | null>(null)

  const { picks } = draft
  const other = active === 'oompa' ? 'loompa' : 'oompa'
  const owner = whose === 'both' ? 'both' : whose === 'mine' ? active : other
  // Borrowed pieces stay in the rows until the closet is switched, or a row would jump when one slides away.
  const now = [...Object.values(picks).filter((id) => id !== null), ...(draft.extras ?? [])]
  const [stay, setStay] = useState({ owner, ids: now })
  if (stay.owner !== owner) setStay({ owner, ids: now })
  else if (now.some((id) => !stay.ids.includes(id))) setStay({ owner, ids: [...new Set([...stay.ids, ...now])] })
  const combo = comboOf(picks, items)
  const worn = [combo.jacket, combo.jumper, combo.dress ?? combo.top, combo.base, combo.bottom, combo.shoes].filter((i) => !!i)
  const extras = extrasOf(draft.extras, items)
  const layers = placeCombo(combo, extras)
  // A swipe past several pieces is one undo step, and so is each tap.
  const choose = (row: RowId, id: string | null, bySwipe: boolean) => change({ picks: { ...picks, [row]: id } }, bySwipe ? row : null)

  function toggle(item: Item) {
    const on = draft.extras ?? []
    const next = on.includes(item.id) ? on.filter((id) => id !== item.id) : [...on, item.id]
    change({ extras: next.length ? next : undefined })
  }

  // "Make an outfit with this" brings a piece along. It is put on once, and not again when someone comes back here.
  const address = useLocation(), brought = (address.state as { wear?: string } | null)?.wear
  useEffect(() => {
    const item = items.find((i) => i.id === brought)
    if (!item) return
    const row = rowOf(item)
    keep(row ? { picks: { ...NO_PICKS, [row]: item.id } } : { extras: [item.id] })
    goTo('/create', { replace: true, state: null })
  }, [brought])

  function fineTune() {
    const { name, note, seasons, favorite } = draft
    openCanvas({ name, note, seasons, favorite, layers, fromSwipe: draft })
  }
  function openCanvas(from: CanvasStart) {
    if (hasDraft(backend, 'new')) setAsking(from)
    else goTo('/canvas', { state: { start: from } })
  }
  function replaceDraft(from: CanvasStart) {
    dropDraft(backend, 'new')
    goTo('/canvas', { state: { start: from } })
  }

  return (
    <>
      <h1 className="unseen">Create an outfit</h1>
      {hasDraft(backend, 'new') && <Link className="banner" to="/canvas">Continue your unfinished outfit</Link>}
      <div className="look">
        <div className="look-photo">
          <OutfitPreview layers={layers} items={items} label="Your outfit" small />
          {!layers.length && <p>Your outfit appears here</p>}
        </div>
        <div className="look-side">
          {layers.length ? (
            <ul>
              {worn.map((i) => <li key={i.id}>{describeItem(i)}</li>)}
              {extras.length > 0 && <li>{extras.length === 1 ? describeItem(extras[0]) : `${extras.length} accessories`}</li>}
            </ul>
          ) : <p className="hint">Swipe the clothes below</p>}
          <button disabled={!canUndo} onClick={undo}>Undo</button>
          <button disabled={!layers.length} onClick={fineTune}>Fine-tune</button>
          <button className="primary" disabled={!online || !layers.length} onClick={() => setSaving(true)}>Save</button>
        </div>
      </div>
      <div className="split whose" role="group" aria-label="Whose clothes">
        <div className="chips">
          {Object.entries(OWNERS).map(([id, name]) => (
            <button key={id} className="chip" aria-pressed={whose === id} onClick={() => setWhose(id as typeof whose)}>{name}</button>
          ))}
        </div>
        <button className="quiet" aria-label="Start from a blank canvas" onClick={() => openCanvas({})}>Blank canvas</button>
      </div>
      <div className="look-rows" onPointerDown={settle}>
        {ROWS.map(({ id, name, empty }) => ({ id, name, empty, offered: rowItems(items, id, owner, stay.ids, picks) })).filter(({ id, offered }) => id !== 'base' || offered.length).map(({ id, name, empty, offered }) => (
          <SwipeRow
            key={id} name={name} empty={empty} items={offered} chosen={picks[id] ?? null}
            off={id === 'bottom' && combo.dress ? 'Not with a dress' : id === 'base' && !(combo.top && goesOnBase(combo.top)) ? 'Choose a T-shirt first' : undefined} onChoose={(item, bySwipe) => choose(id, item, bySwipe)}
          />
        ))}
        <AccessoryRow
          items={accessoriesFor(active, items, draft.extras ?? []).filter((i) => owner === 'both' || i.owner === owner || stay.ids.includes(i.id))}
          worn={draft.extras ?? []} onToggle={toggle}
        />
      </div>
      {changed && <button className="quiet start-over" onClick={() => startOver(emptyRows())}>Start over</button>}

      <SaveSheet
        open={saving} draft={{ ...draft, layers, owner: savedFor }} base={savedFor && { ...base, layers: placeCombo(comboOf(base.picks, items), extrasOf(base.extras, items)), owner: savedFor }} items={items} onChange={keep} onClose={() => setSaving(false)}
        onStored={(owner) => saved(draft, owner)} onSaved={() => goTo(`/outfits/${draft.id}`)}
        // Their version may hold what the rows cannot, so it opens as it is. The rows are done with that outfit.
        onTheirs={() => { startOver(emptyRows()); dropDraft(backend, 'swipe'); goTo(`/outfits/${draft.id}`) }}
      />
      {asking && (
        <Sheet title="You have an unfinished outfit" onClose={() => setAsking(null)}>
          <p>Starting a new one on the canvas replaces it.</p>
          <div className="actions">
            <button onClick={() => replaceDraft(asking)}>Start a new one</button>
            <button className="primary" onClick={() => goTo('/canvas')}>Continue it</button>
          </div>
        </Sheet>
      )}
    </>
  )
}
