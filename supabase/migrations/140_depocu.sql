-- Depocu: Kullanıcılar sayfasında işaretlenen plasiyer bütün depoları izler; "veri girebilsin" de açıksa bütün depoların sayımını girer
alter table public.personel add column if not exists depocu boolean not null default false;
alter table public.personel add column if not exists depo_giris boolean not null default false;

create or replace function public.depocu_girer() returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.personel where user_id = auth.uid() and aktif and depocu and depo_giris) $$;
revoke execute on function public.depocu_girer() from public, anon;
grant execute on function public.depocu_girer() to authenticated;

create or replace function public.depo_sayabilir(p_depo integer) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from personel k where k.user_id = auth.uid() and k.aktif and (k.rol in ('yonetici', 'personel') or (k.depocu and k.depo_giris and not exists (select 1 from depo d where d.id = p_depo and d.ana_depo)) or exists (select 1 from plasiyer p where p.id = k.plasiyer_id and p.depo_id = p_depo)));
$$;

do $$
declare t text; y text;
begin
  -- Depocu başka deponun sayımını o deponun hesabı alınana kadar düzeltebilir; kendi deposunda kural aynı kalır
  t := pg_get_functiondef('public.depo_sayim_gonder(jsonb)'::regprocedure);
  if t not like '%Bu deponun hesabı alındı%' then
    y := replace(t, $a$if exists (select 1 from hesap_teslim t where t.gun = v_gun and t.plasiyer_id = benim_plasiyerim()) then raise exception 'Hesabınız alındığı için sayım artık değişmez. Yanlış varsa merkezi arayın.'; end if;$a$,
      $a$if not exists (select 1 from plasiyer q where q.id = benim_plasiyerim() and q.depo_id = v_depo) then
      if exists (select 1 from hesap_teslim t join plasiyer q on q.id = t.plasiyer_id where t.gun = v_gun and q.depo_id = v_depo) then raise exception 'Bu deponun hesabı alındı, sayım artık değişmez. Yanlış varsa merkezi arayın.'; end if;
    elsif exists (select 1 from hesap_teslim t where t.gun = v_gun and t.plasiyer_id = benim_plasiyerim()) then raise exception 'Hesabınız alındığı için sayım artık değişmez. Yanlış varsa merkezi arayın.'; end if;$a$);
    if y = t then raise exception 'depo_sayim_gonder beklenen biçimde değil'; end if;
    execute y;
  end if;
  -- Araçlara açılış fişi gerekmez: tiklenince o anki mevcut sayım olarak işlenir
  t := pg_get_functiondef('public.depo_tik(integer, date, boolean)'::regprocedure);
  if t like '%önce Depo Açılış Fişi girin%' then
    y := replace(t, $a$if not exists (select 1 from depo_sayim where depo_id = p_depo and gun < p_gun) then raise exception '% için önce Depo Açılış Fişi girin', v_ad; end if;$a$, '');
    if y = t then raise exception 'depo_tik beklenen biçimde değil'; end if;
    execute y;
  end if;
  -- Ana deponun toplu boşu: ofis 6 gün geriye, depocu yalnız bugün ve dün
  t := pg_get_functiondef('public.ana_bos_kaydet(date, jsonb)'::regprocedure);
  if t not like '%depocu_girer%' then
    y := replace(t, $a$aktif and rol in ('yonetici', 'personel')) then$a$, $a$aktif and rol in ('yonetici', 'personel')) and not (depocu_girer() and p_gun >= bugun() - 1) then$a$);
    if y = t then raise exception 'ana_bos_kaydet beklenen biçimde değil'; end if;
    execute y;
  end if;
end $$;
