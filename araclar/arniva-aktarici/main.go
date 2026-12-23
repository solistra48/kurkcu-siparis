// Arniva aktarıcısı: Kürkçü programı ile dükkân ağındaki Arniva arasında köprü.
// Yalnız bu bilgisayardan (127.0.0.1) ve yalnız Kürkçü programının sayfasından gelen istekleri kabul eder.
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html/template"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const surum = "1.5"

var (
	port    = flag.String("port", "8791", "")
	izinli  = flag.String("izinli", "https://kurkcu-ticaret.web.app", "izin verilen sayfa adresi")
	klasor  = flag.String("klasor", "", "ayar klasörü")
	sessiz  = flag.Bool("sessiz", false, "ayar sayfasını açma")
	istemci = &http.Client{Timeout: 60 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
)

type ayar struct {
	Adres, Kullanici, Firma, Donem string
	Sifre                          []byte // korunmuş hâli
	Otomatik                       bool
	Oturum                         []byte // korunmuş oturum anahtarı; yalnız firması doğrulanmış olan saklanır
}

var (
	kilit   sync.Mutex // ayar ve token
	gonderK sync.Mutex // siparişler sırayla yazılır
	a       = ayar{Adres: "http://192.168.1.222:1453", Firma: "2", Donem: "1"}
	token   string
)

func ayarYolu() string { return filepath.Join(*klasor, "ayar.json") }
func firmaAdi() string { kilit.Lock(); defer kilit.Unlock(); return a.Firma + "/" + a.Donem }

type nesne = map[string]any

func metin(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		return strings.TrimSpace(x)
	}
	return fmt.Sprint(v)
}

// Arniva'nın cevabında alan adlarının büyük/küçük harfi değişebilir
func al(n nesne, k string) any {
	if v, ok := n[k]; ok {
		return v
	}
	for y, v := range n {
		if strings.EqualFold(y, k) {
			return v
		}
	}
	return nil
}

func coz(b []byte) (any, error) {
	d := json.NewDecoder(bytes.NewReader(bytes.TrimPrefix(b, []byte("\xef\xbb\xbf"))))
	d.UseNumber()
	var v any
	return v, d.Decode(&v)
}

// giris oturum anahtarını döndürür. acikti: Arniva yeni oturum açmadı, daha önce açılmış oturumun
// anahtarını verdi. O oturum başka firmayla açılmış olabilir, firması ayrıca doğrulanmalıdır.
func giris(ay ayar) (t string, acikti bool, err error) {
	s, err := ac(ay.Sifre)
	if err != nil {
		return "", false, err
	}
	r, err := http.NewRequest("POST", ay.Adres+"/system/login", nil)
	if err != nil {
		return "", false, err
	}
	for k, v := range map[string]string{"usercode": ay.Kullanici, "password": string(s), "firmno": ay.Firma, "periodno": ay.Donem} {
		r.Header[k] = []string{v}
	}
	c, err := istemci.Do(r)
	if err != nil {
		return "", false, errors.New("Arniva'ya ulaşılamadı. Arniva açık mı, bu bilgisayar dükkân ağında mı?")
	}
	defer c.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(c.Body, 1<<20))
	v, err := coz(b)
	if err != nil {
		return "", false, fmt.Errorf("Arniva'nın giriş cevabı anlaşılamadı (%d).", c.StatusCode)
	}
	n, _ := v.(nesne)
	m := metin(al(n, "message"))
	if aktifK.MatchString(m) {
		if t := anahtarK.FindString(m); t != "" {
			return t, true, nil
		}
	}
	if k := metin(al(n, "code")); c.StatusCode < 400 && (k == "" || k == "0") {
		if t := tokenBul(v); t != "" {
			return strings.TrimSpace(strings.TrimPrefix(t, "Bearer ")), false, nil
		}
		if t := anahtarK.FindString(string(b)); t != "" {
			return t, false, nil
		}
	}
	if m != "" {
		return "", false, errors.New("Arniva girişi kabul etmedi: " + anahtarK.ReplaceAllString(m, "…"))
	}
	return "", false, fmt.Errorf("Arniva girişi kabul etmedi (%d). Kullanıcı adı, şifre, firma ve dönemi kontrol edin.", c.StatusCode)
}

var (
	aktifK   = regexp.MustCompile(`(?i)akt[iİ]f oturum`)
	anahtarK = regexp.MustCompile(`[0-9A-Fa-f]{8}(-[0-9A-Fa-f]{4}){3}-[0-9A-Fa-f]{12}`)
)

func oturumOku(ay ayar) string {
	b, err := ac(ay.Oturum)
	if err != nil {
		return ""
	}
	return string(b)
}

func kaydet(ay ayar, t string) (ayar, error) {
	o, err := koru([]byte(t))
	if err != nil {
		return ay, err
	}
	ay.Oturum = o
	b, _ := json.Marshal(ay)
	return ay, os.WriteFile(ayarYolu(), b, 0o600)
}

func tokenBul(v any) string {
	n, ok := v.(nesne)
	if !ok {
		return ""
	}
	if t, ok := al(n, "token").(string); ok && t != "" {
		return t
	}
	return tokenBul(al(n, "data"))
}

var errYetki = errors.New("Arniva oturumu geçersiz")

// belirsiz: istek gitmiş olabilir ama cevabı alınamadı
type belirsiz struct{ error }

func istek(yontem, yol string, govde any) (any, nesne, error) {
	for deneme := 0; ; deneme++ {
		v, n, err := tekIstek(yontem, yol, govde)
		if errors.Is(err, errYetki) && deneme == 0 {
			kilit.Lock()
			token = ""
			kilit.Unlock()
			continue
		}
		return v, n, err
	}
}

func tekIstek(yontem, yol string, govde any) (any, nesne, error) {
	kilit.Lock()
	if a.Kullanici == "" {
		kilit.Unlock()
		return nil, nil, errors.New("Aktarıcının ayarı yapılmamış. Ayar sayfasında Arniva kullanıcı adını ve şifresini girin.")
	}
	if token == "" {
		t, acikti, err := giris(a)
		if err == nil && acikti && t != oturumOku(a) {
			err = errors.New("Arniva'da başka bir oturum açık. Aktarıcının ayar sayfasında yeniden kaydedip firmayı doğrulayın.")
		}
		if err != nil {
			kilit.Unlock()
			return nil, nil, err
		}
		token = t
		if y, err := kaydet(a, t); err == nil {
			a = y
		}
	}
	adres, t := a.Adres, token
	kilit.Unlock()
	return gonder(adres, t, yontem, yol, govde)
}

func gonder(adres, t, yontem, yol string, govde any) (any, nesne, error) {
	var g io.Reader
	if govde != nil {
		b, err := json.Marshal(govde)
		if err != nil {
			return nil, nil, err
		}
		g = bytes.NewReader(b)
	}
	r, err := http.NewRequest(yontem, adres+yol, g)
	if err != nil {
		return nil, nil, err
	}
	r.Header.Set("Authorization", "Bearer "+t)
	r.Header.Set("Accept", "application/json")
	if govde != nil {
		r.Header.Set("Content-Type", "application/json; charset=utf-8")
	}
	c, err := istemci.Do(r)
	if err != nil {
		return nil, nil, belirsiz{errors.New("Arniva cevap vermedi.")}
	}
	defer c.Body.Close()
	b, err := io.ReadAll(io.LimitReader(c.Body, 64<<20))
	if err != nil {
		return nil, nil, belirsiz{errors.New("Arniva'nın cevabı yarıda kesildi.")}
	}
	if c.StatusCode == 401 || c.StatusCode == 403 {
		return nil, nil, errYetki
	}
	v, err := coz(b)
	n, tamam := v.(nesne)
	if err != nil || !tamam {
		if c.StatusCode == 404 {
			return nil, nil, nil
		}
		return nil, nil, belirsiz{fmt.Errorf("Arniva'dan anlaşılmayan cevap geldi (%d).", c.StatusCode)}
	}
	if kod := al(n, "code"); kod != nil {
		if metin(kod) != "0" {
			m := metin(al(n, "message"))
			if m == "" {
				m = "kod " + metin(kod)
			}
			return nil, n, errors.New("Arniva: " + m)
		}
		return al(n, "data"), n, nil
	}
	if c.StatusCode >= 400 {
		return nil, n, fmt.Errorf("Arniva hatası (%d) %s", c.StatusCode, metin(al(n, "message")))
	}
	return v, n, nil
}

func hepsi(yol string, sayfali bool) ([]nesne, error) {
	var l []nesne
	const adim = 500
	for ofset := 0; ; {
		y := yol
		if sayfali {
			y = fmt.Sprintf("%s?limit=%d&offset=%d", yol, adim, ofset)
		}
		v, n, err := istek("GET", y, nil)
		if err != nil {
			return nil, err
		}
		d, _ := v.([]any)
		for _, x := range d {
			if m, ok := x.(nesne); ok {
				l = append(l, m)
			}
		}
		ofset += len(d)
		if !sayfali || len(d) == 0 {
			return l, nil
		}
		// Sunucu istenen sayfa boyunu kısabilir; toplam bildirmişse ona bakılır
		if p, ok := al(n, "pagenation").(nesne); ok {
			if t, ok := al(p, "count").(json.Number); ok {
				if k, _ := t.Int64(); int64(ofset) >= k {
					return l, nil
				}
				continue
			}
		}
		if len(d) < adim {
			return l, nil
		}
	}
}

func bosDegil(l ...string) string {
	for _, x := range l {
		if x != "" {
			return x
		}
	}
	return ""
}

func cariKisa(x nesne) nesne {
	return nesne{"id": metin(al(x, "id")), "kodu": metin(al(x, "kodu")), "adi": metin(al(x, "adi")), "unvan": bosDegil(metin(al(x, "unvanı")), metin(al(x, "unvani"))), "vno": bosDegil(metin(al(x, "vno")), metin(al(x, "kimlikno")))}
}

func veri() (any, error) {
	firma := firmaAdi()
	c, err := hepsi("/current_accounts", true)
	if err != nil {
		return nil, err
	}
	s, err := hepsi("/products", true)
	if err != nil {
		return nil, err
	}
	d, err := hepsi("/branches", false)
	if err != nil {
		return nil, err
	}
	cl, sl, dl := []nesne{}, []nesne{}, []nesne{}
	for _, x := range c {
		if t := metin(al(x, "tip")); t == "" || t == "1" || t == "3" { // müşteri, müşteri + satıcı
			cl = append(cl, cariKisa(x))
		}
	}
	for _, x := range s {
		k := al(x, "kdvpsatis")
		if k == nil {
			k = al(x, "kdvsatis")
		}
		sl = append(sl, nesne{"id": metin(al(x, "id")), "kodu": metin(al(x, "kodu")), "adi": metin(al(x, "adi")), "kdv": k, "birim_id": metin(al(x, "birim_id"))})
	}
	for _, x := range d {
		dl = append(dl, nesne{"id": metin(al(x, "id")), "adi": metin(al(x, "adi")), "merkez": metin(al(x, "merkez")) == "1"})
	}
	// Kasa ve banka hesapları yeni API sürümünde var; eski sürümde boş döner (tahsilat gönderilemez)
	k, err := hepsi("/cash_accounts", false)
	if err != nil {
		return nil, err
	}
	b, err := hepsi("/bank_accounts", false)
	if err != nil {
		return nil, err
	}
	kl, bl := []nesne{}, []nesne{}
	for _, x := range k {
		kl = append(kl, nesne{"id": metin(al(x, "id")), "kodu": metin(al(x, "kodu")), "adi": metin(al(x, "adi")), "doviz": metin(al(x, "doviz_kodu")), "varsayilan": metin(al(x, "varsayilan")) == "1"})
	}
	for _, x := range b {
		kk := metin(al(x, "kredikarttipi"))
		bl = append(bl, nesne{"id": metin(al(x, "id")), "kodu": metin(al(x, "kodu")), "adi": metin(al(x, "adi")), "doviz": metin(al(x, "doviz_kodu")), "pos": metin(al(x, "pos")) == "1", "sirket_karti": kk != "" && kk != "0"})
	}
	return nesne{"firma": firma, "cariler": cl, "stoklar": sl, "subeler": dl, "kasalar": kl, "bankalar": bl}, nil
}

var kimlikK = regexp.MustCompile(`^\{[0-9A-F-]{36}\}$`)

const alinanSiparis = "67"

func ayniKimlik(x, y string) bool {
	return x != "" && strings.EqualFold(strings.Trim(x, "{}"), strings.Trim(y, "{}"))
}

// Sipariş Arniva'da var mı: kimliğe ve belge numarasına bakılır, çünkü Arniva kendi kimliğini verebilir.
// Bütün liste de döner; yeni fiş numarası ondan bulunur.
func siparisBul(id, belge string) (nesne, []nesne, error) {
	l, err := hepsi("/orders", false)
	if err != nil {
		return nil, nil, err
	}
	for _, x := range l {
		if ayniKimlik(metin(al(x, "id")), id) || (metin(al(x, "tip")) == alinanSiparis && metin(al(x, "belgeno")) == belge) {
			return x, l, nil
		}
	}
	return nil, l, nil
}

func siparisCevap(x nesne, vardi bool) nesne {
	var t any
	if n, ok := al(x, "nettoplam").(json.Number); ok {
		t = n
	}
	return nesne{"fisno": metin(al(x, "fisno")), "tutar": t, "vardi": vardi}
}

// Alınan siparişlerin son numarasından sonraki. Son 3 hanesi şube no olan düzen varsa korunur.
func sonrakiFis(l []nesne, sube int64) int64 {
	var son int64
	for _, x := range l {
		if n, ok := al(x, "fisno").(json.Number); ok && metin(al(x, "tip")) == alinanSiparis {
			if k, err := n.Int64(); err == nil && k > son {
				son = k
			}
		}
	}
	if sube > 0 && sube < 1000 && (son == 0 || son%1000 == sube) {
		return (son/1000+1)*1000 + sube
	}
	return son + 1
}

func siparis(i nesne) (any, error) {
	id, belge := metin(i["id"]), metin(i["belgeno"])
	kalemler, _ := i["kalemler"].([]any)
	if !kimlikK.MatchString(id) || belge == "" || len(kalemler) == 0 {
		return nil, errors.New("Sipariş bilgisi eksik.")
	}
	gonderK.Lock()
	defer gonderK.Unlock()
	x, l, err := siparisBul(id, belge)
	if err != nil {
		return nil, err
	}
	if x != nil {
		return siparisCevap(x, true), nil
	}
	dovizler, err := hepsi("/currencies", false)
	if err != nil {
		return nil, err
	}
	doviz := ""
	for _, d := range dovizler {
		switch strings.ToUpper(metin(al(d, "kodu"))) {
		case "TL", "TRY", "TRL", "YTL":
			doviz = metin(al(d, "id"))
		}
	}
	if doviz == "" {
		return nil, errors.New("Arniva'da TL para birimi bulunamadı.")
	}
	subeler, err := hepsi("/branches", false)
	if err != nil {
		return nil, err
	}
	var subeNo int64 = -1
	for _, s := range subeler {
		if ayniKimlik(metin(al(s, "id")), metin(i["sube_id"])) {
			if n, ok := al(s, "kodu").(json.Number); ok {
				subeNo, _ = n.Int64()
			}
		}
	}
	i["tip"], i["fisno"], i["tutardoviz_id"], i["tutarkur"] = 67, sonrakiFis(l, subeNo), doviz, 1
	for k, v := range kalemler {
		if n, ok := v.(nesne); ok {
			n["siparis_id"], n["oncelik"], n["doviz_id"], n["kur"] = id, k+1, doviz, 1
		}
	}
	gun := metin(i["tarih"])
	d, _, yazHata := istek("POST", "/orders", i)
	islemYaz(i, d, yazHata)
	// Arniva sipariş tarihini Windows'un tarih düzeniyle okuyabilir ("21.12.2026"). Geçersiz tarih derse
	// kayıt oluşmamıştır; tarihler o düzene çevrilip bir kez daha denenir.
	if yazHata != nil && strings.Contains(strings.ToLower(yazHata.Error()), "not a valid date") {
		ilk := map[string]time.Time{}
		for _, k := range []string{"tarih", "opsiyontarih", "teslimattarih"} {
			if t, e := time.Parse("2006-01-02", metin(i[k])); e == nil {
				ilk[k] = t
			}
		}
		for _, bicim := range tarihBicimleri(l) {
			for k, t := range ilk {
				i[k] = t.Format(bicim)
			}
			d, _, yazHata = istek("POST", "/orders", i)
			islemYaz(i, d, yazHata)
			if yazHata == nil || !strings.Contains(strings.ToLower(yazHata.Error()), "not a valid date") {
				break
			}
		}
	}
	var b belirsiz
	if yazHata != nil && !errors.As(yazHata, &b) {
		return nil, yazHata
	}
	// Yazıldığı Arniva'dan geri okunarak doğrulanır
	x, _, err = siparisBul(id, belge)
	if err != nil {
		return nil, fmt.Errorf("Siparişin yazıldığı doğrulanamadı (%v). Yeniden gönderince önce Arniva'da aranır, ikincisi oluşmaz.", err)
	}
	if x == nil {
		if yazHata != nil {
			return nil, yazHata
		}
		return nil, errors.New("Arniva kabul etti ama sipariş listesinde görünmüyor. Yeniden göndermeyin.")
	}
	if g := tarihOku(metin(al(x, "tarih"))); g != "" && g != gun {
		return nil, fmt.Errorf("Sipariş Arniva'ya %s tarihiyle yazıldı, %s olmalıydı. Arniva'da fiş %s'i silin ve bana haber verin.", g, gun, metin(al(x, "fisno")))
	}
	return siparisCevap(x, false), nil
}

// Arniva'nın kendi siparişlerindeki tarih yazımından düzen bulunur; bulunamazsa Türkçe Windows düzeni denenir.
func tarihBicimleri(l []nesne) []string {
	for _, x := range l {
		t := metin(al(x, "tarih"))
		if m := regexp.MustCompile(`^(\d{1,2})[./](\d{1,2})[./](\d{4})`).FindStringSubmatch(t); m != nil {
			a, _ := strconv.Atoi(m[1])
			b, _ := strconv.Atoi(m[2])
			sep := string(t[len(m[1])])
			if b > 12 && a <= 12 {
				return []string{"01" + sep + "02" + sep + "2006"}
			}
			if a > 12 {
				return []string{"02" + sep + "01" + sep + "2006"}
			}
		}
	}
	return []string{"02.01.2006", "2006-01-02T15:04:05"}
}

// Arniva'dan gelen tarihi yyyy-MM-dd'ye çevirir (gün.ay.yıl, ISO ya da saatli yazım).
func tarihOku(t string) string {
	t = strings.TrimSpace(t)
	for _, b := range []string{"2006-01-02T15:04:05", "2006-01-02 15:04:05", "2006-01-02", "02.01.2006 15:04:05", "02.01.2006", "2.1.2006", "02/01/2006"} {
		if len(t) >= len(b) {
			if v, e := time.Parse(b, t[:len(b)]); e == nil {
				return v.Format("2006-01-02")
			}
		}
	}
	return ""
}

// Tahsilat: nakit kasa fişi (31 cari tahsilat, 32 cari ödeme), banka ve kredi kartı banka fişi (51 gelen havale, 53 gelen EFT, 61 kredi kartı tahsil)
var fisTipleri = map[string]map[string]bool{"kasa": {"31": true, "32": true}, "banka": {"51": true, "53": true, "61": true}}

func fisYolu(tur string) string {
	if tur == "kasa" {
		return "/cash_slips"
	}
	return "/bank_slips"
}

// Fiş Arniva'da var mı: Arniva fişe kendi kimliğini verir. Önce daha önce saklanan Arniva kimliğiyle, sonra belge numarasıyla aranır.
func fisGetir(tur, id string) (nesne, error) {
	if id == "" {
		return nil, nil
	}
	v, _, err := istek("GET", fisYolu(tur)+"/"+url.PathEscape(id), nil)
	if err != nil {
		if strings.Contains(strings.ToLower(err.Error()), "bulunamad") {
			return nil, nil
		}
		return nil, err
	}
	x, _ := v.(nesne)
	return x, nil
}

func fisBul(tur, fisID, belge string) (nesne, int, error) {
	if x, err := fisGetir(tur, fisID); err != nil || x != nil {
		return x, 1, err
	}
	v, _, err := istek("GET", fisYolu(tur)+"?limit=20&offset=0&belgeno="+url.QueryEscape("'"+strings.ReplaceAll(belge, "'", "")+"'"), nil)
	if err != nil {
		return nil, 0, err
	}
	l, _ := v.([]any)
	for _, y := range l {
		if x, ok := y.(nesne); ok && metin(al(x, "belgeno")) == belge {
			return x, len(l), nil
		}
	}
	return nil, len(l), nil
}

func fisCevap(x nesne, vardi bool) nesne {
	return nesne{"fisno": metin(al(x, "fisno")), "fis_id": metin(al(x, "id")), "tutar": al(x, "tutardov"), "vardi": vardi}
}

func tahsilat(i nesne) (any, error) {
	tur, id, belge, tip, fisID := metin(i["tur"]), metin(i["id"]), metin(i["belgeno"]), metin(i["tip"]), metin(i["fis_id"])
	if !kimlikK.MatchString(id) || belge == "" || !fisTipleri[tur][tip] || metin(i["cari_id"]) == "" {
		return nil, errors.New("Tahsilat bilgisi eksik.")
	}
	if _, e := time.Parse("2006-01-02", metin(i["tarih"])); e != nil {
		return nil, errors.New("Tahsilat tarihi geçersiz.")
	}
	hesap := "kasa_id"
	if tur == "banka" {
		hesap = "bankahesap_id"
	}
	if metin(i[hesap]) == "" {
		return nil, errors.New("Kasa / banka hesabı seçilmedi.")
	}
	gonderK.Lock()
	defer gonderK.Unlock()
	x, _, err := fisBul(tur, fisID, belge)
	if err != nil {
		return nil, err
	}
	if x != nil {
		return fisCevap(x, true), nil
	}
	g := nesne{"id": id, "tip": json.Number(tip), "tarih": i["tarih"], "saat": i["saat"], hesap: i[hesap], "tutardov": i["tutardov"], "cari_id": i["cari_id"], "belgeno": belge, "aciklama": i["aciklama"]}
	d, _, yazHata := istek("POST", fisYolu(tur), g)
	// Arniva yazdığı fişi cevapta geri gönderir; kimliği onunkidir
	if y, ok := d.(nesne); ok && yazHata == nil && metin(al(y, "belgeno")) == belge && metin(al(y, "id")) != "" {
		z, n, e := fisBul(tur, "", belge)
		arama := fmt.Sprintf("belge no ile arama: %d kayıt, bulundu: %v", n, z != nil)
		if e != nil {
			arama = "belge no ile arama hatası: " + e.Error()
		}
		islemYaz(g, nesne{"cevap": y, "arama": arama}, nil)
		return fisCevap(y, false), nil
	}
	islemYaz(g, d, yazHata)
	var b belirsiz
	if yazHata != nil && !errors.As(yazHata, &b) {
		return nil, yazHata
	}
	x, _, err = fisBul(tur, "", belge)
	if err != nil {
		return nil, fmt.Errorf("Tahsilatın yazıldığı doğrulanamadı (%v). Yeniden göndermeden önce Arniva'da KT-T belge numarasıyla bakın.", err)
	}
	if x == nil {
		if yazHata != nil {
			return nil, fmt.Errorf("Arniva'dan cevap gelmedi (%v). Yeniden göndermeden önce Arniva'da %s belge numaralı fişe bakın.", yazHata, belge)
		}
		return nil, fmt.Errorf("Arniva kabul etti ama fiş bulunamadı. Yeniden göndermeyin, Arniva'da %s belge numaralı fişe bakın.", belge)
	}
	return fisCevap(x, false), nil
}

// Son gönderimin Arniva ile konuşması; sorun çıkarsa ayar sayfasındaki bağlantıdan bakılır. Şifre ve oturum anahtarı yazılmaz.
func islemYaz(giden, gelen any, err error) {
	h := ""
	if err != nil {
		h = err.Error()
	}
	b, _ := json.MarshalIndent(nesne{"zaman": time.Now().Format("2006-01-02 15:04:05"), "giden": giden, "gelen": gelen, "hata": h}, "", "  ")
	os.WriteFile(filepath.Join(*klasor, "son-islem.json"), b, 0o600)
}

func cariAc(c nesne) (any, error) {
	if !kimlikK.MatchString(metin(c["id"])) || metin(c["kodu"]) == "" || metin(c["adi"]) == "" {
		return nil, errors.New("Cari kodu ve adı gerekli.")
	}
	// Grup şirketi zorunlu alan: var olan bir müşteriden alınır
	ornek, _, err := istek("GET", "/current_accounts?limit=20&offset=0", nil)
	if err != nil {
		return nil, err
	}
	grup := ""
	l, _ := ornek.([]any)
	for _, x := range l {
		if n, ok := x.(nesne); ok && grup == "" {
			grup = metin(al(n, "grupsirket_id"))
		}
	}
	if grup == "" {
		return nil, errors.New("Arniva'da örnek alınacak cari yok. İlk cariyi Arniva'da elle açın.")
	}
	g := nesne{"id": c["id"], "kodu": c["kodu"], "adi": c["adi"], "unvanı": c["unvan"], "tip": 1, "grupsirket_id": grup, "durum": 1}
	if v := metin(c["vno"]); len(v) == 11 {
		g["kimlikno"] = v
	} else if v != "" {
		g["vno"] = v
	}
	if v := metin(c["vdairesi"]); v != "" {
		g["vdairesi"] = v
	}
	if _, _, err := istek("POST", "/current_accounts", g); err != nil {
		return nil, err
	}
	v, _, err := istek("GET", "/current_accounts/"+url.PathEscape(metin(c["id"])), nil)
	if err != nil {
		return nil, err
	}
	if l, ok := v.([]any); ok && len(l) > 0 {
		v = l[0]
	}
	x, ok := v.(nesne)
	if !ok || metin(al(x, "id")) == "" {
		return nil, errors.New("Cari Arniva'da açılmadı.")
	}
	return cariKisa(x), nil
}

func yaz(w http.ResponseWriter, v any, err error) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if err != nil {
		w.WriteHeader(502)
		v = nesne{"hata": err.Error()}
	}
	json.NewEncoder(w).Encode(v)
}

func yerelMi(h string) bool { return h == "127.0.0.1:"+*port || h == "localhost:"+*port }

// Başka bir internet sayfası aktarıcıyı kullanamasın
func kapi(yontem string, f func(nesne) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !yerelMi(r.Host) || r.Header.Get("Origin") != *izinli {
			http.Error(w, "izin yok", 403)
			return
		}
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", *izinli)
		h.Set("Vary", "Origin")
		if r.Method == "OPTIONS" {
			h.Set("Access-Control-Allow-Methods", "GET, POST")
			h.Set("Access-Control-Allow-Headers", "Content-Type")
			h.Set("Access-Control-Allow-Private-Network", "true")
			w.WriteHeader(204)
			return
		}
		if r.Method != yontem {
			http.Error(w, "yöntem", 405)
			return
		}
		var g nesne
		if yontem == "POST" {
			b, _ := io.ReadAll(io.LimitReader(r.Body, 1<<20))
			v, err := coz(b)
			if g, _ = v.(nesne); err != nil || g == nil {
				yaz(w, nil, errors.New("İstek okunamadı."))
				return
			}
			if f := firmaAdi(); metin(g["firma"]) != f {
				yaz(w, nil, fmt.Errorf("Aktarıcıdaki firma değişmiş (%s). Pencereyi kapatıp yeniden açın.", f))
				return
			}
		}
		v, err := f(g)
		yaz(w, v, err)
	}
}

var sayfa = template.Must(template.New("").Parse(`<!doctype html><html lang="tr"><meta charset="utf-8"><title>Arniva aktarıcısı</title>
<style>body{font:15px Arial,sans-serif;background:#F1F3F5;color:#2C3E50;margin:0}main{max-width:440px;margin:40px auto;background:#fff;border:1px solid #D5DAE0;padding:24px}
h1{font-size:20px;margin:0 0 6px}label{display:block;margin:12px 0 0;font-weight:700;font-size:13px}input:not([type=checkbox]){width:100%;box-sizing:border-box;padding:8px;border:1px solid #C8CED5;border-radius:3px;font-size:15px;margin-top:4px}
.iki{display:grid;grid-template-columns:1fr 1fr;gap:12px}button{margin-top:18px;background:#337AB7;color:#fff;border:0;border-radius:3px;padding:10px 16px;font-size:15px}
.t{background:#E7F5EC;color:#166534;padding:10px;margin-top:12px}.h{background:#FDE8E8;color:#991B1B;padding:10px;margin-top:12px}small{color:#5B6472}.o{background:#FFF4E5;color:#7C2D12;padding:12px;margin-top:12px}.o p{margin:8px 0}.o button{margin-top:4px;background:#166534}</style>
<main><h1>Arniva aktarıcısı</h1><small>Şifre yalnız bu bilgisayarda, Windows korumasıyla saklanır.</small>
{{if .Onay}}<div class="o"><b>Bu firma doğru mu?</b><p>Arniva'da zaten açık bir oturum var ve hangi firmaya ait olduğunu söylemiyor. Aşağıdakiler o oturumdan okundu:</p>
<p>Cari sayısı: <b>{{.Onay.Sayi}}</b><br>Cariler: {{range $i, $x := .Onay.Cariler}}{{if $i}}, {{end}}{{$x}}{{else}}yok{{end}}<br>Depolar: {{range $i, $x := .Onay.Depolar}}{{if $i}}, {{end}}{{$x}}{{else}}yok{{end}}</p>
<form method="post" action="/onay"><input type="hidden" name="no" value="{{.Onay.No}}"><button>Evet, bu firma {{.Onay.Firma}} · dönem {{.Onay.Donem}}</button></form>
<p><small>Değilse basmayın. Arniva'da API kullanıcısının açık oturumunu kapatıp yeniden deneyin.</small></p></div>{{end}}
{{if .Hata}}<div class="h">{{.Hata}}</div>{{else if .Tamam}}<div class="t">{{.Tamam}}</div>{{end}}
<form method="post" action="/ayar" autocomplete="off">
<label>Arniva adresi<input name="adres" required value="{{.A.Adres}}"></label>
<label>Kullanıcı adı<input name="kullanici" required value="{{.A.Kullanici}}"></label>
<label>Şifre<input name="sifre" type="password" autocomplete="new-password" placeholder="{{if .A.Sifre}}Kayıtlı, değişmeyecekse boş bırakın{{end}}"></label>
<div class="iki"><label>Firma no<input name="firma" required inputmode="numeric" pattern="[0-9]+" value="{{.A.Firma}}"></label><label>Dönem no<input name="donem" required inputmode="numeric" pattern="[0-9]+" value="{{.A.Donem}}"></label></div>
<label><input type="checkbox" name="otomatik" {{if .A.Otomatik}}checked{{end}}> Windows açılınca kendiliğinden başlasın</label>
<button>Kaydet ve bağlantıyı dene</button></form><p><small>Sürüm {{.Surum}} · <a href="/son-islem">Son gönderimin ayrıntısı</a></small></p></main></html>`))

func sayfaYaz(w http.ResponseWriter, tamam string, err error) {
	kilit.Lock()
	k := a
	kilit.Unlock()
	sayfaYaz2(w, k, nil, tamam, err)
}

// Açık oturumun içinden okunan örnek bilgiler; kullanıcı firmayı bunlardan tanır
type onay struct {
	No, Firma, Donem, Sayi string
	Cariler, Depolar       []string
	ay                     ayar
	token                  string
}

var bekleyen *onay

func onayHazirla(y ayar, t string) (*onay, error) {
	o := &onay{No: strconv.FormatInt(time.Now().UnixNano(), 36), Firma: y.Firma, Donem: y.Donem, ay: y, token: t}
	v, n, err := gonder(y.Adres, t, "GET", "/current_accounts?limit=5&offset=0", nil)
	if err != nil {
		return nil, err
	}
	if p, ok := al(n, "pagenation").(nesne); ok {
		o.Sayi = metin(al(p, "count"))
	}
	adlar := func(v any) (l []string) {
		d, _ := v.([]any)
		for _, x := range d {
			if m, ok := x.(nesne); ok && len(l) < 8 {
				l = append(l, metin(al(m, "adi")))
			}
		}
		return
	}
	o.Cariler = adlar(v)
	if v, _, err = gonder(y.Adres, t, "GET", "/warehouses", nil); err != nil {
		return nil, err
	}
	o.Depolar = adlar(v)
	return o, nil
}

func bitir(w http.ResponseWriter, y ayar, t string) {
	y, err := kaydet(y, t)
	if err != nil {
		sayfaYaz(w, "", err)
		return
	}
	kilit.Lock()
	a, token, bekleyen = y, t, nil
	kilit.Unlock()
	if err := otomatikBaslat(y.Otomatik); err != nil {
		sayfaYaz(w, "", errors.New("Bağlandı ve kaydedildi, ama Windows başlangıcına eklenemedi."))
		return
	}
	sayfaYaz(w, "Bağlandı ve kaydedildi. Firma "+y.Firma+", dönem "+y.Donem+". Bu sayfayı kapatabilirsiniz.", nil)
}

func onayla(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" || !yerelMi(r.Host) || r.Header.Get("Origin") != "http://"+r.Host {
		http.Error(w, "izin yok", 403)
		return
	}
	kilit.Lock()
	o := bekleyen
	kilit.Unlock()
	if o == nil || o.No != r.FormValue("no") {
		sayfaYaz(w, "", errors.New("Bu onayın süresi geçti. Yeniden kaydedin."))
		return
	}
	bitir(w, o.ay, o.token)
}

func sayfaYaz2(w http.ResponseWriter, k ayar, o *onay, tamam string, err error) {
	h := ""
	if err != nil {
		h = err.Error()
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Cache-Control", "no-store")
	sayfa.Execute(w, map[string]any{"A": k, "Hata": h, "Tamam": tamam, "Onay": o, "Surum": surum})
}

func ayarKaydet(w http.ResponseWriter, r *http.Request) {
	if o := r.Header.Get("Origin"); r.Method != "POST" || !yerelMi(r.Host) || o != "http://"+r.Host {
		http.Error(w, "izin yok", 403)
		return
	}
	kilit.Lock()
	y := a
	kilit.Unlock()
	u, err := url.Parse(strings.TrimSpace(r.FormValue("adres")))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		sayfaYaz(w, "", errors.New("Arniva adresi http:// ile başlamalı."))
		return
	}
	adres := u.Scheme + "://" + u.Host
	if s := r.FormValue("sifre"); s != "" {
		if y.Sifre, err = koru([]byte(s)); err != nil {
			sayfaYaz(w, "", err)
			return
		}
	} else if adres != y.Adres {
		y.Sifre = nil // kayıtlı şifre başka bir adrese gönderilmez
	}
	y.Adres, y.Kullanici, y.Firma, y.Donem, y.Otomatik = adres, strings.TrimSpace(r.FormValue("kullanici")), r.FormValue("firma"), r.FormValue("donem"), r.FormValue("otomatik") != ""
	t, acikti, err := giris(y)
	if err != nil {
		g := y
		g.Sifre = nil // yazılan şifre kaydedilmedi
		sayfaYaz2(w, g, nil, "", fmt.Errorf("Kaydedilmedi. %v", err))
		return
	}
	kilit.Lock()
	ayni := a.Adres == y.Adres && a.Firma == y.Firma && a.Donem == y.Donem && t == oturumOku(a)
	kilit.Unlock()
	if !acikti || ayni {
		bitir(w, y, t)
		return
	}
	o, err := onayHazirla(y, t)
	if err != nil {
		sayfaYaz2(w, y, nil, "", fmt.Errorf("Kaydedilmedi. Açık oturumdan bilgi okunamadı: %v", err))
		return
	}
	kilit.Lock()
	bekleyen = o
	kilit.Unlock()
	sayfaYaz2(w, y, o, "", nil)
}

func calisanSurum(adres string) string {
	c, err := (&http.Client{Timeout: 2 * time.Second}).Get(adres + "surum")
	if err != nil {
		return ""
	}
	defer c.Body.Close()
	if c.StatusCode != 200 {
		return ""
	}
	b, _ := io.ReadAll(io.LimitReader(c.Body, 50))
	return string(b)
}

func main() {
	flag.Parse()
	if *klasor == "" {
		k, err := os.UserCacheDir()
		if err != nil {
			k = "."
		}
		*klasor = filepath.Join(k, "KurkcuArniva")
	}
	os.MkdirAll(*klasor, 0o700)
	if b, err := os.ReadFile(ayarYolu()); err == nil {
		json.Unmarshal(b, &a)
		token = oturumOku(a)
	}
	adres := "http://127.0.0.1:" + *port + "/"
	d, err := net.Listen("tcp", "127.0.0.1:"+*port)
	if err != nil && calisanSurum(adres) != surum { // eski sürüm açık kalmış: kapatılır
		eskiyiKapat()
		for i := 0; i < 20 && err != nil; i++ {
			time.Sleep(200 * time.Millisecond)
			d, err = net.Listen("tcp", "127.0.0.1:"+*port)
		}
	}
	if err != nil { // zaten çalışıyor
		if !*sessiz {
			tarayiciAc(adres)
		}
		return
	}
	if a.Otomatik { // sürüm değişince başlangıç kaydı yeni dosyayı göstersin
		otomatikBaslat(true)
	}
	m := http.NewServeMux()
	m.HandleFunc("/veri", kapi("GET", func(nesne) (any, error) { return veri() }))
	m.HandleFunc("/siparis", kapi("POST", func(g nesne) (any, error) { i, _ := g["siparis"].(nesne); return siparis(i) }))
	m.HandleFunc("/tahsilat", kapi("POST", func(g nesne) (any, error) { i, _ := g["tahsilat"].(nesne); return tahsilat(i) }))
	m.HandleFunc("/cari", kapi("POST", func(g nesne) (any, error) { c, _ := g["cari"].(nesne); return cariAc(c) }))
	m.HandleFunc("/ayar", ayarKaydet)
	m.HandleFunc("/onay", onayla)
	m.HandleFunc("/son-islem", func(w http.ResponseWriter, r *http.Request) {
		if !yerelMi(r.Host) {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("X-Frame-Options", "DENY")
		b, err := os.ReadFile(filepath.Join(*klasor, "son-islem.json"))
		if err != nil {
			b = []byte("Henüz gönderim yok.")
		}
		w.Write(b)
	})
	m.HandleFunc("/surum", func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, surum) })
	m.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" || !yerelMi(r.Host) {
			http.NotFound(w, r)
			return
		}
		sayfaYaz(w, "", nil)
	})
	if !*sessiz {
		tarayiciAc(adres)
	}
	http.Serve(d, m)
}
