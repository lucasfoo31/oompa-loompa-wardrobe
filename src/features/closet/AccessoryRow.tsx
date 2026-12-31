import { useRef } from 'react'
import { describeItem } from '../../domain/names'
import type { Item } from '../../domain/types'
import { NearScreen } from '../../ui/NearScreen'
import { ItemPicture } from './ItemGrid'

/** Small pictures of accessories. A tap puts one on, another tap takes it off. */
export function AccessoryRow({ items, worn, isOff, why, onToggle }: {
  items: Item[]; worn: string[]
  /** For one that cannot be changed now. */
  isOff?: (item: Item) => boolean
  /** Says why some of them cannot be changed. */
  why?: string
  onToggle: (item: Item) => void
}) {
  const strip = useRef<HTMLUListElement>(null)
  if (!items.length) return null
  return (
    <section className="accessories" aria-label="Accessories">
      <h2>Accessories</h2>
      {why && <p className="hint">{why}</p>}
      <ul className="strip" ref={strip}>
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" className="tile" aria-label={describeItem(item)} aria-pressed={worn.includes(item.id)} disabled={isOff?.(item)} onClick={() => onToggle(item)}>
              <NearScreen className="look-tile" within={strip}><ItemPicture path={item.thumbPath} alt="" /></NearScreen>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
