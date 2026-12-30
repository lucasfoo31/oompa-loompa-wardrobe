import { useEffect, useRef, useState } from 'react'
import { type ItemFilter, filterItems } from '../../domain/filters'
import { describeItem } from '../../domain/names'
import type { Item } from '../../domain/types'
import { NearScreen } from '../../ui/NearScreen'
import { FilterBar } from '../closet/FilterBar'
import { ItemPicture } from '../closet/ItemGrid'
import { useProfile } from '../profile/ProfileContext'

/** Both closets in one row under the canvas. Tapping something puts it on the canvas. */
export function ItemDrawer({ items, used, onPick }: { items: Item[]; used: string[]; onPick: (item: Item) => void }) {
  const { active } = useProfile()
  const [filter, setFilter] = useState<ItemFilter>({ owner: active, type: 'all', color: 'all' })
  useEffect(() => setFilter((f) => ({ ...f, owner: active })), [active])
  const strip = useRef<HTMLUListElement>(null)
  const shown = filterItems(items, filter)
  const filtering = filter.type !== 'all' || filter.color !== 'all'
  return (
    <section className="drawer" aria-label="Clothes">
      <FilterBar value={filter} onChange={setFilter} />
      {shown.length > 0 ? (
        <ul className="strip" ref={strip} key={`${filter.owner} ${filter.type} ${filter.color}`}>
          {shown.map((item) => {
            const isUsed = used.includes(item.id), name = describeItem(item)
            return (
              <li key={item.id}>
                <button className="tile" data-offers={item.id} data-used={isUsed} aria-label={isUsed ? `Choose ${name} on the canvas` : `Add ${name}`} onClick={() => onPick(item)}>
                  <NearScreen className="look-tile" within={strip}><ItemPicture path={item.thumbPath} alt="" /></NearScreen>
                </button>
              </li>
            )
          })}
        </ul>
      ) : <p className="hint center">{filtering ? 'Nothing matches these filters.' : 'This closet is empty.'}</p>}
    </section>
  )
}
