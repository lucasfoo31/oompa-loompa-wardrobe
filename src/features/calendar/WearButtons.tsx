import { useNavigate } from 'react-router-dom'
import { useCalendar, useOnline, useToday } from '../../data/hooks'
import type { Outfit } from '../../domain/types'
import { useProfile } from '../profile/ProfileContext'
import { dayId } from '../../domain/dayId'
import { useDays } from './DayChanges'

/** Puts an outfit on today in one tap, or on another day. It goes to the calendar of whoever uses the app now, also when it is the other person's outfit. */
export function WearButtons({ outfit }: { outfit: Outfit }) {
  const { active } = useProfile()
  const today = useToday()
  const online = useOnline()
  const goTo = useNavigate()
  const { data: entries } = useCalendar()
  const { add, remove, saving } = useDays()
  const worn = entries?.find((e) => e.owner === active && e.date === today && e.outfitId === outfit.id)
  return (
    <div className="actions">
      <button className={worn ? 'wearing' : 'primary'} disabled={!online || !entries || saving.has(dayId(active, today, outfit.id))} onClick={() => (worn ? remove(worn) : add(active, today, outfit))}>
        {worn ? 'Wearing today' : 'Wear today'}
      </button>
      <button disabled={!online} onClick={() => goTo('/calendar', { state: { plan: outfit.id } })}>Plan for a day</button>
    </div>
  )
}
