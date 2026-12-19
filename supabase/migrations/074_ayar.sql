-- Bütün bilgisayarlarda geçerli küçük ayarlar (ilk kullanan: cep telefonunun yerel adresi)
create table public.ayar (anahtar text primary key, deger text, guncellendi timestamptz not null default now(), kaydeden uuid default auth.uid());
alter table public.ayar enable row level security;
revoke all on public.ayar from anon, authenticated;
grant select, insert, update on public.ayar to authenticated;
create policy ofis on public.ayar for all to authenticated using ((select public.personel_mi()) and not (select public.plasiyer_mi())) with check ((select public.personel_mi()) and not (select public.plasiyer_mi()));
