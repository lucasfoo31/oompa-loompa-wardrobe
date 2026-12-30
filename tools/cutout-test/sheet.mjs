// Builds out/sheet.html: every photo's cut-outs side by side on the app's three backgrounds.
import { existsSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const out = join(dirname(fileURLToPath(import.meta.url)), 'out')
const backgrounds = [['off-white', '#FAF8F5'], ['pink', '#F7C6D4'], ['blue', '#1F3A8A']]
const engines = [['apple', 'Apple'], ['browser', 'In-browser model']]
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const src = (f) => encodeURIComponent(f)

const names = readdirSync(out).filter((f) => f.endsWith('-original.jpg')).map((f) => f.slice(0, -13)).sort()
const available = engines.filter(([id]) => names.some((n) => existsSync(join(out, `${n}-${id}.png`))))

const rows = names.map((name) => {
  const cells = available.map(([id, label]) => {
    const file = `${name}-${id}.png`
    const tiles = existsSync(join(out, file))
      ? backgrounds.map(([bg, color]) =>
          `<a href="${src(file)}" class="tile" style="background:${color}"><img loading="lazy" src="${src(file)}" alt="${label} cut-out on ${bg}"></a>`).join('')
      : '<p>No item found in this photo.</p>'
    return `<h3>${label}</h3><div class="tiles">${tiles}</div>`
  }).join('')
  return `<section><h2>${esc(name)}</h2><div class="row"><div class="tile"><img src="${src(`${name}-original.jpg`)}" alt="Original photo"></div><div>${cells}</div></div></section>`
}).join('')

writeFileSync(join(out, 'sheet.html'), `<!doctype html><meta charset="utf-8"><title>Cut-out test</title><style>
body{font:16px -apple-system,sans-serif;background:#fff;color:#1C1B1A;margin:32px}
section{border-top:1px solid #ddd;padding:24px 0}.row{display:grid;grid-template-columns:300px 1fr;gap:24px}
.tiles{display:flex;gap:12px}.tile{display:block;flex:1;overflow:hidden;border-radius:12px}
img{width:100%;height:380px;object-fit:contain;display:block;transition:transform .15s}
.tiles .tile:hover img{transform:scale(3)}h3{margin:0 0 8px;font-size:14px}h3+div+h3{margin-top:20px}
</style><h1>Cut-out test</h1><p>Move the pointer over a cut-out to zoom, and move around to check its edges.</p>${rows}
<script>document.querySelectorAll('.tiles .tile').forEach(t=>t.addEventListener('pointermove',e=>{const r=t.getBoundingClientRect();
t.firstElementChild.style.transformOrigin=((e.clientX-r.left)/r.width*100)+'% '+((e.clientY-r.top)/r.height*100)+'%'}))</script>`)
console.log(`${names.length} photo(s) -> ${join(out, 'sheet.html')}`)
