// Yönetici için personel/kullanıcı işlemleri: liste, ekle, şifre, güncelle (rol, plasiyer, aktif)
import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const cevap = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const eposta = (ad: string) => `${ad.trim().toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z0-9._-]/g, '')}@kurkcu.example`

const metin = (v: unknown) => String(v ?? '').trim().slice(0, 60) || null
const sayfalar = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((x) => /^[a-z]+(\/[a-z]+)?$/.test(x)).slice(0, 100) : null)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer /, '')
  const { data: u } = await admin.auth.getUser(jwt)
  if (!u.user) return cevap({ hata: 'Giriş gerekli' }, 401)
  const { data: ben } = await admin.from('personel').select('rol, aktif').eq('user_id', u.user.id).maybeSingle()
  if (ben?.rol !== 'yonetici' || !ben.aktif) return cevap({ hata: 'Bu işlemi sadece yönetici yapabilir' }, 403)

  try {
    const b = await req.json()
    if (b.islem === 'liste') {
      const [{ data: p }, { data: kullanicilar }] = await Promise.all([
        admin.from('personel').select('user_id, ad, rol, plasiyer_id, aktif, olusturuldu, telefon, departman, sayfalar, musteri_arama, depocu, depo_giris').order('olusturuldu'),
        admin.auth.admin.listUsers({ perPage: 1000 }),
      ])
      const e = new Map(kullanicilar.users.map((x) => [x.id, x]))
      return cevap((p ?? []).map((x) => ({ ...x, kullanici: e.get(x.user_id)?.email?.replace('@kurkcu.example', '') ?? '', son_giris: e.get(x.user_id)?.last_sign_in_at ?? null })))
    }
    if (b.islem === 'ekle') {
      const ad = String(b.ad ?? '').trim(), kullanici = String(b.kullanici ?? '').trim(), sifre = String(b.sifre ?? '')
      if (ad.length < 2 || kullanici.length < 2) return cevap({ hata: 'Ad ve kullanıcı adı yazın' }, 400)
      if (sifre.length < 6) return cevap({ hata: 'Şifre en az 6 karakter olmalı' }, 400)
      if (!['yonetici', 'personel', 'plasiyer'].includes(b.rol)) return cevap({ hata: 'Geçersiz rol' }, 400)
      if (b.rol === 'plasiyer' && !b.plasiyer_id) return cevap({ hata: 'Plasiyer girişi için plasiyer seçin' }, 400)
      const { data: yeni, error } = await admin.auth.admin.createUser({ email: eposta(kullanici), password: sifre, email_confirm: true })
      if (error) return cevap({ hata: /already|registered|exists/i.test(error.message) ? 'Bu kullanıcı adı zaten var' : error.message }, 400)
      const { error: e2 } = await admin.from('personel').insert({ user_id: yeni.user.id, ad, rol: b.rol, plasiyer_id: b.plasiyer_id || null, aktif: true, telefon: metin(b.telefon), departman: metin(b.departman), sayfalar: sayfalar(b.sayfalar), musteri_arama: b.musteri_arama === true, depocu: b.depocu === true, depo_giris: b.depocu === true && b.depo_giris === true })
      if (e2) { await admin.auth.admin.deleteUser(yeni.user.id); throw e2 }
      return cevap({ tamam: true })
    }
    if (b.islem === 'sifre') {
      if (String(b.sifre ?? '').length < 6) return cevap({ hata: 'Şifre en az 6 karakter olmalı' }, 400)
      const { error } = await admin.auth.admin.updateUserById(b.user_id, { password: b.sifre })
      if (error) throw error
      return cevap({ tamam: true })
    }
    if (b.islem === 'guncelle') {
      if (b.user_id === u.user.id && (b.aktif === false || (b.rol && b.rol !== 'yonetici'))) return cevap({ hata: 'Kendi yönetici yetkinizi kaldıramazsınız' }, 400)
      if ('rol' in b && !['yonetici', 'personel', 'plasiyer'].includes(b.rol)) return cevap({ hata: 'Geçersiz rol' }, 400)
      if ('ad' in b && String(b.ad ?? '').trim().length < 2) return cevap({ hata: 'Ad yazın' }, 400)
      if ('sifre' in b && String(b.sifre).length < 6) return cevap({ hata: 'Şifre en az 6 karakter olmalı' }, 400)
      if ('kullanici' in b) {
        if (String(b.kullanici ?? '').trim().length < 2) return cevap({ hata: 'Kullanıcı adı yazın' }, 400)
        const { error } = await admin.auth.admin.updateUserById(b.user_id, { email: eposta(String(b.kullanici)), email_confirm: true })
        if (error) return cevap({ hata: /already|registered|exists/i.test(error.message) ? 'Bu kullanıcı adı zaten var' : error.message }, 400)
      }
      if ('sifre' in b) { const { error } = await admin.auth.admin.updateUserById(b.user_id, { password: String(b.sifre) }); if (error) throw error }
      const alan: Record<string, unknown> = {}
      for (const k of ['ad', 'rol', 'plasiyer_id', 'aktif']) if (k in b) alan[k] = b[k]
      for (const k of ['telefon', 'departman']) if (k in b) alan[k] = metin(b[k])
      if ('musteri_arama' in b) alan.musteri_arama = b.musteri_arama === true
      if ('depocu' in b) { alan.depocu = b.depocu === true; alan.depo_giris = b.depocu === true && b.depo_giris === true }
      if ('sayfalar' in b) alan.sayfalar = sayfalar(b.sayfalar)
      if (Object.keys(alan).length) { const { error } = await admin.from('personel').update(alan).eq('user_id', b.user_id); if (error) throw error }
      if ('aktif' in b) await admin.auth.admin.updateUserById(b.user_id, { ban_duration: b.aktif ? 'none' : '876000h' })
      return cevap({ tamam: true })
    }
    return cevap({ hata: 'Bilinmeyen işlem' }, 400)
  } catch (e) {
    return cevap({ hata: e instanceof Error ? e.message : String(e) }, 500)
  }
})
