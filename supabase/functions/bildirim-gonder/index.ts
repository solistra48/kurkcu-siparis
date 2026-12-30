// Sipariş / arıza plasiyere düşünce ya da müşteri tekrar arayınca (uyari_id) o plasiyeri dinleyen telefonlara Firebase (FCM) bildirimi gönderir.
// Veritabanı tetikleyicisi çağırır; FCM_SERVICE_ACCOUNT gizli değeri Firebase hizmet hesabı JSON'udur.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { importPKCS8, SignJWT } from 'npm:jose@5'

let erisim: { token: string; bitis: number } | null = null
async function googleToken(sa: { client_email: string; private_key: string }) {
  if (erisim && erisim.bitis > Date.now() + 60_000) return erisim.token
  const anahtar = await importPKCS8(sa.private_key, 'RS256')
  const jwt = await new SignJWT({ scope: 'https://www.googleapis.com/auth/firebase.messaging' })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(sa.client_email).setAudience('https://oauth2.googleapis.com/token')
    .setIssuedAt().setExpirationTime('1h').sign(anahtar)
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) })
  const j = await r.json()
  if (!r.ok) throw new Error(`Google token alınamadı: ${JSON.stringify(j)}`)
  erisim = { token: j.access_token, bitis: Date.now() + j.expires_in * 1000 }
  return erisim.token
}

Deno.serve(async (req) => {
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: dogru } = await sb.rpc('yedek_anahtar_dogru', { anahtar: req.headers.get('x-yedek-anahtar') ?? '' })
  if (!dogru) return new Response('yetkisiz', { status: 401 })
  const log = (olay: string, ayrinti: unknown) => sb.from('bildirim_log').insert({ olay, ayrinti, kullanici: null })
  try {
    const ham = Deno.env.get('FCM_SERVICE_ACCOUNT')
    if (!ham) { await log('fcm_ayarsiz', {}); return Response.json({ tamam: false, sebep: 'FCM_SERVICE_ACCOUNT yok' }) }
    const sa = JSON.parse(ham)
    const { siparis_id, uyari_id, mola_plasiyer, adet, geri, mesaj_id } = await req.json()
    // Yemek molası bitti: biriken siparişler için tek bildirim
    if (mola_plasiyer) {
      const { data: cihazlar } = await sb.from('cihaz_token').select('token, surum').eq('plasiyer_id', mola_plasiyer)
      if (!cihazlar?.length) { await log('fcm_cihaz_yok', { mola: true, plasiyer: mola_plasiyer }); return Response.json({ tamam: true, gonderilen: 0 }) }
      const t = await googleToken(sa)
      let n = 0
      for (const { token, surum } of cihazlar) {
        const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
          method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: { token, notification: { title: 'Yeni siparişler', body: `Size gönderilecek ${adet} sipariş var.` }, data: { tip: 'mola' },
            android: { priority: 'HIGH', notification: { channel_id: surum >= 2 ? 'tekrar_arp' : 'siparis', sound: surum >= 2 ? 'arp' : 'default', tag: 'mola', default_vibrate_timings: true } } } }),
        })
        if (r.ok) n++
        else {
          const hata = await r.text()
          if (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(hata)) await sb.from('cihaz_token').delete().eq('token', token)
          await log('fcm_hata', { mola: true, durum: r.status, hata: hata.slice(0, 300) })
        }
      }
      await log('fcm_gonderildi', { mola: true, plasiyer: mola_plasiyer, adet, gonderilen: n, cihaz: cihazlar.length })
      return Response.json({ tamam: true, gonderilen: n })
    }
    // Merkezden plasiyere tek yönlü mesaj
    if (mesaj_id) {
      const { data: ms } = await sb.from('plasiyer_mesaj').select('id, plasiyer_id, metin').eq('id', mesaj_id).single()
      if (!ms) return Response.json({ tamam: true, gonderilen: 0 })
      const { data: cihazlar } = await sb.from('cihaz_token').select('token, surum').eq('plasiyer_id', ms.plasiyer_id)
      if (!cihazlar?.length) { await log('fcm_cihaz_yok', { mesaj_id, plasiyer: ms.plasiyer_id }); return Response.json({ tamam: true, gonderilen: 0 }) }
      const t = await googleToken(sa)
      let n = 0
      for (const { token, surum } of cihazlar) {
        const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
          method: 'POST', headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: { token, notification: { title: '📢 Merkezden mesaj', body: ms.metin }, data: { tip: 'mesaj', mesaj_id: String(ms.id) },
            android: { priority: 'HIGH', notification: { channel_id: surum >= 2 ? 'tekrar_arp' : 'siparis', sound: surum >= 2 ? 'arp' : 'default', tag: `mesaj-${ms.id}`, default_vibrate_timings: true } } } }),
        })
        if (r.ok) n++
        else {
          const hata = await r.text()
          if (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(hata)) await sb.from('cihaz_token').delete().eq('token', token)
          await log('fcm_hata', { mesaj_id, durum: r.status, hata: hata.slice(0, 300) })
        }
      }
      await log('fcm_gonderildi', { mesaj_id, plasiyer: ms.plasiyer_id, gonderilen: n, cihaz: cihazlar.length })
      return Response.json({ tamam: true, gonderilen: n })
    }
    const { data: s } = await sb.from('siparis').select('id, tip, durum, avans, olusturuldu, notlar, plasiyer_id, musteri:musteri_id(ad, soyad, unvan), satirlar:siparis_satir(adet, urun:urun_id(ad))').eq('id', siparis_id).single()
    // Teslim ya da iptal edilmişse bildirim gitmez (Mağaza Satış siparişi aynı anda teslim edilir)
    if (s && !['yeni', 'yolda'].includes(s.durum)) return Response.json({ tamam: true, gonderilen: 0 })
    if (!s?.plasiyer_id) return Response.json({ tamam: true, gonderilen: 0 })
    const { data: tokenlar } = await sb.from('cihaz_token').select('token, surum').eq('plasiyer_id', s.plasiyer_id)
    if (!tokenlar?.length) { await log('fcm_cihaz_yok', { siparis_id, plasiyer: s.plasiyer_id }); return Response.json({ tamam: true, gonderilen: 0 }) }
    const m = s.musteri as { ad: string | null; soyad: string | null; unvan: string | null } | null
    const ad = [m?.ad, m?.soyad].filter(Boolean).join(' ') || m?.unvan || ''
    const urunler = ((s.satirlar ?? []) as { adet: number; urun: { ad: string } | null }[]).map((x) => `${Number(x.adet)} × ${x.urun?.ad ?? ''}`).join(', ')
    const dk = Math.max(0, Math.round((Date.now() - new Date(s.olusturuldu).getTime()) / 60000))
    const baslik = uyari_id ? `📞 Müşteri tekrar aradı · ${ad}` : s.tip === 'ariza' ? `⚠ Yeni arıza kaydı · ${ad}` : geri ? `↩ Teslim geri alındı, yeniden bekliyor · ${ad}` : `Yeni sipariş · ${ad}`
    const icerik = s.tip === 'ariza' ? (s.notlar ?? '') : `${s.avans ? '⚠ FATURA İSTER: kartı AVANS çekin, nakitse CARİ FİŞİ yazın · ' : ''}${urunler || ad}`
    const metin = (uyari_id ? `${dk < 1440 ? `${dk} dakikadır bekliyor · ` : ''}${icerik}` : icerik).slice(0, 200)
    const erisimToken = await googleToken(sa)
    let gonderilen = 0
    // Yeni APK'da (sürüm 2+) her türün kendi sesi var: yeni sipariş/arıza arp (tekrar_arp kanalı), tekrar arayan su damlası (siparis_su kanalı). Kanal kimlikleri MainActivity ile aynı olmalı
    for (const { token, surum } of tokenlar) {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST', headers: { Authorization: `Bearer ${erisimToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { token, notification: { title: baslik, body: metin }, data: { siparis_id: String(s.id), tip: uyari_id ? 'tekrar' : s.tip },
          android: { priority: 'HIGH', notification: { channel_id: surum >= 2 ? (uyari_id ? 'siparis_su' : 'tekrar_arp') : 'siparis', sound: surum >= 2 ? (uyari_id ? 'su_damlasi' : 'arp') : 'default', tag: uyari_id ? `tekrar-${uyari_id}` : `siparis-${s.id}`, default_vibrate_timings: true } } } }),
      })
      if (r.ok) gonderilen++
      else {
        const hata = await r.text()
        if (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(hata)) await sb.from('cihaz_token').delete().eq('token', token)
        await log('fcm_hata', { siparis_id, durum: r.status, hata: hata.slice(0, 300) })
      }
    }
    await log('fcm_gonderildi', { siparis_id, ...(uyari_id ? { uyari_id } : {}), gonderilen, cihaz: tokenlar.length })
    return Response.json({ tamam: true, gonderilen })
  } catch (e) {
    await log('fcm_istisna', { hata: String(e) })
    return Response.json({ tamam: false, hata: String(e) }, { status: 500 })
  }
})
