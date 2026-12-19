import { useCallback, useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih, tl } from '../lib/format'
import { bugunIst } from '../lib/depoKuyruk'
import { MERKEZ_DEPO } from '../lib/merkez'
import { kontrolSonucu, type Kontrol } from '../components/DepoKontrol'
import './klasik.css'
import './tupHesabi.css'

// Akşam yapılacakların hepsi sırayla tek ekranda; her satır ilgili sayfaya götürür.
type Durum = 'tamam' | 'fark' | 'bekliyor'
type Kalem = { ad: string; durum: Durum; yazi?: string }
type Adim = { ad: string; ne: string; kalemler: Kalem[]; bos: string; dugme: string; git: () => void }
type Depo = { id: number; ad: string; tur: string; ana_depo: boolean }
const ISARET: Record<Durum, string> = { tamam: '✓', fark: '!', bekliyor: '' }

export default function GunKapanisi({ ilkGun, depolara, kasaya, siparislere }: { ilkGun?: string; depolara: (gun: string) => void; kasaya: (gun: string) => void; siparislere: () => void }) {
  const [gun, setGun] = useState(/^\d{4}-\d\d-\d\d$/.test(ilkGun ?? '') ? ilkGun! : bugunIst())
  const [adimlar, setAdimlar] = useState<Adim[] | null>(null)
  const [hata, setHata] = useState('')
  const yukle = useCallback(async () => {
    const bit = new Date(+new Date(`${gun}T00:00:00+03:00`) + 864e5).toISOString()
    const [sp, d, pl, g, k, hd, ht, gk, kh, kg] = await Promise.all([
      sb.from('siparis').select('id, fis_no, olusturuldu, ileri_tarih, musteri:musteri_id(ad, soyad), plasiyer:plasiyer_id(ad)').in('durum', ['yeni', 'yolda']).lt('olusturuldu', bit).or(`ileri_tarih.is.null,ileri_tarih.lt.${bit}`).order('olusturuldu').limit(200),
      sb.from('depo').select('id, ad, tur, ana_depo').eq('aktif', true).order('id'), sb.from('plasiyer').select('id, depo_id').eq('aktif', true),
      sb.from('depo_sayim_gonderim').select('depo_id, zaman').eq('gun', gun), sb.rpc('depo_kontrol', { p_gun: gun }),
      sb.rpc('plasiyer_hesap_durumu', { p_gun: gun }), sb.from('hesap_teslim').select('plasiyer_id, tutar, nakit_fark, zaman').eq('gun', gun).order('zaman'), sb.rpc('gunluk_kasa', { p_gun: gun }),
      sb.rpc('kasa_hesabi', { p_gun: gun }), sb.from('kasa_gunu').select('bankaya_yatan').eq('gun', gun).maybeSingle(),
    ])
    const e = [sp, d, pl, g, k, hd, ht, gk, kh, kg].find((x) => x.error)?.error
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    const depolar = d.data as Depo[], kullanilan = new Set((pl.data ?? []).map((x) => x.depo_id))
    const sayim = (x: Depo): Kalem => {
      const y = (g.data ?? []).find((z) => z.depo_id === x.id), s = y ? kontrolSonucu(((k.data ?? []) as Kontrol[]).filter((z) => z.depo_id === x.id)) : null
      const f = s ? [...s.dolu, ...s.toplam.map((z) => `toplam ${z}`)] : [], ad = x.tur === 'ana' ? `${x.ad} (araç dışı)` : x.ad
      return !y ? { ad, durum: 'bekliyor', yazi: 'sayılmadı' } : f.length ? { ad, durum: 'fark', yazi: f.join(' · ') } : { ad, durum: 'tamam', yazi: s ? undefined : 'ilk sayım' }
    }
    const hesaplar = ((hd.data ?? []) as { plasiyer_id: number; plasiyer: string; acik_gun: number; teslim_etmeli: number }[]).flatMap((x): Kalem[] => {
      const t = (ht.data ?? []).filter((y) => y.plasiyer_id === x.plasiyer_id).pop()
      if (t) return [Math.abs(Number(t.nakit_fark)) >= 0.01 ? { ad: x.plasiyer, durum: 'fark', yazi: `nakit farkı ${tl(t.nakit_fark)}` } : { ad: x.plasiyer, durum: 'tamam' }]
      const r = ((gk.data ?? []) as { plasiyer_id: number; pos: Record<string, number> | null }[]).find((y) => y.plasiyer_id === x.plasiyer_id), kart = Object.values(r?.pos ?? {}).reduce((a, b) => a + Number(b), 0)
      return x.acik_gun > 0 || kart > 0 ? [{ ad: x.plasiyer, durum: 'bekliyor', yazi: `${tl(x.teslim_etmeli)} nakit${kart ? `, ${tl(kart)} kart` : ''}` }] : []
    })
    const h = ((kh.data ?? []) as { olmasi_gereken: number; sayilan: number | null; kapandi: string | null }[])[0]
    const kalmali = Number(h?.olmasi_gereken ?? 0) - Number(kg.data?.bankaya_yatan ?? 0), kf = h?.kapandi ? Math.round((Number(h.sayilan ?? 0) - kalmali) * 100) / 100 : 0
    const bekleyen = (sp.data ?? []) as unknown as { fis_no: number; musteri: { ad: string | null; soyad: string | null } | null; plasiyer: { ad: string } | null }[]
    setHata('')
    setAdimlar([
      { ad: 'Siparişler', ne: 'Teslim edilmemiş sipariş kalmasın', bos: 'Açık sipariş yok', dugme: 'Siparişlere git', git: siparislere,
        kalemler: bekleyen.map((x) => ({ ad: [x.musteri?.ad, x.musteri?.soyad].filter(Boolean).join(' ') || `Fiş ${x.fis_no}`, durum: 'bekliyor', yazi: x.plasiyer?.ad ?? 'plasiyer seçilmemiş' })) },
      { ad: 'Plasiyer depoları', ne: 'Akşam sayımları gelsin', bos: 'Sayılacak depo yok', dugme: 'Depolara git', git: () => depolara(gun), kalemler: depolar.filter((x) => !x.ana_depo && x.id !== MERKEZ_DEPO && kullanilan.has(x.id)).map(sayim) },
      { ad: 'Ana depo', ne: 'Araçlar ve ana depo sayılsın', bos: 'Sayılacak depo yok', dugme: 'Ana depoya git', git: () => depolara(gun), kalemler: depolar.filter((x) => x.ana_depo).map(sayim) },
      { ad: 'Plasiyer hesapları', ne: 'Nakit ve kartlar alınsın', bos: 'Alınacak hesap yok', dugme: 'Hesap al', git: () => kasaya(gun), kalemler: hesaplar },
      { ad: 'Kasa', ne: 'Para sayılıp gün kapatılsın', bos: '', dugme: 'Kasayı say', git: () => kasaya(gun),
        kalemler: [!h?.kapandi ? { ad: 'Kasa', durum: 'bekliyor', yazi: 'henüz sayılmadı' } : Math.abs(kf) >= 0.01 ? { ad: 'Kasa', durum: 'fark', yazi: kf < 0 ? `${tl(-kf)} eksik` : `${tl(kf)} fazla` } : { ad: 'Kasa tutuyor', durum: 'tamam', yazi: `kapandı ${saat(h.kapandi)}` }] },
    ])
  }, [gun]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAdimlar(null); void yukle(); const t = setInterval(() => { if (!document.hidden) void yukle() }, 60000); return () => clearInterval(t) }, [yukle])
  const durum = (a: Adim): Durum => (a.kalemler.some((x) => x.durum === 'bekliyor') ? 'bekliyor' : a.kalemler.some((x) => x.durum === 'fark') ? 'fark' : 'tamam')
  const biten = (adimlar ?? []).filter((a) => durum(a) !== 'bekliyor').length, farkli = (adimlar ?? []).some((a) => a.kalemler.some((x) => x.durum === 'fark')), kapandi = !!adimlar && biten === adimlar.length
  const oynat = (n: number) => setGun(new Date(+new Date(gun) + n * 864e5).toISOString().slice(0, 10))
  return (
    <main className="klasik">
      <h1 className="k-baslik">GÜN KAPANIŞI</h1>
      <div className="th-arac">
        <button className="k-btn beyaz" onClick={() => oynat(-1)} aria-label="Önceki gün">‹</button>
        <input className="k-kutu" type="date" value={gun} max={bugunIst()} onChange={(e) => e.target.value && setGun(e.target.value)} aria-label="Tarih" />
        <button className="k-btn beyaz" disabled={gun >= bugunIst()} onClick={() => oynat(1)} aria-label="Sonraki gün">›</button>
        <button className="k-btn mavi" onClick={() => void yukle()}>Yenile</button>
      </div>
      <div className="gk">
        {hata ? <div className="k-mesaj hata">{hata}</div> : !adimlar ? <p>Yükleniyor…</p> : <>
          <div className={`gk-ozet ${kapandi ? (farkli ? 'fark' : 'tamam') : ''}`}>{kapandi ? (farkli ? `${tarih(gun)} kapandı, ama tutmayan yer var` : `✓ ${tarih(gun)} kapandı, her şey tutuyor`) : `${adimlar.length} adımdan ${biten} tanesi bitti${farkli ? ' · tutmayan yer var' : ''}`}</div>
          {adimlar.map((a, i) => {
            const s = durum(a), kalan = a.kalemler.filter((x) => x.durum === 'bekliyor').length, cok = a.kalemler.length > 1
            return (
              <section key={a.ad} className={`gk-adim ${s}`}>
                <i className="gk-no">{s === 'tamam' ? '✓' : s === 'fark' ? '!' : i + 1}</i>
                <div className="gk-ic">
                  <h2>{a.ad}{cok && kalan > 0 && a.ad !== 'Siparişler' && <small>{a.kalemler.length - kalan} / {a.kalemler.length}</small>}{a.ad === 'Siparişler' && kalan > 0 && <small>{kalan} açık</small>}</h2>
                  {!a.kalemler.length ? <p>{a.bos}</p> : s === 'bekliyor' && <p>{a.ne}</p>}
                  {a.kalemler.length > 0 && <div className="gk-kalemler">{a.kalemler.slice(0, 24).map((x, j) => <span key={j} className={x.durum}>{ISARET[x.durum] && <b>{ISARET[x.durum]}</b>} {x.ad}{x.yazi && <small>{x.yazi}</small>}</span>)}{a.kalemler.length > 24 && <span>ve {a.kalemler.length - 24} tane daha</span>}</div>}
                </div>
                <button className={`k-btn ${s === 'bekliyor' ? 'mavi' : 'beyaz'}`} onClick={a.git}>{s === 'bekliyor' ? a.dugme : 'Aç'}</button>
              </section>
            )
          })}
        </>}
      </div>
    </main>
  )
}
