import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useItems } from '../../data/hooks'
import { type ItemFilter, filterItems } from '../../domain/filters'
import { TYPE_NAMES } from '../../domain/names'
import { closetSections } from '../../domain/sections'
import type { Item } from '../../domain/types'
import { useProfile } from '../profile/ProfileContext'
import { AddSheet } from './AddSheet'
import { FilterBar } from './FilterBar'
import { CheckRow, ItemGrid } from './ItemGrid'
import { ItemSheet } from './ItemSheet'

/** `finishing` is true while the phone looks at new clothes itself, so nobody is asked about those yet. */
export function Closet({ onAdded, finishing = false }: { onAdded: () => void; finishing?: boolean }) {
  const { active } = useProfile()
  const { data: items, isError } = useItems()
  const [filter, setFilter] = useState<ItemFilter>({ owner: active, type: 'all', color: 'all' })
  const [openId, setOpenId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  useEffect(() => setFilter((f) => ({ ...f, owner: active })), [active])

  if (isError && !items) return <p className="empty" role="alert">Couldn't load the closet. If this keeps happening, the database may be asleep: open Supabase and press Restore.</p>
  if (!items) return <p className="empty">Opening the closet…</p>
  const shown = filterItems(items, filter)
  const isArriving = (i: Item) => i.status === 'incoming' || (finishing && i.checkReason === 'waiting_label')
  const checking = items.filter((i) => !i.deletedAt && i.status === 'check' && !isArriving(i))
  const arriving = items.filter((i) => !i.deletedAt && isArriving(i)).length
  const open = items.find((i) => i.id === openId)
  const filtering = filter.type !== 'all' || filter.color !== 'all'

  return (
    <>
      <FilterBar value={filter} onChange={setFilter} />
      {checking.length > 0 && (
        <Link className="banner" to="/check">Check these: {checking.length} {checking.length === 1 ? 'item' : 'items'}</Link>
      )}
      {arriving > 0 && <p className="notice">Finishing {arriving} new {arriving === 1 ? 'photo' : 'photos'}…</p>}
      {shown.length > 0 && <p className="count">{shown.length} {shown.length === 1 ? 'item' : 'items'}</p>}
      {filter.type === 'all' || filter.type === 'accessories' ? closetSections(shown).map(({ type, items: pieces }) => (
        <section key={type} className="section" aria-label={`${TYPE_NAMES[type].many} ${pieces.length}`}>
          <h2>{TYPE_NAMES[type].many} <span>{pieces.length}</span></h2>
          <ItemGrid items={pieces} onPick={(i) => setOpenId(i.id)} three />
        </section>
      )) : <ItemGrid items={shown} onPick={(i) => setOpenId(i.id)} />}
      {!shown.length && (
        <p className="empty">{filtering ? 'Nothing matches these filters.' : 'This closet is empty.'}</p>
      )}
      <Link className="footnote" to="/trash">Recently deleted</Link>
      <button className="add" aria-label="Add clothes" onClick={() => setAdding(true)}>+</button>
      {open && <ItemSheet key={open.id} item={open} onClose={() => setOpenId(null)} />}
      {adding && <AddSheet onClose={() => setAdding(false)} onAdded={onAdded} />}
    </>
  )
}

export function CheckTray({ onRetry }: { onRetry: () => void }) {
  const all = useItems().data ?? []
  const items = all.filter((i) => !i.deletedAt && i.status === 'check')
  const [openId, setOpenId] = useState<string | null>(null)
  const open = all.find((i) => i.id === openId) // stays open when a label arrives and the item leaves this list
  return (
    <>
      <Link className="back" to="/">Closet</Link>
      <h1>Check these</h1>
      {items.length ? (
        <ul className="rows">{items.map((i) => <CheckRow key={i.id} item={i} onPick={() => setOpenId(i.id)} />)}</ul>
      ) : <p className="empty">All done.</p>}
      {open && <ItemSheet key={open.id} item={open} onClose={() => setOpenId(null)} onRetry={onRetry} />}
    </>
  )
}
