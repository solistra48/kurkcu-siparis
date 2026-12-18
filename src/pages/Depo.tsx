import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { aramaMetni, saat, hataMetni, tarih } from '../lib/format'
import SayimOzeti from './SayimOzeti'
import DigerStok from './DigerStok'

type Depo = { id: number; ad: string; tur: string; plasiyer_id: number | null }
type Urun = { id: number; ad: string; sira: number }
type Durum = {
  depo_id: number; urun_id: number; devir_gun: string | null
  devir_dolu: number; devir_bos: number; devir_arizali: number
  teslim_dolu: number; teslim_bos: number; teslim_arizali: number
  diger_dolu: number; diger_bos: number; diger_arizali: number
  beklenen_dolu: number; beklenen_bos: number; beklenen_arizali: number
  sayilan_dolu: number | null; sayilan_bos: number | null; sayilan_arizali: number | null
}
type Gonderim = { gun: string; depo_id: number; islem_notu: string | null; zaman: string; revizyon: number }
type Hareket = { id: number; grup: string; zaman: string; tur: string; durum: string; miktar: number; urun: string; karsi_depo: string | null; fis_no: number | null; musteri: string | null; aciklama: string | null }
type Alan = 'dolu' | 'bos' | 'arizali'

const ALANLAR: [Alan, string][] = [['dolu', 'Dolu'], ['bos', 'Boş'], ['arizali', 'Arızalı']]
const TUR_AD: Record<string, string> = { teslim: 'Teslim', transfer: 'Transfer', alim: 'Alım (Milangaz)', tedarikci_iade: 'Tedarikçiye iade', emanet_iade: 'Emanet iadesi', duzeltme: 'Düzeltme' }
const DURUM_AD: Record<string, string> = { dolu: 'Dolu', bos: 'Boş', arizali: 'Arızalı' }

const gunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)
const GUN_ADI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi']

// "14+6", "20-3" gibi basit hesapları kabul eder; geçersizse null
export function hesapla(metin: string): number | null {
  const s = metin.replace(/\s/g, '')
  if (!s) return null
  if (!/^\d+([+-]\d+)*$/.test(s)) return null
  const n = s.split(/(?=[+-])/).reduce((t, p) => t + Number(p), 0)
  return n >= 0 && n <= 100000 ? n : null
}

export default function DepoSayfa({ ilk }: { ilk?: string } = {}) {
  const [gun, setGun] = useState(gunIst())
  const [depolar, setDepolar] = useState<Depo[]>([])
  const [urunler, setUrunler] = useState<Urun[]>([])
  const [depo, setDepo] = useState<number | ''>('')
  const [yonetici, setYonetici] = useState(false)
  const [sekme, setSekme] = useState<'sayim' | 'tum' | 'ozet' | 'diger'>(ilk === 'diger' ? 'diger' : 'sayim')
  const [ofis, setOfis] = useState(false)

  useEffect(() => {
    (async () => {
      const [d, u, me, k] = await Promise.all([
        sb.from('depo').select('id, ad, tur').order('id'),
        sb.from('urun').select('id, ad, sira').eq('bos_doner', true).eq('aktif', true).order('sira'),
        sb.auth.getUser(),
        sb.from('plasiyer').select('id, depo_id').eq('aktif', true),
      ])
      const kullanan = (k.data ?? []) as { id: number; depo_id: number | null }[]
      const dl = (d.data ?? []).map((x) => ({ ...x, plasiyer_id: kullanan.find((y) => y.depo_id === x.id)?.id ?? null })) as Depo[]
      setDepolar(dl); setUrunler((u.data ?? []) as Urun[])
      const uid = me.data.user?.id
      const p = uid ? (await sb.from('personel').select('rol, plasiyer_id').eq('user_id', uid).maybeSingle()).data : null
      const yon = p?.rol === 'yonetici'
      setYonetici(yon); setOfis(!!p && p.rol !== 'plasiyer')
      const kendi = dl.find((x) => p?.plasiyer_id && x.id === kullanan.find((y) => y.id === p.plasiyer_id)?.depo_id)
      setDepo(kendi?.id ?? (yon ? '' : dl[0]?.id ?? ''))
      if (yon && !kendi) setSekme((s) => (s === 'diger' ? s : 'ozet'))
    })()
  }, [])

  const gunler = Array.from({ length: 7 }, (_, i) => gunIst(i))
  const depoAc = (id: number) => { setDepo(id); setSekme('sayim') }

  return (
    <main className="sayfa" style={{ maxWidth: 1100, margin: '0 auto', width: '100%' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <h1 style={{ fontSize: 20, marginRight: 'auto' }}>Depo Sayımı</h1>
        <select className="giris-kutu" style={{ width: 'auto' }} value={gun} onChange={(e) => setGun(e.target.value)} aria-label="Gün">
          {gunler.map((g, i) => <option key={g} value={g}>{i === 0 ? 'Bugün' : i === 1 ? 'Dün' : GUN_ADI[new Date(g).getDay()]} · {tarih(g)}</option>)}
        </select>
        <select className="giris-kutu" style={{ width: 'auto' }} value={depo} onChange={(e) => { setDepo(Number(e.target.value) || ''); setSekme((s) => (s === 'diger' ? s : 'sayim')) }} aria-label="Depo">
          <option value="">Depo seçin</option>
          {(['plasiyer', 'ana', 'arac'] as const).map((t) => (
            <optgroup key={t} label={t === 'plasiyer' ? 'Plasiyer depoları' : t === 'ana' ? 'Ana depo' : 'Araçlar'}>
              {depolar.filter((x) => x.tur === t).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
            </optgroup>
          ))}
        </select>
      </div>
      {ofis && (
        <div className="secim" style={{ maxWidth: 720 }}>
          {yonetici && <button className={sekme === 'ozet' ? 'acik' : ''} onClick={() => setSekme('ozet')}>Sayım özeti</button>}
          {yonetici && <button className={sekme === 'tum' ? 'acik' : ''} onClick={() => setSekme('tum')}>Tüm depolar</button>}
          <button className={sekme === 'sayim' ? 'acik' : ''} onClick={() => setSekme('sayim')} disabled={!depo}>{yonetici ? 'Seçili depo' : 'Tüp ve damacana sayımı'}</button>
          <button className={sekme === 'diger' ? 'acik' : ''} onClick={() => setSekme('diger')}>Diğer ürünler</button>
        </div>
      )}
      {sekme === 'diger' && ofis
        ? <DigerStok depo={depo} depolar={depolar} sec={setDepo} />
        : sekme === 'ozet' && yonetici
        ? <SayimOzeti gun={gun} depolar={depolar} urunler={urunler} />
        : sekme === 'tum' && yonetici
        ? <TumDepolar gun={gun} depolar={depolar} ac={depoAc} />
        : depo ? <Sayim key={`${depo}-${gun}`} gun={gun} depo={depolar.find((x) => x.id === depo)!} depolar={depolar} urunler={urunler} yonetici={yonetici} />
        : <p className="soluk">Sayım girmek için depo seçin.</p>}
    </main>
  )
}

function Sayim({ gun, depo, depolar, urunler, yonetici }: { gun: string; depo: Depo; depolar: Depo[]; urunler: Urun[]; yonetici: boolean }) {
  const [durum, setDurum] = useState<Durum[]>([])
  const [gonderim, setGonderim] = useState<Gonderim | null>(null)
  const [hareketler, setHareketler] = useState<Hareket[]>([])
  const [giris, setGiris] = useState<Record<string, string>>({})
  const [not, setNot] = useState('')
  const [hepsi, setHepsi] = useState(false)
  const [mesaj, setMesaj] = useState<[string, string] | null>(null)
  const [bekle, setBekle] = useState(false)
  const [hareketAcik, setHareketAcik] = useState(false)

  const yukle = useCallback(async () => {
    const [d, g, h] = await Promise.all([
      sb.rpc('depo_durum', { p_gun: gun, p_depo: depo.id }),
      sb.from('depo_sayim_gonderim').select('*').eq('gun', gun).eq('depo_id', depo.id).maybeSingle(),
      sb.from('stok_hareket_detay').select('id, grup, zaman, tur, durum, miktar, urun, karsi_depo, fis_no, musteri, aciklama').eq('gun', gun).eq('depo_id', depo.id).order('zaman'),
    ])
    const e = d.error ?? g.error ?? h.error
    if (e) { hataKaydet(e); setMesaj(['kirmizi', hataMetni(e)]); return }
    const dl = (d.data ?? []) as Durum[]
    setDurum(dl); setGonderim(g.data as Gonderim | null); setHareketler((h.data ?? []) as Hareket[])
    return dl
  }, [gun, depo.id])

  useEffect(() => {
    yukle().then((dl) => {
      if (!dl) return
      const ilk: Record<string, string> = {}
      for (const r of dl) if (r.sayilan_dolu != null) for (const [a] of ALANLAR) ilk[`${r.urun_id}-${a}`] = String(r[`sayilan_${a}`] ?? 0)
      setGiris(ilk)
    })
    sb.from('depo_sayim_gonderim').select('islem_notu').eq('gun', gun).eq('depo_id', depo.id).maybeSingle().then(({ data }) => setNot(data?.islem_notu ?? ''))
  }, [yukle, gun, depo.id])

  const durumMap = useMemo(() => new Map(durum.map((r) => [r.urun_id, r])), [durum])
  const ilgili = (u: Urun) => { const r = durumMap.get(u.id); return !!r && (r.beklenen_dolu || r.beklenen_bos || r.beklenen_arizali || r.devir_gun || r.sayilan_dolu != null) }
  const gorunen = urunler.filter((u) => hepsi || ilgili(u) || ALANLAR.some(([a]) => giris[`${u.id}-${a}`]))
  const deger = (u: number, a: Alan) => hesapla(giris[`${u}-${a}`] ?? '')
  const gecersiz = gorunen.some((u) => ALANLAR.some(([a]) => (giris[`${u.id}-${a}`] ?? '').trim() !== '' && deger(u.id, a) == null))
  const toplamFark = gorunen.reduce((t, u) => { const r = durumMap.get(u.id); return t + ALANLAR.reduce((x, [a]) => x + Math.abs((deger(u.id, a) ?? 0) - (r ? r[`beklenen_${a}`] : 0)), 0) }, 0)

  const gonder = async () => {
    const satirlar = gorunen.filter((u) => ALANLAR.some(([a]) => (giris[`${u.id}-${a}`] ?? '').trim() !== ''))
      .map((u) => ({ urun_id: u.id, dolu: deger(u.id, 'dolu') ?? 0, bos: deger(u.id, 'bos') ?? 0, arizali: deger(u.id, 'arizali') ?? 0 }))
    if (!satirlar.length) { setMesaj(['kirmizi', 'En az bir ürün sayın. Ürün yoksa 0 yazın.']); return }
    setBekle(true); setMesaj(null)
    const { error } = await sb.rpc('depo_sayim_gonder', { p: { gun, depo_id: depo.id, islem_notu: not, satirlar } })
    setBekle(false)
    if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]); return }
    setMesaj(['yesil', 'Sayım gönderildi.']); yukle()
  }

  const hareketSil = async (grup: string) => {
    if (!confirm('Bu hareket silinsin mi? Transferse karşı depodaki kaydı da silinir.')) return
    const { error } = await sb.from('stok_hareket').delete().eq('grup', grup).neq('tur', 'teslim')
    if (error) { hataKaydet(error); setMesaj(['kirmizi', hataMetni(error)]) } else yukle()
  }

  const devirGun = durum.find((r) => r.devir_gun)?.devir_gun
  return (
    <>
      <div className="kart">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
          <div><b style={{ fontSize: 17 }}>{depo.ad}</b> <span className="soluk kucuk">· gün sonu sayımı</span></div>
          <span className={`etiket ${gonderim ? 'yesil' : 'turuncu'}`}>{gonderim ? `Gönderildi ${saat(gonderim.zaman)}${gonderim.revizyon > 1 ? ` · ${gonderim.revizyon}. düzeltme` : ''}` : 'Henüz gönderilmedi'}</span>
        </div>
        {yonetici && <span className="soluk kucuk">Devir: {devirGun ? `${tarih(devirGun)} sayımı` : 'önceki sayım yok (sıfırdan başlar)'}. Beklenen = devir + bugüne kadarki hareketler.</span>}
        <span className="soluk kucuk">Depoda kalanı sayıp yazın. Ürün yoksa 0 girin. "14+6" gibi toplama yazabilirsiniz.</span>
        <div style={{ overflowX: 'auto' }}>
          <table className="sayim-tablo">
            <thead><tr><th>Ürün</th>{ALANLAR.map(([a, ad]) => <th key={a}>{ad}</th>)}</tr></thead>
            <tbody>{gorunen.map((u) => {
              const r = durumMap.get(u.id)
              return (
                <tr key={u.id}>
                  <td>{u.ad}</td>
                  {ALANLAR.map(([a]) => {
                    const k = `${u.id}-${a}`; const v = deger(u.id, a); const bek = r ? r[`beklenen_${a}`] : 0
                    const fark = v == null ? null : v - bek
                    return (
                      <td key={a}>
                        <input className="giris-kutu" inputMode="text" aria-label={`${u.ad} ${DURUM_AD[a]}`} value={giris[k] ?? ''} placeholder="—"
                          style={(giris[k] ?? '').trim() && v == null ? { borderColor: 'var(--kirmizi)' } : undefined}
                          onChange={(e) => setGiris((g) => ({ ...g, [k]: e.target.value }))} />
                        {(giris[k] ?? '').includes('+') && v != null && <div className="kucuk soluk">= {v}</div>}
                        {yonetici && <div className="kucuk soluk">beklenen {bek}{fark != null && fark !== 0 && <b style={{ color: fark < 0 ? 'var(--kirmizi)' : 'var(--yesil)' }}> · {fark > 0 ? '+' : ''}{fark}</b>}</div>}
                      </td>
                    )
                  })}
                </tr>
              )
            })}</tbody>
          </table>
        </div>
        {!hepsi && gorunen.length < urunler.length && <button className="dugme" style={{ alignSelf: 'flex-start' }} onClick={() => setHepsi(true)}>Diğer ürünleri göster ({urunler.length - gorunen.length})</button>}
        <label className="alan">İşlem notu (depozito iadesi, değişim, olağan dışı bir şey varsa)
          <textarea className="giris-kutu" rows={2} value={not} onChange={(e) => setNot(e.target.value)} placeholder="Yapılan işlemi ve ürün/adet bilgisini yazın." />
        </label>
        {yonetici && gorunen.some((u) => ALANLAR.some(([a]) => (giris[`${u.id}-${a}`] ?? '') !== '')) && (
          <div className={`uyari ${toplamFark ? 'turuncu' : 'yesil'}`}>{toplamFark ? `Beklenenle toplam ${toplamFark} adet fark var.` : 'Sayım beklenenle tutuyor.'}</div>
        )}
        {mesaj && <div className={`uyari ${mesaj[0]}`}>{mesaj[1]}</div>}
        <button className="dugme ana buyuk" disabled={bekle || gecersiz} onClick={gonder}>{gonderim ? 'Sayımı güncelle' : 'Sayımı gönder'}</button>
      </div>

      {yonetici && durum.length > 0 && (
        <div className="kart">
          <b>Hesap dökümü</b>
          <div style={{ overflowX: 'auto' }}>
            <table className="sayim-tablo dokum">
              <thead><tr><th>Ürün</th><th></th><th>Devir</th><th>Teslim</th><th>Diğer</th><th>Beklenen</th><th>Sayılan</th></tr></thead>
              <tbody>{durum.map((r) => ALANLAR.map(([a, ad], i) => (
                <tr key={`${r.urun_id}-${a}`} className={i === 0 ? 'ilk' : ''}>
                  <td>{i === 0 ? urunler.find((u) => u.id === r.urun_id)?.ad : ''}</td><td className="soluk">{ad}</td>
                  <td>{r[`devir_${a}`]}</td><td>{r[`teslim_${a}`] || ''}</td><td>{r[`diger_${a}`] || ''}</td><td><b>{r[`beklenen_${a}`]}</b></td><td>{r[`sayilan_${a}`] ?? '—'}</td>
                </tr>
              )))}</tbody>
            </table>
          </div>
        </div>
      )}

      <div className="kart">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <b>Günün hareketleri</b>
          <button className="dugme koyu" onClick={() => setHareketAcik(true)}>Hareket ekle</button>
        </div>
        {hareketler.length === 0 ? <span className="soluk">Bu gün için hareket yok.</span> : (
          <div style={{ overflowX: 'auto' }}>
            <table className="sayim-tablo dokum">
              <thead><tr><th>Saat</th><th>İşlem</th><th>Ürün</th><th>Durum</th><th>Adet</th><th>Açıklama</th><th></th></tr></thead>
              <tbody>{hareketler.map((h) => (
                <tr key={h.id}>
                  <td>{saat(h.zaman)}</td>
                  <td>{TUR_AD[h.tur] ?? h.tur}{h.karsi_depo ? ` · ${h.miktar < 0 ? '→' : '←'} ${h.karsi_depo}` : ''}</td>
                  <td>{h.urun}</td><td>{DURUM_AD[h.durum]}</td>
                  <td><b style={{ color: h.miktar < 0 ? 'var(--kirmizi)' : 'var(--yesil)' }}>{h.miktar > 0 ? '+' : ''}{h.miktar}</b></td>
                  <td className="soluk">{[h.musteri, h.aciklama].filter(Boolean).join(' · ')}</td>
                  <td>{yonetici && h.tur !== 'teslim' && <button className="dugme" style={{ padding: '2px 8px', fontSize: 12, color: 'var(--kirmizi)' }} onClick={() => hareketSil(h.grup)}>Sil</button>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      {hareketAcik && <HareketPencere gun={gun} depo={depo} depolar={depolar} urunler={urunler} kapat={() => setHareketAcik(false)} bitti={() => { setHareketAcik(false); yukle() }} />}
    </>
  )
}

function TumDepolar({ gun, depolar, ac }: { gun: string; depolar: Depo[]; ac: (id: number) => void }) {
  const [durum, setDurum] = useState<Durum[]>([])
  const [gonderimler, setGonderimler] = useState<Gonderim[]>([])
  const [hata, setHata] = useState('')
  useEffect(() => {
    Promise.all([sb.rpc('depo_durum', { p_gun: gun }), sb.from('depo_sayim_gonderim').select('*').eq('gun', gun)]).then(([d, g]) => {
      const e = d.error ?? g.error
      if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
      setDurum((d.data ?? []) as Durum[]); setGonderimler((g.data ?? []) as Gonderim[])
    })
  }, [gun])
  const satirlar = depolar.map((d) => {
    const r = durum.filter((x) => x.depo_id === d.id)
    const g = gonderimler.find((x) => x.depo_id === d.id)
    const fark = (a: Alan) => g ? r.reduce((t, x) => t + ((x[`sayilan_${a}`] ?? 0) - x[`beklenen_${a}`]), 0) : null
    const bek = (a: Alan) => r.reduce((t, x) => t + x[`beklenen_${a}`], 0)
    return { d, g, aktif: r.length > 0 || !!g, fark, bek }
  }).filter((s) => s.aktif || s.d.tur === 'plasiyer')
  const gondermeyen = satirlar.filter((s) => !s.g && s.d.tur === 'plasiyer' && s.d.plasiyer_id)
  return (
    <div className="kart">
      {hata && <div className="uyari kirmizi">{hata}</div>}
      {gondermeyen.length > 0 && <div className="uyari turuncu">Sayım göndermeyen: {gondermeyen.map((s) => s.d.ad).join(', ')}</div>}
      <div style={{ overflowX: 'auto' }}>
        <table className="sayim-tablo dokum">
          <thead><tr><th>Depo</th><th>Gönderim</th><th>Beklenen dolu</th><th>Beklenen boş</th><th>Dolu farkı</th><th>Boş farkı</th><th>Arızalı farkı</th><th>Not</th></tr></thead>
          <tbody>{satirlar.map(({ d, g, fark, bek }) => (
            <tr key={d.id} className="tikla" onClick={() => ac(d.id)}>
              <td><b>{d.ad}</b></td>
              <td>{g ? saat(g.zaman) : <span className="soluk">göndermedi</span>}</td>
              <td>{bek('dolu')}</td><td>{bek('bos')}</td>
              {(['dolu', 'bos', 'arizali'] as Alan[]).map((a) => { const f = fark(a); return <td key={a}>{f == null ? '' : <b style={{ color: f < 0 ? 'var(--kirmizi)' : f > 0 ? 'var(--yesil)' : undefined }}>{f > 0 ? '+' : ''}{f}</b>}</td> })}
              <td className="soluk kucuk">{g?.islem_notu ?? ''}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <span className="soluk kucuk">Satıra tıklayınca o deponun sayımı ve hareketleri açılır.</span>
    </div>
  )
}

type HSatir = { urun_id: number | ''; durum: Alan; miktar: string }
function HareketPencere({ gun, depo, depolar, urunler, kapat, bitti }: { gun: string; depo: Depo; depolar: Depo[]; urunler: Urun[]; kapat: () => void; bitti: () => void }) {
  const [tur, setTur] = useState('transfer')
  const [yon, setYon] = useState<'gelen' | 'giden'>('gelen')
  const [karsi, setKarsi] = useState<number | ''>(depo.tur === 'ana' ? '' : depolar.find((d) => d.tur === 'ana')?.id ?? '')
  const [satirlar, setSatirlar] = useState<HSatir[]>([{ urun_id: '', durum: 'dolu', miktar: '' }])
  const [aciklama, setAciklama] = useState('')
  const [musteriAra, setMusteriAra] = useState('')
  const [musteriler, setMusteriler] = useState<{ id: number; ad: string; soyad: string | null; telefon: string | null }[]>([])
  const [musteri, setMusteri] = useState<{ id: number; ad: string } | null>(null)
  const [hata, setHata] = useState('')
  const [bekle, setBekle] = useState(false)

  useEffect(() => {
    if (tur !== 'emanet_iade' || musteriAra.trim().length < 3) { setMusteriler([]); return }
    const t = setTimeout(() => sb.rpc('musteri_ara', { q: aramaMetni(musteriAra) }).then(({ data }) => setMusteriler((data ?? []).slice(0, 8))), 300)
    return () => clearTimeout(t)
  }, [musteriAra, tur])

  const kaydet = async () => {
    setHata('')
    const temiz = satirlar.filter((s) => s.urun_id && s.miktar.trim())
    if (!temiz.length) { setHata('En az bir ürün ve adet girin.'); return }
    const sat = temiz.map((s) => {
      const neg = tur === 'duzeltme' && s.miktar.trim().startsWith('-')
      const m = hesapla(s.miktar.replace(/^-/, ''))
      return { urun_id: s.urun_id, durum: s.durum, miktar: m == null ? null : neg ? -m : m }
    })
    if (sat.some((s) => s.miktar == null)) { setHata('Adetleri kontrol edin.'); return }
    // Transferde "gelen": karşı depodan bu depoya; "giden": bu depodan karşı depoya
    const [kaynak, hedef] = tur === 'transfer' && yon === 'gelen' ? [karsi, depo.id] : [depo.id, karsi]
    setBekle(true)
    const { error } = await sb.rpc('depo_hareket_ekle', { p: { tur, gun, depo_id: kaynak, karsi_depo_id: tur === 'transfer' ? hedef : null, musteri_id: musteri?.id ?? null, aciklama, satirlar: sat } })
    setBekle(false)
    if (error) { hataKaydet(error); setHata(hataMetni(error)) } else bitti()
  }

  const satirYaz = (i: number, a: Partial<HSatir>) => setSatirlar((l) => l.map((s, j) => (j === i ? { ...s, ...a } : s)))
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" style={{ maxWidth: 560 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Hareket ekle">
        <h2 style={{ fontSize: 18 }}>Hareket ekle · {depo.ad}</h2>
        <label className="alan">İşlem
          <select className="giris-kutu" value={tur} onChange={(e) => setTur(e.target.value)}>
            <option value="transfer">Transfer (yükleme / boş iade / araçlar arası)</option>
            <option value="alim">Alım: Milangaz'dan gelen</option>
            <option value="tedarikci_iade">Tedarikçiye gönderilen (boş, arızalı)</option>
            <option value="emanet_iade">Emanet iadesi: müşteri tüpü geri verdi</option>
            <option value="duzeltme">Düzeltme (+/−)</option>
          </select>
        </label>
        {tur === 'transfer' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div className="secim" style={{ flex: 1, minWidth: 200 }}>
              <button className={yon === 'gelen' ? 'acik' : ''} onClick={() => setYon('gelen')}>Bu depoya gelen</button>
              <button className={yon === 'giden' ? 'acik' : ''} onClick={() => setYon('giden')}>Bu depodan giden</button>
            </div>
            <select className="giris-kutu" style={{ flex: 1, minWidth: 160 }} value={karsi} onChange={(e) => setKarsi(Number(e.target.value) || '')} aria-label="Karşı depo">
              <option value="">{yon === 'gelen' ? 'Nereden?' : 'Nereye?'}</option>
              {depolar.filter((d) => d.id !== depo.id).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
            </select>
          </div>
        )}
        {tur === 'emanet_iade' && (
          <label className="alan">Müşteri
            {musteri ? <div style={{ display: 'flex', justifyContent: 'space-between' }}><b>{musteri.ad}</b><button className="dugme" onClick={() => setMusteri(null)}>Değiştir</button></div> : (
              <>
                <input className="giris-kutu" value={musteriAra} onChange={(e) => setMusteriAra(e.target.value)} placeholder="Ad veya telefon" />
                {musteriler.map((m) => <button key={m.id} className="sonuc" onClick={() => setMusteri({ id: m.id, ad: `${m.ad} ${m.soyad ?? ''}`.trim() })}><span>{m.ad} {m.soyad}</span><span className="soluk">{m.telefon}</span></button>)}
              </>
            )}
          </label>
        )}
        {satirlar.map((s, i) => (
          <div key={i} style={{ display: 'flex', gap: 6 }}>
            <select className="giris-kutu" style={{ flex: 3 }} value={s.urun_id} onChange={(e) => satirYaz(i, { urun_id: Number(e.target.value) || '' })} aria-label="Ürün">
              <option value="">Ürün</option>{urunler.map((u) => <option key={u.id} value={u.id}>{u.ad}</option>)}
            </select>
            {tur !== 'emanet_iade' && (
              <select className="giris-kutu" style={{ flex: 1.3 }} value={s.durum} onChange={(e) => satirYaz(i, { durum: e.target.value as Alan })} aria-label="Durum">
                {ALANLAR.map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}
              </select>
            )}
            <input className="giris-kutu" style={{ flex: 1 }} inputMode="text" placeholder={tur === 'duzeltme' ? '+/− adet' : 'Adet'} value={s.miktar} onChange={(e) => satirYaz(i, { miktar: e.target.value })} aria-label="Adet" />
          </div>
        ))}
        <button className="dugme" style={{ alignSelf: 'flex-start' }} onClick={() => setSatirlar((l) => [...l, { urun_id: '', durum: l[l.length - 1]?.durum ?? 'dolu', miktar: '' }])}>+ Satır</button>
        <label className="alan">Açıklama<input className="giris-kutu" value={aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder="Örn. depo fişi no, plaka" /></label>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button>
          <button className="dugme ana" disabled={bekle || (tur === 'transfer' && !karsi) || (tur === 'emanet_iade' && !musteri)} onClick={kaydet}>Kaydet</button>
        </div>
      </div>
    </div>
  )
}
