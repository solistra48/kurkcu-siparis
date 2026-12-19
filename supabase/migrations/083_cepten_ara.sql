-- Programdan cep ile arama: komut Firebase ile bağlı telefona gider, telefon arar ve sonucu yazar
alter table public.cep_hat add column fcm text, add column arar boolean not null default false;
grant select (arar) on public.cep_hat to authenticated;
create table public.cep_komut (
  id bigint generated always as identity primary key,
  hat_id bigint not null references public.cep_hat(id) on delete cascade,
  numara text not null,
  isteyen uuid default auth.uid(),
  zaman timestamptz not null default now(),
  durum text not null default 'gonderildi' check (durum in ('gonderildi', 'ariyor', 'dokun', 'mesgul', 'izin-yok', 'gec', 'ulasilamadi'))
);
create index on public.cep_komut (hat_id, zaman);
alter table public.cep_komut enable row level security;
revoke all on public.cep_komut from anon, authenticated;
grant select on public.cep_komut to authenticated;
create policy ofis_okur on public.cep_komut for select to authenticated using ((select personel_mi()) and not (select plasiyer_mi()));

create function public.cep_hat_bildir(p_anahtar text, p_fcm text, p_arar boolean) returns text language plpgsql security definer set search_path to '' as $$
begin
  if length(coalesce(p_fcm, '')) not between 20 and 4096 then return 'gecersiz'; end if;
  update public.cep_hat c set fcm = p_fcm, arar = coalesce(p_arar, false) from public.personel p
   where p.user_id = c.kullanici and p.aktif and p.rol <> 'plasiyer' and c.ozet = encode(sha256(convert_to(left(coalesce(p_anahtar, ''), 200), 'UTF8')), 'hex');
  return case when found then 'tamam' else 'taninmadi' end;
end $$;
create function public.cep_komut_sonuc(p_anahtar text, p_komut bigint, p_durum text) returns text language plpgsql security definer set search_path to '' as $$
begin
  if p_durum is null or p_durum not in ('ariyor', 'dokun', 'mesgul', 'izin-yok', 'gec') then return 'gecersiz'; end if;
  update public.cep_komut k set durum = p_durum from public.cep_hat c
   where k.id = p_komut and k.hat_id = c.id and k.durum = 'gonderildi' and c.ozet = encode(sha256(convert_to(left(coalesce(p_anahtar, ''), 200), 'UTF8')), 'hex');
  return case when found then 'tamam' else 'taninmadi' end;
end $$;
-- Merkez çağırır (cepten-ara işlevi üzerinden): son bağlanan, arama izni verilmiş telefon arar
create function public.cep_komut_ac(p_numara text) returns table(komut bigint, telefon text, hat bigint) language plpgsql security definer set search_path to '' as $$
declare h record; n text := public.numara_duzelt(left(p_numara, 30)); v bigint;
begin
  if not public.personel_mi() or public.plasiyer_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if n !~ '^\d{7,11}$' then raise exception 'Numara geçersiz'; end if;
  select c.id, c.ad into h from public.cep_hat c where c.arar and c.fcm is not null order by c.olusturuldu desc limit 1 for update;
  if not found then raise exception 'Arama yapacak telefon bağlı değil'; end if;
  if exists (select 1 from public.cep_komut k where k.hat_id = h.id and k.zaman > now() - interval '2 seconds') then raise exception 'Az önce bir arama başlatıldı'; end if;
  insert into public.cep_komut (hat_id, numara) values (h.id, n) returning id into v;
  return query select v, h.ad, h.id;
end $$;
revoke all on function public.cep_hat_bildir(text, text, boolean), public.cep_komut_sonuc(text, bigint, text), public.cep_komut_ac(text) from public, anon;
grant execute on function public.cep_hat_bildir(text, text, boolean), public.cep_komut_sonuc(text, bigint, text) to anon, authenticated;
grant execute on function public.cep_komut_ac(text) to authenticated;
