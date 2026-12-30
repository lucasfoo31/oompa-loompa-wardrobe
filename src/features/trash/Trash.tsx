import { Link } from 'react-router-dom'
import { useChange, useItems, useOnline, useOutfits } from '../../data/hooks'
import { describeItem } from '../../domain/names'
import { outfitName } from '../../domain/outfitFilters'
import { daysLeft } from '../../domain/trash'
import { NearScreen } from '../../ui/NearScreen'
import { ItemPicture } from '../closet/ItemGrid'
import { OutfitPreview } from '../gallery/OutfitPreview'

export function Trash() {
  const online = useOnline()
  const items = useItems().data ?? []
  const outfits = useOutfits().data ?? []
  const restoreItem = useChange<string>((backend, id) => backend.updateItem(id, { deletedAt: null }))
  const restoreOutfit = useChange<string>((backend, id) => backend.updateOutfit(id, { deletedAt: null }))
  const pending = restoreItem.isPending || restoreOutfit.isPending
  const deleted = [
    ...items.map((item) => ({
      id: item.id, deletedAt: item.deletedAt, name: describeItem(item), kind: '', restore: () => restoreItem.mutate(item.id),
      picture: <ItemPicture path={item.thumbPath} alt="" />,
    })),
    ...outfits.map((outfit) => ({
      id: outfit.id, deletedAt: outfit.deletedAt, name: outfitName(outfit), kind: 'Outfit, ', restore: () => restoreOutfit.mutate(outfit.id),
      picture: <OutfitPreview layers={outfit.layers} items={items} label="" small />,
    })),
  ].filter((thing) => thing.deletedAt).sort((a, b) => b.deletedAt!.localeCompare(a.deletedAt!))
  return (
    <>
      <Link className="back" to="/">Closet</Link>
      <h1>Recently deleted</h1>
      {(restoreItem.isError || restoreOutfit.isError) && <p role="alert">That didn't restore. Try again.</p>}
      {deleted.length === 0 && <p className="empty">Nothing here.</p>}
      <ul className="rows">
        {deleted.map(({ id, deletedAt, name, kind, picture, restore }) => {
          const days = daysLeft(deletedAt!, new Date())
          return (
            <li key={id} className="row">
              <NearScreen className="tile small">{picture}</NearScreen>
              <span><strong>{name}</strong><small>{kind}{days} {days === 1 ? 'day' : 'days'} left</small></span>
              <button aria-label={`Restore ${name}`} disabled={!online || pending} onClick={restore}>Restore</button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
