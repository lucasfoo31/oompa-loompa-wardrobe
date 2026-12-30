import { PROFILE_NAMES, capital } from '../../domain/names'
import { type OutfitFilter, SEASONS } from '../../domain/outfitFilters'
import { Heart } from '../../ui/Heart'

export function OutfitFilterBar({ value: filter, onChange }: { value: OutfitFilter; onChange: (filter: OutfitFilter) => void }) {
  const chip = <K extends keyof OutfitFilter>(key: K, option: OutfitFilter[K], text: string, label?: string) => (
    <button key={String(option)} className="chip" aria-label={label} aria-pressed={filter[key] === option} onClick={() => onChange({ ...filter, [key]: option })}>{text}</button>
  )
  return (
    <div className="filters">
      <div className="split" role="group" aria-label="Whose outfits">
        <div className="chips">
          {chip('owner', 'oompa', PROFILE_NAMES.oompa)}
          {chip('owner', 'loompa', PROFILE_NAMES.loompa)}
          {chip('owner', 'both', 'Both', "Both people's outfits")}
        </div>
        <button className="quiet only-hearts" aria-label="Favorites" aria-pressed={filter.favoritesOnly} onClick={() => onChange({ ...filter, favoritesOnly: !filter.favoritesOnly })}>
          <Heart full={filter.favoritesOnly} />
        </button>
      </div>
      <div className="chips scroll" role="group" aria-label="Season">
        {chip('season', 'all', 'All')}
        {SEASONS.map((season) => chip('season', season, capital(season)))}
      </div>
    </div>
  )
}
