import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, tl } from '../lib/format'
import { MERKEZ_DEPO } from '../lib/merkez'
import { kontrolSonucu, type Kontrol } from './DepoKontrol'
import './gunSeridi.css'

// Günlük Kasa'nın üstündeki tek satır: günün kapanması için kalanlar. Kutuya basınca ilgili yere gider.
type Durum = 'tamam' | 'fark' | 'bekliyor'
type Kalem = { ad: string; durum: Durum; yazi?: string }
type Adim = { ad: string; kalemler: Kalem[]; git: () => void }
type Depo = { id: number; ad: string; tur: string; ana_depo: boolean }

export default function GunSeridi({ gun, tetik, depolara, hesaplara, siparislere }: { gun: string; tetik: unknown; depolara: () => void; hesaplara: () => void; siparislere: () => void }) {
  const [adimlar, setAdimlar] = useState<Adim[] | null>(null)
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const bit = new Date(+new Date(`${gun}T00:00:00+03:00`) + 864e5).toISOString()
    const [sp, d, pl, g, k, hd, ht, gk] = await Promise.all([
      sb.from('siparis').select('id, fis_no, olusturuldu, ileri_tarih, musteri:musteri_id(ad, soyad), plasiyer:plasiyer_id(ad)').in('durum', ['yeni']).lt('olusturuldu', bit).or(`ileri_tarih.is.null,ileri_tarih.lt.${bit}`).order('olusturuldu').limit(200),
      sb.from('depo').select('id, ad, tur, ana_depo').eq('aktif', true).order('id'), sb.from('plasiyer').select('id, depo_id').eq('aktif', true),
      sb.from('depo_sayim_gonderim').select('depo_id, zaman').eq('gun', gun), sb.rpc('depo_kontrol', { p_gun: gun }),
      sb.rpc('plasiyer_hesap_durumu', { p_gun: gun }), sb.from('hesap_teslim').select('plasiyer_id, zaman').eq('gun', gun).order('zaman'), sb.rpc('gunluk_kasa', { p_gun: gun }),
    ])
    const e = [sp, d, pl, g, k, hd, ht, gk].find((x) => x.error)?.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const depolar = d.data as Depo[], kullanilan = new Set((pl.data ?? []).map((x) => x.depo_id))
    const sayim = (x: Depo): Kalem => {
      const y = (g.data ?? []).find((z) => z.depo_id === x.id), s = y ? kontrolSonucu(((k.data ?? []) as Kontrol[]).filter((z) => z.depo_id === x.id)) : null
      const f = s ? [...s.dolu, ...s.toplam.map((z) => `toplam ${z}`)] : [], ad = x.tur === 'ana' ? `${x.ad} (araç dışı)` : x.ad
      return !y ? { ad, durum: 'bekliyor', yazi: 'sayılmadı' } : f.length ? { ad, durum: 'fark', yazi: f.join(' · ') } : { ad, durum: 'tamam', yazi: s ? undefined : 'ilk sayım' }
    }
    const hesaplar = ((hd.data ?? []) as { plasiyer_id: number; plasiyer: string; acik_gun: number; teslim_etmeli: number }[]).flatMap((x): Kalem[] => {
      const t = (ht.data ?? []).filter((y) => y.plasiyer_id === x.plasiyer_id).pop()
      // Hesap alındıktan sonra satış girildiyse fark kendiliğinden görünür
      if (t) return [Math.abs(Number(x.teslim_etmeli)) >= 0.01 ? { ad: x.plasiyer, durum: 'fark', yazi: `nakit farkı ${tl(-x.teslim_etmeli)}` } : { ad: x.plasiyer, durum: 'tamam' }]
      const r = ((gk.data ?? []) as { plasiyer_id: number; pos: Record<string, number> | null }[]).find((y) => y.plasiyer_id === x.plasiyer_id), kart = Object.values(r?.pos ?? {}).reduce((a, b) => a + Number(b), 0)
      return Number(x.teslim_etmeli) || kart > 0 ? [{ ad: x.plasiyer, durum: 'bekliyor', yazi: `${tl(x.teslim_etmeli)} nakit${kart ? `, ${tl(kart)} kart` : ''}` }] : []
    })
    const bekleyen = (sp.data ?? []) as unknown as { fis_no: number; musteri: { ad: string | null; soyad: string | null } | null; plasiyer: { ad: string } | null }[]
    setHata('')
    setAdimlar([
      { ad: 'Siparişler', git: siparislere,
        kalemler: bekleyen.map((x) => ({ ad: [x.musteri?.ad, x.musteri?.soyad].filter(Boolean).join(' ') || `Fiş ${x.fis_no}`, durum: 'bekliyor', yazi: x.plasiyer?.ad ?? 'plasiyer seçilmemiş' })) },
      { ad: 'Plasiyer depoları', git: depolara, kalemler: depolar.filter((x) => !x.ana_depo && x.id !== MERKEZ_DEPO && kullanilan.has(x.id)).map(sayim) },
      { ad: 'Ana depo', git: depolara, kalemler: depolar.filter((x) => x.ana_depo).map((x) => { const y = sayim(x); return y.durum === 'bekliyor' ? { ad: y.ad, durum: 'tamam' } : y }) },
      { ad: 'Plasiyer hesapları', git: hesaplara, kalemler: hesaplar },
    ])
  }, [gun]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setAdimlar(null), [gun])
  useEffect(() => { void yukle(); const t = setInterval(() => { if (!document.hidden) void yukle() }, 120000); return () => clearInterval(t) }, [yukle, tetik])
  const durum = (a: Adim): Durum => (a.kalemler.some((x) => x.durum === 'bekliyor') ? 'bekliyor' : a.kalemler.some((x) => x.durum === 'fark') ? 'fark' : 'tamam')
  const ozet = (a: Adim) => {
    const kalan = a.kalemler.filter((x) => x.durum === 'bekliyor').length, fark = a.kalemler.filter((x) => x.durum === 'fark'), n = a.kalemler.length
    if (a.ad === 'Siparişler') return kalan ? `${kalan} açık` : 'hepsi teslim'
    return [!n ? 'yok' : kalan ? `${n - kalan} / ${n}` : fark.length ? '' : 'tamam', fark.length && `${fark.length} fark var`].filter(Boolean).join(' · ')
  }
  if (hata) return <div className="k-mesaj hata" style={{ margin: 0 }}>{hata}</div>
  return (
    <div className="gk" aria-label="Gün kapanışı">
      {(adimlar ?? []).map((a) => (
        <button key={a.ad} className={a.kalemler.some((x) => x.durum === 'fark') ? 'fark' : durum(a)} onClick={a.git} title={a.kalemler.filter((x) => x.durum !== 'tamam').map((x) => `${x.ad}: ${x.yazi ?? ''}`).join('\n') || undefined}>
          <b>{a.ad}</b><span>{durum(a) === 'tamam' && '✓ '}{ozet(a)}</span>
        </button>
      ))}
    </div>
  )
}
