-- Müşteri kartında "Fatura ister". İsteyen müşterinin siparişi Avans olarak gider; Avans atılan siparişin müşterisi kartta işaretlenir.
alter table public.musteri add column if not exists fatura_ister boolean not null default false;
update public.musteri m set fatura_ister = true where not fatura_ister and exists (select 1 from public.siparis s where s.musteri_id = m.id and s.avans and s.durum <> 'iptal');

create or replace function public.siparis_fatura_ister() returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  -- Yalnız sipariş Avans'a yeni geçtiğinde: sonradan "istemez" yapılan müşteriyi eski siparişin teslimi geri açmasın
  if new.avans and (tg_op = 'INSERT' or not old.avans) then update musteri set fatura_ister = true where id = new.musteri_id and not fatura_ister; end if;
  return null;
end $f$;
create or replace trigger siparis_fatura_ister after insert or update of odeme_yontemi on public.siparis for each row when (new.avans) execute function siparis_fatura_ister();

do $d$
declare v text := pg_get_functiondef('public.siparis_kaydet(jsonb)'::regprocedure); w text := pg_get_functiondef('public.musteri_ekle(jsonb)'::regprocedure); a text := $$nullif(p->>'odeme_yontemi',''), nullif(p->>'pos_id','')::int,$$;
begin
  if position('fatura_ister' in v) = 0 then
    if position(a in v) = 0 then raise exception 'siparis_kaydet beklenen gibi değil'; end if;
    execute replace(v, a, $$coalesce(nullif(p->>'odeme_yontemi',''), case when coalesce(p->>'odeme_durumu','tahsil_edilecek') <> 'cari' and (select m.fatura_ister from musteri m where m.id = v_musteri) then 'avans' end), nullif(p->>'pos_id','')::int,$$);
  end if;
  if position('fatura_ister' in w) = 0 then
    if position('cari_verilir, grup_id) values' in w) = 0 or position($$false, nullif(p->>'grup_id', '')::int)$$ in w) = 0 then raise exception 'musteri_ekle beklenen gibi değil'; end if;
    w := replace(w, 'cari_verilir, grup_id) values', 'cari_verilir, grup_id, fatura_ister) values');
    execute replace(w, $$false, nullif(p->>'grup_id', '')::int)$$, $$false, nullif(p->>'grup_id', '')::int, coalesce(p->>'fatura_ister' in ('1', 'true'), false))$$);
  end if;
end $d$;
notify pgrst, 'reload schema';
