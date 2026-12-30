import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useOnline, useToday } from '../../data/hooks'
import { dayName } from '../../domain/calendarDays'
import { PROFILE_NAMES, describeItem } from '../../domain/names'
import type { Item, Outfit, ProfileId } from '../../domain/types'
import { Sheet } from '../../ui/Sheet'
import { OutfitPicker } from '../gallery/OutfitPicker'
import { OutfitPreview } from '../gallery/OutfitPreview'
import type { EntryLook } from './entryLook'
import { useDays } from './DayChanges'

/** One day in someone's calendar. An empty day goes straight to choosing an outfit. */
export function DaySheet({ day, owner, looks, outfits, items, onClose }: {
  day: string; owner: ProfileId; looks: EntryLook[]; outfits: Outfit[]; items: Item[]; onClose: () => void
}) {
  const today = useToday()
  const online = useOnline()
  const { add, remove } = useDays()
  const [wasEmpty] = useState(looks.length === 0)
  const [choosing, setChoosing] = useState(wasEmpty)
  const there = looks.flatMap((look) => look.outfit?.id ?? [])

  if (choosing) return (
    <Sheet key="choose" title={dayName(day)} onClose={wasEmpty ? onClose : () => setChoosing(false)} full>
      <p className="day-state">Choose an outfit for {PROFILE_NAMES[owner]}</p>
      <OutfitPicker owner={owner} outfits={outfits} items={items} skip={there} onPick={(outfit) => { add(owner, day, outfit); onClose() }} />
    </Sheet>
  )
  return (
    <Sheet key="day" title={dayName(day)} onClose={onClose} full>
      <p className="day-state">{!looks.length ? 'Nothing on this day' : day < today ? `Worn by ${PROFILE_NAMES[owner]}` : `Planned for ${PROFILE_NAMES[owner]}`}</p>
      {looks.map(({ entry, outfit, name, layers, pieces }) => (
        <article key={entry.id} className="day-outfit" aria-label={name}>
          <div className="outfit-look">
            <div className="outfit-view"><div>{pieces.length ? <OutfitPreview layers={layers} items={items} label={name} /> : <p className="empty">These clothes are gone.</p>}</div></div>
          </div>
          <div className="day-line">
            <span>
              {outfit ? <Link to={`/outfits/${encodeURIComponent(outfit.id)}`}>{name}</Link> : <strong>{name}</strong>}
              <small>{pieces.map(describeItem).join(', ')}</small>
            </span>
            <button aria-label={`Remove ${name}`} disabled={!online} onClick={() => remove(entry)}>Remove</button>
          </div>
        </article>
      ))}
      <button className={looks.length ? undefined : 'primary'} disabled={!online} onClick={() => setChoosing(true)}>{looks.length ? 'Add another outfit' : 'Add an outfit'}</button>
    </Sheet>
  )
}
