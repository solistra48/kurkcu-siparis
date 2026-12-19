-- Depozito ürünleri: satılan her depozito, o boydaki bir boş tüpü (damacanayı) depodan düşürür. Kendi stoğu tutulmaz.
create function ad_duz(p_ad text) returns text language sql immutable set search_path to 'public' as $$ select translate(upper(p_ad), 'İıi', 'III') $$;
create function depozit_mi(p_ad text) returns boolean language sql immutable set search_path to 'public' as $$ select ad_duz(p_ad) ~ 'DEPOZIT|POLIKARBON DAMACANA' and ad_duz(p_ad) !~ 'IADE' $$;
create function tup_boyu(p_ad text) returns text language sql immutable set search_path to 'public' as $$ select case when ad_duz(p_ad) ~ 'DAMACANA' then 'DAM' else (regexp_match(ad_duz(p_ad), '(\d+) *KG'))[1] end $$;
create function tup_cinsi(p_ad text) returns text language sql immutable set search_path to 'public' as $$ select coalesce((regexp_match(ad_duz(p_ad), 'MARIN|IZOMAX'))[1], '') $$;

insert into urun (ad, grup_id, normal_fiyat, sira, aktif, bos_doner, birim, kdv) values
  ('12 KG LPG DEPOZİT', 2, 450, 1, true, false, 'Adet', 0), ('2 KG LPG DEPOZİT', 2, 400, 2, true, false, 'Adet', 0), ('24 KG LPG DEPOZİT', 2, 1800, 3, true, false, 'Adet', 0),
  ('45 KG LPG DEPOZİT', 2, 3500, 4, true, false, 'Adet', 0), ('2 KG MARİN DEPOZİT', 2, 750, 5, true, false, 'Adet', 0), ('12 KG LPG İZOMAX DEPOZİT', 2, 700, 6, true, false, 'Adet', 0);

-- Plasiyer teslim ederken depozito ekler (yalnız ekler; fiyatı sunucu bulur, adet siparişteki tüpü geçemez)
create function siparis_depozito_ekle(p_siparis bigint, p jsonb) returns void language plpgsql security definer set search_path to 'public' as $$
declare e jsonb; u record; f record; v_musteri bigint; v_adet int; v_satir bigint;
begin
  if jsonb_array_length(coalesce(p, '[]')) = 0 then return; end if;
  perform yetki_siparis(p_siparis);
  select musteri_id into v_musteri from siparis where id = p_siparis and durum = 'yeni' for update;
  if not found then raise exception 'Bu siparişe artık depozito eklenemez'; end if;
  for e in select * from jsonb_array_elements(p) loop
    v_adet := (e->>'adet')::int;
    select * into u from urun where id = (e->>'urun_id')::int and aktif;
    if not found or not depozit_mi(u.ad) then raise exception 'Depozito ürünü bulunamadı'; end if;
    if coalesce(v_adet, 0) <= 0 then raise exception 'Depozito adedi sıfırdan büyük olmalı'; end if;
    select * into f from fiyat_bul(v_musteri, u.id);
    select id into v_satir from siparis_satir where siparis_id = p_siparis and urun_id = u.id order by id limit 1;
    if found then update siparis_satir set adet = adet + v_adet where id = v_satir;
    else insert into siparis_satir (siparis_id, urun_id, adet, birim_fiyat, fiyat_kaynagi) values (p_siparis, u.id, v_adet, f.fiyat, f.kaynak); end if;
    if (select coalesce(sum(ss.adet) filter (where depozit_mi(x.ad)), 0) > coalesce(sum(ss.adet) filter (where x.bos_doner), 0)
        from siparis_satir ss join urun x on x.id = ss.urun_id where ss.siparis_id = p_siparis and tup_boyu(x.ad) = tup_boyu(u.ad)) then raise exception 'Depozito adedi siparişteki tüp sayısını geçemez'; end if;
  end loop;
end $$;
revoke execute on function siparis_depozito_ekle(bigint, jsonb) from public, anon, authenticated;

do $do$
declare d text; y text;
begin
  -- Teslim: depozito satırları tüplere dağıtılır, tüpü olmayan depozito boş stoktan doğrudan düşer
  d := pg_get_functiondef('siparis_teslim(bigint,text,numeric,integer,jsonb)'::regprocedure);
  y := replace(d, 'b numeric; dz numeric; em numeric; ar numeric; j jsonb;', 'b numeric; dz numeric; em numeric; ar numeric; j jsonb; t record; pay jsonb := ''{}''; kalan numeric; al numeric; v_min numeric;');
  y := replace(y, 'v_depo := siparis_deposu(p_siparis);', $x$v_depo := siparis_deposu(p_siparis);
  for r in select ss.adet, u.ad from siparis_satir ss join urun u on u.id = ss.urun_id where ss.siparis_id = p_siparis and not u.bos_doner and depozit_mi(u.ad) order by tup_cinsi(u.ad) desc, ss.id loop
    kalan := round(r.adet);
    for t in select ss.id, ss.adet from siparis_satir ss join urun u on u.id = ss.urun_id where ss.siparis_id = p_siparis and u.bos_doner and tup_boyu(u.ad) = tup_boyu(r.ad) order by (tup_cinsi(u.ad) = tup_cinsi(r.ad)) desc, ss.id loop
      al := least(kalan, t.adet - coalesce((pay->>t.id::text)::numeric, 0));
      if al > 0 then pay := pay || jsonb_build_object(t.id::text, coalesce((pay->>t.id::text)::numeric, 0) + al); kalan := kalan - al; end if;
    end loop;
    if kalan > 0 then
      insert into stok_hareket (depo_id, urun_id, durum, miktar, tur, grup, siparis_id, musteri_id, aciklama)
      select v_depo, u.id, 'bos', -kalan::int, 'teslim', v_grup, p_siparis, s.musteri_id, 'Depozito · fiş ' || s.fis_no
      from urun u where u.aktif and u.bos_doner and tup_boyu(u.ad) = tup_boyu(r.ad) order by (tup_cinsi(u.ad) = tup_cinsi(r.ad)) desc, u.sira, u.id limit 1;
    end if;
  end loop;$x$);
  y := replace(y, 'if least(b, dz, em, ar) < 0', $x$v_min := coalesce((pay->>r.id::text)::numeric, 0);
    if dz < v_min then dz := v_min; b := r.adet - dz - em - ar; end if;
    if least(b, dz, em, ar) < 0$x$);
  y := replace(y, 'where ss.siparis_id = p_siparis and not u.bos_doner
  group by', 'where ss.siparis_id = p_siparis and not u.bos_doner and not depozit_mi(u.ad)
  group by');
  if length(y) < length(d) + 1000 or y !~ 'v_min :=' or y !~ 'v_min numeric' or y !~ 'not u.bos_doner and not depozit_mi' then raise exception 'siparis_teslim değişmedi'; end if;
  execute y;

  d := pg_get_functiondef('gonderim_yaz(uuid,text,jsonb,text,boolean,numeric)'::regprocedure);
  y := replace(d, 'if p_tur = ''teslim'' then', 'if p_tur = ''teslim'' then
      perform siparis_depozito_ekle(v_sip, p->''depozito'');');
  if y = d then raise exception 'gonderim_yaz değişmedi'; end if;
  execute y;

  -- Depo kontrolü: tüpsüz depozito da "Depozitli" sütununda görünür
  d := pg_get_functiondef('depo_kontrol(date,integer)'::regprocedure);
  y := replace(d, 'sum(miktar) filter (where tur = ''teslim'' and durum = ''bos'') ba,', 'sum(miktar) filter (where tur = ''teslim'' and durum = ''bos'' and miktar > 0) ba, -sum(miktar) filter (where tur = ''teslim'' and durum = ''bos'' and miktar < 0) bd,');
  y := replace(y, 'coalesce(em.dz, 0)::int,', '(coalesce(em.dz, 0) + coalesce(t.bd, 0))::int,');
  y := replace(y, '+ coalesce(t.ba, 0) + coalesce(t.ei, 0))::int', '+ coalesce(t.ba, 0) - coalesce(t.bd, 0) + coalesce(t.ei, 0))::int');
  if y !~ '\) bd,' or y !~ 'em.dz, 0\) \+ coalesce\(t.bd' or y !~ '- coalesce\(t.bd' then raise exception 'depo_kontrol değişmedi'; end if;
  execute y;
end $do$;
