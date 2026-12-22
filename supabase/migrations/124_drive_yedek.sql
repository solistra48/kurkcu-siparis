-- Yedek günde üç kez (03:17, 13:17, 21:17) alınır; Google Drive'daki kopyalama kodu yedekleri kendi anahtarıyla indirir (edge function: yedek-drive).
-- Anahtar yalnız yedek listesini görmeye ve indirmeye yarar; Vault'ta durur, koda yönetici düğmesiyle eklenir.
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'drive_anahtar') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'drive_anahtar');
  end if;
end $$;

create or replace function public.drive_anahtar_dogru(anahtar text) returns boolean
language sql security definer set search_path to '' as $function$
  select exists (select 1 from vault.decrypted_secrets where name = 'drive_anahtar' and decrypted_secret = anahtar)
$function$;
revoke execute on function public.drive_anahtar_dogru(text) from public, anon, authenticated;
grant execute on function public.drive_anahtar_dogru(text) to service_role;

create or replace function public.drive_anahtari() returns text
language plpgsql security definer set search_path to '' as $function$
begin
  if not public.yonetici_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = 'drive_anahtar');
end $function$;
revoke execute on function public.drive_anahtari() from public, anon;
grant execute on function public.drive_anahtari() to authenticated;

create table if not exists public.yedek_drive (id int primary key default 1 check (id = 1), son timestamptz not null, dosya text not null, adet int not null);
alter table public.yedek_drive enable row level security;
revoke all on public.yedek_drive from anon, authenticated;
grant select on public.yedek_drive to authenticated;
grant all on public.yedek_drive to service_role;
drop policy if exists yonetici_okur on public.yedek_drive;
create policy yonetici_okur on public.yedek_drive for select to authenticated using ((select yonetici_mi()));

select cron.schedule('gece-yedegi', '17 0,10,18 * * *', 'select public.gece_yedegi_baslat()');
