import * as ort from 'onnxruntime-web/wasm'
import runtime from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import type { Label } from '../domain/types'
import type { Pixels } from '../processing/alpha'
import { chooseLabel, lookAt, readWords } from './choose'
import { SIDE, toInput } from './input'

export type Answer = { id: number; label: Label } | { id: number; failed: string }

const from = `${import.meta.env.BASE_URL}recognizer/`
ort.env.wasm.numThreads = 1 // more would need a server that GitHub Pages is not
ort.env.wasm.wasmPaths = { wasm: runtime }

async function get(file: string): Promise<Response> {
  const answer = await fetch(from + file)
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`)
  return answer
}
async function start() {
  const [words, model] = await Promise.all([get('words-v1.json').then((r) => r.json()).then(readWords), get('vision-v1.onnx').then((r) => r.arrayBuffer())])
  return { words, session: await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'basic' /* the rest takes 20% more memory and is no faster */ }) }
}
let ready: ReturnType<typeof start> | null = null

addEventListener('message', async ({ data: { id, cloth } }: MessageEvent<{ id: number; cloth: Pixels }>) => {
  try {
    const { words, session } = await (ready ??= start())
    const { image_embeds } = await session.run({ pixel_values: new ort.Tensor('float32', toInput(cloth), [1, 3, SIDE, SIDE]) })
    postMessage({ id, label: chooseLabel(image_embeds.data as Float32Array, lookAt(cloth), words) } satisfies Answer)
  } catch (error) {
    ready = null
    postMessage({ id, failed: String(error) } satisfies Answer)
  }
})
