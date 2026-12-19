-- Veritabanının yapısı (tablolar, işlevler, görünümler, yetkiler, zamanlanmış işler) tek SQL metni olarak: gece yedeğinin "yapi" alanına girer.
-- Veri ve şifre içermez. Boş bir Supabase projesinde çalıştırılır, sonra tablolar yüklenir, en sonda sıra numaraları ayarlanır.
create or replace function public.yedek_gorunum_kullanir(p oid) returns boolean language sql stable set search_path to '' as $$
  select exists (select 1 from pg_catalog.pg_proc f cross join lateral unnest(array[f.prorettype] || f.proargtypes::oid[] || coalesce(f.proallargtypes, '{}')) a
    join pg_catalog.pg_type t on t.oid = a left join pg_catalog.pg_type e on e.oid = t.typelem join pg_catalog.pg_class c on c.oid in (t.typrelid, e.typrelid) and c.relkind = 'v' where f.oid = p)
$$;
create or replace function public.yedek_yapi() returns text language plpgsql stable security definer set search_path to '' as $f$
declare
  o text := '';
  ns oid := 'public'::regnamespace;
  r record;
  roller constant text := 'anon, authenticated, service_role';
begin
  o := E'-- Kürkçü Ticaret veritabanı yapısı\n-- Elle kurulacaklar: Vault''ta yedek_anahtar, edge function''lar ve sırları (GitHub: supabase/functions), kullanıcı girişleri\nset check_function_bodies = off;\nset client_min_messages = warning;\n';
  for r in select e.extname, n.nspname from pg_catalog.pg_extension e join pg_catalog.pg_namespace n on n.oid = e.extnamespace where e.extname <> 'plpgsql' order by 1 loop
    o := o || format(E'create extension if not exists %I%s;\n', r.extname, case when r.nspname in ('pg_catalog') then '' else format(' with schema %I', r.nspname) end);
  end loop;
  -- Sıralar (identity olmayanlar)
  for r in select c.oid, c.relname, s.seqstart, s.seqincrement, format_type(s.seqtypid, null) tip from pg_catalog.pg_class c join pg_catalog.pg_sequence s on s.seqrelid = c.oid
      where c.relnamespace = ns and not exists (select 1 from pg_catalog.pg_depend d where d.objid = c.oid and d.deptype = 'i') order by 2 loop
    o := o || format(E'create sequence public.%I as %s start %s increment %s;\n', r.relname, r.tip, r.seqstart, r.seqincrement);
  end loop;
  -- Tablolar (varsayılan değerler işlev kullanabildiği için sonra eklenir)
  for r in select c.oid, c.relname from pg_catalog.pg_class c where c.relnamespace = ns and c.relkind = 'r' order by 2 loop
    o := o || format(E'create table public.%I (\n%s\n);\n', r.relname, (
      select string_agg(format('  %I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
        case when a.attidentity <> '' then (select format(' generated %s as identity (start %s increment %s)', case a.attidentity when 'a' then 'always' else 'by default' end, s.seqstart, s.seqincrement)
          from pg_catalog.pg_depend d join pg_catalog.pg_sequence s on s.seqrelid = d.objid where d.refobjid = r.oid and d.refobjsubid = a.attnum and d.deptype = 'i') else '' end,
        case when a.attnotnull then ' not null' else '' end), E',\n' order by a.attnum)
      from pg_catalog.pg_attribute a where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped));
  end loop;
  -- İşlevler; görünüm tipi kullananlar görünümlerden sonra
  for r in select pg_get_functiondef(p.oid) d from pg_catalog.pg_proc p where p.pronamespace = ns and p.prokind in ('f', 'p') and not public.yedek_gorunum_kullanir(p.oid) order by p.proname, p.oid::regprocedure::text loop
    o := o || r.d || E';\n';
  end loop;
  for r in select c.relname, a.attname, pg_get_expr(d.adbin, d.adrelid) e from pg_catalog.pg_attrdef d join pg_catalog.pg_class c on c.oid = d.adrelid join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum = d.adnum
      where c.relnamespace = ns and c.relkind = 'r' order by 1, a.attnum loop
    o := o || format(E'alter table public.%I alter column %I set default %s;\n', r.relname, r.attname, r.e);
  end loop;
  for r in select c.relname s, t.relname t, a.attname from pg_catalog.pg_class c join pg_catalog.pg_depend d on d.objid = c.oid and d.deptype = 'a' and d.classid = 'pg_catalog.pg_class'::regclass
      join pg_catalog.pg_class t on t.oid = d.refobjid join pg_catalog.pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid where c.relkind = 'S' and c.relnamespace = ns order by 1 loop
    o := o || format(E'alter sequence public.%I owned by public.%I.%I;\n', r.s, r.t, r.attname);
  end loop;
  for r in select c.relname, k.conname, pg_get_constraintdef(k.oid) d from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid = k.conrelid
      where k.connamespace = ns and k.contype in ('p', 'u', 'c', 'x', 'f') order by array_position(array['p','u','x','c','f'], k.contype::text), 1, 2 loop
    o := o || format(E'alter table public.%I add constraint %I %s;\n', r.relname, r.conname, r.d);
  end loop;
  for r in select pg_get_indexdef(i.indexrelid) d from pg_catalog.pg_index i join pg_catalog.pg_class c on c.oid = i.indexrelid
      where c.relnamespace = ns and not exists (select 1 from pg_catalog.pg_constraint k where k.conindid = i.indexrelid and k.contype in ('p', 'u', 'x')) order by c.relname loop
    o := o || r.d || E';\n';
  end loop;
  for r in with recursive b as (
        select v.oid, v.relname, v.reloptions, 0 k from pg_catalog.pg_class v where v.relnamespace = ns and v.relkind = 'v'
        union all select v.oid, v.relname, v.reloptions, b.k + 1 from b join pg_catalog.pg_depend d on d.refobjid = b.oid and d.classid = 'pg_catalog.pg_rewrite'::regclass
          join pg_catalog.pg_rewrite w on w.oid = d.objid and w.ev_class <> b.oid join pg_catalog.pg_class v on v.oid = w.ev_class and v.relkind = 'v')
      select oid, relname, reloptions, max(k) k from b group by 1, 2, 3 order by 4, 2 loop
    o := o || format(E'create view public.%I%s as\n%s\n', r.relname, case when r.reloptions is null then '' else format(' with (%s)', array_to_string(r.reloptions, ', ')) end, pg_get_viewdef(r.oid));
  end loop;
  for r in select pg_get_functiondef(p.oid) d from pg_catalog.pg_proc p where p.pronamespace = ns and p.prokind in ('f', 'p') and public.yedek_gorunum_kullanir(p.oid) order by p.proname, p.oid::regprocedure::text loop
    o := o || r.d || E';\n';
  end loop;
  for r in select pg_get_triggerdef(t.oid) d, t.tgname, c.relname, t.tgenabled from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid = t.tgrelid where c.relnamespace = ns and not t.tgisinternal order by 3, 2 loop
    o := o || r.d || E';\n';
    if r.tgenabled = 'D' then o := o || format(E'alter table public.%I disable trigger %I;\n', r.relname, r.tgname); end if;
  end loop;
  for r in select c.relname from pg_catalog.pg_class c where c.relnamespace = ns and c.relkind = 'r' and c.relrowsecurity order by 1 loop
    o := o || format(E'alter table public.%I enable row level security;\n', r.relname);
  end loop;
  -- Depolama: yalnız yedek kovası ve okuma kuralı
  for r in select id, public from storage.buckets order by 1 loop
    o := o || format(E'insert into storage.buckets (id, name, public) values (%L, %L, %L) on conflict do nothing;\n', r.id, r.id, r.public);
  end loop;
  for r in select * from pg_catalog.pg_policies where schemaname in ('public', 'storage') order by schemaname, tablename, policyname loop
    o := o || format(E'create policy %I on %I.%I as %s for %s to %s%s%s;\n', r.policyname, r.schemaname, r.tablename, r.permissive, r.cmd, array_to_string(r.roles, ', '),
      case when r.qual is null then '' else format(' using (%s)', r.qual) end, case when r.with_check is null then '' else format(' with check (%s)', r.with_check) end);
  end loop;
  -- Yetkiler
  for r in select c.oid, c.relname, case when c.relkind = 'S' then 'sequence' else 'table' end tur, c.relacl, c.relowner, c.relkind from pg_catalog.pg_class c where c.relnamespace = ns and c.relkind in ('r', 'v', 'S') order by c.relkind, 2 loop
    o := o || format(E'revoke all on %s public.%I from public, %s;\n', r.tur, r.relname, roller) || coalesce((
      select string_agg(format(E'grant %s on %s public.%I to %s;\n', g.y, r.tur, r.relname, g.kim), '' order by g.kim) from (
        select coalesce(x.rolname, 'public') kim, string_agg(a.privilege_type, ', ' order by a.privilege_type) y
        from aclexplode(coalesce(r.relacl, acldefault(case when r.relkind = 'S' then 's'::"char" else 'r'::"char" end, r.relowner))) a left join pg_catalog.pg_roles x on x.oid = a.grantee
        where (a.grantee = 0 or x.rolname in ('anon', 'authenticated', 'service_role')) and a.privilege_type <> 'MAINTAIN' group by 1) g), '');
  end loop;
  for r in select p.oid, p.oid::regprocedure::text ad, case p.prokind when 'p' then 'procedure' else 'function' end tur, p.proacl, p.proowner from pg_catalog.pg_proc p where p.pronamespace = ns and p.prokind in ('f', 'p') order by 2 loop
    o := o || format(E'revoke all on %s %s from public, %s;\n', r.tur, r.ad, roller) || coalesce((
      select format(E'grant execute on %s %s to %s;\n', r.tur, r.ad, string_agg(coalesce(x.rolname, 'public'), ', ' order by x.rolname nulls first))
      from aclexplode(coalesce(r.proacl, acldefault('f', r.proowner))) a left join pg_catalog.pg_roles x on x.oid = a.grantee where a.grantee = 0 or x.rolname in ('anon', 'authenticated', 'service_role') having count(*) > 0), '');
  end loop;
  for r in select tablename from pg_catalog.pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by 1 loop
    o := o || format(E'alter publication supabase_realtime add table public.%I;\n', r.tablename);
  end loop;
  for r in select jobname, schedule, command from cron.job where active order by jobname loop
    o := o || format(E'select cron.schedule(%L, %L, %L);\n', r.jobname, r.schedule, r.command);
  end loop;
  -- Tablolar yüklendikten SONRA çalıştırılır
  o := o || $x$
/* VERİLER YÜKLENDİKTEN SONRA çalıştırın: yeni kayıtların numaraları kaldığı yerden sürer
do $$ declare r record; begin
  for r in select c.relname t, a.attname k, pg_get_serial_sequence(format('public.%I', c.relname), a.attname) s from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and pg_get_serial_sequence(format('public.%I', c.relname), a.attname) is not null loop
    execute format('select setval(%L, max(%I)) from public.%I having max(%I) is not null', r.s, r.k, r.t, r.k);
  end loop;
end $$;
*/
$x$;
  return o;
end $f$;
revoke all on function public.yedek_yapi(), public.yedek_gorunum_kullanir(oid) from public, anon, authenticated;
grant execute on function public.yedek_yapi(), public.yedek_gorunum_kullanir(oid) to service_role;
