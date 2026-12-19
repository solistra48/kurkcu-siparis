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
