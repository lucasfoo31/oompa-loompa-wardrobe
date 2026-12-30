import { useEffect, useRef } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { useCalendar, useItems, useOutfits } from '../../data/hooks'
import { Packing } from '../packing/Packing'
import type { ProfileId } from '../../domain/types'
import { useProfile } from '../profile/ProfileContext'
import { OwnerTabs } from '../profile/OwnerTabs'
import { Stats } from '../stats/Stats'
import { Month } from './Month'

const TABS = [{ name: 'Calendar', at: '' }, { name: 'Stats', at: 'stats' }, { name: 'Packing', at: 'packing' }]

export function CalendarPage() {
  const { active } = useProfile()
  const { tab = '' } = useParams()
  const { state } = useLocation()
  const [params, setParams] = useSearchParams()
  // In the address, so going back from an outfit finds the same person's day.
  const asked = params.get('owner'), owner: ProfileId = asked === 'oompa' || asked === 'loompa' ? asked : active
  const setOwner = (next: ProfileId) => setParams((now) => {
    now.delete('day')
    now.set('owner', next)
    return now
  }, { replace: true, state })
  const before = useRef(active)
  useEffect(() => {
    if (before.current === active) return
    before.current = active
    setOwner(active)
  })
  const calendar = useCalendar(), allOutfits = useOutfits(), allItems = useItems()
  const entries = calendar.data, outfits = allOutfits.data, items = allItems.data
  const failed = [calendar, allOutfits, allItems].some((list) => list.isError && !list.data)
  return (
    <>
      <div className="filters">
        <OwnerTabs label="Whose" value={owner} onChange={setOwner} />
        <nav className="chips scroll" aria-label="Calendar pages">
          {TABS.map(({ name, at }) => <Link key={at} className="chip" replace to={`/calendar/${at}${asked ? `?owner=${owner}` : ''}`} aria-current={at === tab ? 'page' : undefined}>{name}</Link>)}
        </nav>
      </div>
      {!entries || !outfits || !items ? (
        failed ? <p className="empty" role="alert">Couldn't load the calendar. Check your connection and try again.</p> : <p className="empty">Opening the calendar…</p>
      ) : tab === 'stats' ? <Stats key={owner} owner={owner} entries={entries} items={items} />
        : tab === 'packing' ? <Packing key={owner} owner={owner} outfits={outfits} items={items} />
          : <Month owner={owner} entries={entries} outfits={outfits} items={items} />}
    </>
  )
}
