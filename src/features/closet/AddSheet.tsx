import { useEffect, useRef, useState } from 'react'
import { useChange, useOnline } from '../../data/hooks'
import { TYPE_NAMES, capital } from '../../domain/names'
import { promptFor } from '../../domain/prompts'
import { COLORS, type Color, ITEM_TYPES, type ItemType } from '../../domain/types'
import { withoutPlace } from '../../processing/browser'
import { SendPicture } from '../../ui/SendPicture'
import { Sheet } from '../../ui/Sheet'
import { useProfile } from '../profile/ProfileContext'

const pictures = (n: number) => `${n} ${n === 1 ? 'picture' : 'pictures'}`
/** A phone hands over a new copy each time, so the same picture is known by its name and size. */
const sameAs = (a: File) => (b: File) => a.name === b.name && a.size === b.size

export function AddSheet({ onClose, onAdded }: { onClose: () => void; onAdded: () => void }) {
  const { active } = useProfile()
  const online = useOnline()
  const picker = useRef<HTMLInputElement>(null)
  const [{ added, left }, setBatch] = useState<{ added: File[]; left: File[] }>({ added: [], left: [] })
  const total = added.length + left.length

  const add = useChange<{ added: File[]; left: File[] }>(async (backend, batch) => {
    const done = [...batch.added], failed: File[] = []
    setBatch(batch)
    for (const [i, file] of batch.left.entries()) {
      try {
        await backend.addUpload(active, file, file)
        done.push(file)
      } catch (error) {
        console.warn('Could not add a picture', error)
        failed.push(file)
      }
      setBatch({ added: [...done], left: [...failed, ...batch.left.slice(i + 1)] })
    }
    if (done.length > batch.added.length) onAdded()
  })
  function choose(files: File[]) {
    if (!files.length) return
    if (!left.length) return add.mutate({ added: [], left: files })
    // Some failed last time. Whatever is chosen now, those already added stay out and the failed ones stay in.
    // A failed one that is chosen again uses the new copy, because the old one may be what went wrong.
    add.mutate({ added, left: [...left.filter((file) => !files.some(sameAs(file))), ...files.filter((file) => !added.some(sameAs(file)))] })
  }

  return (
    <Sheet title="Add clothes" onClose={onClose}>
      <section className="add-step">
        <h3>1. Make a shop picture</h3>
        <p>Gemini irons your photo and puts it on green. Send one piece at a time, paste the words that were copied, and save the picture it makes.</p>
        <p className="hint">Lay the whole piece flat, close zips and buttons, and hold the phone straight above it.</p>
        <ForGemini />
      </section>
      <section className="add-step">
        <h3>2. Add the finished pictures</h3>
        <p>Choose them all at once. The green goes away by itself, the app sees type and color, and they go straight into your closet.</p>
        <p className="hint">The first time, your phone gets about 70 MB for this, so use Wi-Fi.</p>
        <p className="hint">An AI can make mistakes: check logos and words before you add a picture.</p>
        <input ref={picker} data-for="closet" type="file" accept="image/*" multiple hidden onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = '' // otherwise choosing the same picture again does nothing
          choose(files)
        }} />
        {!add.isPending && total > 0 && (left.length
          ? <p role="alert">Added {added.length} of {total}. {pictures(left.length)} didn't upload.</p>
          : <p role="status">Added {pictures(added.length)}.</p>)}
        {!add.isPending && left.length > 0 && <button className="primary" disabled={!online} onClick={() => add.mutate({ added, left })}>Try again</button>}
        <button className={left.length ? undefined : 'primary'} disabled={!online || add.isPending} onClick={() => picker.current?.click()}>
          {add.isPending ? `Adding… ${added.length} of ${total}` : 'Add finished pictures'}
        </button>
      </section>
      <section className="add-step">
        <h3>From a shop?</h3>
        <p>That needs no Gemini. Take the picture where nobody is wearing it, tap Share and choose <strong>Add to Closet</strong>. A screenshot works too.</p>
      </section>
    </Sheet>
  )
}

/** Photos of someone's own clothes, on their way to Gemini. They are not kept: they are still in the phone's own photos. */
function ForGemini() {
  const picker = useRef<HTMLInputElement>(null)
  const [photos, setPhotos] = useState<{ id: string; photo: File }[]>([])
  return (
    <>
      <input ref={picker} data-for="gemini" type="file" accept="image/*" multiple hidden onChange={(e) => {
        const files = [...(e.target.files ?? [])]
        e.target.value = ''
        setPhotos((now) => [...now, ...files.map((photo) => ({ id: crypto.randomUUID() as string, photo }))])
      }} />
      {photos.length > 0 && (
        <ul className="for-gemini">
          {photos.map(({ id, photo }, i) => <OnePhoto key={id} name={`Photo ${i + 1}`} photo={photo} onRemove={() => setPhotos((now) => now.filter((p) => p.id !== id))} />)}
        </ul>
      )}
      <button className={photos.length ? undefined : 'primary'} onClick={() => picker.current?.click()}>{photos.length ? 'Choose more photos' : 'Choose photos'}</button>
    </>
  )
}

function OnePhoto({ name, photo, onRemove }: { name: string; photo: File; onRemove: () => void }) {
  const [type, setType] = useState<ItemType | null>(null)
  const [color, setColor] = useState<Color | null>(null)
  const [ready, setReady] = useState<File | 'failed' | null>(null)
  const [url, setUrl] = useState('')
  const [sent, setSent] = useState(false)
  useEffect(() => {
    let current = true, made = ''
    withoutPlace(photo).then((file) => {
      if (!current) return
      setReady(file)
      setUrl(made = URL.createObjectURL(file))
    }, (error) => {
      console.warn('Could not read a photo', error)
      if (current) setReady('failed')
    })
    return () => {
      current = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [photo])
  return (
    <li aria-label={name}>
      <span className="tile small">{url ? <img src={url} alt="" /> : <span className={ready ? undefined : 'loading'} aria-hidden="true" />}</span>
      <div>
        <div className="pair">
          <label>Type
            <select value={type ?? ''} onChange={(e) => setType((e.target.value || null) as ItemType | null)}>
              <option value="">Any</option>
              {ITEM_TYPES.map((t) => <option key={t} value={t}>{TYPE_NAMES[t].many}</option>)}
            </select>
          </label>
          <label>Color
            <select value={color ?? ''} onChange={(e) => setColor((e.target.value || null) as Color | null)}>
              <option value="">As it is</option>
              {COLORS.map((c) => <option key={c} value={c}>{capital(c)}</option>)}
            </select>
          </label>
        </div>
        {ready === 'failed' ? <p role="alert">This photo couldn't be opened.</p>
          : <SendPicture file={ready} words={promptFor(type, color)} label={sent ? 'Send again' : 'Send to Gemini'} primary={!sent} onSent={() => setSent(true)} />}
        <p className="add-ends"><span>{sent && 'Sent'}</span><button className="quiet" onClick={onRemove}>Remove</button></p>
      </div>
    </li>
  )
}
