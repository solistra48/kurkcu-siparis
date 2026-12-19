# Supabase hesabı kaybolursa yeniden kurulum

Gerekenler: son `kurkcu-yedek-….json.gz`, `kurkcu-mava-….ndjson.gz` (ikisi de programdaki **Yedekler** penceresinden indirilir) ve bu depo.

1. Yeni Supabase projesi açılır. pg_cron, pg_net ve Vault eklentileri etkinleştirilir.
2. Yedek dosyasındaki `yapi` alanı (SQL metni) SQL düzenleyicide çalıştırılır. İçindeki `gece_yedegi_baslat`, `siparis_bildirim_tetik` ve benzeri işlevlerde eski proje adresi yeni adresle değiştirilir.
3. `set session_replication_role = replica;` altında `tablolar` yüklenir (her tablo için `insert … overriding system value select * from json_populate_recordset(…)`); MAVA dosyasının her satırı `aktarim_mava_hareket` için bir JSON dizisidir.
4. `yapi` metninin sonundaki "VERİLER YÜKLENDİKTEN SONRA" bloğu çalıştırılır (sıra numaraları).
5. Kullanıcı girişleri yeniden açılır (şifreler yedekte yoktur). Yeni kullanıcı kimlikleri `personel.user_id` ile eşleştirilir.
6. Vault'a `yedek_anahtar` yazılır, `supabase/functions` altındaki işlevler ve sırları yüklenir.
7. `src/lib/supabase.ts` içindeki proje adresi ve genel anahtar değiştirilip site yayınlanır.

Deneme: `yedek-dene` işlevi bir yedek dosyasını gerçek tablolara dokunmadan `yedek_deneme` şemasına açar.
