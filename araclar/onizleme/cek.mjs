// Ana menü önizlemesinin telefon boylarında ekran görüntüsü: node araclar/onizleme/cek.mjs <klasör>
import { chromium } from 'playwright'
const kl = process.argv[2]
const b = await chromium.launch()
const olcu = [['plasiyer', 390, 844], ['molada', 390, 844], ['plasiyer', 360, 640], ['tahsilatci', 390, 844], ['molada', 360, 740]]
for (const [tur, w, h] of olcu) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })
  await p.goto(`file://${kl}/ana-menu.html?tur=${tur}`)
  await p.waitForTimeout(300)
  const tasma = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight])
  console.log(tur, w, h, 'sayfa', tasma.join('x'))
  await p.screenshot({ path: `${kl}/ekran-${tur}-${w}x${h}.png` })
}
await b.close()
