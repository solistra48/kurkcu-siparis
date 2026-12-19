-- Depozito iadesi: müşteri boşu geri verir, depozitosu siparişten eksi fiyatla düşer. Ürün kartında fiyat artı durur, siparişte kendiliğinden eksi olur.
create function iade_mi(p_ad text) returns boolean language sql immutable set search_path to 'public' as $$ select ad_duz(p_ad) ~ 'IADE' and ad_duz(p_ad) ~ 'DEPOZIT|POLIKARBON DAMACANA' $$;

insert into urun (ad, grup_id, normal_fiyat, sira, aktif, bos_doner, birim, kdv) values
  ('12 KG LPG DEPOZİT İADESİ', 2, 450, 11, true, false, 'Adet', 0), ('2 KG LPG DEPOZİT İADESİ', 2, 400, 12, true, false, 'Adet', 0), ('24 KG LPG DEPOZİT İADESİ', 2, 1800, 13, true, false, 'Adet', 0),
  ('45 KG LPG DEPOZİT İADESİ', 2, 3500, 14, true, false, 'Adet', 0), ('2 KG MARİN DEPOZİT İADESİ', 2, 750, 15, true, false, 'Adet', 0), ('12 KG LPG İZOMAX DEPOZİT İADESİ', 2, 700, 16, true, false, 'Adet', 0),
  ('POLİKARBON DAMACANA İADESİ', 3, 180, 106, true, false, 'Adet', 0);

alter table siparis_satir drop constraint siparis_satir_birim_fiyat_check;
create function siparis_satir_isaret() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if iade_mi((select ad from urun where id = new.urun_id)) then new.birim_fiyat := -abs(new.birim_fiyat);
  elsif new.birim_fiyat < 0 then raise exception 'Fiyat eksi olamaz'; end if;
  return new;
end $$;
create trigger siparis_satir_isaret before insert or update of birim_fiyat, urun_id on siparis_satir for each row execute function siparis_satir_isaret();

do $do$
declare d text; y text;
begin
  d := pg_get_functiondef('fiyat_bul(bigint,integer)'::regprocedure);
  y := replace(d, 'select coalesce(o.fiyat, g.fiyat, u.normal_fiyat),', 'select coalesce(o.fiyat, g.fiyat, u.normal_fiyat) * case when iade_mi(u.ad) then -1 else 1 end,');
  if y = d then raise exception 'fiyat_bul'; end if; execute y;
  d := pg_get_functiondef('musteri_fiyatlari(bigint)'::regprocedure);
  y := replace(d, 'coalesce(o.fiyat, g.fiyat, u.normal_fiyat), u.normal_fiyat,', 'coalesce(o.fiyat, g.fiyat, u.normal_fiyat) * case when iade_mi(u.ad) then -1 else 1 end, u.normal_fiyat * case when iade_mi(u.ad) then -1 else 1 end,');
  if y = d then raise exception 'musteri_fiyatlari'; end if; execute y;
  d := pg_get_functiondef('siparis_duzenle(bigint,jsonb)'::regprocedure);
  y := replace(d, 'if v_fiyat < 0 then', 'if v_fiyat < 0 and not iade_mi((select ad from urun where id = v_urun)) then');
  if y = d then raise exception 'siparis_duzenle'; end if; execute y;
  -- Teslimde iade edilen boş tüp depoya girer
  d := pg_get_functiondef('siparis_teslim(bigint,text,numeric,integer,jsonb)'::regprocedure);
  y := replace(d, '  -- Boşu dönmeyen ürünler de depodan düşer', $x$  for r in select ss.adet, u.ad from siparis_satir ss join urun u on u.id = ss.urun_id where ss.siparis_id = p_siparis and iade_mi(u.ad) and round(ss.adet) > 0 loop
    insert into stok_hareket (depo_id, urun_id, durum, miktar, tur, grup, siparis_id, musteri_id, aciklama)
    select v_depo, u.id, 'bos', round(r.adet)::int, 'teslim', v_grup, p_siparis, s.musteri_id, 'Depozito iadesi · fiş ' || s.fis_no
    from urun u where u.aktif and u.bos_doner and tup_boyu(u.ad) = tup_boyu(r.ad) order by (tup_cinsi(u.ad) = tup_cinsi(r.ad)) desc, u.sira, u.id limit 1;
  end loop;
  -- Boşu dönmeyen ürünler de depodan düşer$x$);
  if y = d then raise exception 'siparis_teslim 1'; end if;
  d := y; y := replace(d, 'and not depozit_mi(u.ad)
  group by', 'and not depozit_mi(u.ad) and not iade_mi(u.ad)
  group by');
  if y = d then raise exception 'siparis_teslim 2'; end if; execute y;
  -- Depo kontrolünde iade, depozitli sayısından düşer
  d := pg_get_functiondef('depo_kontrol(date,integer)'::regprocedure);
  y := replace(d, 'h.tur, h.siparis_id from dv', 'h.tur, h.siparis_id, h.aciklama from dv');
  y := replace(y, 'durum = ''bos'' and miktar > 0) ba, -sum(miktar) filter (where tur = ''teslim'' and durum = ''bos'' and miktar < 0) bd',
    'durum = ''bos'' and miktar > 0 and coalesce(aciklama, '''') not like ''Depozito iadesi%'') ba, -sum(miktar) filter (where tur = ''teslim'' and durum = ''bos'' and (miktar < 0 or aciklama like ''Depozito iadesi%'')) bd');
  if y !~ 'h.aciklama from dv' or y !~ 'or aciklama like' then raise exception 'depo_kontrol'; end if; execute y;
end $do$;
