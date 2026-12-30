import { type ReactNode, createContext, useContext, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useChange, useItems, useOnline, useOutfits } from '../../data/hooks'
import type { Item, Outfit } from '../../domain/types'
import { type OutfitFilter, filterOutfits, outfitName, pieceCount, seasonNames } from '../../domain/outfitFilters'
import { Heart } from '../../ui/Heart'
import { NearScreen } from '../../ui/NearScreen'
import { useProfile } from '../profile/ProfileContext'
import { AccessoryEdits } from './AccessoryEdits'
import { OutfitFilterBar } from './OutfitFilterBar'
import { OutfitPreview } from './OutfitPreview'
import { OutfitSheet } from './OutfitSheet'

const Filters = createContext<[OutfitFilter, (filter: OutfitFilter) => void] | null>(null)

/** Holds the gallery's filters while other pages are open, so they are still set after editing an outfit, and changes that are being saved. */
export function GalleryFilters({ children }: { children: ReactNode }) {
  const { active } = useProfile()
  const [filter, setFilter] = useState<OutfitFilter>({ owner: active, season: 'all', favoritesOnly: false })
  useEffect(() => setFilter((f) => ({ ...f, owner: active })), [active])
  return <Filters.Provider value={[filter, setFilter]}><AccessoryEdits>{children}</AccessoryEdits></Filters.Provider>
}

function TileHeart({ outfit }: { outfit: Outfit }) {
  const online = useOnline()
  const heart = useChange<boolean>((backend, favorite) => backend.updateOutfit(outfit.id, { favorite }))
  return (
    <>
      <button className="tile-heart" aria-label={`Favorite ${outfitName(outfit)}`} aria-pressed={outfit.favorite} disabled={!online || heart.isPending} onClick={() => heart.mutate(!outfit.favorite)}>
        <Heart full={outfit.favorite} />
      </button>
      {heart.isError && <p className="toast" role="alert">That didn't save. Try again.</p>}
    </>
  )
}

/** Shows an outfit on the model. `flat` is its usual picture, for when that cannot be done. Without this, only the flat picture is shown. */
export type BodyView = (outfit: Outfit, items: Item[], flat: ReactNode) => ReactNode

export function Gallery({ bodyView }: { bodyView?: BodyView }) {
  const { data: outfits, isError, isFetching } = useOutfits()
  const items = useItems().data
  const [filter, setFilter] = useContext(Filters)!
  const { id } = useParams()
  const goTo = useNavigate()
  /** The outfits as they were filtered when a page opened, so taking off a heart does not lose the place. */
  const [walk, setWalk] = useState<{ from: string; ids: string[] } | null>(null)

  if (isError && !outfits) return <p className="empty" role="alert">Couldn't load your outfits. Check your connection and try again.</p>
  if (!outfits || !items) return <p className="empty">Opening your outfits…</p>
  const shown = filterOutfits(outfits, filter)
  const filtering = filter.season !== 'all' || filter.favoritesOnly
  const open = outfits.find((o) => o.id === id)
  if (id && !open) {
    if (isFetching) return <p className="empty">Opening your outfits…</p>
    return (
      <div className="empty">
        {isError ? <p role="alert">Couldn't open this outfit. Check your connection and try again.</p> : <p>This outfit is gone.</p>}
        <Link className="footnote" to="/outfits">See your outfits</Link>
      </div>
    )
  }
  if (open && !walk?.ids.includes(open.id) && walk?.from !== open.id) setWalk({ from: open.id, ids: shown.map((o) => o.id) })
  if (!open && walk) setWalk(null)
  const steps = (walk?.ids ?? []).filter((step) => outfits.some((o) => o.id === step && !o.deletedAt))

  return (
    <>
      <OutfitFilterBar value={filter} onChange={setFilter} />
      {shown.length > 0 ? (
        <>
          <p className="count">{shown.length} {shown.length === 1 ? 'outfit' : 'outfits'}</p>
          <ul className="grid outfit-grid">
            {shown.map((outfit) => (
              <li key={outfit.id}>
                <Link className="product" data-testid="outfit" aria-label={outfitName(outfit)} to={`/outfits/${encodeURIComponent(outfit.id)}`}>
                  <NearScreen className="tile outfit-tile"><OutfitPreview layers={outfit.layers} items={items} label="" small /></NearScreen>
                  <strong>{outfitName(outfit)}</strong>
                  <small>{outfit.name ? seasonNames(outfit) : pieceCount(outfit, items)}</small>
                </Link>
                <TileHeart outfit={outfit} />
              </li>
            ))}
          </ul>
        </>
      ) : filtering ? <p className="empty">Nothing matches these filters.</p> : (
        <div className="empty"><p>No outfits yet.</p><Link className="footnote" to="/create">Create an outfit</Link></div>
      )}
      <Link className="footnote" to="/trash">Recently deleted</Link>
      {open && (
        <OutfitSheet
          outfit={open} items={items} steps={steps} bodyView={bodyView} onClose={() => goTo('/outfits')}
          onStep={(to) => goTo(`/outfits/${encodeURIComponent(to)}`, { replace: true })}
        />
      )}
    </>
  )
}
