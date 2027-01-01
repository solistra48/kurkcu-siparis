import YerSecimi from '../components/YerSecimi'
import { useEffect, useState, type ReactNode } from 'react'
import { sb } from '../lib/supabase'
import Tel from '../components/Tel'
import { tl, tarih, saat, telefonGoster, adSoyad, hataMetni, telefonMu, telefonYaz } from '../lib/format'
import { acikSemt, urunKisa, type SiparisDurumu } from '../lib/useSiparis'
import Ekstre from '../components/Ekstre'
import { EmanetUyari, useEmanetler } from '../components/Emanet'
import { BekleyenSiparisler } from '../components/BekleyenSiparis'
import BekleyenEtiketi from '../components/BekleyenEtiketi'
import { useBekleyenSayilari } from '../lib/bekleyenSayi'
import { ArizaPencere, ARIZA_RENK } from '../components/ArizaPencere'

const kaynakEtiket = { ozel: ['Özel fiyat', 'turuncu'], grup: ['Grup fiyatı', 'mavi'], normal: ['Normal', ''] } as const

export default function SiparisAl({ s: siparis, aktif, serit, iptal }: { s: SiparisDurumu; aktif: boolean; serit: ReactNode; iptal?: () => void }) {
  const {
    arama, setArama, sonuclar, araniyor, setGelenArama, musteri, musteriAc, bakiye, adresId, setAdresId, adres,
    fiyatlar, gecmis, bekleyen, sekme, setSekme, gruplar, sepet, satirlar, toplam, ekle, tekrarla,
    semtler, yer, setYer, plasiyerler, plasiyerId, secilecekler, digerVar, plasiyerSec, odeme, setOdeme, belge, setBelge, ileri, setIleri, dna, setDna,
    notlar, setNotlar, kayit, kaydet, aramaRef,
  } = siparis
  const bekleyenSayi = useBekleyenSayilari()
  const emanetler = useEmanetler([musteri?.id])
  const [yeniAcik, setYeniAcik] = useState(false)
  const [ekstreAcik, setEkstreAcik] = useState(false)
  const [arizaAcik, setArizaAcik] = useState(false)
  const [arizaMesaj, setArizaMesaj] = useState('')

  useEffect(() => {
    if (!aktif) return
    const tus = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) kaydet()
      if (e.key === 'Escape' && !yeniAcik && !ekstreAcik && !arizaAcik) iptal?.()
    }
    addEventListener('keydown', tus)
    return () => removeEventListener('keydown', tus)
  })

  return (
    <main className="sayfa">
      {serit}

      <div className="uc-kolon">
        {/* Sol: müşteri */}
        <section style={{ flex: '1 1 320px', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="kart">
            <input ref={aramaRef} autoFocus className="giris-kutu" placeholder="Telefon, isim, apartman ya da MAVA kodu" value={arama}
              onChange={(e) => { setGelenArama(null); setArama(e.target.value) }} aria-label="Müşteri ara" />
            {araniyor && <span className="soluk kucuk">Aranıyor…</span>}
            {sonuclar.length > 0 && (
              <div className="sonuclar">
                {sonuclar.map((s) => (
                  <button key={s.id} className="sonuc" onClick={() => musteriAc(s.id)}>
                    <span><b>{adSoyad(s)}</b><span className="soluk kucuk" style={{ display: 'block' }}>{telefonGoster(s.telefon)} · {s.semt ?? 'semt yok'} · {s.grup}</span>
                      <span className="soluk kucuk" style={{ display: 'block' }}>{s.adres}</span></span>
                    {!s.cari_verilir && <span className="etiket kirmizi">peşin</span>}
                  </button>
                ))}
              </div>
            )}
            {!musteri && arama.length >= 2 && !araniyor && sonuclar.length === 0 && (
              <button className="dugme" onClick={() => setYeniAcik(true)}>+ Yeni Müşteri Ekle</button>
            )}
          </div>

          {musteri && (
            <div className="kart">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <div><h1 style={{ fontSize: 22 }}>{adSoyad(musteri)}</h1><div className="soluk kucuk">MAVA kodu {musteri.mava_kodu ?? '—'}</div></div>
                <button className="dugme" style={{ color: 'var(--kirmizi)' }} onClick={iptal} title="Esc">Sipariş İptal</button>
              </div>
              <div className="etiketler">
                <span className="etiket mavi">Grup: {musteri.grup?.ad ?? 'NORMAL'}</span>
                {musteri.cari_verilir ? <span className="etiket yesil">Veresiye verilir</span> : <span className="etiket kirmizi">Cari verilmez · peşin</span>}
                {musteri.fatura_ister && <span className="etiket turuncu">Fatura ister</span>}
                {musteri.adresler.length > 1 && <span className="etiket">{musteri.adresler.length} adres</span>}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--zemin2)', borderRadius: 10, padding: '8px 10px' }}>
                <span className="soluk kucuk">Bakiye<b style={{ display: 'block', fontSize: 17, color: bakiye && bakiye > 0 ? 'var(--kirmizi)' : 'var(--yazi)' }}>{bakiye != null ? tl(bakiye) : '—'}</b></span>
                <button className="dugme" onClick={() => setEkstreAcik(true)}>Ekstre</button>
              </div>
              <EmanetUyari key={musteri.id} l={emanetler[musteri.id]} ad={adSoyad(musteri)} />
              {bekleyen.length > 0 && <BekleyenSiparisler idler={bekleyen.map((b) => b.id)} arayan={siparis.arayan} degisti={siparis.yenile} />}
              {musteri.adresler.length > 1 && (
                <select className="giris-kutu" value={adresId ?? ''} onChange={(e) => setAdresId(Number(e.target.value))} aria-label="Adres">
                  {musteri.adresler.map((a) => <option key={a.id} value={a.id}>{a.tip ?? 'Adres'} · {a.metin}</option>)}
                </select>
              )}
              {adres && (
                <div style={{ fontSize: 14, lineHeight: 1.5 }}>
                  <b>{adres.tip ? `${adres.tip} · ` : ''}</b>{adres.metin}
                  {(adres.apartman || adres.dis_kapi) && <div className="soluk">{[adres.apartman, adres.dis_kapi && `No ${adres.dis_kapi}`, adres.ic_kapi && `D ${adres.ic_kapi}`].filter(Boolean).join(' · ')}</div>}
                  {adres.tarif && <div className="soluk">Tarif: {adres.tarif}</div>}
                  <div style={{ display: 'flex', gap: 4 }}><YerSecimi semtler={semtler} yer={yer} sec={setYer} kapali={false} sinif="giris-kutu" /></div>
                </div>
              )}
              <div className="soluk kucuk">Telefon: {musteri.telefonlar.length ? musteri.telefonlar.map((t, i) => <span key={t.numara}>{i > 0 && ' · '}<Tel no={t.numara} /></span>) : '—'}</div>
              {gecmis.length > 0 && (
                <div style={{ fontSize: 13 }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>Son siparişler</div>
                  {gecmis.slice(0, 3).map((g) => (
                    <div key={g.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 0', borderTop: '1px solid var(--cizgi2)' }}>
                      <span>{tarih(g.olusturuldu)} · {g.satirlar.map((s) => `${urunKisa(s.urun?.ad ?? '')} ×${Number(s.adet)}`).join(', ')}</span>
                      <button className="dugme" style={{ padding: '3px 8px', fontSize: 12 }} onClick={() => tekrarla(g)}>Tekrarla</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Orta: ürünler */}
        <section className="kart" style={{ flex: '2 1 420px', minWidth: 0 }}>
          {!musteri ? <p className="soluk" style={{ margin: 0 }}>Önce müşteriyi seçin. Telefon çalınca müşteri kendiliğinden açılır.</p> : (
            <>
              <div className="secim" style={{ flexWrap: 'wrap' }}>
                {gruplar.map((g) => <button key={g} className={sekme === g ? 'acik' : ''} style={{ flex: '0 0 auto', borderRadius: 99, padding: '8px 14px' }} onClick={() => setSekme(g)}>{g}</button>)}
              </div>
              <div className="urunler">
                {fiyatlar.filter((f) => (f.grup ?? 'Diğer') === sekme).map((f) => {
                  const q = sepet[f.urun_id] ?? 0
                  const [et, renk] = kaynakEtiket[f.kaynak]
                  return (
                    <button key={f.urun_id} className={`urun ${q ? 'secili' : ''}`} onClick={() => ekle(f.urun_id)}>
                      <span className="ad">{urunKisa(f.ad)}</span>
                      <span><span className="fiyat">{tl(f.fiyat)}</span>{Number(f.fiyat) !== Number(f.normal_fiyat) && <s>{tl(f.normal_fiyat)}</s>}</span>
                      <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span className={`etiket ${renk}`}>{et}</span>{q > 0 && <b style={{ color: 'var(--vurgu)' }}>× {q}</b>}
                      </span>
                    </button>
                  )
                })}
              </div>
              <p className="soluk kucuk" style={{ margin: 0 }}>Fiyat sırası: müşteriye özel › grup › normal. Üstü çizili rakam normal fiyattır.</p>
            </>
          )}
        </section>

        {/* Sağ: sipariş */}
        <section className="kart" style={{ flex: '1 1 320px', maxWidth: 420 }}>
          <h2 style={{ fontSize: 17 }}>Sipariş</h2>
          {satirlar.length === 0 ? <p className="soluk kucuk" style={{ margin: 0 }}>Ürüne dokunarak ekleyin.</p> : (
            <table className="liste">
              <thead><tr><th>Ürün</th><th style={{ textAlign: 'center' }}>Adet</th><th className="sag">Tutar</th></tr></thead>
              <tbody>
                {satirlar.map(({ f, adet }) => (
                  <tr key={f.urun_id}>
                    <td>{urunKisa(f.ad)}<div className="soluk kucuk">{tl(f.fiyat)} / adet</div></td>
                    <td style={{ textAlign: 'center' }}><span className="adet">
                      <button aria-label="Azalt" onClick={() => ekle(f.urun_id, -1)}>−</button><b>{adet}</b><button aria-label="Artır" onClick={() => ekle(f.urun_id, 1)}>+</button>
                    </span></td>
                    <td className="sag"><b>{tl(Number(f.fiyat) * adet)}</b></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="toplam"><span>Toplam</span><b>{tl(toplam)}</b></div>

          <label className="alan"><span>PLASİYER <BekleyenEtiketi b={bekleyenSayi(plasiyerId)} /></span>
            <select className="giris-kutu" value={plasiyerId ?? ''} onChange={(e) => plasiyerSec(e.target.value)}>
              <option value="">— Seçin —</option>
              {secilecekler.map((p) => <option key={p.id} value={p.id}>{p.ad}{p.depo?.[0] ? ` · ${p.depo[0].ad} Deposu` : ' · Deposu Yok'}{bekleyenSayi(p.id)?.adet ? ` · ${bekleyenSayi(p.id)!.adet} bekleyen` : ''}</option>)}
              {digerVar && <option value="diger">Diğer Plasiyerler…</option>}
            </select>
          </label>

          <div className="alan" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>Ödeme
            <div className="secim">
              <button className={odeme === 'tahsil_edilecek' ? 'acik' : ''} onClick={() => setOdeme('tahsil_edilecek')}>Kapıda Tahsil</button>
              <button className={odeme === 'cari' ? 'acik' : ''} disabled={!musteri?.cari_verilir} onClick={() => setOdeme('cari')}>Cari (Veresiye)</button>
            </div>
            {musteri && !musteri.cari_verilir && <span className="kucuk" style={{ color: 'var(--kirmizi-yazi)', fontWeight: 400 }}>Cari verilmez: plasiyer tahsil etmeden sipariş kapanmaz.</span>}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>Belge
            <div className="secim">
              {(['belgesiz', 'yazarkasa', 'irsaliye', 'fatura'] as const).map((b) => (
                <button key={b} className={belge === b ? 'acik' : ''} onClick={() => setBelge(b)}>{{ belgesiz: 'Belgesiz', yazarkasa: 'YazarKasa', irsaliye: 'İrsaliye', fatura: 'Fatura' }[b]}</button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <label className="alan" style={{ flex: 1 }}>İLERİ TARİH
              <input className="giris-kutu" type="datetime-local" value={ileri} onChange={(e) => setIleri(e.target.value)} />
            </label>
            <label className="alan" style={{ flex: 1 }}>DNA ŞİFRESİ
              <input className="giris-kutu" value={dna} onChange={(e) => setDna(e.target.value)} placeholder="Milangaz kampanya" />
            </label>
          </div>
          <label className="alan">NOT
            <input className="giris-kutu" value={notlar} onChange={(e) => setNotlar(e.target.value)} placeholder="Örn. zile basmayın, arayın" />
          </label>

          {kayit.durum === 'hata' && <div className="uyari kirmizi">{kayit.mesaj}</div>}
          {arizaMesaj && <div className="uyari" style={{ background: 'var(--ariza-acik)', color: ARIZA_RENK }} onClick={() => setArizaMesaj('')}>{arizaMesaj}</div>}
          <button className="dugme ana buyuk" disabled={!musteri || satirlar.length === 0 || kayit.durum === 'kaydediliyor'} onClick={kaydet}>
            {kayit.durum === 'kaydediliyor' ? 'Kaydediliyor…' : 'Siparişi Kaydet (Ctrl+Enter)'}
          </button>
          <button className="dugme" style={{ borderColor: ARIZA_RENK, color: ARIZA_RENK, fontWeight: 700 }} disabled={!musteri} onClick={() => { setArizaMesaj(''); setArizaAcik(true) }}>Arıza Kaydı Oluştur</button>
          {gecmis[0] && <span className="soluk kucuk">Son sipariş {tarih(gecmis[0].olusturuldu)} {saat(gecmis[0].olusturuldu)}</span>}
        </section>
      </div>

      {musteri && arizaAcik && <ArizaPencere musteriId={musteri.id} musteriAd={adSoyad(musteri)} adresId={adresId} plasiyerId={plasiyerId} plasiyerler={plasiyerler} semttekiler={secilecekler}
        kapat={() => setArizaAcik(false)} bitti={(m) => { setArizaAcik(false); setArizaMesaj(m) }} />}
      {musteri && ekstreAcik && <Ekstre musteri={musteri} kapat={() => setEkstreAcik(false)} />}
      {yeniAcik && <YeniMusteri ilk={arama} kapat={() => setYeniAcik(false)} acildi={(id) => { setYeniAcik(false); musteriAc(id) }} />}
    </main>
  )
}

// Fatura isteyen müşterinin siparişleri Avans olarak gider
export function FaturaSecimi({ ister, sec }: { ister: boolean; sec: (v: boolean) => void }) {
  return (
    <div role="group" aria-label="Fatura" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, fontWeight: 600 }}>FATURA
      <div className="secim" style={{ maxWidth: 320 }}>
        <button type="button" className={ister ? '' : 'acik'} aria-pressed={!ister} onClick={() => sec(false)}>İstemez</button>
        <button type="button" className={ister ? 'acik' : ''} aria-pressed={ister} onClick={() => sec(true)}>İster</button>
      </div>
      {ister && <span className="soluk kucuk" style={{ fontWeight: 400 }}>Siparişleri kendiliğinden Avans olarak gider, plasiyere "fatura ister" uyarısı çıkar.</span>}
    </div>
  )
}

export function YeniMusteri({ ilk, kapat, acildi }: { ilk: string; kapat: () => void; acildi: (id: number) => void }) {
  const rakam = telefonMu(ilk) ? telefonYaz(ilk).replace(/\D/g, '') : ''
  const [f, setF] = useState({ ad: rakam ? '' : ilk, soyad: '', telefon: rakam, semt_id: '', grup_id: '', fatura_ister: '0', metin: '', tarif: '' })
  const [semtler, setSemtler] = useState<{ id: number; ad: string; aktif?: boolean }[]>([])
  const [gruplar, setGruplar] = useState<{ id: number; ad: string }[]>([])
  const [hata, setHata] = useState('')
  useEffect(() => {
    sb.from('semt').select('id, ad, aktif').order('ad').then(({ data }) => setSemtler(data ?? []))
    // Seçilmezse NORMAL: fiyatlar gruba göre geldiği için grupsuz müşteri kalmasın
    sb.from('musteri_grubu').select('id, ad').order('id').then(({ data }) => { setGruplar(data ?? []); const n = data?.find((x) => x.ad === 'NORMAL') ?? data?.[0]; if (n) setF((x) => ({ ...x, grup_id: x.grup_id || String(n.id) })) })
  }, [])
  const tel = telefonYaz(f.telefon).replace(/\D/g, ''), telTam = /^0\d{10}$/.test(tel)
  // Numara başka müşterideyse yeni kayıt açılmaz, o müşteriye geçilir
  const [sahip, setSahip] = useState<{ tel: string; l: { id: number; ad: string; semt: string | null; aktif: boolean }[] }>({ tel: '', l: [] })
  useEffect(() => {
    if (!telTam) return
    let iptal = false
    sb.rpc('numara_sahibi', { p_numara: tel }).then(({ data }) => { if (!iptal) setSahip({ tel, l: data ?? [] }) })
    return () => { iptal = true }
  }, [tel, telTam])
  const kayitli = telTam && sahip.tel === tel ? sahip.l : []
  const [bekle, setBekle] = useState(false)
  const kaydet = async () => {
    setHata('')
    if (!f.ad.trim()) return setHata('Ad gerekli.')
    if (tel && !telTam) return setHata('Telefon 11 haneli olmalı (0 ile başlayan).')
    const b = (s: string) => s.trim().toLocaleUpperCase('tr-TR')
    setBekle(true)
    const { data, error } = await sb.rpc('musteri_ekle', { p: { ...f, ad: b(f.ad), soyad: b(f.soyad), telefon: tel } })
    setBekle(false)
    if (error) return setHata(hataMetni(error))
    acildi(Number(data))
  }
  const alan = (k: keyof typeof f, etiket: string, ek?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="alan">{etiket}<input className="giris-kutu" value={f[k]} onChange={(e) => setF({ ...f, [k]: k === 'telefon' ? telefonYaz(e.target.value) : e.target.value })} {...ek} /></label>
  )
  return (
    <div className="pencere-arka" onClick={kapat}>
      <div className="pencere" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Yeni müşteri">
        <h2 style={{ fontSize: 18 }}>Yeni Müşteri</h2>
        <div style={{ display: 'flex', gap: 8 }}>{alan('ad', 'Ad', { autoFocus: true })}{alan('soyad', 'Soyad')}</div>
        {alan('telefon', 'Telefon', { inputMode: 'tel' })}
        {kayitli.length > 0 && <div className="uyari kirmizi" role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <b>Bu numara zaten kayıtlı. Yeni kayıt açılmaz.</b>
          {kayitli.map((k) => <div key={k.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}><span><b>{k.ad}</b>{k.semt ? ` · ${k.semt}` : ''}{k.aktif ? '' : ' (pasif)'}</span><button className="dugme ana" onClick={() => acildi(k.id)}>Bu Müşteriyi Aç</button></div>)}
        </div>}
        <label className="alan">MÜŞTERİ GRUBU
          <select className="giris-kutu" value={f.grup_id} onChange={(e) => setF({ ...f, grup_id: e.target.value })}>{gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}</select>
        </label>
        <label className="alan">SEMT
          <select className="giris-kutu" value={f.semt_id} onChange={(e) => setF({ ...f, semt_id: e.target.value })}>
            <option value="">— Seçin —</option>{acikSemt(semtler).map((s) => <option key={s.id} value={s.id}>{s.ad}</option>)}
          </select>
        </label>
        {alan('metin', 'Adres')}{alan('tarif', 'Tarif')}
        <FaturaSecimi ister={f.fatura_ister === '1'} sec={(v) => setF({ ...f, fatura_ister: v ? '1' : '0' })} />
        <span className="soluk kucuk">Yeni müşteri "cari verilmez" olarak açılır. Veresiye izni müşteri kartından verilir.</span>
        {hata && <div className="uyari kirmizi">{hata}</div>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="dugme" onClick={kapat}>Vazgeç</button><button className="dugme ana" disabled={bekle || kayitli.length > 0} onClick={kaydet}>Kaydet ve Aç</button>
        </div>
      </div>
    </div>
  )
}
