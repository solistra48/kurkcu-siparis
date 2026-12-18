import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { guncellemeyiIzle } from './lib/guncelleme'
import { aramayiDevret } from './lib/arama'

const kok = document.getElementById('root')!

aramayiDevret().catch(() => false).then((devredildi) => {
  if (devredildi) {
    window.close()
    // Tarayıcı sekmeyi kapattırmazsa
    setTimeout(() => { kok.textContent = 'Arama açık olan Sipariş Al sayfasına gönderildi. Bu sekmeyi kapatabilirsiniz.'; kok.style.padding = '24px' }, 500)
    return
  }
  guncellemeyiIzle()
  createRoot(kok).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
