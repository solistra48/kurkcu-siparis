-- Müşteri arama yetkisi: plasiyerde kapalı gelir, yönetici Kullanıcılar sayfasından tek tek açar. Ofis kullanıcısını etkilemez.
alter table public.personel add column if not exists musteri_arama boolean not null default false;
-- Tahsilatçının işi arama ile yürüyor: bugünkü hâli korunur, istenirse sayfadan kapatılır
update public.personel k set musteri_arama = true from public.plasiyer p where p.id = k.plasiyer_id and p.tur = 'tahsilatci' and k.rol = 'plasiyer';

create or replace function public.musteri_arayabilir() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.personel where user_id = auth.uid() and aktif and (rol <> 'plasiyer' or musteri_arama)) $$;
-- Araması kapalı plasiyerin görebildiği müşteriler: kendisine sipariş verilmiş olanlar
create or replace function public.benim_musterilerim() returns setof bigint language sql stable security definer set search_path to '' as $$
  select distinct s.musteri_id from public.siparis s where s.plasiyer_id = (select k.plasiyer_id from public.personel k where k.user_id = auth.uid() and k.aktif) $$;
revoke all on function public.musteri_arayabilir(), public.benim_musterilerim() from public, anon;
grant execute on function public.musteri_arayabilir(), public.benim_musterilerim() to authenticated, service_role;
create index if not exists siparis_plasiyer_musteri on public.siparis (plasiyer_id, musteri_id);
