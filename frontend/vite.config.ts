import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const backend = process.env.MATHTUTOR_BACKEND ?? 'http://localhost:5174';

export default defineConfig({
  // Relative, so the site works from any folder, including GitHub Pages.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), VitePWA({
    registerType: 'prompt',
    includeAssets: ['icon.svg', 'licenses.txt'],
    manifest: {
      name: 'MathTutor', short_name: 'MathTutor', description: 'A math whiteboard that reads your handwriting and checks every step.',
      display: 'standalone', start_url: './#/home', background_color: '#f7f9fc', theme_color: '#2447b8',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      globPatterns: ['**/*.{js,mjs,css,html,woff2,svg,png,txt,wasm}'],
      maximumFileSizeToCacheInBytes: 40_000_000,
      navigateFallbackDenylist: [/^\/api\//],
      // The math engine for the website edition; the version is part of the address, so it never changes.
      runtimeCaching: [{ urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/pyodide\//, handler: 'CacheFirst', options: { cacheName: 'math-engine', cacheableResponse: { statuses: [200] } } }],
    },
  })],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: { port: 5173, strictPort: true, fs: { allow: ['..'] }, proxy: { '/api': { target: backend, changeOrigin: true } } },
});
