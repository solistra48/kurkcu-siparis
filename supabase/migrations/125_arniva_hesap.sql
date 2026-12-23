-- Tahsilatın gideceği Arniva kasa / banka hesabı. anahtar: 'kasa' (nakit) ya da 'havale:<pos_id>', 'kart:<pos_id>' (bizdeki banka / POS)
create table if not exists public.arniva_hesap (
  firma text not null, anahtar text not null check (anahtar ~ '^(kasa|havale:\d+|kart:\d+)$'),
  hesap_id text not null, kodu text, adi text, primary key (firma, anahtar));
alter table public.arniva_hesap enable row level security;
create policy yonetici on public.arniva_hesap for all to authenticated using ((select yonetici_mi())) with check ((select yonetici_mi()));
revoke all on public.arniva_hesap from anon;
grant select, insert, update, delete on public.arniva_hesap to authenticated;
