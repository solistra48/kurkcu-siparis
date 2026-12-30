-- Teslim edilmiş siparişin fiyatını merkez düzeltir: stok ve alınan ödeme değişmez, fark müşterinin hesabına yansır. Her değişiklik iz bırakır.
create table if not exists public.siparis_fiyat_degisim (
  id bigint generated always as identity primary key,
  siparis_id bigint not null references public.siparis(id) on delete cascade,
  satir_id bigint not null, eski numeric not null, yeni numeric not null,
  kisi uuid default auth.uid(), zaman timestamptz not null default now()
);
create index if not exists siparis_fiyat_degisim_siparis on public.siparis_fiyat_degisim (siparis_id);
alter table public.siparis_fiyat_degisim enable row level security;
revoke all on public.siparis_fiyat_degisim from anon, authenticated;
grant select on public.siparis_fiyat_degisim to authenticated;
drop policy if exists okur on public.siparis_fiyat_degisim;
create policy okur on public.siparis_fiyat_degisim for select to authenticated using ((select personel_mi()) and not (select plasiyer_mi()));

-- p_fiyatlar: [{satir_id, eski, yeni}]. p_diger: aynı pencerede değişen not ve belge türü (siparis_duzenle'ye gider), hepsi birlikte yazılır
create or replace function public.siparis_fiyat_duzelt(p_siparis bigint, p_fiyatlar jsonb, p_diger jsonb default '{}') returns void language plpgsql security definer set search_path to 'public' as $fn$
declare s record; r record; e jsonb; v_yeni numeric;
begin
  if not personel_mi() or plasiyer_mi() then raise exception 'Teslim edilmiş siparişin fiyatını yalnız merkez değiştirir'; end if;
  select * into s from siparis where id = p_siparis for update;
  if not found then raise exception 'Sipariş bulunamadı'; end if;
  if s.durum <> 'teslim' or s.tip = 'ariza' then raise exception 'Bu siparişin durumu bu arada değişmiş. Pencereyi kapatıp listeyi yenileyin.'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_fiyatlar, '[]')) loop
    select ss.*, u.ad into r from siparis_satir ss join urun u on u.id = ss.urun_id where ss.id = (e->>'satir_id')::bigint and ss.siparis_id = p_siparis;
    if not found or r.birim_fiyat is distinct from (e->>'eski')::numeric then raise exception 'Bu siparişin fiyatı bu arada değişmiş. Pencereyi kapatıp yeniden açın.'; end if;
    if r.degisim_fiyat is not null then raise exception 'Arızalı değişim ücretsizdir, fiyatı değişmez'; end if;
    if iade_mi(r.ad) then raise exception 'Depozito iadesinin fiyatı teslimden sonra değişmez'; end if;
    v_yeni := round((e->>'yeni')::numeric, 2);
    if v_yeni is null or v_yeni < 0 then raise exception 'Fiyat eksi ya da boş olamaz'; end if;
    if v_yeni = r.birim_fiyat then continue; end if;
    update siparis_satir set birim_fiyat = v_yeni, fiyat_kaynagi = 'elle' where id = r.id;
    insert into siparis_fiyat_degisim (siparis_id, satir_id, eski, yeni) values (p_siparis, r.id, r.birim_fiyat, v_yeni);
  end loop;
  perform siparis_duzenle(p_siparis, coalesce(p_diger, '{}') - 'durum' - 'satirlar' - 'plasiyer_id' - 'depo_id' - 'odeme_durumu');
end $fn$;
revoke all on function public.siparis_fiyat_duzelt(bigint, jsonb, jsonb) from public, anon;
grant execute on function public.siparis_fiyat_duzelt(bigint, jsonb, jsonb) to authenticated;
