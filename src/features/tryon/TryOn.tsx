import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useBackend, useChange, useOnline, useProfiles } from '../../data/hooks'
import { PROFILE_NAMES } from '../../domain/names'
import { outfitName } from '../../domain/outfitFilters'
import type { Item, Outfit, ProfileId } from '../../domain/types'
import { Sheet } from '../../ui/Sheet'
import { ItemPicture } from '../closet/ItemGrid'
import { OutfitPreview } from '../gallery/OutfitPreview'
import { useProfile } from '../profile/ProfileContext'
import { PROMPT, tryOnPicture } from './compose'
import { deleteBodyPhoto, deleteTryOn, keepBodyPhoto, keepTryOn } from './keepPicture'

/** An outfit on a real photo of someone. Another app makes the picture, and only when someone sends it there. */
export function TryOn({ outfit, items }: { outfit: Outfit; items: Item[] }) {
  const { active } = useProfile()
  const { data: profiles } = useProfiles()
  const [who, setWho] = useState(active)
  const [again, setAgain] = useState(false)
  const result = outfit.tryOns?.find((t) => t.profile === who)?.resultPath ?? null
  const photo = profiles?.find((p) => p.id === who)?.bodyPhotoPath ?? null
  // Deleting or changing a picture takes the button away that had the focus. Then the page takes it.
  const box = useRef<HTMLDivElement>(null), before = useRef(''), now = `${photo} ${result} ${again}`
  useEffect(() => {
    const changed = before.current && before.current !== now
    before.current = now
    if (changed && document.activeElement === document.body) box.current?.closest<HTMLElement>('.sheet')?.focus({ preventScroll: true })
  })
  function change(next: ProfileId) {
    setWho(next)
    setAgain(false)
  }
  return (
    <div className="tryon" ref={box}>
      {result && !again
        ? <Result key={result} outfit={outfit} who={who} path={result} onAgain={() => setAgain(true)} />
        : profiles && <Making key={`${who} ${photo}`} outfit={outfit} items={items} who={who} photo={photo} result={result} onDone={() => setAgain(false)} />}
      <div className="chips center" role="group" aria-label="Who tries it on">
        {(['loompa', 'oompa'] as const).map((p) => <button key={p} className="chip" aria-pressed={who === p} onClick={() => change(p)}>On {PROFILE_NAMES[p]}</button>)}
      </div>
    </div>
  )
}

/** A button that opens the phone's pictures. */
function PickPicture({ children, className, disabled, onPick }: { children: ReactNode; className?: string; disabled?: boolean; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => {
        const file = e.target.files?.[0]
        e.target.value = '' // otherwise choosing the same picture again does nothing
        if (file) onPick(file)
      }} />
      <button className={className} disabled={disabled} onClick={() => input.current?.click()}>{children}</button>
    </>
  )
}

function Result({ outfit, who, path, onAgain }: { outfit: Outfit; who: ProfileId; path: string; onAgain: () => void }) {
  const online = useOnline()
  const [deleting, setDeleting] = useState(false)
  const remove = useChange<void>((backend) => deleteTryOn(backend, outfit.id, who, path))
  return (
    <>
      <figure className="tryon-result"><ItemPicture path={path} alt={`${outfitName(outfit)} on ${PROFILE_NAMES[who]}`} /></figure>
      <div className="actions tryon-pad">
        <button onClick={onAgain}>Make a new one</button>
        <button className="danger" disabled={!online} onClick={() => setDeleting(true)}>Delete picture</button>
      </div>
      {deleting && <Delete title="Delete this picture?" remove={remove} onCancel={() => setDeleting(false)}>The outfit stays. The picture is gone for good.</Delete>}
    </>
  )
}

function Delete({ title, children, remove, onCancel }: { title: string; children: ReactNode; remove: { mutate: () => void; isPending: boolean; isError: boolean }; onCancel: () => void }) {
  return (
    <Sheet title={title} onClose={onCancel}>
      <p>{children}</p>
      {remove.isError && <p role="alert">That didn't delete. Try again.</p>}
      <div className="actions">
        <button onClick={onCancel}>Keep it</button>
        <button className="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>Delete for good</button>
      </div>
    </Sheet>
  )
}

function Making({ outfit, items, who, photo, result, onDone }: { outfit: Outfit; items: Item[]; who: ProfileId; photo: string | null; result: string | null; onDone: () => void }) {
  const online = useOnline()
  const name = PROFILE_NAMES[who]
  const [changing, setChanging] = useState<'choose' | 'delete' | null>(null)
  const savePhoto = useChange<File>((backend, file) => keepBodyPhoto(backend, who, file), () => setChanging(null))
  const removePhoto = useChange<void>((backend) => deleteBodyPhoto(backend, who, photo!), () => setChanging(null))
  const saveResult = useChange<File>((backend, file) => keepTryOn(backend, outfit.id, who, file), onDone)
  return (
    <>
      <div className="tryon-pair">
        {photo
          ? <button className="tryon-person" aria-label={`Change the photo of ${name}`} onClick={() => setChanging('choose')}><ItemPicture path={photo} alt="" /><span>Change</span></button>
          : <PickPicture className="tryon-person" disabled={!online || savePhoto.isPending} onPick={(file) => savePhoto.mutate(file)}><b>{savePhoto.isPending ? 'Saving…' : `Add a photo of ${name}`}</b></PickPicture>}
        <div className="tryon-clothes"><OutfitPreview layers={outfit.layers} items={items} label={outfitName(outfit)} small /></div>
      </div>
      <div className="tryon-steps">
        {savePhoto.isError && !changing && <p role="alert">That photo didn't save. Try again.</p>}
        {photo ? <>
          <Send outfit={outfit} items={items} photo={photo} />
          <PickPicture disabled={!online || saveResult.isPending} onPick={(file) => saveResult.mutate(file)}>{saveResult.isPending ? 'Saving…' : 'Add the picture you got'}</PickPicture>
          {saveResult.isError && <p role="alert">That picture didn't save. Try again.</p>}
        </> : <p className="hint">Use a photo from head to toe, standing straight, in simple clothes. It stays private: only the two of you see it in this app.</p>}
        {result && <button className="quiet" onClick={onDone}>Back to the picture</button>}
      </div>
      {changing === 'choose' && (
        <Sheet title={`Photo of ${name}`} onClose={() => setChanging(null)}>
          <p className="hint">Use a photo from head to toe, standing straight, in simple clothes.</p>
          {savePhoto.isError && <p role="alert">That photo didn't save. Try again.</p>}
          <PickPicture className="primary" disabled={!online || savePhoto.isPending} onPick={(file) => savePhoto.mutate(file)}>{savePhoto.isPending ? 'Saving…' : 'Choose another photo'}</PickPicture>
          <button className="danger" disabled={!online} onClick={() => setChanging('delete')}>Delete this photo</button>
        </Sheet>
      )}
      {changing === 'delete' && <Delete title={`Delete the photo of ${name}?`} remove={removePhoto} onCancel={() => setChanging(null)}>It is removed from this app for good. Pictures you already made stay.</Delete>}
    </>
  )
}

/** Makes the picture before the tap, because a phone only opens its share menu straight from one. */
function Send({ outfit, items, photo }: { outfit: Outfit; items: Item[]; photo: string }) {
  const backend = useBackend()
  const [file, setFile] = useState<File | 'failed' | null>(null)
  const [round, setRound] = useState(0)
  const [byHand, setByHand] = useState(false)
  const worn = outfit.layers.map((l) => items.find((i) => i.id === l.itemId))
  const same = JSON.stringify([outfit.layers, worn.map((i) => i && [i.imagePath, i.zip])])
  useEffect(() => {
    let current = true
    setFile(null)
    tryOnPicture(backend, photo, outfit.layers, items).then((made) => current && setFile(made), (error) => {
      console.warn('Could not make the picture', error)
      if (current) setFile('failed')
    })
    return () => void (current = false)
    // `same` says everything about the clothes that matters here.
  }, [backend, photo, same, round])

  async function send() {
    if (!(file instanceof File)) return
    const what = { files: [file], text: PROMPT }
    if (!navigator.canShare?.(what)) return setByHand(true)
    // Not every app takes the words along with a picture, so they can be pasted too.
    navigator.clipboard?.writeText(PROMPT).catch(() => {})
    try {
      await navigator.share(what)
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setByHand(true) // closing the menu is no problem
    }
  }
  if (file === 'failed') return (
    <>
      <p role="alert">The pictures could not be loaded. Check your connection.</p>
      <button onClick={() => setRound((n) => n + 1)}>Try again</button>
    </>
  )
  return (
    <>
      <button className="primary" disabled={!file} onClick={() => void send()}>{file ? 'Send to ChatGPT or Gemini' : 'Getting the picture ready…'}</button>
      <p className="hint">This sends the photo to the app you choose. What to ask is copied, so you can paste it there.</p>
      {byHand && file && <ByHand file={file} />}
    </>
  )
}

/** For a computer, or a phone that cannot share pictures. */
function ByHand({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    const made = URL.createObjectURL(file)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [file])
  return (
    <div className="tryon-hand" role="status">
      <p>This device can't send it by itself. Save the picture, open the app you want, and paste the words below.</p>
      <a className="button" href={url} download={file.name}>Save the picture</a>
      <textarea readOnly rows={5} aria-label="What to ask" value={PROMPT} onFocus={(e) => e.target.select()} />
    </div>
  )
}
