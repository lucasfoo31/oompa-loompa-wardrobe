import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { supabaseBackend } from './data/supabaseBackend'
import './styles.css'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_KEY: key, VITE_LABELS: labels } = import.meta.env
const demo = !url || !key || new URLSearchParams(location.search).has('demo')
const backend = demo ? await (await import('./demo/demo')).demoBackend() : supabaseBackend(url, key, { labels: labels === 'on' })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App backend={backend} demo={demo} />
  </StrictMode>,
)
