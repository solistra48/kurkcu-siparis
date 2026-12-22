import { useEffect, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni } from '../lib/format'
import { oku as sakliOku, sil as sakliSil, yaz as sakliYaz } from '../lib/depoKuyruk'
import { paraTopla } from '../lib/hesapla'
import { gunlereDagit, type AcikGun } from '../lib/topluHesap'
import { enterleIlerle } from '../lib/tus'

const sayi = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const gunYaz = (g: string) => new Date(g).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', weekday: 'short' })
const kartT = (g: AcikGun) => Object.values(g.kart).reduce((a, b) => a + Number(b), 0)
const Fark = ({ n }: { n: number | null }) => <b style={{ color: n == null ? '#94A3B8' : Math.abs(n) < 0.01 ? 'var(--yesil-yazi)' : n < 0 ? 'var(--kirmizi)' : 'var(--turuncu)' }}>{n == null || Number.isNaN(n) ? '—' : Math.abs(n) < 0.01 ? 'Tam' : `${sayi(Math.abs(n))} ${n < 0 ? 'eksik' : 'fazla'}`}</b>

// Birkaç gün hesap vermeyen plasiyer: açık günler alt alta, para bir kez yazılır, her gün kendi tarihine kaydedilir
export default function TopluHesap({ plasiyer, gun, gunAlindi, kapat, bitti, kontrol }: { plasiyer: number; gun: string; gunAlindi: boolean; kapat: () => void; bitti: () => void; kontrol?: () => Promise<boolean> }) {
  const ad = `ofisTaslak:topluHesap:${plasiyer}:${gun}`
  const [taslak] = useState(() => sakliOku<{ tutar: string; aciklama: string; fis: Record<number, string>; haric: string[] }>(ad))
  const [gunler, setGunler] = useState<AcikGun[] | null>(null)
  const [poslar, setPoslar] = useState<{ id: number; ad: string; aktif: boolean }[]>([])
  const [f, setF] = useState(taslak ?? { tutar: '', aciklama: '', fis: {}, haric: [] })
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)
  useEffect(() => {
    let iptal = false
    void Promise.all([sb.rpc('plasiyer_acik_gunler', { p_plasiyer: plasiyer, p_bitis: gun }), sb.from('pos').select('id, ad, aktif').order('id')]).then(([a, p]) => {
      if (iptal) return
      const e = a.error ?? p.error
      if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
      const l = ((a.data ?? []) as AcikGun[]).map((x) => ({ gun: x.gun, nakit: Number(x.nakit), masraf: Number(x.masraf), kart: x.kart ?? {} }))
      if (!gunAlindi && !l.some((x) => x.gun === gun)) l.push({ gun, nakit: 0, masraf: 0, kart: {} }) // tahsilatı olmayan gün de kapatılabilsin
      setGunler(l); setPoslar((p.data ?? []).filter((x) => x.aktif || l.some((g) => g.kart[x.id])))
    })
    return () => { iptal = true }
  }, [plasiyer, gun, gunAlindi])
  const degis = (a: Partial<typeof f>) => { setHata(''); setF((x) => { const y = { ...x, ...a }; sakliYaz(ad, y); return y }) }

  const secili = (gunler ?? []).filter((g) => !f.haric.includes(g.gun)), t = (a: (g: AcikGun) => number) => secili.reduce((x, g) => x + a(g), 0)
  const nakit = paraTopla(f.tutar), yazili = poslar.flatMap((p) => { const v = paraTopla(f.fis[p.id] ?? ''); return v == null ? [] : [[String(p.id), v] as const] })
  const bozuk = Number.isNaN(nakit) || (nakit ?? 0) < 0 || yazili.some(([, v]) => !(v >= 0))
  const kart = yazili.length ? Object.fromEntries(yazili) : null
  const pay = bozuk || !secili.length ? [] : gunlereDagit(secili, nakit ?? 0, kart)
  const olmasi = pay.reduce((x, p) => x + p.olmasi, 0), kartFark = kart && !bozuk ? pay.reduce((x, p) => x + p.kart_fark, 0) : null
  const fark = nakit == null || bozuk ? null : Math.round((nakit - olmasi) * 100) / 100
  const kaydet = async () => {
    if (nakit == null) return setHata('Saydığınız nakdi yazın; nakit yoksa 0 yazın.')
    if (bozuk) return setHata('Yazdığınız tutarları kontrol edin.')
    setBekle(true); setHata('')
    if (kontrol && !(await kontrol())) { setBekle(false); setHata('Plasiyerde teslim edilmemiş sipariş var ya da rakamlar yenilendi; yukarıdaki uyarıya bakın.'); return }
    const g = pay.map((p) => p.gun)
    const v = await sb.from('hesap_teslim').select('gun').eq('plasiyer_id', plasiyer).in('gun', g)
    // Tek seferde yazılır: ya bütün günler kaydolur ya hiçbiri
    const e = v.error ?? (v.data?.length ? null : (await sb.from('hesap_teslim').insert(pay.map((p) => ({ plasiyer_id: plasiyer, gun: p.gun, kasa_gun: gun, tutar: p.tutar, nakit_fark: p.fark, kart: p.kart, kart_fark: p.kart_fark, aciklama: [f.aciklama.trim(), pay.length > 1 && `${pay.length} gün birlikte alındı, toplam ${sayi(nakit)} TL`].filter(Boolean).join(' · ') || null })))).error)
    setBekle(false)
    if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
    if (v.data?.length) return setHata('Bu günlerden birinin hesabı az önce alınmış. Pencereyi kapatıp yeniden açın.')
    sakliSil(ad); bitti()
  }
  const kutu = (v: string, yaz: (s: string) => void, etiket: string, odak = false) => { const n = paraTopla(v); return (
    <><input className="giris-kutu" inputMode="tel" autoFocus={odak} aria-label={etiket} value={v} onChange={(e) => yaz(e.target.value)} />
      {n != null && (Number.isNaN(n) || /\d\s*[+-]/.test(v)) && <div className="hk-toplam">{Number.isNaN(n) ? 'Kontrol edin' : `= ${sayi(n)}`}</div>}</>
  ) }
  if (!gunler) return hata ? <div className="uyari kirmizi">{hata}</div> : <p>Yükleniyor…</p>
  return (
    <>
      <h3>Hesabı alınmamış günler</h3>
      <div className="ho-kay"><table className="ho-odeme ho-gunler">
        <thead><tr><th>Gün</th><th>Nakit</th><th>Masraf</th><th>Kredi kartı</th><th>Teslim edeceği nakit</th><th>Kaydedilecek nakit</th><th>Fark</th></tr></thead>
        <tbody>
          {gunler.map((g) => { const p = pay.find((x) => x.gun === g.gun), dahil = !f.haric.includes(g.gun); return (
            <tr key={g.gun} className={dahil ? undefined : 'haric'}><td><label><input type="checkbox" checked={dahil} onChange={() => degis({ haric: dahil ? [...f.haric, g.gun] : f.haric.filter((x) => x !== g.gun) })} />{gunYaz(g.gun)}</label></td>
              <td>{sayi(g.nakit)}</td><td>{g.masraf ? `−${sayi(g.masraf)}` : ''}</td><td>{kartT(g) ? sayi(kartT(g)) : ''}</td><td>{sayi(p?.olmasi ?? g.nakit - g.masraf)}</td><td>{p && nakit != null ? sayi(p.tutar) : ''}</td><td>{p && nakit != null ? <Fark n={p.fark} /> : ''}</td></tr>
          ) })}
          <tr className="ho-top"><td>{secili.length} GÜN TOPLAMI</td><td>{sayi(t((g) => g.nakit))}</td><td>{t((g) => g.masraf) ? `−${sayi(t((g) => g.masraf))}` : ''}</td><td>{sayi(t(kartT))}</td><td>{sayi(olmasi)}</td><td>{nakit != null && !bozuk ? sayi(nakit) : ''}</td><td>{fark != null && <Fark n={fark} />}</td></tr>
        </tbody>
      </table></div>
      <table className="ho-odeme" onKeyDown={enterleIlerle}>
        <thead><tr><th>Ödeme</th><th>Sistem</th><th>Sizin girdiğiniz</th><th>Fark</th><th>Uyarı</th></tr></thead>
        <tbody>
          <tr><td>Nakit</td><td><b>{sayi(olmasi)} TL</b></td><td>{kutu(f.tutar, (s) => degis({ tutar: s }), 'Alınan toplam nakit', true)}</td><td><Fark n={fark} /></td>
            <td>{nakit == null ? 'Bütün günler için getirdiği nakdi bir kez yazın.' : fark == null ? '' : Math.abs(fark) < 0.01 ? <span className="iyi">Tutarlar eşleşiyor.</span> : fark < 0 ? 'Eksik, en eski gün önce kapatılır; eksik son güne kalır.' : 'Fazla, son günün farkı olarak kalır.'}</td></tr>
          {poslar.map((p) => { const s = t((g) => Number(g.kart[p.id] ?? 0)), v = paraTopla(f.fis[p.id] ?? ''); return (
            <tr key={p.id}><td>{p.ad}</td><td>{s ? `${sayi(s)} TL` : '—'}</td><td>{kutu(f.fis[p.id] ?? '', (y) => degis({ fis: { ...f.fis, [p.id]: y } }), `${p.ad} POS toplamı`)}</td>
              <td><Fark n={v == null && !(kart && s) ? null : (v ?? 0) - s} /></td><td>{v == null ? (kart && s ? 'Boş · 0 sayıldı.' : '') : 'Toplama dahil edilir.'}</td></tr>
          ) })}
          <tr className="ho-top"><td>Toplam kredi kartı</td><td>{sayi(t(kartT))} TL</td><td>{kart && !bozuk ? `${sayi(yazili.reduce((x, [, v]) => x + v, 0))} TL` : '—'}</td><td><Fark n={kartFark} /></td>
            <td>{kartFark == null ? (t(kartT) ? 'Kart tutarı yazılmadı, kontrol edilmiyor.' : '') : Math.abs(kartFark) < 0.01 ? <span className="iyi">Tutarlar eşleşiyor.</span> : kartFark < 0 ? `Kart az: ${sayi(-kartFark)} TL olması gereken nakde eklendi.` : `Kart fazla: ${sayi(kartFark)} TL olması gereken nakitten düşüldü.`}</td></tr>
        </tbody>
      </table>
      <input className="giris-kutu" value={f.aciklama} onChange={(e) => degis({ aciklama: e.target.value })} placeholder="Not (isteğe bağlı)" aria-label="Not" />
      <p className="ho-bilgi">Nakdin tamamı <b>{gunYaz(gun)}</b> kasasına girer. Günlerin rakamları kendi tarihinde kalır, önceki kasalar değişmez.</p>
      {hata && <div className="uyari kirmizi" role="alert">{hata}</div>}
      <div className="ho-alt"><button className="ho-kapat" disabled={bekle || !secili.length || nakit == null || bozuk} onClick={kaydet}>{bekle ? 'Kaydediliyor…' : `${secili.length} günün hesabını kapat`}</button><button className="dugme" onClick={kapat}>Kapat</button></div>
    </>
  )
}
