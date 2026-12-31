import type { Label } from '../domain/types'
import type { Pixels } from '../processing/alpha'

export type Recognize = (cloth: Pixels) => Promise<Label | 'unavailable'>
/** Does the looking, away from the screen. It needs a lot of memory, so it is closed when there is nothing to do. */
export type Helper = { ask(cloth: Pixels): Promise<Label>; close(): void }

const IDLE = 15_000
const PATIENCE = 5 * 60_000 // the first time, tens of megabytes have to come in
const CUT_OFF = 'recognizing-v1' // how often in a row the app was gone before there was an answer
const MOST = 2

const cutOffs = () => { try { return Number(localStorage.getItem(CUT_OFF)) || 0 } catch { return 0 } }
const remember = (n: number) => { try { n ? localStorage.setItem(CUT_OFF, String(n)) : localStorage.removeItem(CUT_OFF) } catch { /* Then a phone without enough memory keeps trying. */ } }

/** Says what kind of clothes a cut-out shows, and in which color. The picture never leaves the phone. */
export function createRecognizer(open: () => Helper, idle = IDLE): Recognize {
  let helper: Helper | null = null, rest: ReturnType<typeof setTimeout> | undefined
  const close = () => {
    clearTimeout(rest)
    helper?.close()
    helper = null
  }
  return async (cloth) => {
    const before = cutOffs()
    if (before >= MOST) return 'unavailable' // an iPhone ends an app that takes too much memory, and it must not do so at every start
    const left = () => { if (document.visibilityState === 'hidden') remember(before) }, gone = () => remember(before)
    remember(before + 1)
    addEventListener('pagehide', gone)
    document.addEventListener('visibilitychange', left)
    clearTimeout(rest)
    let late: ReturnType<typeof setTimeout> | undefined
    try {
      helper ??= open()
      const label = await Promise.race([helper.ask(cloth), new Promise<never>((_, no) => { late = setTimeout(() => no(new Error('took too long')), PATIENCE) })])
      rest = setTimeout(close, idle)
      return label
    } catch (error) {
      console.warn('Could not recognize the clothes', error)
      close()
      return 'unavailable'
    } finally {
      clearTimeout(late)
      remember(0)
      removeEventListener('pagehide', gone)
      document.removeEventListener('visibilitychange', left)
    }
  }
}
