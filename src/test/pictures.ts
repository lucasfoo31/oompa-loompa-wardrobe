import { vi } from 'vitest'
import type { Pixels } from '../processing/alpha'

/** jsdom cannot load or draw pictures. This stands in for both: every photo loads at once and looks like `photo`. */
export function standInPictures(photo: Pixels) {
  class Picture {
    naturalWidth = photo.width
    naturalHeight = photo.height
    onload = () => {}
    onerror = () => {}
    set src(_url: string) { queueMicrotask(() => this.onload()) }
  }
  vi.stubGlobal('Image', Picture)
  vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} })
  const context = new Proxy({}, { get: (_, name) => (name === 'getImageData' ? () => photo : () => ({ addColorStop() {} })), set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400)
}
