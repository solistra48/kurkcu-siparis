-- Sipariş Al > ÖDEME > Avans: müşteri fatura ister; plasiyer kartı avans çeker, nakitse cari fişi yazar.
-- Ödeme şekli teslimde belli olur, bu yüzden avans odeme_yontemi'ne değil ayrı işarete yazılır (ekran 'avans' gönderir, tetik çevirir).
alter table public.siparis add column if not exists avans boolean not null default false;

create or replace function public.siparis_avans_isaretle() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if tg_op = 'UPDATE' and old.durum = 'teslim' and new.durum in ('yeni', 'yolda') then -- teslim geri alındı: ödeme yeniden belli olacak
    if new.avans then new.odeme_yontemi := null; new.pos_id := null; end if;
  elsif new.odeme_yontemi = 'avans' then
    new.avans := true; new.odeme_yontemi := null; new.pos_id := null;
  elsif tg_op = 'UPDATE' and new.durum in ('yeni', 'yolda') then
    new.avans := false; -- merkez teslimden önce başka ödeme şekli seçti
  end if;
  return new;
end $f$;
create or replace trigger siparis_avans_ekle before insert or update of odeme_yontemi on public.siparis for each row execute function siparis_avans_isaretle();
create or replace trigger siparis_avans_geri before update of durum on public.siparis for each row when (old.durum = 'teslim' and new.durum <> 'teslim' and new.avans) execute function siparis_avans_isaretle();

-- Avans siparişin teslimde çekilen kartı, akşam hesabında avans olarak ayrıca görünür (kart toplamına yine dahildir)
create or replace function public.tahsilat_avans_isaretle() returns trigger language plpgsql set search_path to 'public' as $f$
begin
  if exists (select 1 from siparis where id = new.siparis_id and avans) then new.avans := true; end if;
  return new;
end $f$;
create or replace trigger tahsilat_avans before insert on public.tahsilat for each row when (new.yontem = 'kart' and new.siparis_id is not null) execute function tahsilat_avans_isaretle();

-- Listelere işaret eklenir (sütun sona gelir, gerisi aynı)
do $d$
declare v text; t text;
begin
  foreach v in array array['plasiyer_siparisleri', 'bugunku_siparisler'] loop
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = v and column_name = 'avans') then continue; end if;
    t := pg_get_viewdef(('public.' || v)::regclass);
    if (select count(*) from regexp_matches(t, 'AS baska_depo\s+FROM', 'g')) <> 1 then raise exception 'görünüm beklenen gibi değil: %', v; end if;
    execute format('create or replace view public.%I with (security_invoker = true) as %s', v, regexp_replace(t, 'AS baska_depo(\s+FROM)', E'AS baska_depo,\n    s.avans\\1'));
  end loop;
end $d$;
notify pgrst, 'reload schema';
