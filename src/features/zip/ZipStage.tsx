import { type CSSProperties, type ReactNode, useState } from 'react'
import type { Item } from '../../domain/types'
import { frontOf } from '../../domain/zip'
import { ZipPull } from './ZipPull'
import { ZippedImage } from './ZippedImage'

/** One item with its zip `open` over a plain T-shirt. What is put inside is placed by parts of the photo. */
export function ZipStage({ item, open, alt = '', children }: { item: Item; open: number; alt?: string; children?: ReactNode }) {
  return (
    <div className="zip-stage" style={{ '--shape': (item.width || 1) / (item.height || 1) } as CSSProperties}>
      <ZippedImage item={item} open={open} part="back" shirt />
      <ZippedImage item={item} open={open} alt={alt} />
      {children}
    </div>
  )
}

const TRIED = 'triedZip'

/** The item page's photo, with a zip to play with. It starts closed and nothing is saved. */
export function ZipPhoto({ item, alt }: { item: Item; alt: string }) {
  const [open, setOpen] = useState(0)
  const [tried, setTried] = useState(() => !!localStorage.getItem(TRIED))
  function pull(next: number) {
    setOpen(next)
    if (tried) return
    localStorage.setItem(TRIED, 'yes')
    setTried(true)
  }
  return (
    <ZipStage item={item} open={open} alt={alt}>
      <ZipPull item={item} open={open} onChange={pull} />
      {!tried && <ZipHint item={item} />}
    </ZipStage>
  )
}

function ZipHint({ item }: { item: Item }) {
  const { x, y } = item.zip!.top
  return <span className="zip-hint" style={{ left: `${x * 100}%`, top: `${y * 100}%` }}>{frontOf(item) === 'zip' ? 'Drag the zip' : 'Drag the button'}</span>
}
