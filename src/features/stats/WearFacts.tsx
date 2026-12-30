import { useCalendar, useToday } from '../../data/hooks'
import { shortDay } from '../../domain/calendarDays'
import type { Item } from '../../domain/types'
import { wearStats } from '../../domain/wear'
import { times } from './times'

/** Lines for an item's list of facts. */
export function WearFacts({ item }: { item: Item }) {
  const today = useToday()
  const { data: entries } = useCalendar()
  if (!entries) return null
  const [{ count, lastWorn }] = wearStats([item], entries, today)
  return (
    <>
      <div><dt>Worn</dt><dd>{count ? capitalTimes(count) : 'Not yet'}</dd></div>
      {lastWorn && <div><dt>Last worn</dt><dd>{shortDay(lastWorn, today)}</dd></div>}
    </>
  )
}
const capitalTimes = (count: number) => times(count).replace(/^[a-z]/, (letter) => letter.toUpperCase())
