import { PROFILE_NAMES } from '../../domain/names'
import type { ProfileId } from '../../domain/types'

export function OwnerTabs({ label, value, onChange }: { label: string; value: ProfileId; onChange: (owner: ProfileId) => void }) {
  return (
    <div className="split">
      <div className="chips" role="group" aria-label={label}>
        {(['oompa', 'loompa'] as const).map((owner) => (
          <button key={owner} className="chip" aria-pressed={owner === value} onClick={() => onChange(owner)}>{PROFILE_NAMES[owner]}</button>
        ))}
      </div>
    </div>
  )
}
