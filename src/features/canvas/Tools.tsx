import { useRef } from 'react'
import { describeItem } from '../../domain/names'
import type { Item, Layer } from '../../domain/types'
import { type Cloth, moveInPile, within } from './arrange'

const STEP = 25, TURN = 15, GROW = 1.1

/** A button for everything fingers can do to the chosen piece. */
export function Tools({ visible, items, layer, item, cloth, moving, onChange, onRemove, onDone }: {
  visible: Layer[]; items: Item[]; layer: Layer; item: Item; cloth: Cloth
  /** True during a drag or pinch, when working out what overlaps would be too slow. */
  moving: boolean; onChange: (changed: Layer[]) => void; onRemove: () => void; onDone: () => void
}) {
  const set = (patch: Partial<Layer>) => onChange([within({ ...layer, ...patch }, item)])
  const tool = (name: string, act: () => void, text = name) => <button type="button" aria-label={name} onClick={act}>{text}</button>
  const move = (way: 'forward' | 'back') => moveInPile(visible, items, item.id, way, cloth)
  const room = useRef<{ id: string; back: boolean; forward: boolean } | null>(null)
  if (!moving || room.current?.id !== item.id) room.current = { id: item.id, back: !!move('back'), forward: !!move('forward') }
  const { current: can } = room
  const pile = (name: string, way: 'forward' | 'back') => (
    <button type="button" className="wide" disabled={!can[way]} onClick={() => { const moved = move(way); if (moved) onChange(moved) }}>{name}</button>
  )
  return (
    <section className="tools" aria-label={`Change ${describeItem(item)}`}>
      <div className="split">
        <h2>{describeItem(item)}</h2>
        <div className="tool-ends">
          <button type="button" className="danger" onClick={onRemove}>Remove</button>
          <button type="button" onClick={onDone}>Done</button>
        </div>
      </div>
      <div className="tool-grid">
        {tool('Smaller', () => set({ width: layer.width / GROW }))}
        {tool('Bigger', () => set({ width: layer.width * GROW }))}
        {tool('Turn left', () => set({ rotation: layer.rotation - TURN }))}
        {tool('Turn right', () => set({ rotation: layer.rotation + TURN }))}
        {tool('Move left', () => set({ x: layer.x - STEP }), '←')}
        {tool('Move up', () => set({ y: layer.y - STEP }), '↑')}
        {tool('Move down', () => set({ y: layer.y + STEP }), '↓')}
        {tool('Move right', () => set({ x: layer.x + STEP }), '→')}
        {pile('Send behind', 'back')}
        {pile('Bring in front', 'forward')}
      </div>
    </section>
  )
}
