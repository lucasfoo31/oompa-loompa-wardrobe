import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useChange, useOnline } from '../../data/hooks'
import { PROFILE_NAMES, capital } from '../../domain/names'
import { SEASONS, outfitName } from '../../domain/outfitFilters'
import type { Item, Outfit, ProfileId } from '../../domain/types'
import { Heart } from '../../ui/Heart'
import { Sheet } from '../../ui/Sheet'
import { OutfitPreview } from '../gallery/OutfitPreview'
import { useProfile } from '../profile/ProfileContext'
import { type Details, type Draft, isSame } from './draft'
import { ChangedError, NothingLeftError, outfitOf, storeOutfit } from './storeOutfit'

const nameOf = (outfit: Pick<Outfit, 'name' | 'seasons'>) => ` ${outfitName(outfit)}`
const REST = 'Saved, but without your last changes. Save again to keep them.'
type Sent = { draft: Draft; base?: Draft | Outfit; onStored: (owner: ProfileId) => void }

/** Asks for the season and the rest, and saves. What is filled in belongs to the draft, so closing this loses nothing.
 *  A save goes on when the sheet or the screen is closed, so this stays on the page and says how it ended. */
export function SaveSheet({ open, draft, base, items, onChange, onStored, onSaved, onTheirs, onClose }: {
  open: boolean; draft: Draft; items: Item[]
  /** For an outfit that exists: the copy these changes were made to. */
  base?: Draft
  onChange: (patch: Partial<Details>) => void
  /** This draft is saved, for this person. Called even when the screen is closed by then. */
  onStored: (owner: ProfileId) => void
  /** Everything is saved and nothing was changed since. */
  onSaved: () => void
  onTheirs?: (theirs: Outfit) => void; onClose: () => void
}) {
  const { active } = useProfile()
  const online = useOnline()
  const queries = useQueryClient()
  const seasons = useRef<HTMLDivElement>(null)
  const [missing, setMissing] = useState(false)
  const latest = useRef(draft)
  latest.current = draft
  const save = useChange<Sent>(async (backend, sent) => {
    const { base: from } = sent
    const asSaved = from && ('createdAt' in from ? from : outfitOf(from, active))
    await storeOutfit(backend, outfitOf(sent.draft, active), asSaved)
    sent.onStored(sent.draft.owner ?? active)
  })
  const theirs = save.error instanceof ChangedError ? save.error.theirs : null

  const isSaved = (now: Draft, sent: Draft) => isSame(outfitOf(now, active), outfitOf(sent, active))
  const unsavedRest = save.isSuccess && draft.id === save.variables.draft.id && !isSaved(draft, save.variables.draft)
  // Opening the sheet starts afresh, or "Saved" would show again after closing it.
  const wasOpen = useRef(open)
  const { isSuccess, reset } = save
  useEffect(() => {
    if (open && !wasOpen.current && isSuccess) reset()
    wasOpen.current = open
  }, [open, isSuccess, reset])

  const whatHappened = `This outfit was ${theirs?.deletedAt ? 'changed and deleted' : 'changed'} on the other phone.`

  function send(from: Sent['base'] = base) {
    save.mutate({ draft, base: from, onStored }, { onSuccess: () => void (isSaved(latest.current, draft) && onSaved()) })
  }
  function submit() {
    if (draft.seasons.length) return send()
    setMissing(true)
    seasons.current?.scrollIntoView?.({ block: 'center' })
  }
  function takeTheirs() {
    void queries.invalidateQueries({ queryKey: ['outfits'] }) // this phone's own list is still the old one
    onTheirs!(theirs!)
    save.reset()
    onClose()
  }

  if (!open) {
    if (save.isPending) return <p className="toast" role="status">Saving…</p>
    if (theirs) return <p className="toast" role="alert">{whatHappened} Tap Save to choose.</p>
    if (save.isError) return <p className="toast" role="alert">That didn't save. Try again.</p>
    if (unsavedRest) return <p className="toast brief" role="status">{REST}</p>
    return null
  }
  if (theirs && !save.isPending) return (
    <Sheet title="Which one do you want?" onClose={onClose}>
      <p role="alert">{whatHappened}{theirs.deletedAt && ' Keeping yours brings it back.'}</p>
      <div className="compare">
        <figure><OutfitPreview layers={draft.layers} items={items} label="Your outfit" small /><figcaption><strong>Mine</strong>{nameOf(outfitOf(draft, active))}</figcaption></figure>
        <figure><OutfitPreview layers={theirs.layers} items={items} label="Their outfit" small /><figcaption><strong>Theirs</strong>{nameOf(theirs)}</figcaption></figure>
      </div>
      <div className="actions">
        <button disabled={!online} onClick={() => send(theirs)}>Keep mine</button>
        <button onClick={takeTheirs}>Use theirs</button>
      </div>
    </Sheet>
  )
  return (
    <Sheet title="Save outfit" onClose={onClose}>
      <div className="save-look"><OutfitPreview layers={draft.layers} items={items} label="Your outfit" small /></div>
      <form onSubmit={(e) => { e.preventDefault(); submit() }}>
        {/* The message takes the heading's place, so nothing moves under the finger. */}
        {missing && !draft.seasons.length ? <p role="alert">Pick at least one season.</p> : <p className="season-label">Season</p>}
        <div className="seasons" role="group" aria-label="Season" ref={seasons}>
          {SEASONS.map((season) => {
            const on = draft.seasons.includes(season)
            return (
              <button
                key={season} type="button" aria-pressed={on}
                onClick={() => onChange({ seasons: on ? draft.seasons.filter((s) => s !== season) : [...draft.seasons, season] })}
              >{capital(season)}</button>
            )
          })}
        </div>
        <label>Name (optional)<input value={draft.name} onChange={(e) => onChange({ name: e.target.value })} /></label>
        <label>Note (optional)<textarea rows={2} value={draft.note} onChange={(e) => onChange({ note: e.target.value })} /></label>
        <button type="button" className="favorite" aria-label="Favorite" aria-pressed={draft.favorite} onClick={() => onChange({ favorite: !draft.favorite })}>
          <Heart full={draft.favorite} />Favorite
        </button>
        {save.isError && <p role="alert">{save.error instanceof NothingLeftError ? 'These clothes were deleted for good. Add something else first.' : "That didn't save. Try again."}</p>}
        {unsavedRest && <p role="status">{REST}</p>}
        {!online && <p className="hint">You're offline. Your outfit is kept here until you can save it.</p>}
        <button className="primary" disabled={!online || save.isPending}>{save.isPending ? 'Saving…' : 'Save outfit'}</button>
        <p className="hint center">Goes with {PROFILE_NAMES[draft.owner ?? active]}'s outfits</p>
      </form>
    </Sheet>
  )
}
