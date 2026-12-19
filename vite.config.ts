import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Her derlemenin kendi sürüm numarası olur; açık kalan sayfalar yeni sürümü görünce kendini yeniler
const SURUM = String(Date.now())
const surumDosyasi = (): Plugin => ({
  name: 'surum-dosyasi',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'surum.json', source: JSON.stringify({ surum: SURUM }) }) },
})

// Adres: https://kurkcu-ticaret.web.app
export default defineConfig({
  base: '/',
  define: { __SURUM__: JSON.stringify(SURUM) },
  plugins: [react(), surumDosyasi()],
})
