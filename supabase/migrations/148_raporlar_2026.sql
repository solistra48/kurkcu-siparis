-- Ürün Toplamları, Personel ve Yönetim raporlarına MAVA'dan yüklenen 2026 satışları. Yalnız okur; 2025'ten devreden borçlar satış sayılmaz.
-- Plasiyer adla eşleşir; okunamayanlar PLASİYER BELİRSİZ olarak kalır
create or replace function public.mava_urun_ozet(p_bas date, p_bit date, p_plasiyer int default null)
returns table(grup text, grup_sira int, urun_id int, urun text, adet numeric, tutar numeric, siparis_sayisi int) language sql stable set search_path to 'public' as $function$
  with x as (
    select h.musteri_id, h.sira, e->>'kod' kod, e->>'ad' ad, (e->>'adet')::numeric adet, coalesce((e->>'tutar')::numeric, (e->>'adet')::numeric * (e->>'fiyat')::numeric) tutar
    from aktarim_mava_hareket h join mava_yukleme y on y.id = h.yukleme and y.durum = 'aktif' cross join lateral jsonb_array_elements(h.satirlar) e
    where not plasiyer_mi() and not h.tahsilat and h.satirlar is not null and h.tarih >= p_bas and h.tarih < p_bit + 1 and e->>'ad' <> 'DEVİR 2025'
      and (p_plasiyer is null or h.kisi = (select tr_buyuk(p.ad) from plasiyer p where p.id = p_plasiyer))
  ), o as (select kod, ad, sum(adet) adet, sum(tutar) tutar, count(distinct (musteri_id, sira))::int n from x group by 1, 2)
  select coalesce(g.ad, 'Diğer'), coalesce(g.sira, 999), (select u.id from urun u where u.kod = o.kod or u.ad = o.ad order by (u.kod = o.kod) desc nulls last limit 1), o.ad, o.adet, o.tutar, o.n
  from o left join urun_grubu g on g.kod = left(o.kod, case when length(o.kod) = 10 then 6 else 4 end) or (g.ad = 'TROPİCAL' and o.kod like '002003%')
  order by 2, o.tutar desc $function$;

create or replace function public.mava_personel_ozet(p_bas date, p_bit date)
returns table(kisi text, gun_sayisi int, teslim_sayisi int, tup_adet numeric, su_adet numeric, diger_adet numeric, ciro numeric) language sql stable set search_path to 'public' as $function$
  with x as (
    select case when h.kisi like '% / %' then 'BİRDEN FAZLA PLASİYER' else coalesce(h.kisi, 'PLASİYER BELİRSİZ') end kisi, h.tarih::date gun, h.musteri_id, h.sira, e->>'kod' kod, (e->>'adet')::numeric adet,
      coalesce((e->>'tutar')::numeric, (e->>'adet')::numeric * (e->>'fiyat')::numeric) tutar
    from aktarim_mava_hareket h join mava_yukleme y on y.id = h.yukleme and y.durum = 'aktif' cross join lateral jsonb_array_elements(h.satirlar) e
    where not plasiyer_mi() and not h.tahsilat and h.satirlar is not null and h.tarih >= p_bas and h.tarih < p_bit + 1 and e->>'ad' <> 'DEVİR 2025'
  )
  select x.kisi, count(distinct x.gun)::int, count(distinct (x.musteri_id, x.sira))::int, coalesce(sum(x.adet) filter (where g.sg_turu = 'TÜP'), 0), coalesce(sum(x.adet) filter (where g.sg_turu = 'SU'), 0),
    coalesce(sum(x.adet) filter (where g.sg_turu is null or g.sg_turu not in ('TÜP', 'SU')), 0), sum(x.tutar)
  from x left join urun_grubu g on g.kod = left(x.kod, case when length(x.kod) = 10 then 6 else 4 end) or (g.ad = 'TROPİCAL' and x.kod like '002003%')
  group by 1 order by 7 desc $function$;

create or replace function public.mava_donem_ozet(p_bas date, p_bit date, p_plasiyer int default null, p_gruplama text default 'gun')
returns table(donem date, siparis int, ciro numeric) language sql stable set search_path to 'public' as $function$
  select case when p_gruplama = 'ay' then date_trunc('month', h.tarih)::date else h.tarih::date end, count(distinct (h.musteri_id, h.sira))::int,
    sum(coalesce((e->>'tutar')::numeric, (e->>'adet')::numeric * (e->>'fiyat')::numeric))
  from aktarim_mava_hareket h join mava_yukleme y on y.id = h.yukleme and y.durum = 'aktif' cross join lateral jsonb_array_elements(h.satirlar) e
  where not plasiyer_mi() and not h.tahsilat and h.satirlar is not null and h.tarih >= p_bas and h.tarih < p_bit + 1 and e->>'ad' <> 'DEVİR 2025'
    and (p_plasiyer is null or h.kisi = (select tr_buyuk(p.ad) from plasiyer p where p.id = p_plasiyer))
  group by 1 order by 1 $function$;
revoke execute on function public.mava_urun_ozet(date, date, int), public.mava_personel_ozet(date, date), public.mava_donem_ozet(date, date, int, text) from public, anon;
grant execute on function public.mava_urun_ozet(date, date, int), public.mava_personel_ozet(date, date), public.mava_donem_ozet(date, date, int, text) to authenticated;
