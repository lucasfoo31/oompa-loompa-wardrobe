import type { Label } from '../domain/types'
import type { Pixels } from '../processing/alpha'
import type { Helper } from './recognizer'
import type { Answer } from './worker'

/** The real helper: a worker of its own, so the app stays quick. */
export function openHelper(): Helper {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), waiting = new Map<number, { done: (label: Label) => void; fail: (error: Error) => void }>()
  let last = 0
  const failAll = (why: string) => {
    for (const { fail } of waiting.values()) fail(new Error(why))
    waiting.clear()
  }
  worker.onmessage = ({ data }: MessageEvent<Answer>) => {
    const one = waiting.get(data.id)
    waiting.delete(data.id)
    if ('label' in data) one?.done(data.label)
    else one?.fail(new Error(data.failed))
  }
  worker.onerror = (e) => failAll(e.message || 'the helper stopped')
  return {
    ask: (cloth: Pixels) => new Promise((done, fail) => {
      waiting.set(++last, { done, fail })
      worker.postMessage({ id: last, cloth })
    }),
    close() {
      worker.terminate()
      failAll('closed')
    },
  }
}
