-- Tahsilatların Arniva'ya aktarımı. Arniva API'sinde tahsilat bölümü açılana kadar "elle işlendi" işareti tutulur.
-- Siparişlerdeki gibi firma başına tek satır ve tek arniva_id: yarıda kalan gönderim aynı kimlikle yinelenir, ikincisi oluşmaz.
create table if not exists public.arniva_tahsilat (
  firma text not null, tahsilat_id bigint not null references public.tahsilat(id) on delete cascade,
  arniva_id text unique, durum text not null default 'gonderiliyor' check (durum in ('gonderiliyor','gitti','hata','elle')),
  fisno text, tutar numeric, mesaj text, gonderen uuid default auth.uid(), zaman timestamptz not null default now(),
  primary key (firma, tahsilat_id));
create index if not exists arniva_tahsilat_tahsilat on public.arniva_tahsilat (tahsilat_id);
alter table public.arniva_tahsilat enable row level security;
create policy yonetici on public.arniva_tahsilat for all to authenticated using ((select yonetici_mi())) with check ((select yonetici_mi()));
revoke all on public.arniva_tahsilat from anon;
grant select, insert, update, delete on public.arniva_tahsilat to authenticated;
