-- Plasiyerin hesabı alınmamış günleri: nakit, masraf ve banka banka kart. Toplu "Hesap al" bu listeyi kullanır; yalnız kartla tahsilat yapılan gün de açık sayılır.
create or replace function public.plasiyer_acik_gunler(p_plasiyer integer, p_bitis date)
 returns table(gun date, nakit numeric, masraf numeric, kart jsonb)
 language sql stable set search_path to 'public' as $function$
  with k as (
    select x.gun, jsonb_object_agg(x.pos_id, x.tutar) kart from (
      select (t.zaman at time zone 'Europe/Istanbul')::date gun, t.pos_id, sum(t.tutar) tutar
      from tahsilat t where t.plasiyer_id = p_plasiyer and t.durum <> 'silindi' and t.yontem = 'kart' and t.pos_id is not null and t.zaman < gun_basi(p_bitis + 1)
      group by 1, 2 having sum(t.tutar) <> 0) x group by x.gun
  ), n as (select * from plasiyer_nakit_gunleri(p_plasiyer, p_bitis) y where y.nakit <> 0 or y.masraf <> 0)
  select coalesce(n.gun, k.gun), coalesce(n.nakit, 0), coalesce(n.masraf, 0), coalesce(k.kart, '{}'::jsonb)
  from n full join k on k.gun = n.gun
  where not exists (select 1 from hesap_teslim h where h.plasiyer_id = p_plasiyer and h.gun = coalesce(n.gun, k.gun))
  order by 1
$function$;
revoke all on function public.plasiyer_acik_gunler(integer, date) from public, anon;
grant execute on function public.plasiyer_acik_gunler(integer, date) to authenticated, service_role;
-- acik_tutar: açık günlerde biriken, teslim edilecek nakit
drop function public.plasiyer_hesap_durumu(date);
create function public.plasiyer_hesap_durumu(p_gun date)
 returns table(plasiyer_id integer, plasiyer text, son_hesap timestamptz, son_tutar numeric, acik_gun integer, ilk_acik_gun date, teslim_etmeli numeric, acik_tutar numeric)
 language sql stable set search_path to 'public' as $function$
  select p.id, p.ad, sh.zaman, sh.tutar, coalesce(a.n, 0)::int, a.ilk,
    coalesce(g.nakit - g.masraf - g.teslim, 0) - coalesce((select sum(h.kart_fark) from hesap_teslim h where h.plasiyer_id = p.id and h.gun = p_gun), 0), coalesce(a.tutar, 0)
  from plasiyer p
  left join lateral (select h.zaman, h.tutar from hesap_teslim h where h.plasiyer_id = p.id and h.gun <= p_gun order by h.gun desc, h.zaman desc limit 1) sh on true
  left join lateral (select count(*) n, min(x.gun) ilk, sum(x.nakit - x.masraf) tutar from plasiyer_acik_gunler(p.id, p_gun) x) a on true
  left join lateral (select * from plasiyer_nakit_gunleri(p.id, p_gun) x where x.gun = p_gun) g on true
  where p.aktif and p.hesap_verir
  order by p.ad
$function$;
revoke all on function public.plasiyer_hesap_durumu(date) from public, anon;
grant execute on function public.plasiyer_hesap_durumu(date) to authenticated, service_role;
