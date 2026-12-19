import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Her derlemenin kendi sürüm numarası olur; açık kalan sayfalar yeni sürümü görünce kendini yeniler
const SURUM = String(Date.now())
const surumDosyasi = (): Plugin => ({
  name: 'surum-dosyasi',
  generateBundle() { this.emitFile({ type: 'asset', fileName: 'surum.json', source: JSON.stringify({ surum: SURUM }) }) },
})

// Firebase'de kök adreste, GitHub Pages'te /kurkcu-siparis/ altında durur (yayinla.yml SITE_YOLU verir)
const yol = (globalThis as unknown as { process?: { env: Record<string, string | undefined> } }).process?.env.SITE_YOLU || '/'
export default defineConfig({
  base: yol,
  define: { __SURUM__: JSON.stringify(SURUM) },
  plugins: [react(), surumDosyasi()],
})
