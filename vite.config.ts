import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

const base = '/oompa-loompa-wardrobe/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon-180.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,wasm}'],
        // What recognizes clothes is large, so a phone only gets it when there is something to recognize, and then keeps it.
        globIgnores: ['**/ort-wasm-*'],
        runtimeCaching: [{
          urlPattern: /\/(recognizer\/[^/]+|assets\/ort-wasm-[^/]+\.wasm)$/,
          handler: 'CacheFirst',
          options: { cacheName: 'recognizer', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 4 } },
        }],
      },
      manifest: {
        name: 'Oompa Loompa Wardrobe',
        short_name: 'Oompa Loompa',
        display: 'standalone',
        start_url: base,
        scope: base,
        background_color: '#FAF8F5',
        theme_color: '#FAF8F5',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
  optimizeDeps: { exclude: ['@jsquash/webp', 'onnxruntime-web'] },
  test: { environment: 'jsdom', testTimeout: 20_000, hookTimeout: 30_000, // GitHub's machines are slow, and a late test must not stop the site
     setupFiles: 'src/test/setup.ts', include: ['src/**/*.test.{ts,tsx}', 'supabase/functions/**/*.test.ts', 'backup/*.test.mjs', 'tools/*.test.mjs'] },
})
