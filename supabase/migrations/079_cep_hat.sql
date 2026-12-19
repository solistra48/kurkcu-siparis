-- Cebe gelen arama: telefondaki uygulama numarayı doğrudan programa yazar.
-- Telefon kapalı uygulamayla da gönderebilsin diye oturum yerine yalnız bu işe yarayan bir anahtar kullanır; burada özeti durur.
create table public.cep_hat (
  id bigint generated always as identity primary key,
  ad text not null,
  ozet text not null unique,
  kullanici uuid not null references public.personel(user_id) on delete cascade,
  olusturuldu timestamptz not null default now(),
  son_arama timestamptz
);
alter table public.cep_hat enable row level security;
revoke all on public.cep_hat from anon, authenticated;
grant select (id, ad, olusturuldu, son_arama), delete on public.cep_hat to authenticated;
create policy ofis_okur on public.cep_hat for select to authenticated using ((select personel_mi()) and not (select plasiyer_mi()));
create policy ofis_siler on public.cep_hat for delete to authenticated using ((select personel_mi()) and not (select plasiyer_mi()));

create function public.cep_hat_bagla(p_ad text) returns text
language plpgsql security definer set search_path to '' as $$
declare a text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.personel_mi() or public.plasiyer_mi() then raise exception 'Bu ayarı yalnız merkez açabilir.'; end if;
  insert into public.cep_hat (ad, ozet, kullanici)
  values (coalesce(nullif(left(trim(p_ad), 60), ''), 'Telefon'), encode(sha256(convert_to(a, 'UTF8')), 'hex'), auth.uid());
  return a;
end $$;
revoke all on function public.cep_hat_bagla(text) from public, anon;
grant execute on function public.cep_hat_bagla(text) to authenticated;

-- Girişsiz çağrılır; anahtarı bilmeyen hiçbir şey yazamaz, kimse bir şey okuyamaz
create function public.cep_arama_yaz(p_anahtar text, p_numara text) returns text
language plpgsql security definer set search_path to '' as $$
declare h bigint; n text := public.numara_duzelt(left(p_numara, 30));
begin
  select c.id into h from public.cep_hat c join public.personel p on p.user_id = c.kullanici and p.aktif and p.rol <> 'plasiyer'
   where c.ozet = encode(sha256(convert_to(left(coalesce(p_anahtar, ''), 200), 'UTF8')), 'hex') for update of c;
  if h is null then return 'taninmadi'; end if;
  if length(n) not between 7 and 20 then return 'numara-yok'; end if;
  -- Android aynı çalışı birden çok bildirebilir
  if exists (select 1 from public.arama where hat = 'uygulama' and numara = n and zaman > now() - interval '15 seconds') then return 'tekrar'; end if;
  insert into public.arama (numara, kaynak, hat) values (n, 'cep', 'uygulama');
  update public.cep_hat set son_arama = now() where id = h;
  return 'tamam';
end $$;
revoke all on function public.cep_arama_yaz(text, text) from public;
grant execute on function public.cep_arama_yaz(text, text) to anon, authenticated;
