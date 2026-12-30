import { useState } from 'react'
import { Link } from 'react-router-dom'
import { type OutfitFilter, filterOutfits, outfitName } from '../../domain/outfitFilters'
import type { Item, Outfit, ProfileId } from '../../domain/types'
import { NearScreen } from '../../ui/NearScreen'
import { OutfitFilterBar } from './OutfitFilterBar'
import { OutfitPreview } from './OutfitPreview'

/** Saved outfits to tap, for inside a sheet. With `chosen`, several can be on at once. `skip` are left out. */
export function OutfitPicker({ owner, outfits, items, chosen, skip = [], onPick }: {
  owner: ProfileId; outfits: Outfit[]; items: Item[]; chosen?: string[]; skip?: string[]; onPick: (outfit: Outfit) => void
}) {
  const saved = outfits.filter((o) => !o.deletedAt)
  // Someone without outfits of their own sees the other person's, not an empty page.
  const [filter, setFilter] = useState<OutfitFilter>({ owner: saved.some((o) => o.owner === owner) ? owner : 'both', season: 'all', favoritesOnly: false })
  const shown = filterOutfits(outfits, filter).filter((o) => !skip.includes(o.id))
  return (
    <>
      <OutfitFilterBar value={filter} onChange={setFilter} />
      <ul className="grid three picker">
        {shown.map((outfit) => (
          <li key={outfit.id}>
            <button className="product" data-testid="pick" aria-label={outfitName(outfit)} aria-pressed={chosen && chosen.includes(outfit.id)} onClick={() => onPick(outfit)}>
              <NearScreen className="tile outfit-tile"><OutfitPreview layers={outfit.layers} items={items} label="" small /></NearScreen>
              <strong>{outfitName(outfit)}</strong>
            </button>
          </li>
        ))}
      </ul>
      {!shown.length && (saved.length
        ? <p className="empty">{saved.every((o) => skip.includes(o.id)) ? 'All your outfits are here already.' : 'Nothing matches these filters.'}</p>
        : <div className="empty"><p>No outfits yet.</p><Link className="footnote" to="/create">Create an outfit</Link></div>)}
    </>
  )
}
