// dist klasörünü Firebase Hosting'e koyar (Hosting REST API). Anahtar yalnızca GitHub'ın gizli kasasında durur: FIREBASE_SERVICE_ACCOUNT
import { createHash, createSign } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const dur = (m) => { console.error(`::error::${m}`); process.exit(1) }
const ham = process.env.FIREBASE_SERVICE_ACCOUNT?.trim()
if (!ham) dur('FIREBASE_SERVICE_ACCOUNT eklenmemiş. GitHub > Settings > Secrets and variables > Actions')
let a
try { a = JSON.parse(ham) } catch { dur('FIREBASE_SERVICE_ACCOUNT geçerli bir JSON değil. İndirilen dosyanın içeriğinin tamamını yapıştırın.') }
if (a.type !== 'service_account' || !a.private_key || !a.client_email) dur('FIREBASE_SERVICE_ACCOUNT bir hizmet hesabı anahtarı değil.')
const SITE = process.env.FIREBASE_SITE || a.project_id
const API = process.env.HOSTING_API || 'https://firebasehosting.googleapis.com/v1beta1'
const TOKEN = process.env.TOKEN_API || 'https://oauth2.googleapis.com/token'

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url')
const an = Math.floor(Date.now() / 1000)
const govde = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.hosting https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: an, exp: an + 3600 })}`
const imza = createSign('RSA-SHA256').update(govde).sign(a.private_key, 'base64url')
const t = await fetch(TOKEN, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${govde}.${imza}` }) })
const tj = await t.json()
if (!t.ok) dur(`Google anahtarı kabul etmedi: ${tj.error_description ?? tj.error ?? t.status}`)
const yetki = { authorization: `Bearer ${tj.access_token}` }

const iste = async (method, url, body, headers = { 'content-type': 'application/json' }) => {
  for (let deneme = 1; ; deneme++) {
    const r = await fetch(url, { method, headers: { ...yetki, ...headers }, body: body && !Buffer.isBuffer(body) ? JSON.stringify(body) : body })
    if (r.ok) return r.headers.get('content-type')?.includes('json') ? r.json() : null
    if (deneme < 4 && (r.status === 429 || r.status >= 500)) { await new Promise((c) => setTimeout(c, 1500 * deneme)); continue }
    dur(`${method} ${new URL(url).pathname}: ${r.status} ${(await r.text()).slice(0, 400)}`)
  }
}

const dosyalar = {}, icerik = {}
const gez = (yol, ad) => { for (const x of readdirSync(yol)) {
  const tam = join(yol, x)
  if (statSync(tam).isDirectory()) gez(tam, `${ad}/${x}`)
  else { const z = gzipSync(readFileSync(tam), { level: 9 }), h = createHash('sha256').update(z).digest('hex'); dosyalar[`${ad}/${x}`] = h; icerik[h] = z }
} }
gez('dist', '')
if (!dosyalar['/index.html']) dur('dist/index.html yok')

const taze = { 'Cache-Control': 'no-cache' }
const surum = await iste('POST', `${API}/sites/${SITE}/versions`, { config: { headers: [
  { glob: '/', headers: taze }, { glob: '/index.html', headers: taze }, { glob: '/surum.json', headers: { 'Cache-Control': 'no-store' } },
  { glob: '/assets/**', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
  { glob: '**', headers: { 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' } },
] } })
const d = await iste('POST', `${API}/${surum.name}:populateFiles`, { files: dosyalar })
for (const h of d.uploadRequiredHashes ?? []) await iste('POST', `${d.uploadUrl}/${h}`, icerik[h], { 'content-type': 'application/octet-stream' })
await iste('PATCH', `${API}/${surum.name}?update_mask=status`, { status: 'FINALIZED' })
await iste('POST', `${API}/sites/${SITE}/releases?versionName=${encodeURIComponent(surum.name)}`)
console.log(`Yayında: https://${SITE}.web.app · ${Object.keys(dosyalar).length} dosya, ${(d.uploadRequiredHashes ?? []).length} yeni`)
