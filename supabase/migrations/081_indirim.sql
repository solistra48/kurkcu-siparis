-- İndirim: yalnız merkez yapar, müşterinin borcunu kapatır; kasada veresiye olarak ikinci kez görünmez
create function public.indirim_yetkisi() returns trigger language plpgsql set search_path to 'public' as $$
begin
  if plasiyer_mi() then raise exception 'İndirimi yalnız dükkândaki yetkili yapar. Merkezi arayın.'; end if;
  return new;
end $$;
create trigger indirim_yetkisi before insert or update of yontem on public.tahsilat for each row when (new.yontem = 'indirim') execute function public.indirim_yetkisi();

create or replace view public.siparis_odeme with (security_invoker = true) as
 select siparis_id,
    coalesce(sum(tutar) filter (where yontem = 'nakit'), 0::numeric) as nakit,
    coalesce(sum(tutar) filter (where yontem = 'kart'), 0::numeric) as kart,
    coalesce(sum(tutar) filter (where yontem = 'havale'), 0::numeric) as havale,
    string_agg((case yontem when 'nakit' then 'Nakit' when 'kart' then 'Kart' when 'havale' then 'Banka' when 'indirim' then 'İndirim' else yontem end || ' ') || trim(both '.' from to_char(tutar, 'FM999999990.99')), ' + ' order by id) as ozet,
    count(*)::int as adet,
    coalesce(sum(tutar) filter (where yontem = 'indirim'), 0::numeric) as indirim
   from tahsilat t where siparis_id is not null and durum <> 'silindi' group by siparis_id;

create or replace view public.siparis_veresiye with (security_invoker = true) as
 select id, musteri_id, plasiyer_id, teslim_zamani, kalan from (
   select s.id, s.musteri_id, s.plasiyer_id, s.teslim_zamani,
     case when s.odeme_durumu = 'cari' then x.tutar - coalesce(so.indirim, 0) when so.siparis_id is null then 0::numeric else greatest(x.tutar - so.nakit - so.kart - so.havale - so.indirim, 0::numeric) end as kalan
   from siparis s join lateral (select coalesce(sum(adet * birim_fiyat), 0::numeric) as tutar from siparis_satir where siparis_id = s.id) x on true
   left join siparis_odeme so on so.siparis_id = s.id where s.durum = 'teslim' and s.tip = 'siparis') y
 where kalan > 0::numeric;

do $do$
declare t text; y text;
begin
  t := pg_get_functiondef('gunluk_kasa'::regproc);
  y := replace(t, 'from t where t.siparis_id = si.id and t.yontem <> ''indirim'') alinan', 'from t where t.siparis_id = si.id) alinan');
  if y = t then raise exception 'kasa'; end if; execute y;

  t := pg_get_functiondef('personel_raporu'::regproc);
  y := replace(t, 'so.havale o_havale,', 'so.havale o_havale, coalesce(so.indirim, 0) o_indirim,');
  y := replace(y, 'when s.odeme_durumu = ''cari'' then s.tutar when', 'when s.odeme_durumu = ''cari'' then s.tutar - s.o_indirim when');
  y := replace(y, 's.o_kart - s.o_havale, 0)', 's.o_kart - s.o_havale - s.o_indirim, 0)');
  if (length(y) - length(replace(y, 'o_indirim', ''))) / 9 <> 3 then raise exception 'personel'; end if; execute y;

  t := pg_get_functiondef('yonetim_raporu'::regproc);
  y := replace(t, 'so.kart + so.havale o_kart_banka,', 'so.kart + so.havale o_kart_banka, coalesce(so.indirim, 0) o_indirim,');
  y := replace(y, 'when s.odeme_durumu = ''cari'' then s.tutar when', 'when s.odeme_durumu = ''cari'' then s.tutar - s.o_indirim when');
  y := replace(y, 's.o_nakit - s.o_kart_banka, 0)', 's.o_nakit - s.o_kart_banka - s.o_indirim, 0)');
  if (length(y) - length(replace(y, 'o_indirim', ''))) / 9 <> 3 then raise exception 'yonetim'; end if; execute y;

  -- Teslimde parçalı ödeme: indirim satırı da olabilir, tek başına olamaz
  t := pg_get_functiondef('siparis_teslim_parcali'::regproc);
  y := replace(t, 'not in (''nakit'', ''kart'', ''havale'') then', 'not in (''nakit'', ''kart'', ''havale'', ''indirim'') then');
  y := replace(y, '  -- Cari verilmeyen', E'  if not exists (select 1 from jsonb_array_elements(p_odemeler) x where x->>''yontem'' <> ''indirim'') then raise exception ''Yalnız indirimle teslim kapatılamaz''; end if;\n  -- Cari verilmeyen');
  y := replace(y, 'order by (x->>''tutar'')::numeric desc, n limit 1', 'order by x->>''yontem'' = ''indirim'', (x->>''tutar'')::numeric desc, n limit 1');
  y := replace(y, 'case when x->>''yontem'' <> ''nakit'' then', 'case when x->>''yontem'' in (''kart'', ''havale'') then');
  y := replace(y, 'concat_ws('' · '', ''Teslimde tahsil · fiş '' || v_fis', 'concat_ws('' · '', case when x->>''yontem'' = ''indirim'' then ''İndirim · fiş '' else ''Teslimde tahsil · fiş '' end || v_fis');
  if (length(y) - length(replace(y, '''indirim''', ''))) / 9 <> 5 or y not like '%in (''kart'', ''havale'') then (x->>''pos_id''%' then raise exception 'parcali %', (length(y) - length(replace(y, '''indirim''', ''))) / 9; end if; execute y;
end $do$;
