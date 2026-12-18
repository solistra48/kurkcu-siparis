-- Veresiye ve fazla ödeme sipariş sipariş hesaplanır: birinin fazlası başkasının eksiğini kapatmaz.
-- ciro + fazla = siparisten_tahsil + veresiye
drop function if exists public.gunluk_kasa(date, integer);
create function public.gunluk_kasa(p_gun date, p_depo integer default null)
 returns table(plasiyer_id integer, personel text, ciro numeric, nakit numeric, banka numeric, cek numeric, indirim numeric, pos jsonb, siparisten_tahsil numeric, veresiye numeric, cariden_tahsil numeric, toplam_tahsilat numeric, balans numeric, masraf numeric, teslim_nakit numeric, fazla numeric)
 language sql stable set search_path to 'public' as $function$
  with t as (
    select tt.*, (tt.siparis_id is not null) siparisten
    from tahsilat tt
    where tt.durum <> 'silindi' and tt.zaman >= gun_basi(p_gun) and tt.zaman < gun_basi(p_gun + 1)
  ), s as (
    select si.id, si.plasiyer_id, (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = si.id) tutar,
      (select coalesce(sum(t.tutar), 0) from t where t.siparis_id = si.id and t.yontem <> 'indirim') alinan
    from siparis si
    where si.durum = 'teslim' and si.teslim_zamani >= gun_basi(p_gun) and si.teslim_zamani < gun_basi(p_gun + 1)
  ), p as (
    select pl.id, pl.ad from plasiyer pl
    where p_depo is null or exists (select 1 from depo d where d.id = p_depo and d.plasiyer_id = pl.id)
  ), satir as (
    select p.id plasiyer_id, p.ad personel,
      coalesce((select sum(tutar) from s where s.plasiyer_id = p.id), 0) ciro,
      coalesce((select sum(greatest(tutar - alinan, 0)) from s where s.plasiyer_id = p.id), 0) veresiye,
      coalesce((select sum(greatest(alinan - tutar, 0)) from s where s.plasiyer_id = p.id), 0) fazla,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and yontem = 'nakit'), 0) nakit,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and yontem = 'havale'), 0) banka,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and yontem = 'cek'), 0) cek,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and yontem = 'indirim'), 0) indirim,
      coalesce((select jsonb_object_agg(po.ad, coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and t.yontem = 'kart' and t.pos_id = po.id), 0)) from pos po), '{}'::jsonb) pos,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and siparisten and yontem <> 'indirim'), 0) siparisten_tahsil,
      coalesce((select sum(tutar) from t where t.plasiyer_id = p.id and not siparisten and yontem <> 'indirim'), 0) cariden_tahsil,
      coalesce((select sum(m.tutar) from masraf m where m.gun = p_gun and m.odeme = 'plasiyer_odedi' and m.plasiyer_id = p.id), 0) masraf
    from p
  )
  select plasiyer_id, personel, ciro, nakit, banka, cek, indirim, pos, siparisten_tahsil, veresiye, cariden_tahsil,
         siparisten_tahsil + cariden_tahsil toplam_tahsilat, siparisten_tahsil + cariden_tahsil - ciro balans,
         masraf, nakit - masraf teslim_nakit, fazla
  from satir order by personel;
$function$;
revoke execute on function public.gunluk_kasa(date, integer) from public, anon;
grant execute on function public.gunluk_kasa(date, integer) to authenticated, service_role;

-- Tahsilat raporu ve alacak grafiği: eksik ödenen siparişin kalanı da verilen veresiyeye girer
do $do$
declare d text;
begin
  d := pg_get_functiondef('public.tahsilat_raporu(date,date,integer,text,text)'::regprocedure);
  if position('select coalesce(sum(ss.adet * ss.birim_fiyat), 0) tutar, count(distinct s.id) adet, count(distinct s.musteri_id) musteri' || chr(10) || '    from siparis s join siparis_satir ss on ss.siparis_id = s.id' || chr(10) || '    where s.durum = ''teslim'' and s.odeme_durumu = ''cari'' and' in d) = 0 then raise exception 'tahsilat_raporu: beklenen metin yok'; end if;
  d := replace(d, 'select coalesce(sum(ss.adet * ss.birim_fiyat), 0) tutar, count(distinct s.id) adet, count(distinct s.musteri_id) musteri' || chr(10) || '    from siparis s join siparis_satir ss on ss.siparis_id = s.id' || chr(10) || '    where s.durum = ''teslim'' and s.odeme_durumu = ''cari'' and',
    'select coalesce(sum(s.kalan), 0) tutar, count(*) adet, count(distinct s.musteri_id) musteri' || chr(10) || '    from siparis_veresiye s' || chr(10) || '    where');
  create or replace view public.siparis_veresiye with (security_invoker = true) as
    select * from (
      select s.id, s.musteri_id, s.plasiyer_id, s.teslim_zamani,
        case when s.odeme_durumu = 'cari' then x.tutar when so.siparis_id is null then 0 else greatest(x.tutar - so.nakit - so.kart - so.havale, 0) end kalan
      from siparis s join lateral (select coalesce(sum(adet * birim_fiyat), 0) tutar from siparis_satir where siparis_id = s.id) x on true
      left join siparis_odeme so on so.siparis_id = s.id where s.durum = 'teslim' and s.tip = 'siparis') y where kalan > 0;
  revoke all on public.siparis_veresiye from anon;
  grant select on public.siparis_veresiye to authenticated, service_role;
  execute d;
  d := pg_get_functiondef('public.alacak_seyri(date,date,integer)'::regprocedure);
  if position('sum(ss.adet * ss.birim_fiyat) tutar' || chr(10) || '    from siparis s join siparis_satir ss on ss.siparis_id = s.id' || chr(10) || '    where s.durum = ''teslim'' and s.odeme_durumu = ''cari'' and' in d) = 0 then raise exception 'alacak_seyri: beklenen metin yok'; end if;
  execute replace(d, 'sum(ss.adet * ss.birim_fiyat) tutar' || chr(10) || '    from siparis s join siparis_satir ss on ss.siparis_id = s.id' || chr(10) || '    where s.durum = ''teslim'' and s.odeme_durumu = ''cari'' and',
    'sum(s.kalan) tutar' || chr(10) || '    from siparis_veresiye s' || chr(10) || '    where');
end $do$;
