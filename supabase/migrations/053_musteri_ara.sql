-- Müşteri arama: telefon 4 rakamdan itibaren (son 4 rakam önce), isimde kelime sırası fark etmez, en yakın sonuç üstte
create or replace function public.musteri_ara(q text) returns table(id bigint, mava_kodu text, ad text, soyad text, grup text, cari_verilir boolean, telefon text, adres text, semt text)
language sql stable set search_path to 'public', 'extensions' as $function$
  with g as (select trim(q) t, case when trim(q) ~ '^[0-9\s()+./-]+$' then regexp_replace(q, '\D', '', 'g') else '' end r),
  aday as (
    select t.musteri_id id, min(case when t.numara like '%' || g.r then 1 else 2 end) sira from g join musteri_telefon t on length(g.r) >= 4 and t.numara like '%' || g.r || '%' group by 1
    union all
    select m.id, case when concat_ws(' ', m.ad, m.soyad) ilike g.t || '%' then 1 when concat_ws(' ', m.ad, m.soyad) ilike '%' || g.t || '%' then 2 else 3 end
    from g join musteri m on length(g.t) >= 2 and g.r = '' and not exists (select 1 from regexp_split_to_table(g.t, '\s+') k where concat_ws(' ', m.ad, m.soyad) not ilike '%' || k || '%')
    union all
    select m.id, 0 from g join musteri m on m.mava_kodu = g.t
    union all
    select a.musteri_id, 4 from g join adres a on length(g.t) >= 3 and a.apartman ilike '%' || g.t || '%'
  ), tek as (select aday.id, min(aday.sira) sira from aday group by 1)
  select m.id, m.mava_kodu, m.ad, m.soyad, gr.ad, m.cari_verilir,
    (select numara from musteri_telefon t where t.musteri_id = m.id order by (length(g.r) >= 4 and t.numara like '%' || g.r || '%') desc, ana desc limit 1),
    (select metin from adres a where a.musteri_id = m.id order by varsayilan desc, mava_sira limit 1),
    (select s.ad from adres a join semt s on s.id = a.semt_id where a.musteri_id = m.id order by varsayilan desc, mava_sira limit 1)
  from tek join musteri m on m.id = tek.id cross join g left join musteri_grubu gr on gr.id = m.grup_id
  order by tek.sira, m.ad, m.soyad, m.id limit 30;
$function$;
