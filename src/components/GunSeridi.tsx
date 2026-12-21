import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni } from '../lib/format'
import { MERKEZ_DEPO } from '../lib/merkez'
import { kontrolSonucu, type Kontrol } from './DepoKontrol'
import type { DepoBolum } from '../pages/Depolar'
import './gunSeridi.css'

// Günlük Kasa'nın üstündeki tek satır: günün kapanması için kalanlar. Depo ve kasa kutuları altında açılır, sipariş kutusu sipariş yönetimine gider.
type Durum = 'tamam' | 'fark' | 'bekliyor'
type Kalem = { ad: string; durum: Durum; yazi?: string }
type Adim = { ad: string; kalemler: Kalem[]; git?: () => void; bolum?: DepoBolum }
type Depo = { id: number; ad: string; tur: string; ana_depo: boolean }

// Kasa hesabının özetini Günlük Kasa verir, kutuya basınca altında açılır
export type KasaOzet = { renk: string; yazi: string }
export default function GunSeridi({ gun, tetik, depoAcik, depoAc, kasa, kasaAcik, kasaAc, siparislere }: { gun: string; tetik: unknown; depoAcik: DepoBolum | null; depoAc: (b: DepoBolum) => void; kasa: KasaOzet | null; kasaAcik: boolean; kasaAc: () => void; siparislere: () => void }) {
  const [adimlar, setAdimlar] = useState<Adim[] | null>(null)
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const bit = new Date(+new Date(`${gun}T00:00:00+03:00`) + 864e5).toISOString()
    const [sp, d, pl, g, k] = await Promise.all([
      sb.from('siparis').select('id, fis_no, olusturuldu, ileri_tarih, musteri:musteri_id(ad, soyad), plasiyer:plasiyer_id(ad)').in('durum', ['yeni']).lt('olusturuldu', bit).or(`ileri_tarih.is.null,ileri_tarih.lt.${bit}`).order('olusturuldu').limit(200),
      sb.from('depo').select('id, ad, tur, ana_depo').eq('aktif', true).order('id'), sb.from('plasiyer').select('id, depo_id').eq('aktif', true),
      sb.from('depo_sayim_gonderim').select('depo_id, zaman').eq('gun', gun), sb.rpc('depo_kontrol', { p_gun: gun }),
    ])
    const e = [sp, d, pl, g, k].find((x) => x.error)?.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const depolar = d.data as Depo[], kullanilan = new Set((pl.data ?? []).map((x) => x.depo_id))
    const sayim = (x: Depo): Kalem => {
      const y = (g.data ?? []).find((z) => z.depo_id === x.id), s = y ? kontrolSonucu(((k.data ?? []) as Kontrol[]).filter((z) => z.depo_id === x.id)) : null
      const f = s ? [...s.dolu, ...s.toplam.map((z) => `toplam ${z}`)] : [], ad = x.tur === 'ana' ? `${x.ad} (araç dışı)` : x.ad
      return !y ? { ad, durum: 'bekliyor', yazi: 'sayılmadı' } : f.length ? { ad, durum: 'fark', yazi: f.join(' · ') } : { ad, durum: 'tamam', yazi: s ? undefined : 'ilk sayım' }
    }
    const bekleyen = (sp.data ?? []) as unknown as { fis_no: number; musteri: { ad: string | null; soyad: string | null } | null; plasiyer: { ad: string } | null }[]
    setHata('')
    setAdimlar([
      { ad: 'Siparişler', git: siparislere,
        kalemler: bekleyen.map((x) => ({ ad: [x.musteri?.ad, x.musteri?.soyad].filter(Boolean).join(' ') || `Fiş ${x.fis_no}`, durum: 'bekliyor', yazi: x.plasiyer?.ad ?? 'plasiyer seçilmemiş' })) },
      { ad: 'Plasiyer depoları', bolum: 'diger', kalemler: depolar.filter((x) => !x.ana_depo && x.id !== MERKEZ_DEPO && kullanilan.has(x.id)).map(sayim) },
      { ad: 'Ana depo', bolum: 'ana', kalemler: depolar.filter((x) => x.ana_depo).map((x) => { const y = sayim(x); return y.durum === 'bekliyor' ? { ad: y.ad, durum: 'tamam' } : y }) },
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
        <button key={a.ad} className={a.kalemler.some((x) => x.durum === 'fark') ? 'fark' : durum(a)} aria-expanded={a.bolum && depoAcik === a.bolum} onClick={() => (a.bolum ? depoAc(a.bolum) : a.git?.())} title={a.kalemler.filter((x) => x.durum !== 'tamam').map((x) => `${x.ad}: ${x.yazi ?? ''}`).join('\n') || undefined}>
          <b>{a.ad}{a.bolum && (depoAcik === a.bolum ? ' ▲' : ' ▼')}</b><span>{durum(a) === 'tamam' && '✓ '}{ozet(a)}</span>
        </button>
      ))}
      <button className={`kasa ${kasa?.renk === 'iyi' ? 'tamam' : kasa?.renk === 'acikvar' || kasa?.renk === 'fazla' ? 'fark' : 'bekliyor'}`} aria-expanded={kasaAcik} onClick={kasaAc}>
        <b>Kasa Hesabı {kasaAcik ? '▲' : '▼'}</b><span>{kasa?.yazi ?? '…'}</span>
      </button>
    </div>
  )
}
