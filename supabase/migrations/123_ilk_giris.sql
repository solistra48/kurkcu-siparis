-- Plasiyerin uygulamaya o gün ilk girdiği saat (Personel Raporu). İlk girişte true döner, uygulama günaydın bildirimini gösterir.
-- 05:00'ten önceki açılış yazılmaz: gece yarısından sonra bakılan telefon ertesi günün girişi sayılmasın.
create table if not exists public.uygulama_giris (
  plasiyer_id int not null references public.plasiyer(id) on delete cascade,
  gun date not null,
  ilk timestamptz not null default now(),
  primary key (plasiyer_id, gun)
);
alter table public.uygulama_giris enable row level security;
revoke all on public.uygulama_giris from anon, authenticated;
grant select on public.uygulama_giris to authenticated;
drop policy if exists ofis_okur on public.uygulama_giris;
create policy ofis_okur on public.uygulama_giris for select to authenticated using ((select personel_mi()) and not (select plasiyer_mi()));

create or replace function public.ilk_giris_yaz() returns boolean
language plpgsql security definer set search_path to 'public' as $function$
declare p int;
begin
  select plasiyer_id into p from personel where user_id = auth.uid() and aktif and rol = 'plasiyer';
  if p is null or extract(hour from now() at time zone 'Europe/Istanbul') < 5 then return false; end if;
  insert into uygulama_giris (plasiyer_id, gun) values (p, bugun()) on conflict do nothing;
  return found;
end $function$;
revoke execute on function public.ilk_giris_yaz() from public, anon;
grant execute on function public.ilk_giris_yaz() to authenticated;
