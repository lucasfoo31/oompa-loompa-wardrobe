import { useDrag } from '@use-gesture/react'
import { useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useOnline, useToday } from '../../data/hooks'
import { WEEKDAYS, addMonths, dayName, monthName, monthOf, monthWeeks } from '../../domain/calendarDays'
import { outfitName } from '../../domain/outfitFilters'
import type { CalendarEntry, Item, Outfit, ProfileId } from '../../domain/types'
import { NearScreen } from '../../ui/NearScreen'
import { OutfitPreview } from '../gallery/OutfitPreview'
import { useDays } from './DayChanges'
import { DaySheet } from './DaySheet'
import { type EntryLook, entryLook } from './entryLook'

const FAR = 60 // pixels

/** A month of someone's outfits. The month and the open day are in the address, so going back finds them again. */
export function Month({ owner, entries, outfits, items }: { owner: ProfileId; entries: CalendarEntry[]; outfits: Outfit[]; items: Item[] }) {
  const today = useToday()
  const online = useOnline()
  const goTo = useNavigate()
  const { state } = useLocation()
  const [params, setParams] = useSearchParams()
  const [came, setCame] = useState<-1 | 0 | 1>(0)
  const [dx, setDx] = useState(0)
  const { add } = useDays()

  const asked = params.get('month') ?? ''
  const month = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(asked) ? asked : monthOf(today)
  const weeks = monthWeeks(month)
  const openDay = weeks.flat().find((day) => day && day === params.get('day'))
  /** An outfit that waits for a day, chosen on its own page. */
  const plan = outfits.find((o) => o.id === state?.plan && !o.deletedAt)
  const looks = new Map<string, EntryLook[]>()
  for (const entry of entries) if (entry.owner === owner && monthOf(entry.date) === month) looks.set(entry.date, [...(looks.get(entry.date) ?? []), entryLook(entry, outfits, items)])

  const address = (at: { month: string; day?: string }) => ({ owner, ...at })
  const show = (to: string, way: -1 | 1) => {
    setCame(way)
    setParams(address({ month: to }), { replace: true, state })
  }
  const step = (way: -1 | 1) => show(addMonths(month, way), way)
  const bind = useDrag(({ last, canceled, movement: [x], swipe: [flick] }) => {
    setDx(last ? 0 : x)
    if (last && !canceled && (Math.abs(x) > FAR || flick)) step(x > 0 ? -1 : 1)
  }, { axis: 'x', filterTaps: true })

  function tap(day: string) {
    if (!plan) return setParams(address({ month, day }))
    add(owner, day, plan)
    setParams(address({ month }), { replace: true })
  }
  return (
    <>
      {plan && (
        <div className="planning">
          <p role="status">Tap a day for <strong>{outfitName(plan)}</strong></p>
          <button className="quiet" onClick={() => goTo(-1)}>Cancel</button>
        </div>
      )}
      <div className="month-bar">
        <button className="quiet" aria-label="Previous month" onClick={() => step(-1)}>‹</button>
        <h1 aria-live="polite">{monthName(month)}</h1>
        <button className="quiet" aria-label="Next month" onClick={() => step(1)}>›</button>
      </div>
      <div className="month" {...bind()}>
        <div className="week names" aria-hidden="true">{WEEKDAYS.map((name) => <span key={name}>{name}</span>)}</div>
        <div key={month} className="days" data-came={came} style={{ transform: dx ? `translateX(${dx}px)` : undefined }}>
          {weeks.map((week, i) => (
            <div key={i} className="week">
              {week.map((day, j) => (day
                ? <Day key={day} day={day} today={today} looks={looks.get(day) ?? []} items={items} onTap={() => tap(day)}
                    off={plan ? !online || !!looks.get(day)?.some((l) => l.outfit?.id === plan.id) : !online && !looks.has(day)} />
                : <span key={j} />))}
            </div>
          ))}
        </div>
      </div>
      {month !== monthOf(today) && <button className="quiet back-today" onClick={() => show(monthOf(today), month > today ? -1 : 1)}>Back to today</button>}
      {openDay && !plan && (
        <DaySheet key={openDay} day={openDay} owner={owner} looks={looks.get(openDay) ?? []} outfits={outfits} items={items} onClose={() => setParams(address({ month }), { replace: true })} />
      )}
    </>
  )
}

function Day({ day, today, looks, items, off, onTap }: { day: string; today: string; looks: EntryLook[]; items: Item[]; off: boolean; onTap: () => void }) {
  const [first] = looks
  return (
    <button
      className="day" aria-current={day === today ? 'date' : undefined} data-past={day < today} disabled={off} onClick={onTap}
      aria-label={`${dayName(day)}: ${looks.map((l) => l.name).join(', ') || 'nothing yet'}`}
    >
      {first && <NearScreen className="day-look"><OutfitPreview layers={first.layers} items={items} label="" small /></NearScreen>}
      <span className="day-number">{Number(day.slice(8))}</span>
      {looks.length > 1 && <span className="day-more">+{looks.length - 1}</span>}
    </button>
  )
}
