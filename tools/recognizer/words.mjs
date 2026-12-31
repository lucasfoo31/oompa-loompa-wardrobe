// Makes public/recognizer/words-v1.json: what the recognizer compares a picture with. Only needed when the words change.
// In an empty folder: npm i onnxruntime-web @huggingface/tokenizers, and get text_model_quantized.onnx, tokenizer.json and
// tokenizer_config.json from https://huggingface.co/Marqo/marqo-fashionSigLIP. Then, for part 0 to 4: node words.mjs <part> 5
// and at last: node words.mjs join 5
import { readFileSync, writeFileSync } from 'node:fs'
import * as ort from 'onnxruntime-web'
import { Tokenizer } from '@huggingface/tokenizers'

const KINDS = {
  top: ['shirt', 't-shirt', 'long sleeve t-shirt', 'button-up shirt', 'linen shirt', 'tank top', 'polo shirt', 'football jersey', 'blouse', 'crop top', 'camisole'],
  jumper: ['sweater', 'knitted jumper', 'hoodie', 'zip-up hoodie', 'sweatshirt', 'fleece jacket', 'half-zip pullover', 'cardigan'],
  bottom: ['pair of trousers', 'pair of jeans', 'pair of sweatpants', 'pair of shorts', 'skirt', 'pair of leggings', 'pair of cargo pants'],
  dress: ['dress', 'long evening dress', 'summer dress', 'jumpsuit'],
  jacket: ['jacket', 'leather jacket', 'puffer jacket', 'coat', 'denim jacket', 'blazer', 'raincoat', 'bomber jacket'],
  shoes: ['pair of shoes', 'pair of sneakers', 'pair of leather shoes', 'pair of boots', 'pair of sandals', 'pair of high heels'],
  bag: ['bag', 'handbag', 'backpack', 'tote bag', 'purse'],
  sunglasses: ['pair of sunglasses', 'pair of glasses'],
  hat: ['cap', 'baseball cap', 'beanie hat', 'bucket hat', 'straw hat'],
  jewellery: ['necklace', 'ring', 'bracelet', 'pair of earrings', 'pendant on a chain'],
  watch: ['watch', 'wrist watch'], belt: ['belt', 'leather belt'], scarf: ['scarf'],
}
const GENERAL = new Set(['shirt', 'jacket', 'pair of shoes', 'bag', 'cap', 'watch', 'belt']) // too wide a word to tell kinds apart, only used with a color
const COLORS = {
  black: ['black'], white: ['white'], grey: ['grey', 'dark grey', 'silver'], beige: ['beige', 'cream'], brown: ['brown'], red: ['red'], orange: ['orange'],
  yellow: ['yellow'], green: ['green'], blue: ['blue', 'navy blue', 'light blue'], purple: ['purple'], pink: ['pink'], multicolor: ['multicolor striped', 'camouflage', 'multicolor patterned'],
}
const wanted = Object.entries(KINDS).flatMap(([type, names]) => [
  ...names.filter((n) => !GENERAL.has(n)).map((n) => ({ type, say: [`a photo of a ${n}`, n] })),
  ...Object.entries(COLORS).flatMap(([color, list]) => list.map((c) => ({ type, color, say: [`a photo of a ${c} ${names[0]}`] }))),
])
const [part, parts] = process.argv.slice(2)
if (part === 'join') {
  const all = Array.from({ length: +parts }, (_, p) => JSON.parse(readFileSync(`words-${p}.json`, 'utf8'))).flat().sort((a, b) => a.at - b.at)
  if (all.length !== wanted.length) throw new Error('a part is missing')
  writeFileSync('words-v1.json', JSON.stringify(all.map(({ at, ...word }) => word)))
  console.log(all.length, 'words')
} else {
  ort.env.wasm.numThreads = 1
  const tokens = new Tokenizer(JSON.parse(readFileSync('tokenizer.json')), JSON.parse(readFileSync('tokenizer_config.json')))
  const session = await ort.InferenceSession.create(readFileSync('text_model_quantized.onnx'), { executionProviders: ['wasm'] }), out = []
  for (const [at, { type, color, say }] of wanted.entries()) {
    if (at % +parts !== +part) continue
    const sum = new Float64Array(768)
    for (const text of say) {
      const ids = tokens.encode(text).ids.slice(0, 64)
      while (ids.length < 64) ids.push(1)
      const { data } = (await session.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, 64]) })).text_embeds, length = Math.hypot(...data)
      data.forEach((x, i) => (sum[i] += x / length))
    }
    const most = Math.max(...sum.map(Math.abs))
    out.push({ at, type, color, v: Buffer.from(Int8Array.from(sum, (x) => Math.round((x / most) * 127)).buffer).toString('base64') })
  }
  writeFileSync(`words-${part}.json`, JSON.stringify(out))
}
