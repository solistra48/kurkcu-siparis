import { useCallback, useEffect, useMemo, useState } from 'react'
import { sb } from '../lib/supabase'
import { hataMetni, saat, tarih } from '../lib/format'
import './klasik.css'
import './kullanicilar.css'

type Kisi = { user_id: string; ad: string; rol: string; plasiyer_id: number | null; aktif: boolean; kullanici: string; son_giris: string | null; telefon: string | null; departman: string | null; musteri_arama: boolean; depocu?: boolean; depo_giris?: boolean }
type Pl = { id: number; ad: string; depo_id: number | null; telefon: string | null; tur: string; aktif: boolean }
type Dp = { id: number; ad: string; tur: string; aktif: boolean }
const ROL: Record<string, string> = { plasiyer: 'Plasiyer', tahsilatci: 'Tahsilatçı', yonetici: 'Müdür' }
// Tahsilatçı da telefon kullanıcısıdır (rol plasiyer); farkı bağlı olduğu kaydın türüdür, telefondaki menü ona göre açılır
const yetkiBul = (rol: string, p?: Pl) => (rol === 'plasiyer' && p?.tur === 'tahsilatci' ? 'tahsilatci' : rol)
const DEPARTMAN = ['TESLİMAT', 'DEPOCU', 'MUHASEBE', 'MÜDÜR', 'TAHSİLAT', 'DÜKKAN']
const sade = (v: string) => v.trim().replace(/\s+/g, ' ').toLocaleUpperCase('tr-TR')
const sadeKullanici = (v: string) => v.toLocaleLowerCase('tr-TR').replace(/[çğıöşü]/g, (h) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[h] ?? h).replace(/[^a-z0-9._-]/g, '')

async function personelIslem(b: Record<string, unknown>) {
  const { data, error } = await sb.functions.invoke('personel-yonet', { body: b })
  if (error) {
    let m = error.message
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.hata) m = j.hata } catch { /* */ }
    throw new Error(m)
  }
  if (data?.hata) throw new Error(data.hata)
  return data
}

// MAVA'daki Kullanıcılar sayfasının düzeni
export default function Kullanicilar() {
  const [liste, setListe] = useState<Kisi[] | null>(null)
  const [pl, setPl] = useState<Pl[]>([])
  const [dp, setDp] = useState<Dp[]>([])
  const [q, setQ] = useState('')
  const [sirala, setSirala] = useState({ k: 'ad', ters: false })
  const [secili, setSecili] = useState('')
  const [pencere, setPencere] = useState<Kisi | 'yeni' | null>(null)
  const [mesaj, setMesaj] = useState<{ t: 'tamam' | 'hata'; m: string } | null>(null)
  const yukle = useCallback(() => {
    personelIslem({ islem: 'liste' }).then((d) => setListe(d as Kisi[]), (e) => { setMesaj({ t: 'hata', m: hataMetni(e) }); setListe((l) => l ?? []) })
    sb.from('plasiyer').select('id, ad, depo_id, telefon, tur, aktif').order('ad').then(({ data }) => setPl((data ?? []) as Pl[]))
    sb.from('depo').select('id, ad, tur, aktif').order('ad').then(({ data }) => setDp((data ?? []) as Dp[]))
  }, [])
  useEffect(yukle, [yukle])

  const plas = (k: Kisi) => pl.find((p) => p.id === k.plasiyer_id)
  const kolonlar: { k: string; ad: string; deger: (x: Kisi) => string; sira?: (x: Kisi) => string }[] = [
    { k: 'ad', ad: 'Adı & Soyadı', deger: (x) => x.ad.toLocaleUpperCase('tr-TR') },
    { k: 'departman', ad: 'Departman', deger: (x) => x.departman ?? '' },
    { k: 'tel', ad: 'Tel', deger: (x) => x.telefon ?? plas(x)?.telefon ?? '' },
    { k: 'kullanici', ad: 'Kullanıcı Adı', deger: (x) => x.kullanici },
    { k: 'yetki', ad: 'Yetki', deger: (x) => ROL[yetkiBul(x.rol, plas(x))] ?? x.rol },
    { k: 'depo', ad: 'Depo', deger: (x) => dp.find((d) => d.id === plas(x)?.depo_id)?.ad ?? '' },
    { k: 'arama', ad: 'Ekstre Yetkisi', deger: (x) => (x.rol !== 'plasiyer' || x.musteri_arama ? 'Açık' : 'Kapalı') },
    { k: 'depocu', ad: 'Depocu', deger: (x) => (x.rol === 'plasiyer' && x.depocu ? (x.depo_giris ? 'İzler + Girer' : 'İzler') : '') },
    { k: 'son', ad: 'Son Giriş', deger: (x) => (x.son_giris ? `${tarih(x.son_giris)} ${saat(x.son_giris)}` : 'Hiç girmedi'), sira: (x) => x.son_giris ?? '' },
  ]
  const kol = kolonlar.find((c) => c.k === sirala.k)!
  const gorunen = (liste ?? []).filter((x) => sade(q).split(' ').every((s) => kolonlar.some((c) => sade(c.deger(x)).includes(s))))
    .sort((a, b) => Number(b.aktif) - Number(a.aktif) || (kol.sira ?? kol.deger)(a).localeCompare((kol.sira ?? kol.deger)(b), 'tr') * (sirala.ters ? -1 : 1))
  const aramaDegis = (x: Kisi) => yap({ islem: 'guncelle', user_id: x.user_id, musteri_arama: !x.musteri_arama }, `${x.ad}: ekstre yetkisi ${x.musteri_arama ? 'kapatıldı' : 'açıldı'}.`)
  const yap = async (b: Record<string, unknown>, basari: string) => { try { await personelIslem(b); setMesaj({ t: 'tamam', m: basari }) } catch (e) { setMesaj({ t: 'hata', m: hataMetni(e) }) } yukle() }

  return (
    <main className="klasik k-tam k-yonetim ku-sayfa">
      <div className="k-baslik">Kullanıcılar</div>
      <div className="k-arac">
        <label className="k-ara">ARA: <input className="k-kutu" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <button className="k-btn mavi" onClick={() => setPencere('yeni')}>Yeni Kullanıcı Ekle</button>
      </div>
      {mesaj && <div className={`k-mesaj ${mesaj.t}`} role="status" onClick={() => setMesaj(null)}>{mesaj.m}</div>}
      <div className="k-liste">
        <table className="k-tablo ku-tablo">
          <thead><tr>{kolonlar.map((c) => <th key={c.k} aria-sort={sirala.k === c.k ? (sirala.ters ? 'descending' : 'ascending') : undefined}><button onClick={() => setSirala((s) => ({ k: c.k, ters: s.k === c.k ? !s.ters : false }))}>{c.ad}{sirala.k === c.k ? (sirala.ters ? ' ▼' : ' ▲') : ''}</button></th>)}<th>İşlemler</th></tr></thead>
          <tbody>
            {gorunen.map((x) => <tr key={x.user_id} className={`tikla ${secili === x.user_id ? 'secili' : ''} ${x.aktif ? '' : 'pasif'}`} onClick={() => setSecili(x.user_id)} onDoubleClick={() => setPencere(x)}>
              {kolonlar.map((c) => <td key={c.k}>{c.k === 'arama' && x.rol === 'plasiyer' ? <button className={`ku-arama ${x.musteri_arama ? 'acik' : ''}`} role="switch" aria-checked={x.musteri_arama} aria-label={`${x.ad} ekstre yetkisi`} title={x.musteri_arama ? 'Kapatmak için tıklayın' : 'Açmak için tıklayın'} onClick={(e) => { e.stopPropagation(); void aramaDegis(x) }} onDoubleClick={(e) => e.stopPropagation()}><i />{c.deger(x)}</button> : c.deger(x)}{c.k === 'ad' && !x.aktif && <span className="etiket kirmizi" style={{ marginLeft: 8 }}>Kapalı</span>}</td>)}
              <td className="ku-islem">
                <button title="Düzenle" aria-label={`${x.ad} düzenle`} onClick={() => setPencere(x)}>✎</button>
                {x.aktif ? <button className="sil" title="Girişini kapat (kayıtları silinmez)" aria-label={`${x.ad} girişini kapat`} onClick={() => confirm(`${x.ad} artık programa giremeyecek. Kayıtları silinmez, istediğiniz zaman yeniden açabilirsiniz.\n\nKapatılsın mı?`) && yap({ islem: 'guncelle', user_id: x.user_id, aktif: false }, `${x.ad} kapatıldı, artık giriş yapamaz.`)}>✕</button>
                  : <button title="Girişini yeniden aç" aria-label={`${x.ad} girişini aç`} onClick={() => yap({ islem: 'guncelle', user_id: x.user_id, aktif: true }, `${x.ad} yeniden açıldı.`)}>↺</button>}
              </td>
            </tr>)}
            {!gorunen.length && <tr><td colSpan={kolonlar.length + 1} style={{ padding: 18 }}>{liste ? 'Kullanıcı bulunamadı.' : 'Yükleniyor…'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="k-toplam"><span>{gorunen.length} kullanıcı</span></div>
      {pencere && liste && <KullaniciTanimla k={pencere === 'yeni' ? null : pencere} liste={liste} pl={pl} dp={dp} kapat={() => setPencere(null)} bitti={(m) => { setPencere(null); setMesaj({ t: 'tamam', m }); yukle() }} />}
    </main>
  )
}

function KullaniciTanimla({ k, liste, pl, dp, kapat, bitti }: { k: Kisi | null; liste: Kisi[]; pl: Pl[]; dp: Dp[]; kapat: () => void; bitti: (m: string) => void }) {
  const bol = (k?.ad ?? '').trim().split(/\s+/)
  const kendi = pl.find((p) => p.id === k?.plasiyer_id)
  const [y, setY] = useState({ adi: bol.length > 1 ? bol.slice(0, -1).join(' ') : bol[0], soyadi: bol.length > 1 ? bol[bol.length - 1] : '', telefon: k?.telefon ?? kendi?.telefon ?? '', kullanici: k?.kullanici ?? '', sifre: '',
    departman: k?.departman ?? '', rol: k ? yetkiBul(k.rol, kendi) : 'plasiyer', depo: String(kendi?.depo_id ?? ''), plasiyer: String(k?.plasiyer_id ?? ''), arama: k?.musteri_arama ?? false, depocu: k?.depocu ?? false, giris: k?.depo_giris ?? false })
  const [elle, setElle] = useState(!!k)
  const [hata, setHata] = useState('')
  const [mesgul, setMesgul] = useState(false)
  const yaz = (a: Partial<typeof y>) => { setHata(''); setY((o) => ({ ...o, ...a, ...(!elle && a.adi != null ? { kullanici: sadeKullanici(a.adi.trim().split(/\s+/)[0]) } : {}) })) }
  const ad = `${y.adi} ${y.soyadi}`.trim().replace(/\s+/g, ' ')
  const tahsilatci = y.rol === 'tahsilatci', plasiyerMi = y.rol === 'plasiyer' || tahsilatci
  const bos = useMemo(() => pl.filter((p) => p.aktif && !liste.some((x) => x.plasiyer_id === p.id && x.user_id !== k?.user_id)), [pl, liste, k]) // girişi olmayan plasiyer kayıtları
  const secilen = pl.find((p) => String(p.id) === y.plasiyer) ?? (plasiyerMi ? bos.find((p) => sade(p.ad) === sade(ad)) : undefined)
  const kaydet = async () => {
    if (mesgul) return
    if (ad.length < 2) return setHata('Adını yazın.')
    if (y.kullanici.length < 2) return setHata('Kullanıcı adı yazın.')
    if (liste.some((x) => x.kullanici === y.kullanici && x.user_id !== k?.user_id)) return setHata(`"${y.kullanici}" kullanıcı adı başkasında var.`)
    if (k ? y.sifre && y.sifre.length < 6 : y.sifre.length < 6) return setHata('Şifre en az 6 karakter olmalı.')
    if (plasiyerMi && !secilen && pl.some((p) => sade(p.ad) === sade(ad))) return setHata(`${ad} adlı plasiyerin zaten girişi var.`)
    if (plasiyerMi && !tahsilatci && !y.depo && !confirm(`${ad} için depo seçilmedi. Deposu olmayan plasiyerle satış yapılamaz.\n\nYine de kaydedilsin mi?`)) return
    setMesgul(true); setHata('')
    let id = plasiyerMi ? secilen?.id ?? null : k?.plasiyer_id ?? null, yeniAcildi = false
    const depo = tahsilatci ? null : Number(y.depo) || null, tur = tahsilatci ? 'tahsilatci' : secilen?.tur === 'arac' ? 'arac' : 'plasiyer', telefon = y.telefon.trim() || null
    try {
      if (plasiyerMi && !id) {
        const { data, error } = await sb.from('plasiyer').insert({ ad, depo_id: depo, telefon, tur }).select('id').single()
        if (error) throw error
        id = data.id; yeniAcildi = true
      }
      const ortak = { ad, rol: plasiyerMi ? 'plasiyer' : y.rol, plasiyer_id: id, telefon: y.telefon, departman: y.departman, musteri_arama: plasiyerMi && y.arama, depocu: plasiyerMi && !tahsilatci && y.depocu, depo_giris: plasiyerMi && !tahsilatci && y.depocu && y.giris }
      if (k) await personelIslem({ islem: 'guncelle', user_id: k.user_id, ...ortak, ...(y.kullanici !== k.kullanici ? { kullanici: y.kullanici } : {}), ...(y.sifre ? { sifre: y.sifre } : {}) })
      else await personelIslem({ islem: 'ekle', kullanici: y.kullanici, sifre: y.sifre, ...ortak })
      if (plasiyerMi && id && !yeniAcildi && (secilen?.tur !== tur || secilen?.depo_id !== depo || (secilen?.telefon ?? null) !== telefon)) { const { error } = await sb.from('plasiyer').update({ depo_id: depo, telefon, tur }).eq('id', id); if (error) throw error }
      bitti(`${ad} kaydedildi.${!k || y.kullanici !== k.kullanici ? ` Giriş adı: ${y.kullanici}` : ''}${k && y.sifre ? ' Şifresi değişti.' : ''}`)
    } catch (e) {
      if (yeniAcildi) await sb.from('plasiyer').delete().eq('id', id!) // kullanıcı açılamadıysa yarım kayıt kalmasın
      setHata(hataMetni(e)); setMesgul(false)
    }
  }
  const dep = y.departman && !DEPARTMAN.includes(y.departman) ? [y.departman, ...DEPARTMAN] : DEPARTMAN
  return (
    <div className="pencere-arka">
      <div className="pencere ku-pencere" role="dialog" aria-label="Kullanıcı Tanımla" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); kapat() } }}>
        <header><h2>Kullanıcı Tanımla</h2><button className="k-btn beyaz" onClick={kapat}>Kapat</button></header>
        <div className="ku-ic">
          <div className="ku-alanlar">
            <label>ADI<input className="k-kutu" autoFocus value={y.adi} onChange={(e) => yaz({ adi: e.target.value })} /></label>
            <label>SOYADI<input className="k-kutu" value={y.soyadi} onChange={(e) => yaz({ soyadi: e.target.value })} /></label>
            <label>KULLANICI ADI<input className="k-kutu" autoComplete="off" value={y.kullanici} onChange={(e) => { setElle(true); yaz({ kullanici: sadeKullanici(e.target.value) }) }} /></label>
            <label>ŞİFRE<input className="k-kutu" type="password" autoComplete="new-password" placeholder={k ? 'Değişmeyecekse boş bırakın' : 'En az 6 karakter'} value={y.sifre} onChange={(e) => yaz({ sifre: e.target.value })} /></label>
            <label>TEL<input className="k-kutu" inputMode="tel" value={y.telefon} onChange={(e) => yaz({ telefon: e.target.value })} /></label>
            <label>DEPARTMAN<select className="k-kutu" value={y.departman} onChange={(e) => yaz({ departman: e.target.value, ...(e.target.value === 'DEPOCU' ? { depocu: true } : {}) })}><option value=""></option>{dep.map((d) => <option key={d}>{d}</option>)}</select></label>
            <label>YETKİ<select className="k-kutu" value={y.rol} onChange={(e) => yaz({ rol: e.target.value })}>{Object.entries(ROL).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>
            {plasiyerMi && !tahsilatci && <label>DEPO<select className="k-kutu" value={y.depo} onChange={(e) => yaz({ depo: e.target.value })}><option value="">Seçilmedi</option>{dp.filter((d) => (d.aktif && d.tur !== 'arac') || String(d.id) === y.depo).map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}</select></label>}
            {plasiyerMi && <label>{tahsilatci ? 'HESAP KAYDI' : 'PLASİYER KAYDI'}<select className="k-kutu" value={secilen ? String(secilen.id) : ''} onChange={(e) => { const p = pl.find((x) => String(x.id) === e.target.value); yaz({ plasiyer: e.target.value, ...(p ? { depo: String(p.depo_id ?? ''), telefon: y.telefon || (p.telefon ?? '') } : {}) }) }}><option value="">Yeni Açılsın</option>{bos.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>)}</select></label>}
          </div>
          {plasiyerMi && <label className="ku-tik"><input type="checkbox" checked={y.arama} onChange={(e) => yaz({ arama: e.target.checked })} /><span><b>Ekstre yetkisi</b><small>Açıksa bütün müşterilerin hesap ekstresine bakar. Kapalıysa o ekran çıkmaz; sipariş alması ve tahsilat girmesi etkilenmez.</small></span></label>}
          {plasiyerMi && !tahsilatci && <label className="ku-tik"><input type="checkbox" checked={y.depocu} onChange={(e) => yaz({ depocu: e.target.checked, ...(e.target.checked ? {} : { giris: false }) })} /><span><b>Depocu</b><small>Telefonunda Depo Yönetim çıkar, bütün depoların sayımını izler.</small></span></label>}
          {plasiyerMi && !tahsilatci && y.depocu && <label className="ku-tik ku-alt"><input type="checkbox" checked={y.giris} onChange={(e) => yaz({ giris: e.target.checked })} /><span><b>Depolara veri girebilsin</b><small>Bütün depoların sayımını girer ve düzeltir, ana deponun boşlarını yazar. Hesabı alınan deponun sayımını değiştiremez.</small></span></label>}
          {y.rol === 'yonetici' && <p className="ku-not">Müdür bütün sayfaları görür ve her şeyi yapabilir; kullanıcı ekleyip kapatabilir.</p>}
          {tahsilatci && <p className="ku-not">Tahsilatçı telefonda yalnız Tahsilat Listesi, Tahsilat, Hesap Ekstresi ve Kasa Raporu · Masraf ekranlarını görür. Sipariş ve depo ekranları çıkmaz.</p>}
          {plasiyerMi && !tahsilatci && <p className="ku-not">Plasiyer yalnız telefon ekranlarını ve kendi siparişlerini görür, bilgisayar sayfalarına giremez.</p>}
          {hata && <div className="uyari kirmizi" role="alert">{hata}</div>}
        </div>
        <footer><button className="k-btn turuncu" disabled={mesgul} onClick={kaydet}>{mesgul ? 'Kaydediliyor…' : 'Kaydet'}</button></footer>
      </div>
    </div>
  )
}
