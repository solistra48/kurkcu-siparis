import { SUPABASE_URL } from './supabase'

// Google Apps Script'e yapıştırılan kopyalama kodu. "kur" bir kez çalıştırılır; sonra her saat yeni yedek var mı diye bakar.
// Kod hata verirse Google, hesabın sahibine e-posta gönderir. "kur" en üstte durmalı: düzenleyicide kendiliğinden o seçilir.
export const driveKodu = (anahtar: string) => `// Kürkçü Ticaret: yedekleri Google Drive'a kopyalar. Bu kodu kimseyle paylaşmayın, içinde yedek şifresi var.
function kur() {
  yedekle();
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('yedekle').timeBased().everyHours(1).create();
  console.log('TAMAM: Kurulum bitti. Yedekler Drive\\'da "Kürkçü Yedek" klasöründe.');
}

var ADRES = '${SUPABASE_URL}/functions/v1/yedek-drive';
var BASLIK = { 'x-drive-anahtar': '${anahtar}' };
var SAKLA_GUN = 90; // daha eskilerden yalnız her ayın 1'i kalır

function klasor() {
  var p = PropertiesService.getScriptProperties(), id = p.getProperty('klasor');
  if (id) try { var k = DriveApp.getFolderById(id); if (!k.isTrashed()) return k; } catch (e) {}
  var yeni = DriveApp.createFolder('Kürkçü Yedek');
  p.setProperty('klasor', yeni.getId());
  return yeni;
}

function yedekle() {
  var kilit = LockService.getScriptLock();
  if (!kilit.tryLock(1000)) return;
  try {
    var liste = JSON.parse(UrlFetchApp.fetch(ADRES, { headers: BASLIK }).getContentText()).dosyalar;
    var k = klasor(), var_ = {}, it = k.getFiles(), adet = 0;
    var sinir = Utilities.formatDate(new Date(Date.now() - SAKLA_GUN * 86400000), 'Europe/Istanbul', 'yyyy-MM-dd');
    while (it.hasNext()) {
      var d = it.next(), t = (d.getName().match(/^kurkcu-yedek-(\\d{4}-\\d{2}-\\d{2})/) || [])[1];
      if (t && t < sinir && t.slice(8) !== '01') { d.setTrashed(true); continue; }
      var_[d.getName() + '|' + d.getSize()] = true; adet++; // aynı günün yenilenen yedeği ayrı dosya olarak durur
    }
    liste.forEach(function (x) {
      if (var_[x.ad + '|' + x.boyut]) return;
      var b = UrlFetchApp.fetch(ADRES + '?ad=' + encodeURIComponent(x.ad), { headers: BASLIK }).getBlob();
      if (b.getBytes().length !== x.boyut) throw new Error('Yarım indi, bir saat sonra yeniden denenecek: ' + x.ad);
      k.createFile(b.setName(x.ad)); adet++;
    });
    var son = liste.filter(function (x) { return x.ad.indexOf('kurkcu-yedek-') === 0; })[0];
    if (son) UrlFetchApp.fetch(ADRES, { method: 'post', contentType: 'application/json', headers: BASLIK, payload: JSON.stringify({ dosya: son.ad, adet: adet }) });
  } finally { kilit.releaseLock(); }
}
`
