import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBackend, useChange, useItems, useOnline, useOutfits } from '../../data/hooks'
import { canChooseCut } from '../../domain/fit'
import { CUT_NAMES, PROFILE_NAMES, REASONS, TYPE_NAMES, capital, describeItem } from '../../domain/names'
import { outfitsUsing } from '../../domain/trash'
import { COLORS, ITEM_TYPES, type Cut, type Item, type ProfileId } from '../../domain/types'
import { canZip, frontOf } from '../../domain/zip'
import { treatAsShop } from '../../processing/photo'
import { Sheet } from '../../ui/Sheet'
import { dropDraft, hasDraft } from '../canvas/draft'
import { WornItemView, canWear } from '../worn/Worn'
import { PhotoEditor } from '../editor/PhotoEditor'
import { WearFacts } from '../stats/WearFacts'
import { ZipSheet } from '../zip/ZipSheet'
import { ZipPhoto } from '../zip/ZipStage'
import { ItemGrid, ItemPicture } from './ItemGrid'

const DAY = 86_400_000
type Slot = 'main' | 'back'

export function ItemSheet({ item, onClose, onRetry }: { item: Item; onClose: () => void; onRetry?: () => void }) {
  const backend = useBackend()
  const online = useOnline()
  const goTo = useNavigate()
  const [draft, setDraft] = useState({
    owner: item.owner, type: item.type, color: item.color, name: item.name ?? '', brand: item.brand ?? '', note: item.note ?? '', cut: item.cut,
  })
  const [look, setLook] = useState<'photo' | 'worn'>('photo')
  const home = item.status === 'check' ? 'form' : 'page'
  const [view, setView] = useState<'page' | 'form' | 'ask' | 'delete' | 'edit' | 'zip' | Slot>(home)
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }))

  const type = draft.type ?? item.type, color = draft.color ?? item.color // a label may arrive while this is open

  const save = useChange<void>((backend) => backend.updateItem(item.id, {
    ...draft, type, color, name: draft.name.trim() || null, brand: draft.brand.trim() || null, note: draft.note.trim() || null,
    cut: canChooseCut(type) ? draft.cut : null,
    status: 'ready', checkReason: null,
  }), onClose)
  const retry = useChange<void>((backend) => backend.updateItem(item.id, { status: 'incoming', checkReason: null, attempts: 0 }),
    () => { onRetry?.(); onClose() })
  const switchBack = useChange<void>((backend) => backend.switchPhoto(item.id))

  const setShop = useChange<boolean>((backend, shop) => treatAsShop(backend, item, shop))
  const cutOut = item.imagePath && item.originalPath && item.checkReason !== 'no_transparency' && item.checkReason !== 'empty_cutout'

  function wear() {
    dropDraft(backend, 'swipe')
    goTo('/create', { state: { wear: item.id } })
  }
  if (view === 'ask') return (
    <Sheet title="You have an unfinished outfit" onClose={() => setView('page')}>
      <p>Starting a new one with {describeItem(item)} replaces it.</p>
      <div className="actions">
        <button onClick={wear}>Start a new one</button>
        <button className="primary" onClick={() => goTo('/create')}>Continue it</button>
      </div>
    </Sheet>
  )
  if (view === 'delete') return <DeleteDialog item={item} onCancel={() => setView(home)} onDone={onClose} />
  if (view === 'edit') return <PhotoEditor item={item} onClose={() => setView(home)} />
  if (view === 'zip') return <ZipSheet item={item} onClose={() => setView(home)} />
  if (view === 'main' || view === 'back') return <PhotoPicker item={item} slot={view} onClose={() => setView(home)} />

  const photos = [
    { path: item.imagePath, alt: describeItem(item) },
    ...(item.backPhoto ? [{ path: item.backPhoto.imagePath, alt: `Back of ${describeItem(item)}` }] : []),
  ]
  const changePhoto = (
    <div className="actions">
      <button disabled={!online || !item.originalPath} onClick={() => setView('edit')}>Edit photo</button>
      <button disabled={!online} onClick={() => setView('main')}>Replace photo</button>
      <button disabled={!online} onClick={() => setView('back')}>{item.backPhoto ? 'Change back photo' : 'Add back photo'}</button>
      {(canZip(item) || item.zip) && item.imagePath && <button disabled={!online} onClick={() => setView('zip')}>{item.zip ? `Move the ${frontOf(item)}` : item.type === 'top' ? 'Opens with buttons' : 'Has a zip'}</button>}
      {item.altPhoto && <button disabled={!online || switchBack.isPending} onClick={() => switchBack.mutate()}>{item.photoIsShop ? 'Switch back to my photo' : item.altIsOwn ? 'Use the other photo' : 'Use the shop photo'}</button>}
      {cutOut && !item.photoIsShop && <button disabled={!online || setShop.isPending} onClick={() => setShop.mutate(!item.clean)}>{setShop.isPending ? 'Saving…' : item.clean ? 'Treat as my own photo' : 'Treat as a shop picture'}</button>}
      <button className="danger" disabled={!online} onClick={() => setView('delete')}>Delete</button>
    </div>
  )

  if (view === 'page') return (
    <Sheet title={describeItem(item)} onClose={onClose} full>
      {canWear(item) && (
        <div className="chips views" role="group" aria-label="View">
          <button className="chip" aria-pressed={look === 'photo'} onClick={() => setLook('photo')}>Photo</button>
          <button className="chip" aria-pressed={look === 'worn'} onClick={() => setLook('worn')}>Worn</button>
        </div>
      )}
      {look === 'worn' && canWear(item) ? <WornItemView item={item} /> : <>
        <div className="gallery" role="group" aria-label="Photos" tabIndex={0}>
          {photos.map((p, i) => <figure key={p.alt}>{i === 0 && item.zip && item.imagePath ? <ZipPhoto key={item.imagePath} item={item} alt={p.alt} /> : <ItemPicture path={p.path} alt={p.alt} />}</figure>)}
        </div>
        {photos.length > 1 && <p className="hint center">Swipe to see the back</p>}
      </>}
      <dl className="facts">
        {item.brand && <div><dt>Brand</dt><dd>{item.brand}</dd></div>}
        {item.color && <div><dt>Color</dt><dd><span className="dot" data-color={item.color} />{capital(item.color)}</dd></div>}
        {item.type && <div><dt>Type</dt><dd>{TYPE_NAMES[item.type].many}</dd></div>}
        {item.cut && <div><dt>Fit</dt><dd>{CUT_NAMES[item.cut]}</dd></div>}
        <div><dt>Closet</dt><dd>{PROFILE_NAMES[item.owner]}</dd></div>
        <WearFacts item={item} />
        {item.note && <div><dt>Note</dt><dd>{item.note}</dd></div>}
      </dl>
      {!item.deletedAt && <button className="primary" onClick={() => (hasDraft(backend, 'swipe') ? setView('ask') : wear())}>Make an outfit with this</button>}
      <button onClick={() => setView('form')}>Edit details</button>
      {changePhoto}
      {(switchBack.isError || setShop.isError) && <p role="alert">{setShop.error?.message === 'changed' ? 'This photo was changed on the other phone. Close this and open it again.' : "That didn't save. Try again."}</p>}
    </Sheet>
  )

  return (
    <Sheet title={describeItem(item)} onClose={onClose}>
      {item.imagePath && <div className="portrait"><ItemPicture path={item.imagePath} alt={describeItem(item)} /></div>}
      {item.checkReason && <p className="notice">{REASONS[item.checkReason]}</p>}
      {item.checkReason === 'failed' && <button disabled={!online || retry.isPending} onClick={() => retry.mutate()}>Try again</button>}
      {retry.isError && <p role="alert">That didn't work. Try again.</p>}

      <form onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
        <div className="pair">
          <label>Type
            <select value={type ?? ''} onChange={(e) => set({ type: e.target.value as Item['type'] })}>
              <option value="" disabled>Choose</option>
              {ITEM_TYPES.map((t) => <option key={t} value={t}>{TYPE_NAMES[t].many}</option>)}
            </select>
          </label>
          <label>Color
            <select value={color ?? ''} onChange={(e) => set({ color: e.target.value as Item['color'] })}>
              <option value="" disabled>Choose</option>
              {COLORS.map((c) => <option key={c} value={c}>{capital(c)}</option>)}
            </select>
          </label>
        </div>
        <label>Owner
          <select value={draft.owner} onChange={(e) => set({ owner: e.target.value as ProfileId })}>
            {Object.entries(PROFILE_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        {canChooseCut(type) && (
          <label>Fit
            <select value={draft.cut ?? ''} onChange={(e) => set({ cut: (e.target.value || null) as Cut | null })}>
              <option value="">Normal</option>
              {Object.entries(CUT_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        <label>Name (optional)<input value={draft.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label>Brand (optional)<input value={draft.brand} onChange={(e) => set({ brand: e.target.value })} /></label>
        <label>Note (optional)<textarea rows={2} value={draft.note} onChange={(e) => set({ note: e.target.value })} /></label>
        {save.isError && <p role="alert">That didn't save. Try again.</p>}
        <button className="primary" disabled={!online || !type || !color || !item.imagePath || save.isPending}>Save</button>
      </form>

      {home === 'form' ? changePhoto : <button onClick={() => setView('page')}>Cancel</button>}
      {(switchBack.isError || setShop.isError) && <p role="alert">{setShop.error?.message === 'changed' ? 'This photo was changed on the other phone. Close this and open it again.' : "That didn't save. Try again."}</p>}
    </Sheet>
  )
}

function DeleteDialog({ item, onCancel, onDone }: { item: Item; onCancel: () => void; onDone: () => void }) {
  const affected = outfitsUsing(useOutfits().data ?? [], item.id)
  const remove = useChange<void>((backend) => backend.updateItem(item.id, { deletedAt: new Date().toISOString() }), onDone)
  return (
    <Sheet title={`Delete ${describeItem(item)}?`} onClose={onCancel}>
      <p>It stays in Recently deleted for 30 days, and you can restore it from there.</p>
      {affected.length > 0 && (
        <p className="notice">Used in: {affected.map((o) => o.name ?? 'an unnamed outfit').join(', ')}. It keeps showing there until it's gone for good.</p>
      )}
      {remove.isError && <p role="alert">That didn't delete. Try again.</p>}
      <div className="actions">
        <button onClick={onCancel}>Keep it</button>
        <button className="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>Delete item</button>
      </div>
    </Sheet>
  )
}

function PhotoPicker({ item, slot, onClose }: { item: Item; slot: Slot; onClose: () => void }) {
  const items = useItems().data ?? []
  const outfits = useOutfits().data ?? []
  const [chosen, setChosen] = useState<Item | null>(null)
  const use = useChange<string>((backend, fromId) => backend.replacePhoto(item.id, fromId, slot), onClose)
  const recent = items.filter((other) =>
    other.id !== item.id && other.imagePath && !other.deletedAt && Date.now() - Date.parse(other.createdAt) < DAY &&
    !outfits.some((o) => o.layers.some((l) => l.itemId === other.id)))

  if (chosen) {
    return (
      <Sheet title={slot === 'back' ? 'Is this the back of the same item?' : 'Is this exactly the same item?'} onClose={() => setChosen(null)}>
        <div className="compare">
          <figure><ItemPicture path={item.imagePath} alt="Your photo" /><figcaption>Your photo</figcaption></figure>
          <figure><ItemPicture path={chosen.imagePath} alt="New picture" /><figcaption>New picture</figcaption></figure>
        </div>
        <p>
          {slot === 'main' ? (item.altIsOwn ? 'The photo you use now is kept, so you can switch back. Your other photo is removed.' : 'Your own photo is kept, so you can switch back.')
            : item.backPhoto ? 'It replaces the back photo you have now.' : 'It becomes the back view of this item.'}
          {` "${describeItem(chosen)}" stops being a separate item.`}
        </p>
        {use.isError && <p role="alert">That didn't save. Try again.</p>}
        <div className="actions">
          <button onClick={() => setChosen(null)}>No, go back</button>
          <button className="primary" disabled={use.isPending} onClick={() => use.mutate(chosen.id)}>Yes, it's the same</button>
        </div>
      </Sheet>
    )
  }
  return (
    <Sheet title={slot === 'back' ? 'Choose the back photo' : 'Choose the new photo'} onClose={onClose}>
      {recent.length ? (
        <ItemGrid items={recent} onPick={setChosen} label={(i) => `Use ${describeItem(i)}`} />
      ) : (
        <p>{slot === 'back'
          ? 'Photograph the back, then share it with Add to Closet. It will appear here for a day.'
          : 'Save the shop picture to Photos, then share it with Add to Closet. It will appear here for a day.'}</p>
      )}
    </Sheet>
  )
}
