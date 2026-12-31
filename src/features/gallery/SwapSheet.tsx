import { TYPE_NAMES, describeItem } from '../../domain/names'
import type { Item } from '../../domain/types'
import { Sheet } from '../../ui/Sheet'
import { ItemGrid } from '../closet/ItemGrid'

/** What else could be worn instead of one piece of an outfit. One tap puts it on. */
export function SwapSheet({ item, others, why, onSwap, onSee, onClose }: {
  item: Item; others: Item[]
  /** Why nothing can be swapped now. */
  why?: string
  onSwap: (other: Item) => void; onSee: () => void; onClose: () => void
}) {
  return (
    <Sheet title={`Swap ${describeItem(item)}`} onClose={onClose}>
      {why ? <p className="hint">{why}</p>
        : others.length ? <ItemGrid items={others} onPick={onSwap} />
        : <p className="hint">{item.type ? `You have no other ${TYPE_NAMES[item.type].many.toLowerCase()} yet.` : 'Choose what kind of clothes this is first.'}</p>}
      <button onClick={onSee}>See this piece</button>
    </Sheet>
  )
}
