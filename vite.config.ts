import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import karanlik from './araclar/karanlik.ts'

// Her derlemenin kendi sürüm numarası olur; telefon uygulaması uzun aradan sonra öne gelince buna bakar (src/lib/guncelleme.ts)
const SURUM = String(Date.now())
const surumDosyasi = (): Plugin => ({
  name: 'surum-dosyasi',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'surum.json', source: JSON.stringify({ surum: SURUM }) }) },
})

// Adres: https://kurkcu-ticaret.web.app
export default defineConfig({
  base: '/',
  define: { __SURUM__: JSON.stringify(SURUM) },
  css: { postcss: { plugins: [karanlik()] } },
  plugins: [react(), surumDosyasi()],
})
