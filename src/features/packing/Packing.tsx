import { useState } from 'react'
import { PROFILE_NAMES, TYPE_NAMES, describeItem } from '../../domain/names'
import { outfitName } from '../../domain/outfitFilters'
import { closetSections } from '../../domain/sections'
import type { Item, Outfit, ProfileId } from '../../domain/types'
import { NearScreen } from '../../ui/NearScreen'
import { useSay } from '../../ui/Say'
import { Sheet } from '../../ui/Sheet'
import { ItemPicture } from '../closet/ItemGrid'
import { OutfitPicker } from '../gallery/OutfitPicker'
import { OutfitPreview } from '../gallery/OutfitPreview'
import { EMPTY, type PackingList, clothesToPack, usePacking } from './packingList'

const flip = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id])

/** Choose outfits for a trip, then tick off their clothes. */
export function Packing({ owner, outfits, items }: { owner: ProfileId; outfits: Outfit[]; items: Item[] }) {
  const { say, unsay } = useSay()
  const [list, save] = usePacking(owner)
  const [choosing, setChoosing] = useState(false)
  const about = `packing ${owner}`
  function keep(next: PackingList) {
    unsay(about) // undoing would throw this away
    save(next)
  }
  function startOver() {
    keep(EMPTY)
    say({ about, text: `${PROFILE_NAMES[owner]}'s packing list was cleared`, action: { label: 'Undo', run: () => save(list) } })
  }

  const taken = outfits.filter((o) => list.outfitIds.includes(o.id) && !o.deletedAt)
  const clothes = clothesToPack(list, outfits, items), needed = new Map(clothes.map((c) => [c.item.id, c.outfits]))
  const done = clothes.filter((c) => list.packed.includes(c.item.id)).length
  const picker = choosing && (
    <Sheet key="picker" title="Outfits to take" onClose={() => setChoosing(false)} full>
      <OutfitPicker owner={owner} outfits={outfits} items={items} chosen={list.outfitIds} onPick={(o) => keep({ ...list, outfitIds: flip(list.outfitIds, o.id) })} />
      <button className="primary done" onClick={() => setChoosing(false)}>{taken.length ? `Done, ${taken.length} ${taken.length === 1 ? 'outfit' : 'outfits'}` : 'Done'}</button>
    </Sheet>
  )
  if (!taken.length) return (
    <>
      <div className="empty packing-start">
        <p>Going somewhere? Choose the outfits you take, and get one list of clothes to pack.</p>
        <button className="primary" onClick={() => setChoosing(true)}>Choose outfits</button>
      </div>
      {picker}
    </>
  )
  return (
    <>
      <section className="section" aria-label="Outfits to take">
        <div className="split">
          <h2>{taken.length} {taken.length === 1 ? 'outfit' : 'outfits'}</h2>
          <button className="quiet" onClick={() => setChoosing(true)}>Change</button>
        </div>
        <ul className="strip">
          {taken.map((o) => <li key={o.id}><NearScreen className="tile outfit-tile"><OutfitPreview layers={o.layers} items={items} label="" small /></NearScreen><span className="unseen">{outfitName(o)}</span></li>)}
        </ul>
      </section>
      <p className="packed-count" role="status">{done === clothes.length && done ? 'All packed' : `${done} of ${clothes.length} packed`}</p>
      {closetSections(clothes.map((c) => c.item)).map(({ type, items: pieces }) => (
        <section key={type} aria-label={TYPE_NAMES[type].many}>
          <h2 className="pieces-title">{TYPE_NAMES[type].many}</h2>
          <ul className="rows">
            {pieces.map((item) => (
              <li key={item.id}>
                <label className="row pack">
                  <span className="tile small"><ItemPicture path={item.thumbPath} alt="" /></span>
                  <span><strong>{describeItem(item)}</strong><small>{needed.get(item.id)! > 1 ? `For ${needed.get(item.id)} outfits` : item.brand ?? ''}</small></span>
                  <input type="checkbox" aria-label={describeItem(item)} checked={list.packed.includes(item.id)} onChange={() => keep({ ...list, packed: flip(list.packed, item.id) })} />
                </label>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <button className="quiet" onClick={startOver}>Start a new list</button>
      {picker}
    </>
  )
}
