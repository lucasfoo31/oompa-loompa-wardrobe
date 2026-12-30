import { useImage } from '../../data/hooks'
import { REASONS, capital, describeItem } from '../../domain/names'
import type { Item } from '../../domain/types'
import { NearScreen } from '../../ui/NearScreen'

export function ItemPicture({ path, alt }: { path: string | null; alt: string }) {
  const url = useImage(path)
  return url ? <img src={url} alt={alt} draggable={false} /> : <span className="loading" aria-hidden="true" />
}

export function ItemGrid({ items, onPick, label = describeItem, note, three = false }: {
  items: Item[]; onPick: (item: Item) => void; label?: (item: Item) => string
  /** A line under the name, instead of the brand. */
  note?: (item: Item) => string
  /** Three across, to see many at a glance. */
  three?: boolean
}) {
  return (
    <ul className={three ? 'grid three' : 'grid'}>
      {items.map((item) => (
        <li key={item.id}>
          <button className="product" data-testid="item" aria-label={label(item)} onClick={() => onPick(item)}>
            <span className="tile" data-type={item.type}><NearScreen className="look-tile"><ItemPicture path={item.thumbPath} alt="" /></NearScreen></span>
            <strong>{describeItem(item)}</strong>
            <small>{note ? note(item) : item.brand ?? (item.name && item.color ? capital(item.color) : '')}</small>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function CheckRow({ item, onPick }: { item: Item; onPick: () => void }) {
  return (
    <li>
      <button className="row" onClick={onPick}>
        <span className="tile small"><ItemPicture path={item.thumbPath} alt="" /></span>
        <span><strong>{describeItem(item)}</strong><small>{item.checkReason ? REASONS[item.checkReason] : ''}</small></span>
      </button>
    </li>
  )
}
