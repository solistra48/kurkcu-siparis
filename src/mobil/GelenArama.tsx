import { useCallback, useEffect, useState } from 'react'
import { CepArama, hattiBagla, type HatDurumu } from '../lib/cepHat'
import { hataMetni } from '../lib/format'
import { hataKaydet } from '../lib/supabase'

const SONUC: Record<string, string> = { tamam: 'programa gönderildi', tekrar: 'programa gönderildi', 'internet-yok': 'gönderilemedi, internet yoktu', taninmadi: 'gönderilemedi, kapatıp yeniden açın' }

// Bu telefona gelen arama bilgisayardaki programda müşteriyi açar
export default function GelenAramaPencere({ kapat }: { kapat: () => void }) {
  const [d, setD] = useState<HatDurumu | null>(null)
  const [bekle, setBekle] = useState(false)
  const [hata, setHata] = useState('')
  const yenile = useCallback(() => { CepArama.durum().then(setD).catch((e) => { hataKaydet(e); setHata(hataMetni(e)) }) }, [])
  useEffect(() => { // izin ya da pil penceresinden dönünce durum yenilenir
    yenile()
    const f = () => { if (document.visibilityState === 'visible') yenile() }
    document.addEventListener('visibilitychange', f); addEventListener('focus', f)
    return () => { document.removeEventListener('visibilitychange', f); removeEventListener('focus', f) }
  }, [yenile])
  const yap = async (is: () => Promise<HatDurumu | null>) => {
    setBekle(true); setHata('')
    try { const y = await is(); if (y) setD(y) } catch (e) { hataKaydet(e); setHata(hataMetni(e)) }
    setBekle(false)
  }
  const ac = () => yap(async () => {
    const i = await CepArama.izinIste()
    if (!i.izin || i.arar === false) { setHata('Telefon ve arama kaydı izni verilmedi. "Ayarları aç"a basın, İzinler bölümünden ikisine de izin verin.'); if (!i.izin) return i }
    const y = i.acik ? i : await hattiBagla(i.telefon)
    if (!y.pil) await CepArama.pilIste()
    return y
  })
  const wSonuc = d?.whatsappSon?.split('|')[1]
  const [zaman, sonuc] = d?.son ? d.son.split('|') : []
  return (
    <div className="m-perde" onClick={kapat}>
      <div className="m-kart-alt" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Telefon bağlantısı">
        <b style={{ fontSize: 18 }}>Telefon bağlantısı</b>
        <div>Bu telefon çalınca arayan müşteri bilgisayardaki programda açılır. Programdaki telefon işaretine basınca da bu telefon arar. Yalnız sipariş alınan telefonda açın: bu telefonu arayan <b>her numara</b> programa düşer.</div>
        {d?.acik && d.izin && <div className="m-uyari yesil">Açık{zaman ? ` · son arama ${new Date(Number(zaman)).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}, ${SONUC[sonuc] ?? `gönderilemedi (${sonuc})`}` : ' · henüz arama gelmedi'}</div>}
        {d?.acik && !d.izin && <div className="m-uyari kirmizi">Telefon izni kapatılmış, aramalar programa gitmiyor.</div>}
        {d?.acik && d.arar === false && <div className="m-uyari kirmizi">Arama yapma izni yok, bilgisayardan aranamaz.</div>}
        {d?.acik && !d.pil && <div className="m-uyari kirmizi">Pil tasarrufu uygulamayı uyutabilir, aramalar gelmeyebilir.</div>}
        {d?.acik && d.whatsapp != null && <>
          <b style={{ marginTop: 6 }}>WhatsApp listesi</b>
          {d.whatsapp && d.rehber
            ? <div className="m-uyari yesil">Açık. Yazanlar bilgisayarda üst menüdeki WhatsApp listesine düşer{wSonuc && !['tamam', 'tekrar', 'gizli'].includes(wSonuc) ? `. Son kişi gönderilemedi (${SONUC[wSonuc] ?? wSonuc})` : ''}.</div>
            : <div>WhatsApp'tan yazanın adı, numarası ve mesajı programdaki listeye düşer. Listede "Gösterme" dediğiniz kişinin mesajları saklanmaz.</div>}
          {!d.rehber && <button className="m-dugme-buyuk" disabled={bekle} onClick={() => yap(() => CepArama.rehberIste())}>1. Rehber izni ver</button>}
          {d.rehber && !d.whatsapp && <>
            <button className="m-dugme-buyuk" disabled={bekle} onClick={() => void CepArama.bildirimIzniAc()}>2. Bildirim izni ver</button>
            <div className="soluk">Açılan listede <b>Kürkçü Ticaret</b>'i açın. "Kısıtlanmış ayar" derse: aşağıdaki Ayarları aç → sağ üstte ⋮ → Kısıtlanmış ayarlara izin ver, sonra buraya yeniden basın.</div>
            <button className="m-dugme-ince" onClick={() => void CepArama.ayarlariAc()}>Ayarları aç</button>
          </>}
        </>}
        {hata && <div className="m-uyari kirmizi">{hata}</div>}
        {d && (!d.acik || !d.izin || d.arar === false) && <button className="m-dugme-buyuk" disabled={bekle} onClick={ac}>{bekle ? 'Bekleyin…' : d.acik ? 'İzin ver' : 'Bu telefonda aç'}</button>}
        {d?.acik && !d.pil && <button className="m-dugme-buyuk" disabled={bekle} onClick={() => yap(() => CepArama.pilIste())}>Pil tasarrufundan çıkar</button>}
        {d && (!d.izin || d.arar === false) && hata && <button className="m-dugme-ince" onClick={() => void CepArama.ayarlariAc()}>Ayarları aç</button>}
        {d?.acik && <button className="m-dugme-ince" disabled={bekle} onClick={() => yap(() => CepArama.kapat())}>Bu telefonda kapat</button>}
        <button className="m-dugme-ince" onClick={kapat}>Geri</button>
      </div>
    </div>
  )
}
