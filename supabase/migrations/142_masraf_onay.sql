-- Personelin (plasiyer) yazdığı masraf merkez onaylayana kadar masraf tablosuna girmez; kasa, hesap ve raporlar bu yüzden etkilenmez.
-- Merkezin yazdığı masraf ile depozito iadesi (siparişten gelen) onaysız geçer.
create table if not exists public.masraf_onay (
  id bigint generated always as identity primary key,
  gun date not null, kalem_id integer not null references public.masraf_kalemi(id), aciklama text, tutar numeric not null check (tutar > 0),
  plasiyer_id integer not null references public.plasiyer(id), zaman timestamptz not null default now(), kaydeden uuid default auth.uid(),
  durum text not null default 'bekliyor' check (durum in ('bekliyor', 'onaylandi', 'reddedildi', 'iptal')),
  karar_veren uuid, karar_zaman timestamptz, masraf_id bigint
);
create index if not exists masraf_onay_bekleyen on public.masraf_onay (plasiyer_id, gun);
create index if not exists masraf_onay_masraf on public.masraf_onay (masraf_id) where masraf_id is not null;
alter table public.masraf_onay enable row level security;
revoke all on public.masraf_onay from anon, authenticated;
grant select on public.masraf_onay to authenticated;
drop policy if exists okur on public.masraf_onay;
create policy okur on public.masraf_onay for select to authenticated
  using ((select personel_mi()) and (not (select plasiyer_mi()) or plasiyer_id = (select benim_plasiyerim())));

-- Eski sürümü açık kalan telefonlar da aynı yoldan geçer: kayıt nereden gelirse gelsin onaya düşer
create or replace function public.masraf_onaya_dusur() returns trigger language plpgsql security definer set search_path to 'public' as $fn$
begin
  if new.siparis_id is not null or not plasiyer_mi() then return new; end if;
  if new.odeme <> 'plasiyer_odedi' or new.plasiyer_id is distinct from benim_plasiyerim() or new.plasiyer_id is null then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if new.gun not between bugun() - 6 and bugun() then raise exception 'Bu güne masraf girilmez'; end if;
  insert into masraf_onay (gun, kalem_id, aciklama, tutar, plasiyer_id) values (new.gun, new.kalem_id, new.aciklama, new.tutar, new.plasiyer_id);
  return null;
end $fn$;
drop trigger if exists masraf_onaya_dusur on public.masraf;
create trigger masraf_onaya_dusur before insert on public.masraf for each row execute function public.masraf_onaya_dusur();

-- Onaylanmış masraf nereden silinirse silinsin onay kaydı iptal olur
create or replace function public.masraf_onay_silindi() returns trigger language plpgsql security definer set search_path to 'public' as $fn$
begin
  update masraf_onay set durum = 'iptal', masraf_id = null, karar_veren = auth.uid(), karar_zaman = now() where masraf_id = old.id;
  return null;
end $fn$;
drop trigger if exists masraf_onay_silindi on public.masraf;
create trigger masraf_onay_silindi after delete on public.masraf for each row execute function public.masraf_onay_silindi();

-- Evet / Hayır. Dönen gün: masrafın yazıldığı gün (o günün hesabı alınmışsa hesabı açık ilk gün)
create or replace function public.masraf_onay_karar(p_id bigint, p_onay boolean) returns date language plpgsql security definer set search_path to 'public' as $fn$
declare o masraf_onay; v_gun date; v_masraf bigint;
begin
  if not personel_mi() or plasiyer_mi() then raise exception 'Masrafı yalnız merkez onaylar'; end if;
  select * into o from masraf_onay where id = p_id for update;
  if not found then raise exception 'Masraf bulunamadı'; end if;
  if o.durum = 'onaylandi' then raise exception 'Bu masraf zaten onaylanmış'; end if;
  if not p_onay then
    if o.durum <> 'bekliyor' then raise exception 'Bu masraf için karar verilmiş, sayfayı yenileyin'; end if;
    update masraf_onay set durum = 'reddedildi', karar_veren = auth.uid(), karar_zaman = now() where id = p_id;
    return null;
  end if;
  v_gun := o.gun;
  if exists (select 1 from hesap_teslim h where h.plasiyer_id = o.plasiyer_id and h.gun = v_gun) then
    v_gun := bugun();
    if exists (select 1 from hesap_teslim h where h.plasiyer_id = o.plasiyer_id and h.gun = v_gun) then v_gun := v_gun + 1; end if;
  end if;
  insert into masraf (gun, kalem_id, tutar, aciklama, odeme, plasiyer_id, kaydeden) values (v_gun, o.kalem_id, o.tutar, o.aciklama, 'plasiyer_odedi', o.plasiyer_id, coalesce(o.kaydeden, auth.uid())) returning id into v_masraf;
  update masraf_onay set durum = 'onaylandi', masraf_id = v_masraf, karar_veren = auth.uid(), karar_zaman = now() where id = p_id;
  return v_gun;
end $fn$;

-- Verilmiş onayı iptal: masraf kasadan çıkar
create or replace function public.masraf_onay_iptal(p_id bigint) returns void language plpgsql security definer set search_path to 'public' as $fn$
declare o masraf_onay;
begin
  if not personel_mi() or plasiyer_mi() then raise exception 'Masrafı yalnız merkez iptal eder'; end if;
  select * into o from masraf_onay where id = p_id for update;
  if not found or o.durum <> 'onaylandi' then raise exception 'Bu masraf onaylı değil, sayfayı yenileyin'; end if;
  if exists (select 1 from masraf m join hesap_teslim h on h.plasiyer_id = m.plasiyer_id and h.gun = m.gun where m.id = o.masraf_id) then
    raise exception 'Bu masrafın olduğu günün hesabı alınmış. Önce Günlük Kasa''dan o hesap teslimini silin.'; end if;
  delete from masraf where id = o.masraf_id;
end $fn$;
revoke all on function public.masraf_onaya_dusur(), public.masraf_onay_silindi() from public, anon, authenticated;
revoke all on function public.masraf_onay_karar(bigint, boolean), public.masraf_onay_iptal(bigint) from public, anon;
grant execute on function public.masraf_onay_karar(bigint, boolean), public.masraf_onay_iptal(bigint) to authenticated;

do $d$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'masraf_onay') then
    alter publication supabase_realtime add table public.masraf_onay; end if;
end $d$;
