import type { Order } from './order'
import type { Dressed } from './parts'
import type { Answer, Ask } from './worker'

const LIMIT = 30_000 // milliseconds for each person

/** Calls `done` after `ms` of the page being on screen. A phone hardly works for a hidden page, so that time does not count. Returns a way to stop. */
function whileSeen(ms: number, done: () => void): () => void {
  let left = ms, since = 0, timer: ReturnType<typeof setTimeout> | undefined
  const turn = () => {
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; left -= Date.now() - since }
    if (document.visibilityState !== 'hidden') { since = Date.now(); timer = setTimeout(done, Math.max(0, left)) }
  }
  document.addEventListener('visibilitychange', turn)
  turn()
  return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', turn) }
}

/** Sends orders to the worker. A new order replaces one that is still being worked on. */
export class Dresser {
  /** Every dresser with a worker, so logging out can stop them all. */
  static readonly all = new Set<Dresser>()
  private worker: Worker | null = null
  private open: ((e: Error) => void) | null = null
  private last = 0

  dress(orders: Order[], more: Pick<Ask, 'bareOnly'> = {}): Promise<Dressed[]> {
    if (this.open) this.stop()
    return new Promise((ok, no) => {
      const worker = (this.worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })), id = ++this.last
      const settle = whileSeen(LIMIT * Math.max(1, orders.length), () => this.stop('took too long'))
      Dresser.all.add(this)
      this.open = (e) => { settle(); no(e) }
      worker.onmessage = ({ data }: MessageEvent<Answer>) => {
        if (data.id !== id) return
        settle()
        this.open = null
        if ('failed' in data) no(new Error(data.failed)); else ok(data.figures)
      }
      worker.onerror = () => { this.stop('broke') }
      worker.postMessage({ id, orders, ...more } satisfies Ask)
    })
  }

  stop(why = 'stopped') {
    this.worker?.terminate()
    this.worker = null
    Dresser.all.delete(this)
    const { open } = this
    this.open = null
    open?.(new Error(why))
  }
}
