-- 037: akşam hesap düzeni (18.12.2026)
alter table kasa_gunu add column if not exists bankaya_yatan numeric not null default 0;
update masraf_kalemi set aktif = false where ad in ('Yakıt','Yemek','Araç bakım','Personel avans','Diğer');
-- + Excel'deki 16 masraf kalemi eklendi (ARAÇ TAMİR ÜCRETİ ... POS)
-- GERİ ALMA: update masraf_kalemi set aktif = (ad in ('Yakıt','Yemek','Araç bakım','Personel avans','Diğer'));
--            alter table kasa_gunu drop column bankaya_yatan;  -- kod: git revert -> 641b7af haline
