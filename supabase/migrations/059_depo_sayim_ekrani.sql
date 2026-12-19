-- DEPO uygulamasındaki sayım ekranı: dolu ve boş ayrı ayrı seçilir, sayılmayan alan (ve arızalı) hesaptaki adediyle devam eder;
-- tüp/damacana dışındaki ürün sayılırsa aradaki fark stok düzeltmesi olarak işlenir. Plasiyer yalnız kendi deposunu gönderir.
alter table public.depo_sayim add column if not exists dolu_sayildi boolean not null default true, add column if not exists bos_sayildi boolean not null default true;
alter table public.depo_sayim_gonderim add column if not exists islem_var boolean;

-- Yönetici ve dükkan (personel) bütün depoların, plasiyer yalnız kendi deposunun sayımını değiştirir; tablo kuralı da aynı
create or replace function public.depo_sayabilir(p_depo int) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from personel k where k.user_id = auth.uid() and k.aktif and (k.rol in ('yonetici', 'personel') or exists (select 1 from plasiyer p where p.id = k.plasiyer_id and p.depo_id = p_depo)));
$$;
revoke execute on function public.depo_sayabilir(int) from public;
grant execute on function public.depo_sayabilir(int) to authenticated;
do $do$
declare t text;
begin
  foreach t in array array['depo_sayim', 'depo_sayim_gonderim'] loop
    execute format('drop policy if exists personel_erisim on public.%I', t);
    execute format('create policy personel_okur on public.%I for select to authenticated using (personel_mi())', t);
    execute format('create policy depo_ekler on public.%I for insert to authenticated with check (depo_sayabilir(depo_id))', t);
    execute format('create policy depo_degistirir on public.%I for update to authenticated using (depo_sayabilir(depo_id)) with check (depo_sayabilir(depo_id))', t);
    execute format('create policy depo_siler on public.%I for delete to authenticated using (depo_sayabilir(depo_id))', t);
  end loop;
end $do$;

create or replace function public.depo_sayim_gonder(p jsonb) returns void language plpgsql set search_path to 'public' as $function$
declare v_gun date := coalesce(nullif(p->>'gun','')::date, bugun()); v_depo int := (p->>'depo_id')::int; v_grup uuid := gen_random_uuid(); r record;
begin
  if v_gun > bugun() or v_gun < bugun() - 6 then raise exception 'Yalnız bugün ve önceki 6 gün için sayım girilebilir'; end if;
  if jsonb_array_length(coalesce(p->'satirlar','[]')) = 0 then raise exception 'En az bir ürün sayın'; end if;
  if not personel_mi() then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if not depo_sayabilir(v_depo) then raise exception 'Yalnız kendi deponuzun sayımını gönderebilirsiniz'; end if;
  perform pg_advisory_xact_lock(54, v_depo);
  delete from depo_sayim where gun = v_gun and depo_id = v_depo;
  insert into depo_sayim (gun, depo_id, urun_id, dolu, bos, arizali, dolu_sayildi, bos_sayildi)
  select v_gun, v_depo, u.id, coalesce((e->>'dolu')::int, greatest(d.beklenen_dolu, 0), 0), coalesce((e->>'bos')::int, greatest(d.beklenen_bos, 0), 0),
    coalesce((e->>'arizali')::int, greatest(d.beklenen_arizali, 0), 0), e->>'dolu' is not null, e->>'bos' is not null
  from jsonb_array_elements(p->'satirlar') e join urun u on u.id = (e->>'urun_id')::int left join depo_durum(v_gun, v_depo) d on d.urun_id = u.id
  where e->>'dolu' is not null or e->>'bos' is not null or e->>'arizali' is not null;
  for r in select s.urun_id, s.dolu, coalesce((select sum(h.miktar) from stok_hareket h where h.depo_id = v_depo and h.urun_id = s.urun_id and h.durum = 'dolu' and h.gun <= v_gun), 0)::int var
    from depo_sayim s join urun u on u.id = s.urun_id where s.gun = v_gun and s.depo_id = v_depo and not u.bos_doner loop
    if r.dolu <> r.var then
      insert into stok_hareket (gun, depo_id, urun_id, durum, miktar, tur, grup, aciklama) values (v_gun, v_depo, r.urun_id, 'dolu', r.dolu - r.var, 'duzeltme', v_grup, 'Sayım: ' || r.var || ' → ' || r.dolu);
    end if;
  end loop;
  insert into depo_sayim_gonderim (gun, depo_id, islem_notu, islem_var) values (v_gun, v_depo, nullif(p->>'islem_notu',''), (p->>'islem_var')::boolean)
  on conflict (gun, depo_id) do update set islem_notu = excluded.islem_notu, islem_var = excluded.islem_var, gonderen = auth.uid(), zaman = now(),
    revizyon = depo_sayim_gonderim.revizyon + 1;
end $function$;
