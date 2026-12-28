import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  base: process.env.CAP_LOCAL_BUILD === '1' ? '/' : '/app/',
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __BUILD__: JSON.stringify(String(Date.now())) },
  server: {
    port: 5173,
    proxy: { '/v1': { target: process.env.API_PROXY ?? 'http://127.0.0.1:8010', changeOrigin: true } },
  },
  build: {
    target: 'es2020',
    sourcemap: false,
    rollupOptions: { output: { manualChunks: { firebase: ['firebase/app', 'firebase/auth'], three: ['three'], leaflet: ['leaflet'] } } },
  },
})
