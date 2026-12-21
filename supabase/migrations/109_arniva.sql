-- Arniva'ya irsaliye gönderimi. Anahtarlar firmaya göre ayrı (ör. '2/1'): deneme firmasının eşleşmeleri gerçek firmaya karışmaz.
create table if not exists public.arniva_cari (
  firma text not null, musteri_id bigint not null references public.musteri(id) on delete cascade,
  cari_id text not null, kodu text, adi text not null, zaman timestamptz not null default now(),
  primary key (firma, musteri_id));
create table if not exists public.arniva_stok (
  firma text not null, urun_id integer not null references public.urun(id) on delete cascade,
  stok_id text not null, kodu text, adi text not null, zaman timestamptz not null default now(),
  primary key (firma, urun_id));
-- Sipariş başına tek satır ve tek irsaliye_id: yarıda kalan gönderim aynı kimlikle yinelenir, ikinci irsaliye oluşmaz
create table if not exists public.arniva_gonderim (
  firma text not null, siparis_id bigint not null references public.siparis(id) on delete cascade,
  irsaliye_id text not null unique, durum text not null default 'gonderiliyor' check (durum in ('gonderiliyor','gitti','hata')),
  fisno text, tutar numeric, mesaj text, gonderen uuid default auth.uid(), zaman timestamptz not null default now(),
  primary key (firma, siparis_id));
create index if not exists arniva_gonderim_siparis on public.arniva_gonderim (siparis_id);
create index if not exists arniva_cari_musteri on public.arniva_cari (musteri_id);
create index if not exists arniva_stok_urun on public.arniva_stok (urun_id);
alter table public.arniva_cari enable row level security;
alter table public.arniva_stok enable row level security;
alter table public.arniva_gonderim enable row level security;
create policy yonetici on public.arniva_cari for all to authenticated using ((select yonetici_mi())) with check ((select yonetici_mi()));
create policy yonetici on public.arniva_stok for all to authenticated using ((select yonetici_mi())) with check ((select yonetici_mi()));
create policy yonetici on public.arniva_gonderim for all to authenticated using ((select yonetici_mi())) with check ((select yonetici_mi()));
revoke all on public.arniva_cari, public.arniva_stok, public.arniva_gonderim from anon;
grant select, insert, update, delete on public.arniva_cari, public.arniva_stok, public.arniva_gonderim to authenticated;
