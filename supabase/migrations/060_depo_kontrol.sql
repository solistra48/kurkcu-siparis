-- Akşam depo kontrolü: önceki sayım + giren − çıkan − satış = olması gereken; plasiyerin beyanıyla karşılaştırılır.
-- Toplamda (dolu + boş) satılan dolunun yerine boşu gelir; yalnız depozitli ve emanet kalan tüpler toplamı düşürür.
-- Arızalı tüp dolu tüptür: müşteriden alınan arızalı doluya eklenir. 'arizali' sütunları dolunun içindeki arızalıyı gösterir.
do $do$
declare d text := pg_get_functiondef('public.depo_sayim_gonder(jsonb)'::regprocedure); e text;
begin
  e := replace(d, '''Sayım: ''', '''Depo sayımı: '''); -- sayımın kendi düzeltmesi kontrolde hareket sayılmaz
  if e = d then raise exception 'depo_sayim_gonder: beklenen metin yok'; end if;
  execute e;
end $do$;

do $do$
declare d text := pg_get_functiondef('public.depo_durum(date,integer)'::regprocedure); e text;
begin
  e := replace(d, 'teslim'' and x.durum = ''dolu''', 'teslim'' and x.durum in (''dolu'', ''arizali'')');
  if (length(e) - length(d)) <> 2 * (length(' in (''dolu'', ''arizali'')') - length(' = ''dolu''')) then raise exception 'depo_durum: beklenen metin yok'; end if;
  execute e;
end $do$;

create or replace function public.depo_kontrol(p_gun date, p_depo int default null)
returns table (depo_id int, urun_id int, urun text, tup boolean, devir_gun date, onceki_dolu int, onceki_bos int,
  giren_dolu int, cikan_dolu int, giren_bos int, cikan_bos int, satis int, bos_alinan int, depozitli int, emanet int, emanet_iade int, arizali int,
  olmali_dolu int, olmali_bos int, beyan_dolu int, beyan_bos int)
language sql stable set search_path to 'public' as $function$
  with cift as (
    select s.depo_id, s.urun_id from depo_sayim s where s.gun <= p_gun and (p_depo is null or s.depo_id = p_depo) group by 1, 2
  ), dv as (
    select c.*, (select max(s.gun) from depo_sayim s where s.depo_id = c.depo_id and s.urun_id = c.urun_id and s.gun < p_gun) g from cift c
  ), x as (
    select dv.depo_id, dv.urun_id, h.durum, h.miktar, h.tur, h.siparis_id from dv join stok_hareket h on h.depo_id = dv.depo_id and h.urun_id = dv.urun_id and h.gun > dv.g and h.gun <= p_gun
    where not (h.tur = 'duzeltme' and coalesce(h.aciklama, '') like 'Depo sayımı:%')
  ), t as (
    select x.depo_id, x.urun_id,
      sum(miktar) filter (where tur not in ('teslim', 'emanet_iade') and durum <> 'bos' and miktar > 0) gd, -sum(miktar) filter (where tur not in ('teslim', 'emanet_iade') and durum <> 'bos' and miktar < 0) cd,
      sum(miktar) filter (where tur not in ('teslim', 'emanet_iade') and durum = 'bos' and miktar > 0) gb, -sum(miktar) filter (where tur not in ('teslim', 'emanet_iade') and durum = 'bos' and miktar < 0) cb,
      -sum(miktar) filter (where tur = 'teslim' and durum = 'dolu') st, sum(miktar) filter (where tur = 'teslim' and durum = 'bos') ba, sum(miktar) filter (where tur = 'teslim' and durum = 'arizali') ar,
      sum(miktar) filter (where tur = 'emanet_iade') ei
    from x group by 1, 2
  ), em as (
    select y.depo_id, y.urun_id, sum(ss.depozitli) dz, sum(ss.emanet) em
    from (select distinct x.depo_id, x.urun_id, x.siparis_id from x where x.tur = 'teslim' and x.durum = 'dolu') y join siparis_satir ss on ss.siparis_id = y.siparis_id and ss.urun_id = y.urun_id group by 1, 2
  )
  select dv.depo_id, dv.urun_id, u.ad, u.bos_doner, dv.g, o.dolu, o.bos,
    coalesce(t.gd, 0)::int, coalesce(t.cd, 0)::int, coalesce(t.gb, 0)::int, coalesce(t.cb, 0)::int, coalesce(t.st, 0)::int, coalesce(t.ba, 0)::int,
    coalesce(em.dz, 0)::int, coalesce(em.em, 0)::int, coalesce(t.ei, 0)::int, coalesce(t.ar, 0)::int,
    (o.dolu + coalesce(t.gd, 0) - coalesce(t.cd, 0) - coalesce(t.st, 0) + coalesce(t.ar, 0))::int, (o.bos + coalesce(t.gb, 0) - coalesce(t.cb, 0) + coalesce(t.ba, 0) + coalesce(t.ei, 0))::int,
    case when b.dolu_sayildi then b.dolu end, case when b.bos_sayildi then b.bos end
  from dv join urun u on u.id = dv.urun_id
  left join depo_sayim o on o.depo_id = dv.depo_id and o.urun_id = dv.urun_id and o.gun = dv.g
  left join t on t.depo_id = dv.depo_id and t.urun_id = dv.urun_id left join em on em.depo_id = dv.depo_id and em.urun_id = dv.urun_id
  left join depo_sayim b on b.depo_id = dv.depo_id and b.urun_id = dv.urun_id and b.gun = p_gun
$function$;
revoke execute on function public.depo_kontrol(date, int) from public;
grant execute on function public.depo_kontrol(date, int) to authenticated;
