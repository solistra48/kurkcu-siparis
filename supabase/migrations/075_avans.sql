-- Avans: yazarkasa POS'tan "avans" olarak çekilen kart tahsilatı. Kredi kartıdır (yontem = 'kart'), raporlarda kart toplamına girer; ayrıca işaretlenir.
alter table tahsilat add column avans boolean not null default false;
alter table tahsilat add constraint tahsilat_avans_kart check (not avans or yontem = 'kart');

do $do$
declare d text; y text;
begin
  d := pg_get_functiondef('gonderim_yaz(uuid,text,jsonb,text,boolean,numeric)'::regprocedure);
  y := replace(d, 'plasiyer_id, aciklama, zaman) values ((p->>''musteri_id'')::bigint', 'plasiyer_id, aciklama, avans, zaman) values ((p->>''musteri_id'')::bigint');
  y := replace(y, 'coalesce(nullif(p->>''aciklama'', ''''), ''Cariden tahsilat''), v_an)',
    'coalesce(nullif(p->>''aciklama'', ''''), case when p->>''avans'' = ''true'' then ''Avans'' else ''Cariden tahsilat'' end), p->>''yontem'' = ''kart'' and coalesce(p->>''avans'' = ''true'', false), v_an)');
  if length(y) < length(d) + 100 then raise exception 'gonderim_yaz değişmedi'; end if;
  execute y;
  d := pg_get_functiondef('tahsilat_duzenle(bigint,jsonb)'::regprocedure);
  y := replace(d, 'yontem = p->>''yontem'',', 'yontem = p->>''yontem'', avans = p->>''yontem'' = ''kart'' and coalesce((p->>''avans'')::boolean, avans),');
  if y = d then raise exception 'tahsilat_duzenle değişmedi'; end if;
  execute y;
end $do$;
