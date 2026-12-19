-- Plasiyerin kayıtları telefonda numaralanır; aynı numara ikinci kez gelirse yeniden yazılmaz. İnternet yokken telefonda bekler, gelince gider.
create table public.gonderim (
  no uuid primary key, tur text not null check (tur in ('teslim', 'ariza', 'tahsilat', 'masraf')), plasiyer_id int references public.plasiyer(id), kullanici uuid default auth.uid(),
  ozet text, geldi timestamptz not null default now(), p jsonb, hata text, goruldu timestamptz); -- p ve hata yalnız kaydedilemeyenlerde dolu
create index gonderim_hatali on public.gonderim (geldi) where hata is not null and goruldu is null;
alter table public.gonderim enable row level security;
revoke all on public.gonderim from anon, authenticated;
grant select, update on public.gonderim to authenticated;
create policy ofis_okur on public.gonderim for select to authenticated using ((select public.personel_mi()) and not (select public.plasiyer_mi()));
create policy ofis_isaretler on public.gonderim for update to authenticated using ((select public.personel_mi()) and not (select public.plasiyer_mi())) with check ((select public.personel_mi()) and not (select public.plasiyer_mi()));

-- p_bekledi: kayıt telefonda bekleyip geldi; p_gecikme kaç saniye önce yapıldığıdır. Bekleyen kayıt yazılamazsa kaybolmaz, merkezin ana sayfasına düşer.
create function public.gonderim_yaz(p_no uuid, p_tur text, p jsonb, p_ozet text default null, p_bekledi boolean default false, p_gecikme numeric default 0) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_pl int; v_an timestamptz := now(); v_gun date; v_sip bigint := nullif(p->>'siparis_id', '')::bigint; v_tutar numeric := (p->>'tutar')::numeric; v_hata text; v_kod text;
begin
  if not personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  v_pl := case when plasiyer_mi() then benim_plasiyerim() else coalesce(nullif(p->>'plasiyer_id', '')::int, (select plasiyer_id from siparis where id = v_sip)) end;
  insert into gonderim (no, tur, plasiyer_id, ozet) values (p_no, p_tur, v_pl, left(p_ozet, 300)) on conflict do nothing;
  if not found then return jsonb_build_object('tamam', true, 'tekrar', true, 'hata', (select hata from gonderim where no = p_no and kullanici = auth.uid())); end if;
  if p_bekledi then
    v_an := now() - make_interval(secs => least(greatest(coalesce(p_gecikme, 0), 0), 6 * 86400));
    v_gun := (v_an at time zone 'Europe/Istanbul')::date;
    -- Hesabı alınmış ya da kasası kapanmış güne sonradan para yazılmaz, bugüne yazılır
    if exists (select 1 from hesap_teslim h where h.plasiyer_id = v_pl and h.gun >= v_gun) or exists (select 1 from kasa_gunu k where k.gun >= v_gun and k.kapandi is not null) then v_an := now(); end if;
  end if;
  v_gun := (v_an at time zone 'Europe/Istanbul')::date;
  begin
    if p_tur = 'teslim' then
      if jsonb_array_length(coalesce(p->'odemeler', '[]')) > 0 then perform siparis_teslim_parcali(v_sip, p->'odemeler', p->'satirlar');
      else perform siparis_teslim(v_sip, p->>'yontem', null, null, p->'satirlar'); end if;
      if v_an <> now() then
        update siparis set teslim_zamani = greatest(v_an, olusturuldu) where id = v_sip;
        update tahsilat set zaman = v_an where siparis_id = v_sip and zaman = now();
        update stok_hareket set zaman = v_an where siparis_id = v_sip and zaman = now();
      end if;
    elsif p_tur = 'ariza' then
      perform ariza_kapat(v_sip, p->>'cozum');
      if v_an <> now() then update siparis set teslim_zamani = greatest(v_an, olusturuldu) where id = v_sip; end if;
    elsif p_tur = 'tahsilat' then
      if not coalesce(v_tutar > 0, false) then raise exception 'Tutar girin'; end if;
      if coalesce(p->>'yontem', '') not in ('nakit', 'kart', 'havale', 'cek', 'indirim') then raise exception 'Geçersiz ödeme şekli'; end if;
      if p->>'yontem' in ('kart', 'havale') and nullif(p->>'pos_id', '') is null then raise exception 'Hangi banka olduğunu seçin'; end if;
      if not exists (select 1 from musteri where id = (p->>'musteri_id')::bigint) then raise exception 'Müşteri bulunamadı'; end if;
      insert into tahsilat (musteri_id, tutar, yontem, pos_id, plasiyer_id, aciklama, zaman) values ((p->>'musteri_id')::bigint, v_tutar, p->>'yontem',
        case when p->>'yontem' in ('kart', 'havale') then (p->>'pos_id')::int end, v_pl, coalesce(nullif(p->>'aciklama', ''), 'Cariden tahsilat'), v_an);
    elsif p_tur = 'masraf' then
      if not coalesce(v_tutar > 0, false) or nullif(p->>'kalem_id', '') is null then raise exception 'Masraf kalemi ve tutar girin'; end if;
      if v_pl is null then raise exception 'Plasiyer seçin'; end if;
      if not p_bekledi then v_gun := coalesce(nullif(p->>'gun', '')::date, v_gun);
      elsif v_an <> now() then v_gun := least(coalesce(nullif(p->>'gun', '')::date, v_gun), v_gun);
        if exists (select 1 from hesap_teslim h where h.plasiyer_id = v_pl and h.gun >= v_gun) then v_gun := bugun(); end if;
      end if;
      if plasiyer_mi() and v_gun not between bugun() - 6 and bugun() then raise exception 'Bu güne masraf girilmez'; end if;
      insert into masraf (gun, kalem_id, tutar, aciklama, odeme, plasiyer_id) values (v_gun, (p->>'kalem_id')::int, v_tutar, nullif(p->>'aciklama', ''), 'plasiyer_odedi', v_pl);
    else raise exception 'Bilinmeyen kayıt'; end if;
  exception when others then
    get stacked diagnostics v_hata = message_text, v_kod = returned_sqlstate;
    if not p_bekledi or v_kod ~ '^(08|40|53|55|57)' then raise; end if; -- geçici arıza: telefon yeniden dener
  end;
  if v_hata is not null then update gonderim set hata = v_hata, p = gonderim_yaz.p where no = p_no; end if;
  return jsonb_build_object('tamam', v_hata is null, 'hata', v_hata);
end $$;
revoke all on function public.gonderim_yaz(uuid, text, jsonb, text, boolean, numeric) from public, anon;
grant execute on function public.gonderim_yaz(uuid, text, jsonb, text, boolean, numeric) to authenticated, service_role;

do $$ begin
  execute 'create policy plasiyer_degistiremez on public.gonderim as restrictive for update to authenticated using (not (select public.plasiyer_mi()))';
  execute 'create policy plasiyer_silemez on public.gonderim as restrictive for delete to authenticated using (not (select public.plasiyer_mi()))';
end $$;
alter publication supabase_realtime add table public.gonderim;
