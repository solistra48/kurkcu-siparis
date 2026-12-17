import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// GitHub Pages adresi: https://solistra48.github.io/kurkcu-siparis/
export default defineConfig({
  base: '/kurkcu-siparis/',
  plugins: [react()],
})
