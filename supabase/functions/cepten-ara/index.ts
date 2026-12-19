// Programda telefon işaretine basılınca bağlı cep telefonuna "ara" komutu gönderir (Firebase veri mesajı).
// Yetkiyi ve numarayı cep_komut_ac, çağıranın kendi oturumuyla denetler.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { importPKCS8, SignJWT } from 'npm:jose@5'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const cevap = (b: unknown) => new Response(JSON.stringify(b), { headers: { ...CORS, 'Content-Type': 'application/json' } })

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
  if (!r.ok) throw new Error('Google token alınamadı')
  erisim = { token: j.access_token, bitis: Date.now() + j.expires_in * 1000 }
  return erisim.token
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  try {
    const { no } = await req.json()
    const ben = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
    const { data, error } = await ben.rpc('cep_komut_ac', { p_numara: String(no ?? '') })
    if (error) return cevap({ hata: error.message })
    const k = data[0] as { komut: number; telefon: string; hat: number }
    const [{ data: h }, { data: c }] = await Promise.all([
      admin.from('cep_hat').select('fcm').eq('id', k.hat).single(), admin.from('cep_komut').select('numara').eq('id', k.komut).single()])
    const sa = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT')!)
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST', headers: { Authorization: `Bearer ${await googleToken(sa)}`, 'Content-Type': 'application/json' },
      // Telefon kapalıysa komut 15 saniye sonra düşer; sonradan kendi kendine aramaz
      body: JSON.stringify({ message: { token: h!.fcm, data: { tur: 'ara', no: c!.numara, komut: String(k.komut) }, android: { priority: 'HIGH', ttl: '15s' } } }),
    })
    if (!r.ok) {
      const hata = (await r.text()).slice(0, 300)
      await admin.from('cep_komut').update({ durum: 'ulasilamadi' }).eq('id', k.komut)
      if (r.status === 404 || /UNREGISTERED/.test(hata)) await admin.from('cep_hat').update({ fcm: null, arar: false }).eq('id', k.hat)
      await admin.from('bildirim_log').insert({ olay: 'cepten_ara_hata', ayrinti: { durum: r.status, hata }, kullanici: null })
      return cevap({ hata: 'Telefona ulaşılamadı. Telefonda uygulamayı bir kez açın.' })
    }
    return cevap({ komut: k.komut, telefon: k.telefon })
  } catch (e) {
    await admin.from('bildirim_log').insert({ olay: 'cepten_ara_hata', ayrinti: { hata: String(e).slice(0, 300) }, kullanici: null })
    return cevap({ hata: 'Arama komutu gönderilemedi.' })
  }
})
