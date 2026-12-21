import { useState } from 'react'
import { sayiOku } from '../lib/format'
import { adetMetni, adetOku, adetTemizle, kusuratliMi } from '../lib/kusurat'

// Miktar: − ve + birer birer değiştirir, 1'den aşağı inince ürün sepetten çıkar. Yazarken boş kalması ürünü silmez. Hortumda küsurat yazılır (2,5).
export function AdetKutusu({ ad, adet, yaz }: { ad: string; adet: number; yaz: (n: number) => void }) {
  const [metin, setMetin] = useState<string | null>(null)
  return (
    <span className="adet-kutusu">
      <button type="button" aria-label={`${ad} azalt`} title={adet <= 1 ? 'Ürünü çıkar' : 'Azalt'} onClick={() => yaz(adet - 1)}>−</button>
      <input className="k-kutu" inputMode={kusuratliMi(ad) ? 'decimal' : 'numeric'} aria-label={`${ad} miktarı`} value={metin ?? adetMetni(adet)} onFocus={(e) => e.target.select()}
        onChange={(e) => { const v = adetTemizle(e.target.value); setMetin(v); if (adetOku(v, ad) > 0) yaz(adetOku(v, ad)) }}
        onBlur={() => { if (metin !== null && metin !== '' && adetOku(metin, ad) === 0) yaz(0); setMetin(null) }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey) e.currentTarget.blur() }} />
      <button type="button" aria-label={`${ad} artır`} onClick={() => yaz(adet + 1)}>+</button>
    </span>
  )
}

// Birim fiyat: yalnız bu sipariş için değişir; boş bırakılırsa liste fiyatına döner
export function FiyatKutusu({ ad, fiyat, listeFiyati, elle, yaz }: { ad: string; fiyat: number; listeFiyati: number; elle: boolean; yaz: (n: number | null) => void }) {
  const [metin, setMetin] = useState<string | null>(null)
  const bitir = () => {
    if (metin === null) return
    const ham = sayiOku(metin), n = ham !== null && listeFiyati < 0 ? -Math.abs(ham) : ham // iade ürününde eksi işareti yazılmasa da olur
    if (metin.trim() === '' || n === listeFiyati) yaz(null); else if (n !== null && (n >= 0 || listeFiyati < 0)) yaz(n)
    setMetin(null)
  }
  return (
    <span className="fiyat-kutusu">
      <input className={`k-kutu ${elle ? 'elle' : ''}`} inputMode="decimal" aria-label={`${ad} birim fiyatı`} title={elle ? `Liste fiyatı ${listeFiyati.toLocaleString('tr-TR')}` : 'Fiyatı değiştirmek için yazın'}
        value={metin ?? fiyat.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} onFocus={(e) => e.target.select()} onChange={(e) => setMetin(e.target.value)} onBlur={bitir}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.ctrlKey) e.currentTarget.blur() }} /> ₺
      {elle && <button type="button" onClick={() => yaz(null)} aria-label={`${ad} liste fiyatına dön`} title={`Liste fiyatına dön: ${listeFiyati.toLocaleString('tr-TR')}`}>↺</button>}
    </span>
  )
}
