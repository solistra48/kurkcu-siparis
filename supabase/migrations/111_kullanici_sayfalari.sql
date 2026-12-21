-- Kullanıcılar sayfası: telefon, departman ve ofis kullanıcısının görebileceği sayfalar (null = hepsi).
-- personel tablosuna yalnız personel-yonet işlevi yazar; sayfa listesi menüyü ve sayfaları kapatır, veri yetkisi rol ile korunur.
alter table public.personel add column if not exists telefon text, add column if not exists departman text, add column if not exists sayfalar text[];
