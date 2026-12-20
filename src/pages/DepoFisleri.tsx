import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sb, hataKaydet } from '../lib/supabase'
import { hataMetni, saat, tarih, tl } from '../lib/format'
import { hesapla } from '../lib/hesapla'
import DepoAcilis from './DepoAcilis'
import './klasik.css'

type Depo = { id: number; ad: string; tur: string }
type Urun = { id: number; ortak: number | null; kod: string | null; ad: string; birim: string; fiyat: number; takip: boolean; bolum: Bolum; grup: string }
type Bolum = 'tup' | 'su' | 'diger'
type Fis = { grup: string; fis_no: number; gun: string; zaman: string; tur: string; cikis: string | null; giris: string | null; satirlar: { urun: string; durum: string; miktar: number }[]; aciklama: string | null; kaydeden: string | null; musteri: string | null }
type Alan = 'dolu' | 'bos' | 'arizali'

const ALANLAR: [Alan, string][] = [['dolu', 'Dolu'], ['arizali', 'Arızalı']]
const TUR_AD: Record<string, string> = { transfer: 'Transfer', alim: 'Alım', tedarikci_iade: 'Tedarikçiye iade', emanet_iade: 'Emanet iadesi', duzeltme: 'Düzeltme' }
const DURUM_KISA: Record<string, string> = { dolu: 'dolu', bos: 'boş', arizali: 'arızalı' }
const gunIst = (fark = 0) => new Date(Date.now() + 3 * 3600e3 - fark * 864e5).toISOString().slice(0, 10)

const BOLUM: [Bolum, string][] = [['tup', 'TÜP ÜRÜNLERİ'], ['su', 'SU ÜRÜNLERİ'], ['diger', 'DİĞER ÜRÜNLER']]
const bolumBul = (grup: string): Bolum => /TÜP/.test(grup) ? 'tup' : /(^|\s)SU(YU)?(\s|$)/.test(grup) ? 'su' : 'diger'

// MAVA'daki depo fişi yerleşimi: üstte evrak bilgileri, altında stok arama ve ürün tablosu. Eski fişler "Fiş Listesi" sekmesinde.
export default function DepoFisleri({ yonetici, acilis, setAlt }: { yonetici: boolean; acilis: boolean; setAlt: (b: string) => void }) {
  const [depolar, setDepolar] = useState<Depo[]>([])
  const [urunler, setUrunler] = useState<Urun[]>([])
  const [liste, setListe] = useState(false)
  const [hata, setHata] = useState('')
  useEffect(() => {
    Promise.all([
      sb.from('depo').select('id, ad, tur').eq('aktif', true).order('id'),
      sb.from('urun').select('id, kod, ad, birim, normal_fiyat, bos_doner, bos_urun_id, sira, grup:urun_grubu(ad, sira)').eq('aktif', true).order('sira'),
    ]).then(([d, u]) => {
      const e = d.error ?? u.error
      if (e) { hataKaydet(e); setHata(hataMetni(e)); return }
      setDepolar((d.data ?? []) as Depo[])
      const l = (u.data ?? []) as unknown as { id: number; kod: string | null; ad: string; birim: string; normal_fiyat: number; bos_doner: boolean; bos_urun_id: number | null; sira: number; grup: { ad: string; sira: number } | null }[]
      const sira = (b: Bolum) => BOLUM.findIndex(([k]) => k === b)
      setUrunler(l.sort((a, b) => (a.grup?.sira ?? 99) - (b.grup?.sira ?? 99) || a.sira - b.sira)
        .map((x) => ({ id: x.id, ortak: x.bos_urun_id, kod: x.kod, ad: x.ad, birim: x.birim, fiyat: Number(x.normal_fiyat), takip: x.bos_doner, bolum: bolumBul(x.grup?.ad ?? ''), grup: x.grup?.ad ?? 'DİĞER' }))
        .sort((a, b) => sira(a.bolum) - sira(b.bolum)))
    })
  }, [])
  return (
    <main className="klasik k-tam k-fis">
      <div className="k-baslik">Depo Fişleri</div>
      <div className="k-sekmeler k-fis-sekme">
        <button className={liste || acilis ? '' : 'acik'} onClick={() => { setListe(false); setAlt('') }}>YENİ FİŞ</button>
        <button className={liste && !acilis ? 'acik' : ''} onClick={() => { setListe(true); setAlt('') }}>FİŞ LİSTESİ</button>
        <button className={acilis ? 'acik' : ''} onClick={() => setAlt('acilis')}>AÇILIŞ FİŞİ</button>
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      {/* Fiş yazılırken listeye bakılıp dönülürse girilenler kalsın diye gizlenir, kapatılmaz */}
      <YeniFis gizli={liste || acilis} depolar={depolar} urunler={urunler} />
      {acilis && <DepoAcilis depolar={depolar} urunler={urunler} />}
      {liste && !acilis && <FisListesi depolar={depolar} yonetici={yonetici} />}
    </main>
  )
}

function FisListesi({ depolar, yonetici }: { depolar: Depo[]; yonetici: boolean }) {
  const [bas, setBas] = useState(gunIst(6))
  const [bit, setBit] = useState(gunIst())
  const [filtre, setFiltre] = useState<number | ''>('')
  const [fisler, setFisler] = useState<Fis[] | null>(null)
  const [hata, setHata] = useState('')

  const yukle = useCallback(() => {
    setFisler(null); setHata('')
    sb.rpc('depo_fisleri', { p_bas: bas, p_bit: bit, p_depo: filtre || null }).then(({ data, error }) => {
      if (error) { hataKaydet(error); setHata(hataMetni(error)); setFisler([]) } else setFisler((data ?? []) as Fis[])
    })
  }, [bas, bit, filtre])
  useEffect(yukle, [yukle])

  const iptal = async (f: Fis) => {
    if (!confirm(`${f.fis_no} numaralı fiş iptal edilsin mi? Depo adetleri fişten önceki hâline döner.`)) return
    const { error } = await sb.rpc('depo_fis_iptal', { p_grup: f.grup })
    if (error) { hataKaydet(error); alert(hataMetni(error)) } else yukle()
  }

  return (
    <>
      <div className="k-arac">
        <input type="date" className="k-kutu" value={bas} onChange={(e) => setBas(e.target.value)} aria-label="Başlangıç" />
        <input type="date" className="k-kutu" value={bit} onChange={(e) => setBit(e.target.value)} aria-label="Bitiş" />
        <select className="k-kutu" value={filtre} onChange={(e) => setFiltre(Number(e.target.value) || '')} aria-label="Depo">
          <option value="">Tüm depolar</option>{depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
        </select>
        <button className="k-btn mavi" onClick={yukle}>Yenile</button>
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      <div className="k-liste" style={{ marginBottom: 14 }}>
        <table className="k-tablo">
          <thead><tr><th>FİŞ NO</th><th>TARİH</th><th>İŞLEM</th><th>DEPODAN</th><th>DEPOYA</th><th style={{ textAlign: 'left' }}>ÜRÜNLER</th><th>AÇIKLAMA</th><th>KULLANICI</th>{yonetici && <th />}</tr></thead>
          <tbody>
            {!fisler && <tr><td colSpan={9}>Yükleniyor…</td></tr>}
            {fisler && !fisler.length && <tr><td colSpan={9}>Bu tarihlerde fiş yok.</td></tr>}
            {fisler?.map((f) => (
              <tr key={f.grup}>
                <td><b>{f.fis_no}</b></td>
                <td>{tarih(f.gun)} {saat(f.zaman)}</td>
                <td>{TUR_AD[f.tur] ?? f.tur}</td>
                <td>{f.cikis ?? (f.tur === 'duzeltme' ? f.giris : '')}</td>
                <td>{f.giris ?? ''}{f.musteri ? <><br /><small>{f.musteri}</small></> : null}</td>
                <td style={{ textAlign: 'left' }}>{f.satirlar.map((s, i) => <div key={i}>{s.miktar > 0 && f.tur === 'duzeltme' ? '+' : ''}{s.miktar} {DURUM_KISA[s.durum] ?? s.durum} · {s.urun}</div>)}</td>
                <td>{f.aciklama}</td>
                <td>{f.kaydeden}</td>
                {yonetici && <td><button className="k-btn kirmizi" style={{ padding: '3px 10px' }} onClick={() => iptal(f)}>İptal</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

const depodakiler = async (gun: string, depo: number | '') => {
  if (!depo) return null
  const [{ data, error }, d] = await Promise.all([sb.rpc('depo_durum', { p_gun: gun, p_depo: depo }), sb.rpc('diger_stok', { p_gun: gun, p_depo: depo })])
  if (error || d.error) { hataKaydet(error ?? d.error); return null }
  const diger = Object.fromEntries(((d.data ?? []) as { urun_id: number; adet: number }[]).map((r) => [r.urun_id, { dolu: r.adet, arizali: 0 }]))
  return Object.assign(diger, Object.fromEntries(((data ?? []) as { urun_id: number; beklenen_dolu: number; beklenen_arizali: number }[]).map((r) => [r.urun_id, { dolu: r.beklenen_dolu - r.beklenen_arizali, arizali: r.beklenen_arizali }]))) as Mevcut
}
type Mevcut = Record<number, { dolu: number; arizali: number }>

function YeniFis({ gizli, depolar, urunler }: { gizli: boolean; depolar: Depo[]; urunler: Urun[] }) {
  const [cikis, setCikis] = useState<number | ''>('')
  const [giris, setGiris] = useState<number | ''>('')
  const [gun, setGun] = useState(gunIst())
  const [aciklama, setAciklama] = useState('')
  const [adet, setAdet] = useState<Record<string, string>>({})
  const [ek, setEk] = useState<number[]>([]) // stok aramadan fişe eklenen ürünler
  const [ara, setAra] = useState('')
  const [acik, setAcik] = useState(false)
  const [vurgu, setVurgu] = useState(0)
  const [kullanici, setKullanici] = useState('')
  const [cikisVar, setCikisVar] = useState<Mevcut | null>(null)
  const [girisVar, setGirisVar] = useState<Mevcut | null>(null)
  const [tazele, setTazele] = useState(0)
  const [hata, setHata] = useState('')
  const [mesaj, setMesaj] = useState('')
  const [bekle, setBekle] = useState(false)
  const kutular = useRef<Record<number, HTMLInputElement | null>>({})
  const aramaKutusu = useRef<HTMLInputElement>(null)
  const odak = useRef<number | null>(null)

  useEffect(() => {
    void (async () => {
      const { data } = await sb.auth.getUser()
      if (!data.user) return
      const p = await sb.from('personel').select('ad').eq('user_id', data.user.id).maybeSingle()
      setKullanici((p.data?.ad ?? (data.user.email ?? '').split('@')[0]).toLocaleUpperCase('tr-TR'))
    })()
  }, [])
  useEffect(() => setCikis((x) => x || (depolar.find((d) => d.tur === 'ana')?.id ?? '')), [depolar])
  useEffect(() => { let iptal = false; setCikisVar(null); void depodakiler(gun, cikis).then((m) => { if (!iptal) setCikisVar(m) }); return () => { iptal = true } }, [gun, cikis, tazele])
  useEffect(() => { let iptal = false; setGirisVar(null); void depodakiler(gun, giris).then((m) => { if (!iptal) setGirisVar(m) }); return () => { iptal = true } }, [gun, giris, tazele])
  useEffect(() => { if (odak.current != null) { const k = kutular.current[odak.current]; odak.current = null; k?.focus(); k?.scrollIntoView({ block: 'nearest' }) } })

  const satirlar = urunler.filter((u) => ek.includes(u.id))
  const buyuk = (v: string) => v.toLocaleUpperCase('tr-TR')
  // Arama boşken stoktaki bütün ürünler listelenir (önce tüp, sonra su); yazınca isim ve stok koduna bakılır
  const bulunan = useMemo(() => {
    const k = buyuk(ara).trim().split(/\s+/).filter(Boolean)
    return k.length ? urunler.filter((u) => k.every((x) => buyuk(`${u.kod ?? ''} ${u.ad}`).includes(x))) : urunler
  }, [ara, urunler])
  const sec = (u: Urun) => { // ürün fişe eklenir, imleç miktarına geçer
    setMesaj(''); setEk((x) => x.includes(u.id) ? x : [...x, u.id])
    odak.current = u.id; setAra(''); setAcik(false); setVurgu(0)
  }
  const aramaTusu = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAcik(true); if (bulunan.length) setVurgu((v) => (v + (e.key === 'ArrowDown' ? 1 : bulunan.length - 1)) % bulunan.length) }
    if (e.key === 'Enter' && bulunan[vurgu]) { e.preventDefault(); sec(bulunan[vurgu]) }
    if (e.key === 'Escape') setAcik(false)
  }

  const sayi = (id: number, a: Alan) => hesapla(adet[`${id}-${a}`] ?? '') ?? 0
  const yaz = (id: number, a: Alan, v: string) => { setMesaj(''); setAdet((x) => ({ ...x, [`${id}-${a}`]: v })) }
  const varMi = (m: Mevcut | null, u: Urun, a: 'dolu' | 'arizali') => ((u.takip || a === 'dolu') && m ? m[u.id]?.[a] ?? 0 : null)
  const asan = (u: Urun, a: 'dolu' | 'arizali') => { const v = varMi(cikisVar, u, a); return v != null && sayi(u.id, a) > v }
  const tutar = (u: Urun) => u.fiyat * sayi(u.id, 'dolu')
  const toplamAdet = satirlar.reduce((t, u) => t + sayi(u.id, 'dolu') + sayi(u.id, 'arizali'), 0)
  const toplam = satirlar.reduce((t, u) => t + tutar(u), 0)
  const temizle = () => { setAdet({}); setEk([]); setAciklama(''); setHata('') }
  const sil = (u: Urun) => { setAdet(({ [`${u.id}-dolu`]: _d, [`${u.id}-arizali`]: _a, ...x }) => x); setEk((x) => x.filter((y) => y !== u.id)) }

  const kaydet = async () => {
    setHata(''); setMesaj('')
    if (!cikis || !giris) { setHata('Depodan ve Depoya alanlarını seçin.'); return }
    if (cikis === giris) { setHata('Depodan ve Depoya aynı depo olamaz.'); return }
    const gonder: { urun_id: number; durum: Alan; miktar: number }[] = []
    for (const u of satirlar) for (const [a, ad] of ALANLAR) {
      const m = adet[`${u.id}-${a}`]?.trim()
      if (!m) continue
      const n = hesapla(m)
      if (n == null) { setHata(`${u.ad} için ${ad.toLocaleLowerCase('tr-TR')} miktarı hatalı: "${m}"`); return }
      if (n > 0) gonder.push({ urun_id: u.id, durum: a, miktar: n })
    }
    if (!gonder.length) { setHata('En az bir ürüne miktar yazın.'); return }
    const eksi = satirlar.flatMap((u) => (['dolu', 'arizali'] as const).filter((a) => asan(u, a)).map((a) => `${u.ad} (${DURUM_KISA[a]}): depoda ${varMi(cikisVar, u, a)}, fişte ${sayi(u.id, a)}`))
    if (eksi.length && !confirm(`Çıkan depoda yeterli görünmüyor, fiş kaydedilirse eksiye düşer:\n\n${eksi.join('\n')}\n\nYine de kaydedilsin mi?`)) return
    setBekle(true)
    const { data, error } = await sb.rpc('depo_hareket_ekle', { p: { tur: 'transfer', gun, depo_id: cikis, karsi_depo_id: giris, aciklama: aciklama.trim(), satirlar: gonder } })
    if (error) { setBekle(false); hataKaydet(error); setHata(hataMetni(error)); return }
    const no = await sb.from('stok_hareket').select('id').eq('grup', data as string).order('id').limit(1)
    setBekle(false); temizle(); setTazele((x) => x + 1)
    setMesaj(`Fiş kaydedildi${no.data?.[0] ? ` · evrak no ${no.data[0].id}` : ''} · ${depolar.find((d) => d.id === cikis)?.ad} → ${depolar.find((d) => d.id === giris)?.ad} · ${gonder.reduce((t, x) => t + x.miktar, 0)} adet`)
  }
  const depoSec = (v: number | '', set: (x: number | '') => void, ad: string) => (
    <select className="k-kutu" value={v} onChange={(e) => { setMesaj(''); set(Number(e.target.value) || '') }} aria-label={ad}>
      <option value="">Seçin</option>
      {(['ana', 'arac', 'plasiyer'] as const).map((t) => (
        <optgroup key={t} label={t === 'ana' ? 'Ana depo' : t === 'arac' ? 'Araçlar' : 'Plasiyer depoları'}>
          {depolar.filter((x) => x.tur === t).map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
        </optgroup>
      ))}
    </select>
  )
  const salt = (v: string, ad: string) => <input className="k-kutu salt" readOnly value={v} aria-label={ad} />
  const mevcutYaz = (n: number | null) => n == null ? '' : <span style={n < 0 ? { color: '#B91C1C', fontWeight: 700 } : undefined}>{n.toLocaleString('tr-TR')}</span>
  const miktarKutu = (u: Urun, a: 'dolu' | 'arizali') => (
    <input ref={a === 'dolu' ? (e) => { kutular.current[u.id] = e } : undefined} className={`k-kutu ${asan(u, a) ? 'asan' : ''}`} inputMode="numeric" value={adet[`${u.id}-${a}`] ?? ''} aria-label={`${u.ad} ${a === 'dolu' ? 'miktar' : 'arızalı'}`}
      title={asan(u, a) ? `Çıkan depoda ${varMi(cikisVar, u, a)} var` : undefined} onFocus={(e) => e.target.select()} onChange={(e) => yaz(u.id, a, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); aramaKutusu.current?.focus() } }} />
  )

  return (
    <div className="k-fis-govde" hidden={gizli}>
      <div className="k-fis-ust">
        <label>Tarih</label><input type="date" className="k-kutu" value={gun} min={gunIst(6)} max={gunIst()} onChange={(e) => e.target.value && setGun(e.target.value)} aria-label="Tarih" />
        <label>İşlem</label>{salt('TRANSFER', 'İşlem')}
        <label>Depodan</label>{depoSec(cikis, setCikis, 'Depodan')}
        <label>Kullanıcı</label>{salt(kullanici, 'Kullanıcı')}
        <label>Evrak No</label>{salt('Kaydedince verilir', 'Evrak No')}
        <label>Şube Adı</label>{salt('KÜRKÇÜ TİCARET', 'Şube Adı')}
        <label>Depoya</label>{depoSec(giris, setGiris, 'Depoya')}
        <label>Evrak Açıklama</label><input className="k-kutu" value={aciklama} onChange={(e) => setAciklama(e.target.value)} placeholder="Örn. plaka, şoför" aria-label="Evrak Açıklama" />
      </div>
      <div className="k-fis-ara">
        <div style={{ position: 'relative', width: 380 }}>
          <input ref={aramaKutusu} className="k-kutu" placeholder="Stok Ara: ürün adı ya da kodu" aria-label="Stok Ara" autoComplete="off" value={ara} onFocus={() => setAcik(true)} onBlur={() => setAcik(false)} onChange={(e) => { setAra(e.target.value); setVurgu(0); setAcik(true) }} onKeyDown={aramaTusu} />
          {acik && <div className="k-sonuclar k-stok" onMouseDown={(e) => e.preventDefault()}>
            {bulunan.map((u, i) => (
              <Fragment key={u.id}>
                {u.grup !== bulunan[i - 1]?.grup && <div className="k-stok-grup">{u.grup}</div>}
                <button className={i === vurgu ? 'vurgu' : ''} ref={(e) => { if (i === vurgu) e?.scrollIntoView({ block: 'nearest' }) }} onClick={() => sec(u)}><b>{u.kod}</b> {u.ad}{ek.includes(u.id) && <i>✓ fişte</i>}</button>
              </Fragment>
            ))}
            {!bulunan.length && <p>Bu isimde stok yok.</p>}
          </div>}
        </div>
      </div>
      {hata && <div className="k-mesaj hata">{hata}</div>}
      {mesaj && <div className="k-mesaj tamam" role="status">✓ {mesaj}</div>}
      <div className="k-liste">
        <table className="k-tablo k-fis-tablo">
          <thead>
            <tr><th colSpan={3} /><th colSpan={2} className="cizgi">Mevcut Güncel Miktarlar</th><th colSpan={6} className="cizgi" /></tr>
            <tr><th style={{ width: 46 }}>NO</th><th>Stok Kodu</th><th className="sol">Stok Adı</th><th className="cizgi">Çıkan Depo</th><th>Giden Depo</th><th className="cizgi">Fiş Miktar</th><th>Arızalı</th><th>Fiş Birim</th><th>Fiş B. Fiyatı</th><th>Tutar</th><th>İşlem</th></tr>
          </thead>
          <tbody>
            {!satirlar.length && <tr><td colSpan={11} style={{ padding: 18 }}>{urunler.length ? "Stok Ara'dan ürün seçin ya da adını yazıp Enter'a basın." : 'Yükleniyor…'}</td></tr>}
            {BOLUM.map(([b, ad]) => {
              const l = satirlar.filter((u) => u.bolum === b)
              return !l.length ? null : <Fragment key={b}>
                <tr className="k-bolum"><td colSpan={11}>{ad}</td></tr>
                {l.map((u) => (
                  <tr key={u.id} className={sayi(u.id, 'dolu') || sayi(u.id, 'arizali') ? 'secili' : ''}>
                    <td>{satirlar.indexOf(u) + 1}</td><td>{u.kod}</td><td className="sol">{u.ad}</td>
                    <td>{mevcutYaz(varMi(cikisVar, u, 'dolu'))}</td><td>{mevcutYaz(varMi(girisVar, u, 'dolu'))}</td>
                    <td>{miktarKutu(u, 'dolu')}</td><td>{u.takip && miktarKutu(u, 'arizali')}</td>
                    <td>{u.birim}</td><td>{u.fiyat.toLocaleString('tr-TR')}</td><td>{tutar(u) ? <b>{tl(tutar(u))}</b> : ''}</td>
                    <td><button className="k-btn kirmizi" onClick={() => sil(u)} aria-label={`${u.ad} sil`}>Sil</button></td>
                  </tr>
                ))}
              </Fragment>
            })}
          </tbody>
        </table>
      </div>
      <div className="k-toplam k-fis-toplam"><span>Toplamlar</span><span>{toplamAdet.toLocaleString('tr-TR')} adet</span><b>{toplam.toLocaleString('tr-TR', { minimumFractionDigits: 2 })}</b>
        <button className="k-btn kirmizi" disabled={!toplamAdet && !aciklama && !ek.length} onClick={temizle}>Temizle</button>
        <button className="k-btn yesil" disabled={bekle || !toplamAdet} onClick={kaydet}>✓ {bekle ? 'Kaydediliyor…' : 'Fişi Kaydet'}</button></div>
    </div>
  )
}
