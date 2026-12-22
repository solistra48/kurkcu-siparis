-- Ofis, düğmeye basmayı unutan plasiyerin molasını çıktığı saatle yazar. Süresi dolmuşsa mola bitmiş olarak kayda geçer, sipariş bekletmez.
create or replace function public.yemek_molasi_saatli(p_plasiyer int, p_basladi timestamptz) returns timestamptz
language plpgsql security definer set search_path to 'public' as $function$
declare v timestamptz; m bigint; v_kalan interval; o record;
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and rol <> 'plasiyer') then raise exception 'Bu işlem için yetkiniz yok'; end if;
  if p_basladi is null then raise exception 'Yemeğe çıkış saatini yazın'; end if;
  if p_basladi > now() then raise exception 'Yemeğe çıkış saati şu andan ileri olamaz'; end if;
  if (p_basladi at time zone 'Europe/Istanbul')::date <> bugun() then raise exception 'Mola yalnız bugün için yazılır'; end if;
  perform 1 from plasiyer where id = p_plasiyer for update; -- aynı anda iki basış
  for m in select id from yemek_molasi where plasiyer_id = p_plasiyer and bitti is null and bitis <= now() loop perform mola_kapat(m); end loop;
  if exists (select 1 from yemek_molasi where plasiyer_id = p_plasiyer and bitti is null) then raise exception 'Plasiyer zaten yemek molasında'; end if;
  -- 1 dakikadan kısa olanlar yanlışlıkla açılıp iptal edilmiştir, sayılmaz
  select interval '1 hour' - coalesce(sum(bitti - basladi), interval '0') into v_kalan from yemek_molasi where plasiyer_id = p_plasiyer and gun = bugun() and bitti - basladi >= interval '1 minute';
  if v_kalan < interval '1 minute' then v_kalan := interval '1 hour'; end if;
  v := p_basladi + v_kalan;
  select basladi, bitti into o from yemek_molasi where plasiyer_id = p_plasiyer and bitti - basladi >= interval '1 minute' and basladi < v and bitti > p_basladi order by basladi limit 1;
  if found then raise exception 'Bu saat, bugünkü % – % molasıyla çakışıyor', to_char(o.basladi at time zone 'Europe/Istanbul', 'HH24:MI'), to_char(o.bitti at time zone 'Europe/Istanbul', 'HH24:MI'); end if;
  insert into yemek_molasi (plasiyer_id, basladi, bitis, bitti, biriken) values (p_plasiyer, p_basladi, v, case when v <= now() then v end, case when v <= now() then 0 end);
  return v;
end $function$;
revoke execute on function public.yemek_molasi_saatli(int, timestamptz) from public, anon;
grant execute on function public.yemek_molasi_saatli(int, timestamptz) to authenticated;
