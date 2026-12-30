import { useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { buyuk, hataMetni, saat, tl } from '../lib/format'
import { ONAY_AD, onaylariYenile, useMasrafOnay, type MasrafOnay } from '../lib/masrafOnay'

const gunYaz = (g: string) => g.split('-').reverse().join('.')
const bugun = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10)

// "Masrafı onaylıyor musunuz?" Anasayfa'da herkesinki, Hesap Al penceresinde yalnız o kişininki görünür
export default function MasrafOnayKutusu({ plasiyer, degisti }: { plasiyer?: number; degisti?: (mesaj: string) => void }) {
  const hepsi = useMasrafOnay().filter((x) => plasiyer == null || x.plasiyer_id === plasiyer)
  const [mesgul, setMesgul] = useState<number | null>(null)
  const [mesaj, setMesaj] = useState<{ yazi: string; hata?: boolean } | null>(null)
  const bekleyen = hepsi.filter((x) => x.durum === 'bekliyor'), karar = plasiyer == null ? hepsi.filter((x) => x.durum !== 'bekliyor').reverse() : []
  const ad = (x: MasrafOnay) => `${buyuk(x.plasiyer?.ad)} · ${x.kalem?.ad ?? 'Masraf'} · ${tl(x.tutar)}`
  const yap = async (x: MasrafOnay, is: 'evet' | 'hayir' | 'iptal') => {
    if (is === 'iptal' && !confirm(`${ad(x)}\n\nOnay iptal edilsin mi? Masraf kasadan çıkar.`)) return
    setMesgul(x.id); setMesaj(null)
    const { data, error } = is === 'iptal' ? await sb.rpc('masraf_onay_iptal', { p_id: x.id }) : await sb.rpc('masraf_onay_karar', { p_id: x.id, p_onay: is === 'evet' })
    await onaylariYenile(); setMesgul(null)
    if (error) { hataKaydet(error); setMesaj({ yazi: hataMetni(error), hata: true }); return }
    const yazi = is === 'iptal' ? `İptal edildi, kasadan çıktı: ${ad(x)}` : is === 'hayir' ? `Reddedildi, kasaya girmedi: ${ad(x)}`
      : `Onaylandı: ${ad(x)}${data && data !== x.gun ? `. ${gunYaz(x.gun)} hesabı alınmış olduğu için ${gunYaz(String(data))} gününe yazıldı.` : ''}`
    setMesaj({ yazi }); degisti?.(yazi)
  }
  if (!bekleyen.length && !karar.length && !mesaj) return null
  return (
    <section className={`mo ${bekleyen.length ? 'var' : ''}`} aria-label="Masraf onayı">
      {bekleyen.length > 0 && <h2>Masrafı onaylıyor musunuz? <i>{bekleyen.length}</i></h2>}
      {bekleyen.map((x) => (
        <div key={x.id} className="mo-satir">
          <div className="mo-kim"><b>{buyuk(x.plasiyer?.ad)}</b><span>{x.kalem?.ad}{x.aciklama ? ` · ${x.aciklama}` : ''}</span><small>{x.gun === bugun() ? 'Bugün' : gunYaz(x.gun)} · {saat(x.zaman)}</small></div>
          <strong>{tl(x.tutar)}</strong>
          <div className="mo-dugme"><button className="evet" disabled={mesgul != null} onClick={() => void yap(x, 'evet')}>Evet</button><button className="hayir" disabled={mesgul != null} onClick={() => void yap(x, 'hayir')}>Hayır</button></div>
        </div>
      ))}
      {mesaj && <div className={`uyari ${mesaj.hata ? 'kirmizi' : 'yesil'}`} role="status">{mesaj.yazi}</div>}
      {karar.length > 0 && <details><summary>Bugün karar verilen masraflar ({karar.length})</summary>
        {karar.map((x) => (
          <div key={x.id} className="mo-satir kucuk">
            <div className="mo-kim"><b>{buyuk(x.plasiyer?.ad)}</b><span>{x.kalem?.ad}{x.aciklama ? ` · ${x.aciklama}` : ''}</span></div>
            <strong>{tl(x.tutar)}</strong><span className={`mo-durum ${x.durum}`}>{ONAY_AD[x.durum]} · {saat(x.karar_zaman)}</span>
            <div className="mo-dugme">{x.durum === 'onaylandi' ? <button disabled={mesgul != null} onClick={() => void yap(x, 'iptal')}>İptal Et</button> : <button disabled={mesgul != null} onClick={() => void yap(x, 'evet')}>Yine de Onayla</button>}</div>
          </div>
        ))}</details>}
    </section>
  )
}
