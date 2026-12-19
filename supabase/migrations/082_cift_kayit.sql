-- Merkezden aynı kayıt iki kez yazılmaz: her denemenin numarası var, aynı numara ikinci kez kabul edilmez
alter table public.tahsilat add column istek text unique;
alter table public.masraf add column istek text unique;
alter table public.kasa_diger add column istek text unique;
alter table public.siparis add column istek text unique;

do $do$
declare t text; y text;
begin
  t := pg_get_functiondef('siparis_kaydet'::regproc);
  y := replace(t, '  select m.cari_verilir into v_cari from musteri m', E'  if nullif(p->>''istek'', '''') is not null then\n    perform pg_advisory_xact_lock(82, hashtext(p->>''istek''));\n    return query select si.id, si.fis_no from siparis si where si.istek = p->>''istek'' and si.musteri_id = v_musteri;\n    if found then return; end if;\n  end if;\n  select m.cari_verilir into v_cari from musteri m');
  y := replace(y, 'ileri_tarih, ileri_otomatik, arayan_numara)', 'ileri_tarih, ileri_otomatik, arayan_numara, istek)');
  y := replace(y, 'coalesce((p->>''ileri_otomatik'')::boolean, true), v_arayan)', 'coalesce((p->>''ileri_otomatik'')::boolean, true), v_arayan, nullif(p->>''istek'', ''''))');
  if (length(y) - length(replace(y, 'istek', ''))) / 5 <> 6 then raise exception 'siparis %', (length(y) - length(replace(y, 'istek', ''))) / 5; end if;
  execute y;
  t := pg_get_functiondef('magaza_satis'::regproc);
  y := replace(t, '  select id into v_adres from adres', E'  if nullif(p->>''istek'', '''') is not null then\n    perform pg_advisory_xact_lock(82, hashtext(p->>''istek''));\n    select fis_no into v_fis from siparis where istek = p->>''istek'' and musteri_id = v_musteri;\n    if found then return v_fis; end if;\n  end if;\n  select id into v_adres from adres');
  y := replace(y, '''notlar'', p->>''notlar'', ''satirlar'', coalesce(v_satirlar', '''notlar'', p->>''notlar'', ''istek'', p->>''istek'', ''satirlar'', coalesce(v_satirlar');
  if (length(y) - length(replace(y, 'istek', ''))) / 5 <> 6 then raise exception 'magaza %', (length(y) - length(replace(y, 'istek', ''))) / 5; end if;
  execute y;
end $do$;
