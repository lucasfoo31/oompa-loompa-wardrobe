import { useRef, useState } from 'react'
import { useChange, useOnline } from '../../data/hooks'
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
      <ol className="steps">
        <li>Take a photo of each item.</li>
        <li>In Photos, select them all and tap Share.</li>
        <li>Choose <strong>Add to Closet</strong>. They appear here, cut out. Tap each one to choose its type and color.</li>
      </ol>
      <h3>Bought it online?</h3>
      <p>Use the shop's picture where nobody is wearing it, and share it the same way. A screenshot works too.</p>
      <h3>For the cleanest cut-outs</h3>
      <ul className="steps">
        <li>Use daylight from a window, with the ceiling light off.</li>
        <li>Keep your own shadow off the item.</li>
        <li>Smooth it out on a plain surface in a different color.</li>
        <li>Close zips and buttons all the way up.</li>
      </ul>
      <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(e) => {
        const files = [...(e.target.files ?? [])]
        e.target.value = '' // otherwise choosing the same picture again does nothing
        choose(files)
      }} />
      {!add.isPending && total > 0 && (left.length
        ? <p role="alert">Added {added.length} of {total}. {pictures(left.length)} didn't upload.</p>
        : <p role="status">Added {pictures(added.length)}.</p>)}
      {!add.isPending && left.length > 0 && <button className="primary" disabled={!online} onClick={() => add.mutate({ added, left })}>Try again</button>}
      <button disabled={!online || add.isPending} onClick={() => picker.current?.click()}>
        {add.isPending ? `Adding… ${added.length} of ${total}` : 'Add pictures that are already cut out'}
      </button>
    </Sheet>
  )
}
