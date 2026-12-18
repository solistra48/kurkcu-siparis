-- Yemek molası: plasiyerin günde bir kez, 1 saat. Moladayken açılan ya da saati gelen siparişler bekler,
-- mola bitince hepsi birden düşer ve tek bildirim gider. Arıza kayıtları beklemez (gaz kaçağı olabilir).
create table if not exists public.yemek_molasi (
  id bigint generated always as identity primary key,
  plasiyer_id int not null references public.plasiyer(id),
  gun date not null default bugun(),
  basladi timestamptz not null default now(),
  bitis timestamptz not null default now() + interval '1 hour',
  bitti timestamptz,
  unique (plasiyer_id, gun)
);
alter table public.yemek_molasi enable row level security;
drop policy if exists personel_okur on public.yemek_molasi;
create policy personel_okur on public.yemek_molasi for select to authenticated using (personel_mi());
grant select on public.yemek_molasi to authenticated;
revoke insert, update, delete on public.yemek_molasi from anon, authenticated;
alter publication supabase_realtime add table public.yemek_molasi;
alter table public.siparis add column if not exists mola_bekliyor boolean not null default false;

create or replace function public.mola_bitisi(p_plasiyer int) returns timestamptz language sql stable security definer set search_path to 'public' as
$$ select max(bitis) from yemek_molasi where plasiyer_id = p_plasiyer and bitti is null and bitis > now() $$;
revoke execute on function public.mola_bitisi(int) from public, anon;
grant execute on function public.mola_bitisi(int) to authenticated;

create or replace function public.siparis_ileri_isaretle() returns trigger language plpgsql set search_path to 'public' as $function$
declare v_mola timestamptz;
begin
  if new.tip = 'siparis' and new.durum in ('yeni', 'yolda') and new.plasiyer_id is not null then v_mola := mola_bitisi(new.plasiyer_id); end if;
  if tg_op = 'INSERT' then
    if new.ileri_tarih is null and v_mola is not null then new.ileri_tarih := v_mola; new.ileri_otomatik := true; new.mola_bekliyor := true; end if;
    new.ileri_bekliyor := new.ileri_tarih is not null and new.ileri_tarih > now();
    return new;
  end if;
  if new.ileri_tarih is distinct from old.ileri_tarih then
    new.mola_bekliyor := false; -- ofis tarihi değiştirdi ya da elle gönderdi
    new.ileri_bekliyor := new.ileri_tarih is not null and new.ileri_tarih > now();
  elsif new.plasiyer_id is distinct from old.plasiyer_id and new.durum in ('yeni', 'yolda') then
    if old.mola_bekliyor and old.ileri_bekliyor then -- molayı bekleyen sipariş başka plasiyere verildi
      new.ileri_tarih := coalesce(v_mola, now()); new.mola_bekliyor := v_mola is not null; new.ileri_bekliyor := v_mola is not null;
    elsif not old.ileri_bekliyor and v_mola is not null then
      new.ileri_tarih := v_mola; new.ileri_otomatik := true; new.mola_bekliyor := true; new.ileri_bekliyor := true;
    end if;
  end if;
  return new;
end $function$;
drop trigger if exists siparis_ileri_isaretle on public.siparis;
create trigger siparis_ileri_isaretle before insert or update of ileri_tarih, plasiyer_id on public.siparis for each row execute function siparis_ileri_isaretle();

create or replace function public.siparis_bildirim_tetik() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  if new.plasiyer_id is null or new.durum not in ('yeni', 'yolda') or new.ileri_bekliyor then return new; end if;
  if tg_op = 'UPDATE' and old.plasiyer_id is not distinct from new.plasiyer_id and not old.ileri_bekliyor then return new; end if;
  if current_setting('kurkcu.toplu', true) = '1' then return new; end if; -- mola sonu: tek toplu bildirim gider
  perform net.http_post(
    url := 'https://cmxqrhcakbifevavgtff.supabase.co/functions/v1/bildirim-gonder',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-yedek-anahtar', (select decrypted_secret from vault.decrypted_secrets where name = 'yedek_anahtar')),
    body := jsonb_build_object('siparis_id', new.id), timeout_milliseconds := 10000);
  return new;
exception when others then return new;
end $function$;

create or replace function public.mola_kapat(p_mola bigint) returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare v_pl int; n int;
begin
  update yemek_molasi set bitti = least(now(), bitis) where id = p_mola and bitti is null returning plasiyer_id into v_pl;
  if v_pl is null then return 0; end if;
  perform set_config('kurkcu.toplu', '1', true);
  update siparis set ileri_tarih = now() where plasiyer_id = v_pl and ileri_bekliyor and durum in ('yeni', 'yolda')
    and (mola_bekliyor or (ileri_otomatik and ileri_tarih <= now()));
  get diagnostics n = row_count;
  perform set_config('kurkcu.toplu', '', true);
  if n = 0 then return 0; end if; -- biriken sipariş yoksa bildirim gitmez
  begin
    perform net.http_post(
      url := 'https://cmxqrhcakbifevavgtff.supabase.co/functions/v1/bildirim-gonder',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-yedek-anahtar', (select decrypted_secret from vault.decrypted_secrets where name = 'yedek_anahtar')),
      body := jsonb_build_object('mola_plasiyer', v_pl, 'adet', n), timeout_milliseconds := 10000);
  exception when others then null;
  end;
  return n;
end $function$;
revoke execute on function public.mola_kapat(bigint) from public, anon, authenticated;

create or replace function public.yemek_molasi_basla(p_plasiyer int) returns timestamptz
language plpgsql security definer set search_path to 'public' as $function$
declare v timestamptz;
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and (rol <> 'plasiyer' or plasiyer_id = p_plasiyer)) then raise exception 'Bu işlem için yetkiniz yok'; end if;
  insert into yemek_molasi (plasiyer_id) values (p_plasiyer) on conflict (plasiyer_id, gun) do nothing returning bitis into v;
  if v is null then raise exception 'Bugünkü yemek molası zaten kullanıldı'; end if;
  return v;
end $function$;
create or replace function public.yemek_molasi_bitir(p_plasiyer int) returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare v bigint;
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and (rol <> 'plasiyer' or plasiyer_id = p_plasiyer)) then raise exception 'Bu işlem için yetkiniz yok'; end if;
  select id into v from yemek_molasi where plasiyer_id = p_plasiyer and bitti is null order by id desc limit 1;
  if v is null then raise exception 'Açık yemek molası yok'; end if;
  return mola_kapat(v);
end $function$;
revoke execute on function public.yemek_molasi_basla(int), public.yemek_molasi_bitir(int) from public, anon;
grant execute on function public.yemek_molasi_basla(int), public.yemek_molasi_bitir(int) to authenticated;

-- Dakikada bir: önce süresi dolan molalar kapanır, sonra saati gelen otomatik siparişler gider (molada olana gitmez)
create or replace function public.ileri_siparis_bildir() returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare n int; m bigint;
begin
  for m in select id from yemek_molasi where bitti is null and bitis <= now() loop perform mola_kapat(m); end loop;
  update siparis s set ileri_bekliyor = false where ileri_bekliyor and ileri_otomatik and durum in ('yeni', 'yolda') and ileri_tarih <= now()
    and not exists (select 1 from yemek_molasi y where y.plasiyer_id = s.plasiyer_id and y.bitti is null);
  get diagnostics n = row_count; return n;
end $function$;
