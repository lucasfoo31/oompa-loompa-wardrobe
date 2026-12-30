import type { ProfileId } from '../../domain/types'

export function ProfileSetup({ onChoose }: { onChoose: (p: ProfileId) => void }) {
  return (
    <main className="welcome">
      <h1>Who uses this phone?</h1>
      <p>You can visit the other closet at any time.</p>
      <div className="choose">
        <button data-choice="oompa" onClick={() => onChoose('oompa')}>Oompa</button>
        <button data-choice="loompa" onClick={() => onChoose('loompa')}>Loompa</button>
      </div>
    </main>
  )
}
