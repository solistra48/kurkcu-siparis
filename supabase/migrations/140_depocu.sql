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

-- Ana depo tek depo gibi sayılır: yazılan toplam doludan araçlardaki düşülür, kalanı ANA DEPO'nun sayımı olur; boşlar toplu yazılır
create or replace function public.ana_depo_sayim_gonder(p jsonb) returns void language plpgsql security definer set search_path to 'public' as $$
declare v_gun date := coalesce(nullif(p->>'gun', '')::date, bugun()); v_depo int; v_eksi text;
begin
  if not exists (select 1 from personel where user_id = auth.uid() and aktif and rol in ('yonetici', 'personel')) then
    if not depocu_girer() then raise exception 'Bu işlem için yetkiniz yok'; end if;
    if v_gun < bugun() - 1 then raise exception 'Eski günün sayımını merkez düzeltir.'; end if;
  end if;
  if v_gun > bugun() or v_gun < bugun() - 6 then raise exception 'Yalnız bugün ve önceki 6 gün için sayım girilebilir'; end if;
  if jsonb_array_length(coalesce(p->'satirlar', '[]')) = 0 then raise exception 'En az bir ürün sayın'; end if;
  if exists (select 1 from jsonb_array_elements(p->'satirlar') e left join urun u on u.id = (e->>'urun_id')::int and u.bos_doner where u.id is null or (e->>'dolu')::int is null or (e->>'dolu')::int not between 0 and 100000) then raise exception 'Adetleri kontrol edin'; end if;
  select id into v_depo from depo where ana_depo and tur = 'ana' and aktif order by id limit 1;
  if v_depo is null then raise exception 'Ana depo bulunamadı'; end if;
  perform pg_advisory_xact_lock(54, v_depo);
  if exists (select 1 from depo_acilis o where o.depo_id = v_depo and v_gun < o.gun) then raise exception 'Bu deponun açılış fişi daha sonraki bir günde; o günden öncesine sayım girilemez'; end if;
  create temp table if not exists ana_sayim_gecici (urun_id int, dolu int, bos int, arizali int) on commit drop;
  truncate ana_sayim_gecici;
  insert into ana_sayim_gecici
  select u.id, (e->>'dolu')::int - coalesce(a.dolu, 0), greatest(coalesce(k.beklenen_bos, 0), 0), greatest(coalesce(k.beklenen_arizali, 0), 0)
  from jsonb_array_elements(p->'satirlar') e join urun u on u.id = (e->>'urun_id')::int
  left join (select d.urun_id, sum(coalesce(d.sayilan_dolu, case when d.devir_gun is null then greatest(d.beklenen_dolu, 0) else d.beklenen_dolu end))::int dolu
    from depo_durum(v_gun) d join depo x on x.id = d.depo_id and x.ana_depo and x.aktif and x.id <> v_depo group by 1) a on a.urun_id = u.id
  left join depo_durum(v_gun, v_depo) k on k.urun_id = u.id;
  select string_agg(u.ad, ', ') into v_eksi from ana_sayim_gecici g join urun u on u.id = g.urun_id where g.dolu < 0;
  if v_eksi is not null then raise exception '%: araçlarda fişlere göre yazdığınızdan fazla dolu var. Adedi ya da depo fişlerini kontrol edin.', v_eksi; end if;
  delete from depo_sayim where gun = v_gun and depo_id = v_depo;
  insert into depo_sayim (gun, depo_id, urun_id, dolu, bos, arizali, dolu_sayildi, bos_sayildi)
  select v_gun, v_depo, urun_id, dolu, bos, arizali, true, false from ana_sayim_gecici;
  insert into depo_sayim_gonderim (gun, depo_id, islem_notu, islem_var, tikli) values (v_gun, v_depo, nullif(p->>'islem_notu', ''), nullif(p->>'islem_notu', '') is not null, false)
  on conflict (gun, depo_id) do update set islem_notu = excluded.islem_notu, islem_var = excluded.islem_var, tikli = false, gonderen = auth.uid(), zaman = now(), revizyon = depo_sayim_gonderim.revizyon + 1;
  if jsonb_array_length(coalesce(p->'boslar', '[]')) > 0 then perform ana_bos_kaydet(v_gun, p->'boslar'); end if;
end $$;
revoke execute on function public.ana_depo_sayim_gonder(jsonb) from public, anon;
grant execute on function public.ana_depo_sayim_gonder(jsonb) to authenticated;
