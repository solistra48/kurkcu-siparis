-- Stok Satış Raporu: MAVA'dan yüklenen 2026 satışları da satır satır gelir (kaynağı müşteri ekstresiyle aynı tablo, yalnız okunur)
create index if not exists aktarim_mava_hareket_satis_tarih on public.aktarim_mava_hareket (tarih) where not tahsilat;
create or replace function public.mava_satis_detay(p_bas date, p_bit date) returns jsonb language sql stable set search_path to 'public' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'fis', x.fis, 'zaman', x.zaman, 'musteri', x.musteri, 'musteri_grubu', x.mg, 'depo_id', d.id, 'depo', coalesce(x.depo, ''), 'teslim', coalesce(x.kisi, ''),
      'grup_id', g.id, 'grup', coalesce(g.ad, 'DİĞER'), 'urun_id', u.id, 'kod', coalesce(x.kod, ''), 'urun', x.ad, 'adet', x.adet, 'fiyat', x.fiyat, 'tutar', x.tutar) order by x.zaman, x.id desc), '[]'::jsonb)
  from (
    select -(h.musteri_id * 10000000 + h.sira * 1000 + e.ord) id, h.fis, h.tarih at time zone 'Europe/Istanbul' zaman, trim(coalesce(nullif(m.unvan, ''), concat_ws(' ', m.ad, m.soyad))) musteri, coalesce(mg.ad, '') mg,
      h.depo, h.kisi, e.v->>'kod' kod, e.v->>'ad' ad, (e.v->>'adet')::numeric adet, (e.v->>'fiyat')::numeric fiyat, coalesce((e.v->>'tutar')::numeric, (e.v->>'adet')::numeric * (e.v->>'fiyat')::numeric) tutar
    from aktarim_mava_hareket h join mava_yukleme y on y.id = h.yukleme and y.durum = 'aktif' join musteri m on m.id = h.musteri_id left join musteri_grubu mg on mg.id = m.grup_id
    cross join lateral jsonb_array_elements(coalesce(h.satirlar, jsonb_build_array(jsonb_build_object('kod', '20100002', 'ad', 'DEVİR 2025', 'adet', 1, 'fiyat', h.tutar)))) with ordinality e(v, ord)
    where not plasiyer_mi() and not h.tahsilat and h.aciklama is distinct from 'MAVA BAKİYE FARKI' and h.tarih >= p_bas and h.tarih < p_bit + 1
  ) x left join depo d on d.ad = x.depo
  left join lateral (select ur.id from urun ur where ur.kod = x.kod or ur.ad = x.ad order by (ur.kod = x.kod) desc nulls last limit 1) u on true
  left join urun_grubu g on g.kod = left(x.kod, case when length(x.kod) = 10 then 6 else 4 end) or (g.ad = 'TROPİCAL' and x.kod like '002003%')
$function$;
revoke execute on function public.mava_satis_detay(date, date) from public, anon;
grant execute on function public.mava_satis_detay(date, date) to authenticated;
