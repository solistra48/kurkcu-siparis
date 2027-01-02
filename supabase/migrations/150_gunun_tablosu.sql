-- Telefondaki Günün Tablosu: her plasiyerin bekleyen ve bugün teslim ettiği sipariş sayısı ile ortalama teslimat süresi.
-- Plasiyerler birbirinin siparişini göremediği için security definer; yalnız ad ve sayı döner, müşteri ve tutar dönmez.
-- Bekleyen ve teslim sayıları ana menüdekiyle aynı kuralla sayılır. Dükkânda anında verilen satış süreye girmez.
create or replace function public.gunun_tablosu()
returns table(plasiyer_id int, plasiyer text, bekleyen int, teslim int, ort_dk int, sure_sayisi int)
language sql stable security definer set search_path to 'public' as $function$
  with s as (
    select x.plasiyer_id, x.durum, x.tip,
      case when x.durum = 'teslim' and x.tip = 'siparis' and x.teslim_zamani > x.olusturuldu + interval '5 seconds'
        then greatest(extract(epoch from (x.teslim_zamani - greatest(x.olusturuldu, coalesce(x.ileri_tarih, x.olusturuldu)))) / 60, 0) end dk
    from siparis x
    where (x.durum = 'yeni' and not x.ileri_bekliyor) or (x.durum = 'teslim' and x.teslim_zamani >= gun_basi(bugun()))
  ), o as (
    select s.plasiyer_id, count(*) filter (where durum = 'yeni')::int b, count(*) filter (where durum = 'teslim' and tip <> 'ariza')::int t, round(avg(dk))::int dk, count(dk)::int n
    from s group by 1
  )
  select p.id, p.ad, coalesce(o.b, 0), coalesce(o.t, 0), o.dk, coalesce(o.n, 0)
  from plasiyer p left join o on o.plasiyer_id = p.id
  where personel_mi() and p.aktif and p.tur <> 'tahsilatci'
    and not exists (select 1 from personel k where k.plasiyer_id = p.id and k.rol <> 'plasiyer') -- dükkân hesabı plasiyer değildir
    and (coalesce(o.b, 0) + coalesce(o.t, 0) > 0 or (p.depo_id is not null and exists (select 1 from personel k where k.plasiyer_id = p.id and k.rol = 'plasiyer' and k.aktif)))
  order by 4 desc, 2
$function$;
revoke all on function public.gunun_tablosu() from public, anon;
grant execute on function public.gunun_tablosu() to authenticated;
