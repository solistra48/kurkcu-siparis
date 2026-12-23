-- Arızalı değişim birebirdir: para işlemi olmaz, yalnız tüp hareketi yazılır.
-- Teslimde arızalı işaretlenen adet, fiyatı 0 olan satıra ayrılır. Teslim geri alınırsa ya da sipariş iptal edilirse satırlar eski haline döner.
alter table public.siparis_satir add column if not exists degisim_fiyat numeric, add column if not exists degisim_asil bigint;
comment on column public.siparis_satir.degisim_fiyat is 'Arızalı değişimde ücretsiz sayılan satırın gerçek birim fiyatı';
comment on column public.siparis_satir.degisim_asil is 'Arızalı değişim için ayrılan satırın geldiği satır';

create or replace function public.siparis_arizali_ucretsiz(p_siparis bigint, p_satirlar jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $function$
declare j jsonb; r record; ar numeric; v_yeni bigint; l jsonb := '[]';
begin
  if p_satirlar is null or jsonb_typeof(p_satirlar) <> 'array' then return p_satirlar; end if;
  for j in select * from jsonb_array_elements(p_satirlar) loop
    ar := coalesce((j->>'arizali')::numeric, 0);
    if ar > 0 then
      select ss.* into r from siparis_satir ss join urun u on u.id = ss.urun_id where ss.id = (j->>'satir_id')::bigint and ss.siparis_id = p_siparis and u.bos_doner;
      if found and r.birim_fiyat > 0 then
        if ar > r.adet then raise exception 'Arızalı adedi sipariş adedini (%) geçemez', r.adet; end if;
        if ar = r.adet then
          update siparis_satir set degisim_fiyat = birim_fiyat, birim_fiyat = 0 where id = r.id;
        else
          update siparis_satir set adet = adet - ar where id = r.id;
          insert into siparis_satir (siparis_id, urun_id, adet, birim_fiyat, fiyat_kaynagi, degisim_fiyat, degisim_asil)
          values (p_siparis, r.urun_id, ar, 0, r.fiyat_kaynagi, r.birim_fiyat, r.id) returning id into v_yeni;
          l := l || jsonb_build_object('satir_id', v_yeni, 'bos', 0, 'depozitli', 0, 'emanet', 0, 'arizali', ar);
          j := j || jsonb_build_object('arizali', 0);
        end if;
      end if;
    end if;
    l := l || jsonb_build_array(j);
  end loop;
  return l;
end $function$;
revoke all on function public.siparis_arizali_ucretsiz(bigint, jsonb) from public, anon, authenticated;

do $d$
declare v text;
  procedure_yok text := 'Beklenen satır bulunamadı: ';
begin
  v := pg_get_functiondef('public.siparis_teslim(bigint,text,numeric,integer,jsonb)'::regprocedure);
  if position('siparis_arizali_ucretsiz' in v) = 0 then
    if position($$  if p_yontem not in ('nakit','kart','havale','cari','odendi') then$$ in v) = 0 then raise exception '%teslim', procedure_yok; end if;
    execute replace(v, $$  if p_yontem not in ('nakit','kart','havale','cari','odendi') then$$, $$  p_satirlar := siparis_arizali_ucretsiz(p_siparis, p_satirlar);
  if p_yontem not in ('nakit','kart','havale','cari','odendi') then$$);
  end if;
  v := pg_get_functiondef('public.siparis_teslim_parcali(bigint,jsonb,jsonb)'::regprocedure);
  if position('siparis_arizali_ucretsiz' in v) = 0 then
    if position($$  select sum((x->>'tutar')::numeric) into v_alinan$$ in v) = 0 then raise exception '%parcali', procedure_yok; end if;
    execute replace(v, $$  select sum((x->>'tutar')::numeric) into v_alinan$$, $$  p_satirlar := siparis_arizali_ucretsiz(p_siparis, p_satirlar);
  select sum((x->>'tutar')::numeric) into v_alinan$$);
  end if;
  v := pg_get_functiondef('public.gonderim_yaz(uuid,text,jsonb,text,boolean,numeric)'::regprocedure);
  if position('siparis_arizali_ucretsiz' in v) = 0 then
    if position('declare v_pl int;' in v) = 0 or position($$      if p->>'iade' = 'true' and$$ in v) = 0 or position($$p->'odemeler', p->'satirlar')$$ in v) = 0 or position($$null, null, p->'satirlar')$$ in v) = 0 then raise exception '%gonderim', procedure_yok; end if;
    v := replace(v, 'declare v_pl int;', 'declare v_satirlar jsonb; v_pl int;');
    v := replace(v, $$      if p->>'iade' = 'true' and$$, $$      v_satirlar := siparis_arizali_ucretsiz(v_sip, p->'satirlar');
      if p->>'iade' = 'true' and$$);
    v := replace(v, $$p->'odemeler', p->'satirlar')$$, $$p->'odemeler', v_satirlar)$$);
    execute replace(v, $$null, null, p->'satirlar')$$, $$null, null, v_satirlar)$$);
  end if;
  v := pg_get_functiondef('public.siparis_teslim_bozuldu()'::regprocedure);
  if position('degisim_asil' in v) = 0 then
    if position('  update siparis_satir set bos_alinan = 0' in v) = 0 then raise exception '%bozuldu', procedure_yok; end if;
    execute replace(v, '  update siparis_satir set bos_alinan = 0', $$  update siparis_satir a set adet = a.adet + b.adet from siparis_satir b where b.siparis_id = new.id and b.degisim_asil = a.id;
  delete from siparis_satir where siparis_id = new.id and degisim_asil is not null;
  update siparis_satir set birim_fiyat = degisim_fiyat, degisim_fiyat = null where siparis_id = new.id and degisim_fiyat is not null;
  update siparis_satir set bos_alinan = 0$$);
  end if;
end $d$;
