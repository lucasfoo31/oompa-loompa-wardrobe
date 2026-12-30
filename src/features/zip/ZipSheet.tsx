import { useEffect, useRef, useState } from 'react'
import { useChange, useOnline } from '../../data/hooks'
import type { Item, Zip } from '../../domain/types'
import { frontOf } from '../../domain/zip'
import { type Body, isSlanted, ontoBody, straighten } from '../../domain/zipBody'
import { Sheet } from '../../ui/Sheet'
import { ZipHandles } from './ZipHandles'
import { ZipPull } from './ZipPull'
import { ZipStage } from './ZipStage'
import { useZipGuess } from './useZipGuess'

/** Adds a zip to an item, or corrects the one it has. */
export function ZipSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const online = useOnline()
  const [path] = useState(item.imagePath) // the guess and the zip belong to this photo and no other
  const { guess, retry } = useZipGuess(path)
  const [moving, setMoving] = useState(!!item.zip)
  const save = useChange<Zip | null>(async (backend, zip) => {
    if (!(await backend.updateItem(item.id, { zip }, { imagePath: path! }))) throw new Error('changed')
  }, onClose)
  const busy = !online || save.isPending
  const front = frontOf(item), buttons = front === 'buttons'
  const title = moving ? `Move the ${front}` : buttons ? 'Do the buttons look right?' : 'Does the zip look right?'

  if (item.imagePath !== path || save.error?.message === 'changed') return (
    <Sheet title={title} onClose={onClose}>
      <p role="alert">This photo was changed on the other phone. Close this and open it again.</p>
    </Sheet>
  )
  return (
    <Sheet title={title} onClose={onClose}>
      {guess === 'failed' ? <><p role="alert">This photo couldn't load. Check your connection and try again.</p><button onClick={retry}>Try again</button></>
        : !guess ? <div className="zip-tile"><span className="loading" aria-hidden="true" /></div>
        : moving ? <Move item={item} start={item.zip ? ontoBody(item.zip, guess.body) : guess.zip} body={guess.body} busy={busy} onSave={save.mutate} />
        : <Check item={{ ...item, zip: guess.zip }} busy={busy} onSave={() => save.mutate(guess.zip)} onMove={() => setMoving(true)} />}
      <button disabled={!!item.zip && busy} onClick={() => (item.zip ? save.mutate(null) : onClose())}>{buttons ? 'It has no buttons' : 'It has no zip'}</button>
      {save.isError && <p role="alert">That didn't save. Try again.</p>}
    </Sheet>
  )
}

const WAIT = 500, SHOW = 2600 // milliseconds

function Check({ item, busy, onSave, onMove }: { item: Item; busy: boolean; onSave: () => void; onMove: () => void }) {
  const [open, setOpen] = useState(0)
  const stop = useRef(() => {})
  // Opens and closes once by itself, so it is clear what the zip does.
  useEffect(() => {
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return setOpen(0.6)
    let start: number | undefined, next = 0
    const step = (now: number) => {
      start ??= now
      const part = Math.min(1, Math.max(0, (now - start - WAIT) / SHOW))
      setOpen(part === 1 ? 0 : 0.8 * Math.sin(Math.PI * part) ** 1.5)
      if (part < 1) next = requestAnimationFrame(step)
    }
    next = requestAnimationFrame(step)
    stop.current = () => cancelAnimationFrame(next)
    return stop.current
  }, [])
  return (
    <>
      <div className="zip-tile">
        <ZipStage item={item} open={open} alt={frontOf(item) === 'zip' ? 'Your item with a working zip' : 'Your item with working buttons'}>
          <ZipPull item={item} open={open} onHold={() => stop.current()} onChange={(value) => { stop.current(); setOpen(value) }} />
        </ZipStage>
      </div>
      <button className="primary" disabled={busy} onClick={onSave}>Yes, save</button>
      <button onClick={onMove}>Move it</button>
    </>
  )
}

function Move({ item, start, body, busy, onSave }: { item: Item; start: Zip; body: Body; busy: boolean; onSave: (zip: Zip) => void }) {
  const front = frontOf(item)
  const [first] = useState(start)
  const [zip, setZip] = useState(first)
  const [slanted, setSlanted] = useState(() => isSlanted(first, body))
  function slant(on: boolean) {
    setSlanted(on)
    if (!on && isSlanted(zip, body)) setZip(straighten(zip, body))
  }
  function putBack() {
    setZip(first)
    setSlanted(isSlanted(first, body))
  }
  // A short zip is shown further open, so its opening is not hidden behind the handles.
  const open = 0.95 - 0.6 * Math.min(1, (zip.bottom.y - zip.top.y) / (body.axis.bottom.y - body.axis.top.y))
  return (
    <>
      <div className="zip-tile">
        <ZipStage item={{ ...item, zip }} open={open} alt={`Your item with its ${front} partly open`}>
          <ZipHandles zip={zip} front={front} body={body} slanted={slanted} onChange={setZip} />
        </ZipStage>
      </div>
      <p className="hint">{slanted ? `Drag Top and Bottom to the two ends of the ${front}.` : front === 'zip' ? 'Slide the circle to the zip. Drag Top or Bottom if the zip is shorter.' : 'Slide the circle to the buttons. Drag Top or Bottom if they are only part of the way.'}</p>
      <label className="tick"><input type="checkbox" checked={slanted} onChange={(e) => slant(e.target.checked)} />{front === 'zip' ? 'The zip is slanted' : 'The buttons are slanted'}</label>
      <button className="primary" disabled={busy} onClick={() => onSave(zip)}>Save</button>
      <button disabled={zip === first} onClick={putBack}>Put it back</button>
    </>
  )
}
