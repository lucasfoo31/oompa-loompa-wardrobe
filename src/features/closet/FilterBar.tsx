import type { ItemFilter } from '../../domain/filters'
import { PROFILE_NAMES, TYPE_NAMES, capital } from '../../domain/names'
import { COLORS, type Color, ITEM_TYPES, isAccessory } from '../../domain/types'

const clothes = ITEM_TYPES.filter((t) => !isAccessory(t))
const accessories = ITEM_TYPES.filter(isAccessory)

export function FilterBar({ value, onChange }: { value: ItemFilter; onChange: (f: ItemFilter) => void }) {
  const chip = <K extends keyof ItemFilter>(key: K, option: ItemFilter[K], text: string, on = value[key] === option, label?: string) => (
    <button key={String(option)} className="chip" aria-label={label} aria-pressed={on} onClick={() => onChange({ ...value, [key]: option })}>
      {text}
    </button>
  )
  const showAccessories = value.type === 'accessories' || (value.type !== 'all' && isAccessory(value.type))
  return (
    <div className="filters">
      <div className="split" role="group" aria-label="Closet">
        <div className="chips">
          {chip('owner', 'oompa', PROFILE_NAMES.oompa)}
          {chip('owner', 'loompa', PROFILE_NAMES.loompa)}
          {chip('owner', 'both', 'Both', undefined, 'Both closets')}
        </div>
        <label className="color">
          <span className="swatch" data-color={value.color} />
          <select aria-label="Color" value={value.color} onChange={(e) => onChange({ ...value, color: e.target.value as Color | 'all' })}>
            <option value="all">Any color</option>
            {COLORS.map((c) => <option key={c} value={c}>{capital(c)}</option>)}
          </select>
        </label>
      </div>
      <div className="chips scroll" role="group" aria-label="Type">
        {chip('type', 'all', 'All types')}
        {clothes.map((t) => chip('type', t, TYPE_NAMES[t].many))}
        {chip('type', 'accessories', 'Accessories', showAccessories)}
      </div>
      {showAccessories && (
        <div className="chips scroll" role="group" aria-label="Accessory type">
          {accessories.map((t) => chip('type', t, TYPE_NAMES[t].many))}
        </div>
      )}
    </div>
  )
}
