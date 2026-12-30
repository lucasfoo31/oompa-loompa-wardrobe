import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useImage } from '../../data/hooks'
import type { Fit, Item, Zip } from '../../domain/types'
import { ItemPicture } from '../closet/ItemGrid'
import { drawBack, drawFront, makeInside } from './drawZip'

type Props = { item: Item; open: number; part?: 'front' | 'back'; small?: boolean; alt?: string; shirt?: boolean }

/** An item's photo with its zip `open` from 0 to 1. The "back" part is the inside, for behind the clothes underneath.
 *  With `shirt`, that part also shows a plain T-shirt, for an item on its own.
 *  It fills the box it is put in. Without a marked zip, the front is the plain photo and there is no back. */
export function ZippedImage({ item, open, part = 'front', small = false, alt = '', shirt = false }: Props) {
  const path = small ? item.thumbPath : item.imagePath
  // A new photo starts afresh, so an old one is never shown with the new one's zip.
  if (item.zip) return <Zipped key={path} path={path} zip={item.zip} fit={item.fit} open={open} part={part} alt={alt} shirt={shirt} />
  return part === 'back' ? null : <ItemPicture path={path} alt={alt} />
}

/** iPhones run out of canvas memory unless canvases are emptied when they are no longer used. */
const empty = (canvas: HTMLCanvasElement) => void (canvas.width = canvas.height = 0)

type Shown = { zip: Zip; fit: Fit | null; open: number; part: 'front' | 'back'; alt: string; shirt: boolean }

function Zipped({ path, zip, fit, open, part, alt, shirt }: Shown & { path: string | null }) {
  const url = useImage(path)
  const box = useRef<HTMLSpanElement>(null)
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null)
  const [room, setRoom] = useState(0)
  const [copy, setCopy] = useState<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (!url) return
    let current = true
    const image = new Image()
    image.onload = () => current && setPhoto(image)
    image.src = url
    return () => void (current = false)
  }, [url])

  // Rounded up, so pinching an item larger does not redo the copy on every frame.
  useLayoutEffect(() => {
    const measure = () => setRoom(Math.ceil((box.current!.clientWidth * devicePixelRatio) / 200) * 200)
    measure()
    if (!('ResizeObserver' in globalThis)) return
    const watch = new ResizeObserver(measure)
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  // Everything is drawn from one copy that is no larger than the screen needs, never from the full photo.
  useLayoutEffect(() => {
    if (!photo || !room) return
    const scale = Math.min(1, room / photo.naturalWidth)
    const small = document.createElement('canvas')
    small.width = Math.round(photo.naturalWidth * scale)
    small.height = Math.round(photo.naturalHeight * scale)
    const c = small.getContext('2d')
    if (!c) return
    c.imageSmoothingQuality = 'high'
    c.drawImage(photo, 0, 0, small.width, small.height)
    setCopy(small)
    return () => empty(small)
  }, [photo, room])

  return (
    <span className="zipped" ref={box}>
      {copy ? <Drawing copy={copy} zip={zip} fit={fit} open={open} part={part} alt={alt} shirt={shirt} />
        : part === 'front' && <span className="loading" aria-hidden="true" />}
    </span>
  )
}

function Drawing({ copy, zip, fit, open, part, alt, shirt }: Shown & { copy: HTMLCanvasElement }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [inside] = useState(() => (part === 'back' ? document.createElement('canvas') : null))
  useLayoutEffect(() => {
    const shown = canvas.current!
    return () => {
      empty(shown)
      if (inside) empty(inside)
    }
  }, [inside])

  const { x: topX, y: topY } = zip.top, { x: bottomX, y: bottomY } = zip.bottom
  useLayoutEffect(() => {
    if (inside && copy.width) makeInside(copy, inside, { top: { x: topX, y: topY }, bottom: { x: bottomX, y: bottomY } }, fit)
  }, [copy, inside, fit, topX, topY, bottomX, bottomY])

  useLayoutEffect(() => {
    if (!copy.width) return
    const target = canvas.current!
    if (target.width !== copy.width || target.height !== copy.height) {
      target.width = copy.width
      target.height = copy.height
    }
    const c = target.getContext('2d')!
    if (inside) drawBack(c, inside, zip, open, shirt, fit)
    else drawFront(c, copy, zip, open, fit)
  }, [copy, inside, open, zip, fit, shirt])

  return <canvas ref={canvas} {...(alt ? { role: 'img', 'aria-label': alt } : { 'aria-hidden': true })} />
}
