import type { KeyboardEvent } from 'react'
import { describeItem } from '../../domain/names'
import type { Item, Layer } from '../../domain/types'
import { layerStyle } from '../gallery/OutfitPreview'
import { ZipPull } from '../zip/ZipPull'

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }

/** What lies over a piece on the canvas: its frame when chosen, and its zip. Fingers go through the rest to the canvas. */
export function LayerView({ layer, item, selected, showZip, onSelect, onChange }: {
  layer: Layer; item: Item; selected: boolean; showZip: boolean
  onSelect: () => void; onChange: (patch: Partial<Layer>, step?: string) => void
}) {
  function key(e: KeyboardEvent) {
    const way = ARROWS[e.key]
    if (!way) return
    e.preventDefault()
    onChange({ x: layer.x + way[0], y: layer.y + way[1] })
  }
  return (
    <div className="piece" style={layerStyle(layer, item)}>
      <button type="button" className="piece-frame" data-piece={item.id} aria-label={describeItem(item)} aria-pressed={selected} onClick={onSelect} onKeyDown={key} />
      {showZip && <ZipPull item={item} open={layer.open} rotation={layer.rotation} onChange={(open) => onChange({ open }, `zip ${item.id}`)} />}
    </div>
  )
}
