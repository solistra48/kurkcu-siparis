-- 1) Personeli seçilmemiş (merkezde alınan) tahsilat ve plasiyersiz sipariş Günlük Kasa'da "MERKEZ / OFİS" satırında görünür
create or replace function public.gunluk_kasa(p_gun date, p_depo integer default null)
 returns table(plasiyer_id integer, personel text, ciro numeric, nakit numeric, banka numeric, cek numeric, indirim numeric, pos jsonb, siparisten_tahsil numeric, veresiye numeric, cariden_tahsil numeric, toplam_tahsilat numeric, balans numeric, masraf numeric, teslim_nakit numeric, fazla numeric)
 language sql stable set search_path to 'public' as $function$
  with t as (
    select tt.id, coalesce(tt.plasiyer_id, 0) plasiyer_id, tt.siparis_id, tt.tutar, tt.yontem, tt.pos_id, (tt.siparis_id is not null) siparisten
    from tahsilat tt
    where tt.durum <> 'silindi' and tt.zaman >= gun_basi(p_gun) and tt.zaman < gun_basi(p_gun + 1)
  ), s as (
    select si.id, coalesce(si.plasiyer_id, 0) plasiyer_id, (select coalesce(sum(adet * birim_fiyat), 0) from siparis_satir where siparis_id = si.id) tutar,
      (select coalesce(sum(t.tutar), 0) from t where t.siparis_id = si.id and t.yontem <> 'indirim') alinan
    from siparis si
    where si.durum = 'teslim' and si.teslim_zamani >= gun_basi(p_gun) and si.teslim_zamani < gun_basi(p_gun + 1)
  ), p as (
    select pl.id, pl.ad from plasiyer pl
    where p_depo is null or pl.depo_id = p_depo
    union all
    select 0, 'Merkez / Ofis' where p_depo is null and (exists (select 1 from t where t.plasiyer_id = 0) or exists (select 1 from s where s.plasiyer_id = 0 and s.tutar > 0))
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
  from satir order by plasiyer_id = 0, personel;
$function$;

-- 2) Kapanmış günün nakdi değişirse (hesap düzeltildi, masraf eklendi, dükkan satışı) kasa kendiliğinden yeniden açılır; kontrol edilip tekrar kapatılır. Para başka güne geçmez.
alter table public.kasa_gunu add column degisti timestamptz; -- kapandıktan sonra değişiklik oldu, yeniden kapatılmayı bekliyor
create function public.kasa_yeniden_ac() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare k jsonb; v_gun date;
begin
  for k in select x from unnest(array[case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end]) x where x is not null loop
    if tg_table_name = 'masraf' and k->>'odeme' <> 'kasadan_nakit' then continue; end if;
    if tg_table_name = 'tahsilat' then
      if k->>'yontem' <> 'nakit' or exists (select 1 from plasiyer p where p.id = (k->>'plasiyer_id')::int and p.hesap_verir) then continue; end if;
      v_gun := ((k->>'zaman')::timestamptz at time zone 'Europe/Istanbul')::date;
    else v_gun := (k->>'gun')::date; end if;
    update kasa_gunu set kapandi = null, degisti = now() where gun = v_gun and kapandi is not null;
  end loop;
  return null;
end $$;
revoke all on function public.kasa_yeniden_ac() from public, anon, authenticated;
create trigger kasa_yeniden_ac after insert or delete or update of tutar, gun, plasiyer_id on public.hesap_teslim for each row execute function public.kasa_yeniden_ac();
create trigger kasa_yeniden_ac after insert or delete or update of tutar, gun, odeme on public.masraf for each row execute function public.kasa_yeniden_ac();
create trigger kasa_yeniden_ac after insert or delete or update of tutar, gun, yon on public.kasa_diger for each row execute function public.kasa_yeniden_ac();
create trigger kasa_yeniden_ac after insert or delete or update of tutar, zaman, yontem, durum, plasiyer_id on public.tahsilat for each row execute function public.kasa_yeniden_ac();
