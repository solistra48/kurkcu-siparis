-- Teslimde parçalı ödeme (nakit + kart + banka) ve banka ödemesinde hangi banka olduğu
create index if not exists tahsilat_siparis_idx on public.tahsilat (siparis_id) where siparis_id is not null;

-- Siparişin teslimde alınan ödemelerinin dökümü (raporlar ve listeler buna bakar)
create or replace view public.siparis_odeme with (security_invoker = true) as
  select t.siparis_id, coalesce(sum(t.tutar) filter (where t.yontem = 'nakit'), 0) nakit, coalesce(sum(t.tutar) filter (where t.yontem = 'kart'), 0) kart,
    coalesce(sum(t.tutar) filter (where t.yontem = 'havale'), 0) havale,
    string_agg(case t.yontem when 'nakit' then 'Nakit' when 'kart' then 'Kart' when 'havale' then 'Banka' else t.yontem end || ' ' || trim(to_char(t.tutar, 'FM999999990.99'), '.'), ' + ' order by t.id) ozet, count(*)::int adet
  from tahsilat t where t.siparis_id is not null and t.durum <> 'silindi' and t.yontem <> 'indirim' group by t.siparis_id;
revoke all on public.siparis_odeme from anon;
grant select on public.siparis_odeme to authenticated, service_role;

-- p_odemeler: [{"yontem":"nakit","tutar":1000},{"yontem":"kart","tutar":850,"pos_id":2}]; aciklama ve vade isteğe bağlı
create or replace function public.siparis_teslim_parcali(p_siparis bigint, p_odemeler jsonb, p_satirlar jsonb default null) returns void
language plpgsql set search_path to 'public' as $function$
declare e jsonb; v_ana jsonb; v_fis bigint; v_musteri bigint; v_plasiyer int; v_ilk bigint; v_alinan numeric; v_tutar numeric; v_cari boolean;
begin
  if jsonb_array_length(coalesce(p_odemeler, '[]')) = 0 then raise exception 'En az bir ödeme girin'; end if;
  for e in select * from jsonb_array_elements(p_odemeler) loop
    if e->>'yontem' is null or e->>'yontem' not in ('nakit', 'kart', 'havale') then raise exception 'Geçersiz ödeme şekli'; end if;
    if coalesce((e->>'tutar')::numeric, 0) <= 0 then raise exception 'Her ödemeye sıfırdan büyük bir tutar yazın'; end if;
    if e->>'yontem' in ('kart', 'havale') and nullif(e->>'pos_id', '') is null then raise exception 'Kart ve banka ödemesinde hangi banka olduğunu seçin'; end if;
  end loop;
  -- Cari verilmeyen müşteride eksik ödemeyle teslim kesinlikle kapanmaz
  select sum((x->>'tutar')::numeric) into v_alinan from jsonb_array_elements(p_odemeler) x;
  select m.cari_verilir, (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = si.id) into v_cari, v_tutar
  from siparis si join musteri m on m.id = si.musteri_id where si.id = p_siparis;
  if not v_cari and v_alinan < v_tutar then raise exception 'Bu müşteriye cari verilmez: % ₺ eksik, tamamı alınmadan teslim edilemez', trim(to_char(v_tutar - v_alinan, 'FM999999990.99'), '.'); end if;
  perform set_config('app.parcali', '1', true); -- toplam burada denetlendi, siparis_teslim tek parçaya bakmasın
  -- Siparişin ödeme şekli en büyük ödemeninkidir; teslim, stok ve o ödeme siparis_teslim ile yazılır
  select x into v_ana from jsonb_array_elements(p_odemeler) with ordinality t(x, n) order by (x->>'tutar')::numeric desc, n limit 1;
  perform siparis_teslim(p_siparis, v_ana->>'yontem', (v_ana->>'tutar')::numeric, nullif(v_ana->>'pos_id', '')::int, p_satirlar);
  perform set_config('app.parcali', '', true);
  select fis_no, musteri_id, plasiyer_id into v_fis, v_musteri, v_plasiyer from siparis where id = p_siparis;
  select max(id) into v_ilk from tahsilat where siparis_id = p_siparis;
  update tahsilat set aciklama = concat_ws(' · ', aciklama, nullif(v_ana->>'aciklama', '')), vade = nullif(v_ana->>'vade', '')::date where id = v_ilk;
  insert into tahsilat (musteri_id, siparis_id, tutar, yontem, pos_id, plasiyer_id, aciklama, vade)
  select v_musteri, p_siparis, (x->>'tutar')::numeric, x->>'yontem', case when x->>'yontem' <> 'nakit' then (x->>'pos_id')::int end, v_plasiyer, concat_ws(' · ', 'Teslimde tahsil · fiş ' || v_fis, nullif(x->>'aciklama', '')), nullif(x->>'vade', '')::date
  from jsonb_array_elements(p_odemeler) with ordinality t(x, n)
  where n <> (select n from jsonb_array_elements(p_odemeler) with ordinality t(x, n) order by (x->>'tutar')::numeric desc, n limit 1) order by n;
end $function$;
revoke execute on function public.siparis_teslim_parcali(bigint, jsonb, jsonb) from public, anon;
grant execute on function public.siparis_teslim_parcali(bigint, jsonb, jsonb) to authenticated, service_role;

-- Var olan fonksiyonlarda küçük değişiklikler; beklenen metin bulunmazsa migration durur
do $do$
declare d text;
  function_yok constant text := 'Beklenen metin bulunamadı: ';
begin
  -- Mağaza Satış: banka ödemesinde banka da yazılır
  d := pg_get_functiondef('public.siparis_teslim(bigint,text,numeric,integer,jsonb)'::regprocedure);
  if position('case when p_yontem = ''kart'' then p_pos end' in d) = 0 or position('case when p_yontem = ''kart'' then p_pos else pos_id end' in d) = 0 then raise exception '% siparis_teslim', function_yok; end if;
  d := replace(replace(d, 'case when p_yontem = ''kart'' then p_pos end', 'case when p_yontem in (''kart'', ''havale'') then p_pos end'), 'case when p_yontem = ''kart'' then p_pos else pos_id end', 'case when p_yontem in (''kart'', ''havale'') then p_pos else pos_id end');
  if position('into v_tutar from siparis_satir where siparis_id = p_siparis;' in d) = 0 then raise exception '% siparis_teslim tutar', function_yok; end if;
  d := replace(d, 'into v_tutar from siparis_satir where siparis_id = p_siparis;', 'into v_tutar from siparis_satir where siparis_id = p_siparis;' || chr(10) ||
    '  if p_yontem in (''nakit'', ''kart'', ''havale'') and p_tutar < v_tutar and not s.cari_verilir and coalesce(current_setting(''app.parcali'', true), '''') <> ''1'' then raise exception ''Bu müşteriye cari verilmez, tamamı alınmadan teslim edilemez''; end if;');
  execute d;

  -- Tahsilat düzenleme: banka seçimi korunur; parçalı ödemede siparişin ödeme şekli en büyük ödemeden gelir
  d := pg_get_functiondef('public.tahsilat_duzenle(bigint,jsonb)'::regprocedure);
  if position('pos_id = case when p->>''yontem'' = ''kart'' then (p->>''pos_id'')::int end,' in d) = 0
    or position('update siparis set odeme_yontemi = p->>''yontem'', pos_id = case when p->>''yontem'' = ''kart'' then (p->>''pos_id'')::int end where id = t.siparis_id;' in d) = 0 then raise exception '% tahsilat_duzenle', function_yok; end if;
  d := replace(d, 'update siparis set odeme_yontemi = p->>''yontem'', pos_id = case when p->>''yontem'' = ''kart'' then (p->>''pos_id'')::int end where id = t.siparis_id;',
    'update siparis s set odeme_yontemi = b.yontem, pos_id = b.pos_id from (select yontem, pos_id from tahsilat where siparis_id = t.siparis_id and durum <> ''silindi'' and yontem in (''nakit'', ''kart'', ''havale'') order by tutar desc, id limit 1) b where s.id = t.siparis_id;');
  d := replace(d, 'pos_id = case when p->>''yontem'' = ''kart'' then (p->>''pos_id'')::int end,', 'pos_id = case when p->>''yontem'' in (''kart'', ''havale'') then nullif(p->>''pos_id'', '''')::int end,');
  execute d;

  -- Ekstre: bankanın adı görünür; çek ve indirim "Banka" yazmaz
  d := pg_get_functiondef('public.musteri_ekstre(bigint)'::regprocedure);
  if position('else ''Banka'' end' in d) = 0 then raise exception '% musteri_ekstre', function_yok; end if;
  execute replace(d, 'else ''Banka'' end', 'when ''cek'' then ''Çek / senet'' when ''indirim'' then ''İndirim'' else ''Banka'' || coalesce('' · '' || po.ad, '''') end');

  -- Personel raporu: nakit / kart / banka gerçek ödemelerden
  d := pg_get_functiondef('public.personel_raporu(date,date)'::regprocedure);
  if position('select s.*, (select sum(ss.adet' in d) = 0 or position('from siparis s' || chr(10) in d) = 0 or position('sum(s.tutar) filter (where s.odeme_durumu = ''cari'') cari' in d) = 0
    or position('sum(s.tutar) filter (where s.odeme_durumu <> ''cari'' and s.odeme_yontemi = ''havale'') havale' in d) = 0 then raise exception '% personel_raporu', function_yok; end if;
  d := replace(d, 'select s.*, (select sum(ss.adet', 'select s.*, so.nakit o_nakit, so.kart o_kart, so.havale o_havale, (select sum(ss.adet');
  d := replace(d, 'from siparis s' || chr(10), 'from siparis s left join siparis_odeme so on so.siparis_id = s.id' || chr(10));
  d := replace(d, 'sum(s.tutar) filter (where s.odeme_durumu <> ''cari'' and coalesce(s.odeme_yontemi, ''nakit'') = ''nakit'') nakit', 'sum(coalesce(s.o_nakit, case when coalesce(s.odeme_yontemi, ''nakit'') = ''nakit'' then s.tutar else 0 end)) filter (where s.odeme_durumu <> ''cari'') nakit');
  d := replace(d, 'sum(s.tutar) filter (where s.odeme_durumu <> ''cari'' and s.odeme_yontemi = ''kart'') kart', 'sum(coalesce(s.o_kart, case when s.odeme_yontemi = ''kart'' then s.tutar else 0 end)) filter (where s.odeme_durumu <> ''cari'') kart');
  d := replace(d, 'sum(s.tutar) filter (where s.odeme_durumu <> ''cari'' and s.odeme_yontemi = ''havale'') havale', 'sum(coalesce(s.o_havale, case when s.odeme_yontemi = ''havale'' then s.tutar else 0 end)) filter (where s.odeme_durumu <> ''cari'') havale');
  d := replace(d, 'sum(s.tutar) filter (where s.odeme_durumu = ''cari'') cari', 'sum(case when s.odeme_durumu = ''cari'' then s.tutar when s.o_nakit is null then 0 else greatest(s.tutar - s.o_nakit - s.o_kart - s.o_havale, 0) end) cari');
  execute d;

  -- Yönetim raporu (günlük / aylık döküm): aynı düzeltme
  d := pg_get_functiondef('public.yonetim_raporu(date,date,integer,text)'::regprocedure);
  if position('(select coalesce(sum(tutar), 0) from s where s.odeme_durumu <> ''cari'' and coalesce(s.odeme_yontemi, ''nakit'') = ''nakit''' in d) = 0
    or position('(select coalesce(sum(tutar), 0) from s where s.odeme_durumu <> ''cari'' and s.odeme_yontemi in (''kart'', ''havale'')' in d) = 0
    or position('(select coalesce(sum(tutar), 0) from s where s.odeme_durumu = ''cari'' and' in d) = 0
    or position('    from siparis s' || chr(10) || '    where s.durum = ''teslim''' in d) = 0 or position('select s.*, (s.teslim_zamani' in d) = 0 then raise exception '% yonetim_raporu', function_yok; end if;
  d := replace(d, 'select s.*, (s.teslim_zamani', 'select s.*, so.nakit o_nakit, so.kart + so.havale o_kart_banka, (s.teslim_zamani');
  d := replace(d, '    from siparis s' || chr(10) || '    where s.durum = ''teslim''', '    from siparis s left join siparis_odeme so on so.siparis_id = s.id' || chr(10) || '    where s.durum = ''teslim''');
  d := replace(d, '(select coalesce(sum(tutar), 0) from s where s.odeme_durumu <> ''cari'' and coalesce(s.odeme_yontemi, ''nakit'') = ''nakit''', '(select coalesce(sum(coalesce(s.o_nakit, case when coalesce(s.odeme_yontemi, ''nakit'') = ''nakit'' then s.tutar else 0 end)), 0) from s where s.odeme_durumu <> ''cari''');
  d := replace(d, '(select coalesce(sum(tutar), 0) from s where s.odeme_durumu <> ''cari'' and s.odeme_yontemi in (''kart'', ''havale'')', '(select coalesce(sum(coalesce(s.o_kart_banka, case when s.odeme_yontemi in (''kart'', ''havale'') then s.tutar else 0 end)), 0) from s where s.odeme_durumu <> ''cari''');
  d := replace(d, '(select coalesce(sum(tutar), 0) from s where s.odeme_durumu = ''cari'' and', '(select coalesce(sum(case when s.odeme_durumu = ''cari'' then s.tutar when s.o_nakit is null then 0 else greatest(s.tutar - s.o_nakit - s.o_kart_banka, 0) end), 0) from s where');
  execute d;

  -- Telefondaki liste: parçalı ödeme "Nakit 1000 + Kart 850" yazar
  d := rtrim(pg_get_viewdef('public.plasiyer_siparisleri'::regclass, true), ';');
  if position('s.arayan_numara' || chr(10) || '   FROM siparis s' in d) = 0 then raise exception '% plasiyer_siparisleri', function_yok; end if;
  d := replace(d, 's.arayan_numara' || chr(10) || '   FROM siparis s', 's.arayan_numara,' || chr(10) || '    ( SELECT so.ozet FROM siparis_odeme so WHERE so.siparis_id = s.id AND so.adet > 1) AS odemeler' || chr(10) || '   FROM siparis s');
  execute 'create or replace view public.plasiyer_siparisleri with (security_invoker = true) as ' || d;
end $do$;
