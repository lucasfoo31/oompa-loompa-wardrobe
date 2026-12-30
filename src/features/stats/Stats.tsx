import { useState } from 'react'
import { useToday } from '../../data/hooks'
import { filterItems } from '../../domain/filters'
import { capital } from '../../domain/names'
import { byColor } from '../../domain/sections'
import type { CalendarEntry, Item, ProfileId } from '../../domain/types'
import { colorWear, wearStats } from '../../domain/wear'
import { ItemGrid } from '../closet/ItemGrid'
import { ItemSheet } from '../closet/ItemSheet'
import { times } from './times'

const FIRST = 9

/** How often the clothes in someone's closet were worn, by either person. */
export function Stats({ owner, entries, items }: { owner: ProfileId; entries: CalendarEntry[]; items: Item[] }) {
  const today = useToday()
  const [all, setAll] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const closet = filterItems(items, { owner, type: 'all', color: 'all' })
  const stats = wearStats(closet, entries, today), colors = colorWear(closet, stats)
  const countOf = new Map(stats.map((s) => [s.itemId, s.count]))
  const worn = [...stats].filter((s) => s.count).sort((a, b) => b.count - a.count || b.lastWorn!.localeCompare(a.lastWorn!))
    .map((s) => closet.find((i) => i.id === s.itemId)!)
  const never = byColor(closet.filter((i) => !countOf.get(i.id)))
  const open = items.find((i) => i.id === openId)
  if (!closet.length) return <p className="empty">This closet is empty.</p>
  return (
    <>
      {worn.length ? (
        <section className="section" aria-label="Most worn">
          <h2>Most worn</h2>
          <ItemGrid items={all ? worn : worn.slice(0, FIRST)} note={(i) => `Worn ${times(countOf.get(i.id)!)}`} onPick={(i) => setOpenId(i.id)} three />
          {worn.length > FIRST && !all && <button className="quiet" onClick={() => setAll(true)}>Show all {worn.length}</button>}
        </section>
      ) : <p className="empty">Nothing worn yet. A day in the calendar counts once it has passed.</p>}
      {colors.length > 0 && (
        <section className="section" aria-label="Most-worn colors">
          <h2>Most-worn colors</h2>
          <ul className="color-bars">
            {colors.map(({ color, count }) => (
              <li key={color}>
                <span className="dot" data-color={color} /><span>{capital(color)}</span>
                <span className="bar-room"><span style={{ width: `${(count / colors[0].count) * 100}%` }} /></span>
                <span>{count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {never.length > 0 && (
        <section className="section" aria-label="Never worn">
          <h2>Never worn <span>{never.length}</span></h2>
          <ItemGrid items={never} onPick={(i) => setOpenId(i.id)} three />
        </section>
      )}
      {open && <ItemSheet key={open.id} item={open} onClose={() => setOpenId(null)} />}
    </>
  )
}
