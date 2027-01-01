-- Müşteri ekstresinde 2026 (MAVA) hareketleri ayrıntılı: ürünler, teslim eden, depo. Stok satış raporlarından hazırlanan dosya
-- MAVA Cari Aktarımı sayfasından yüklenir; bakiyeler 31.12.2026 devri olur. Aynı dosyadaki müşteri listesi değişiklikleri de işlenir.
alter table public.aktarim_mava_hareket add column if not exists kisi text, add column if not exists depo text, add column if not exists satirlar jsonb;

-- p_satirlar: [[kod, sıra, tarih, tahsilat(0/1), fiş, açıklama, tutar, teslim eden?, depo?, ürünler?], …]; dönen: programda bulunamayan kodlar
create or replace function public.mava_yukle_parca(p_yukleme int, p_satirlar jsonb) returns text[] language plpgsql security definer set search_path to 'public' as $function$
declare v text[];
begin
  if not yonetici_mi() then raise exception 'Bu işlemi yönetici yapar'; end if;
  if not exists (select 1 from mava_yukleme where id = p_yukleme and durum = 'yukleniyor') then raise exception 'Yükleme bulunamadı, baştan başlayın'; end if;
  select array_agg(distinct e->>0) into v from jsonb_array_elements(p_satirlar) e where not exists (select 1 from musteri m where m.mava_kodu = e->>0);
  if v is not null then return v; end if;
  insert into aktarim_mava_hareket (yukleme, musteri_id, sira, tarih, tahsilat, fis, aciklama, tutar, kisi, depo, satirlar)
  select p_yukleme, m.id, (e->>1)::int, (e->>2)::timestamp, (e->>3) = '1', nullif(e->>4, ''), nullif(e->>5, ''), (e->>6)::numeric, nullif(e->>7, ''), nullif(e->>8, ''), nullif(e->9, 'null'::jsonb)
  from jsonb_array_elements(p_satirlar) e join musteri m on m.mava_kodu = e->>0
  on conflict do nothing; -- aynı parça yeniden denenirse
  return '{}';
end $function$;

-- Müşteri listesinin önceki hali; yanlış çıkan değişiklik buradan geri alınır
create table if not exists public.aktarim_musteri_degisim (id bigint generated always as identity primary key, musteri_id bigint not null references public.musteri(id) on delete cascade, onceki jsonb, yeni jsonb not null, zaman timestamptz not null default now());
alter table public.aktarim_musteri_degisim enable row level security;
revoke all on public.aktarim_musteri_degisim from anon, authenticated;

create or replace function public.mava_musteri_isle(p jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare e jsonb; a jsonb; x jsonb; t text; v_id bigint; v_yeni boolean; n_yeni int := 0; n_deg int := 0; n_atla int := 0; v_sira int; v_semt int; v_mah int; v_ilk boolean;
begin
  if not yonetici_mi() then raise exception 'Bu işlemi yönetici yapar'; end if;
  for e in select value from jsonb_array_elements(p) loop
    v_id := null; select id into v_id from musteri where mava_kodu = e->>'kod'; v_yeni := v_id is null;
    if v_yeni then
      if not e ? 'adres' or jsonb_typeof(e->'adres'->0->0) = 'number' then n_atla := n_atla + 1; continue; end if;
      insert into musteri (mava_kodu, ad, soyad, grup_id, cari_verilir, muhasebe_kodu)
      values (e->>'kod', e->>'ad', e->>'soyad', coalesce((select id from musteri_grubu where ad = e->>'grup'), 1), coalesce((e->>'cari')::boolean, false), e->>'muh') returning id into v_id;
      insert into aktarim_musteri_degisim (musteri_id, yeni) values (v_id, e); n_yeni := n_yeni + 1;
    else
      if exists (select 1 from aktarim_musteri_degisim d where d.musteri_id = v_id and d.yeni = e) then continue; end if; -- dosya ikinci kez yüklendi
      if e ? 'adres' and jsonb_typeof(e->'adres'->0->0) <> 'number' then continue; end if; -- bu arada elle açılmış yeni müşteri
      insert into aktarim_musteri_degisim (musteri_id, onceki, yeni) select v_id, to_jsonb(m) || jsonb_build_object('adresler', (select jsonb_agg(to_jsonb(adr)) from adres adr where adr.musteri_id = v_id)), e from musteri m where m.id = v_id;
      update musteri set ad = coalesce(e->>'ad', ad), soyad = coalesce(e->>'soyad', soyad), grup_id = coalesce((select id from musteri_grubu where musteri_grubu.ad = e->>'grup'), grup_id),
        cari_verilir = coalesce((e->>'cari')::boolean, cari_verilir), muhasebe_kodu = coalesce(e->>'muh', muhasebe_kodu) where id = v_id;
      n_deg := n_deg + 1;
    end if;
    -- Başka müşteride kayıtlı numara atlanır
    for t in select jsonb_array_elements_text(coalesce(e->'tel', '[]')) loop
      begin
        insert into musteri_telefon (numara, musteri_id, ana) values (t, v_id, not exists (select 1 from musteri_telefon where musteri_id = v_id)) on conflict do nothing;
      exception when raise_exception or check_violation then n_atla := n_atla + 1; end;
    end loop;
    -- Yeni adresler: [sıra?, tip, metin, tarif, semt, mahalle, apartman, dış kapı, iç kapı]
    v_sira := 0;
    for a in select value from jsonb_array_elements(case when v_yeni then (select coalesce(jsonb_agg(jsonb_build_array(ordinality) || value order by ordinality), '[]') from jsonb_array_elements(e->'adres') with ordinality) else coalesce(e->'adres_yeni', '[]') end) loop
      v_sira := (a->>0)::int;
      if exists (select 1 from adres where musteri_id = v_id and (mava_sira = v_sira or metin = tr_buyuk(a->>2))) then continue; end if;
      v_semt := (select id from semt where ad = a->>4); v_mah := (select id from mahalle where semt_id = v_semt and ad = a->>5);
      v_ilk := not exists (select 1 from adres where musteri_id = v_id);
      insert into adres (musteri_id, tip, metin, tarif, semt_id, mahalle_id, apartman, dis_kapi, ic_kapi, varsayilan, mava_sira)
      values (v_id, coalesce(a->>1, 'EV'), a->>2, a->>3, v_semt, v_mah, a->>6, a->>7, a->>8, v_ilk, v_sira);
    end loop;
    if not v_yeni then
      for a in select value from jsonb_array_elements(coalesce(e->'adres', '[]')) loop
        x := a->1; v_semt := (select id from semt where ad = x->>'semt');
        update adres set metin = coalesce(x->>'metin', metin), tarif = coalesce(x->>'tarif', tarif), apartman = coalesce(x->>'apartman', apartman), dis_kapi = coalesce(x->>'dis_kapi', dis_kapi), ic_kapi = coalesce(x->>'ic_kapi', ic_kapi),
          semt_id = coalesce(v_semt, semt_id),
          mahalle_id = case when x ? 'mahalle' or v_semt is not null then (select mh.id from mahalle mh where mh.semt_id = coalesce(v_semt, adres.semt_id) and mh.ad = coalesce(x->>'mahalle', (select ad from mahalle where id = adres.mahalle_id))) else mahalle_id end,
          sokak_id = case when x ? 'mahalle' or v_semt is not null then null else sokak_id end
        where musteri_id = v_id and mava_sira = (a->>0)::int;
      end loop;
    end if;
  end loop;
  return jsonb_build_object('yeni', n_yeni, 'degisen', n_deg, 'atlanan', n_atla);
end $function$;
revoke execute on function public.mava_musteri_isle(jsonb) from public, anon;
grant execute on function public.mava_musteri_isle(jsonb) to authenticated;

-- Ekstre: MAVA satırlarında ürün, teslim eden ve depo; "mava_ozet" 2026 başlığının toplamlarıdır (p_adet'ten etkilenmez)
do $do$
declare d text := pg_get_functiondef('public.musteri_ekstre_ayrinti(bigint,integer)'::regprocedure); o text; c text[][] := array[
  ['x.sira, case when x.tahsilat then ''Tahsilat'' else ''Sipariş'' end, x.fis, x.aciklama, null, null, null, null, case when x.tahsilat then -x.tutar else x.tutar end, null',
   'x.sira, case when x.tahsilat then ''Tahsilat'' when x.aciklama in (''DEVİR 2025'', ''MAVA BAKİYE FARKI'') then ''Devir'' else ''Sipariş'' end, x.fis, x.aciklama, null, x.kisi || coalesce('' · '' || x.depo || '' deposu'', ''''), null, null, case when x.tahsilat then -x.tutar else x.tutar end, x.satirlar'],
  ['''toplam'', coalesce((select max(toplam) from b), 0),',
   '''toplam'', coalesce((select max(toplam) from b), 0), ''mava_ozet'', (select case when count(*) > 0 then jsonb_build_object(''adet'', count(*), ''borc'', coalesce(sum(tutar) filter (where tutar > 0), 0), ''alacak'', coalesce(-sum(tutar) filter (where tutar < 0), 0), ''bakiye'', sum(tutar)) end from b where kaynak = 1),']];
begin
  for i in 1..array_length(c, 1) loop
    o := d; d := replace(d, c[i][1], c[i][2]);
    if o = d then raise exception 'musteri_ekstre_ayrinti: beklenen metin yok (%)', i; end if;
  end loop;
  execute d;
end $do$;
