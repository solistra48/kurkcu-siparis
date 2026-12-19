-- Yemek molası iptal / erken bitirme: bekleyen siparişler yine geliş sırasıyla 5 saniye arayla düşmeye başlar
do $do$
declare d text := pg_get_functiondef('public.siparis_ileri_isaretle()'::regprocedure); e text;
begin
  e := replace(d, E'\nbegin\n', E'\nbegin\n  if current_setting(''kurkcu.mola_iptal'', true) = ''1'' then return new; end if; -- mola iptali yalnız saati öne çeker, sıra bozulmaz\n');
  if e = d then raise exception 'siparis_ileri_isaretle: beklenen metin yok'; end if;
  execute e;
end $do$;
create or replace function public.yemek_molasi_iptal(p_plasiyer int) returns int
language plpgsql security definer set search_path to 'public' as $function$
declare v bigint;
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and (rol <> 'plasiyer' or plasiyer_id = p_plasiyer)) then raise exception 'Bu işlem için yetkiniz yok'; end if;
  select id into v from yemek_molasi where plasiyer_id = p_plasiyer and bitti is null;
  if v is null then raise exception 'Süren yemek molası yok'; end if;
  perform set_config('kurkcu.mola_iptal', '1', true);
  update siparis set ileri_tarih = now() - interval '1 second' where plasiyer_id = p_plasiyer and mola_bekliyor and ileri_bekliyor and durum in ('yeni', 'yolda');
  perform set_config('kurkcu.mola_iptal', '', true);
  return mola_kapat(v);
end $function$;
revoke execute on function public.yemek_molasi_iptal(int) from public, anon;
grant execute on function public.yemek_molasi_iptal(int) to authenticated;

-- Günde toplam 1 saat: her mola ayrı kayıt, sonraki mola kalan süre kadar. Süre bitince plasiyer yeniden başlatamaz, ofis başlatabilir.
create or replace function public.yemek_molasi_basla(p_plasiyer int) returns timestamptz
language plpgsql security definer set search_path to 'public' as $function$
declare v timestamptz; m bigint; v_rol text; v_kalan interval;
begin
  select rol into v_rol from personel where user_id = auth.uid() and aktif and (rol <> 'plasiyer' or plasiyer_id = p_plasiyer);
  if v_rol is null then raise exception 'Bu işlem için yetkiniz yok'; end if;
  perform 1 from plasiyer where id = p_plasiyer for update; -- aynı anda iki basış
  for m in select id from yemek_molasi where plasiyer_id = p_plasiyer and bitti is null and bitis <= now() loop perform mola_kapat(m); end loop;
  select bitis into v from yemek_molasi where plasiyer_id = p_plasiyer and bitti is null;
  if v is not null then return v; end if; -- zaten molada, süre uzamaz
  select interval '1 hour' - coalesce(sum(bitti - basladi), interval '0') into v_kalan from yemek_molasi where plasiyer_id = p_plasiyer and gun = bugun() and bitti is not null;
  if v_kalan < interval '1 minute' then
    if v_rol = 'plasiyer' then raise exception 'Bugünkü 1 saatlik yemek molası kullanıldı'; end if;
    v_kalan := interval '1 hour';
  end if;
  insert into yemek_molasi (plasiyer_id, bitis) values (p_plasiyer, now() + v_kalan) returning bitis into v;
  return v;
end $function$;
