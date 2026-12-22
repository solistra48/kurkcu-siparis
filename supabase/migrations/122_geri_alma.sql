-- 122_teslim_odemesi_silme öncesi tanım (geri almak için çalıştırın)
create or replace function public.tahsilat_durum(p_idler bigint[], p_durum text)
 returns integer
 language plpgsql
 set search_path to 'public'
as $function$
declare n integer;
begin
  if p_durum not in ('islemde', 'onaylandi', 'muhasebelesti', 'silindi') then raise exception 'Geçersiz durum'; end if;
  if p_durum = 'silindi' then
    if exists (select 1 from tahsilat t join siparis s on s.id = t.siparis_id where t.id = any(p_idler) and s.durum = 'teslim') then
      raise exception 'Seçilenlerde teslimde alınan ödeme var. Onu silmek için Anasayfa''dan siparişin teslimini geri alın.';
    end if;
    if exists (select 1 from tahsilat where id = any(p_idler) and durum in ('onaylandi', 'muhasebelesti')) then
      raise exception 'Onaylanmış tahsilat silinemez. Önce "İşleme al" deyin.';
    end if;
  elsif p_durum in ('onaylandi', 'muhasebelesti') and exists (select 1 from tahsilat where id = any(p_idler) and durum = 'silindi') then
    raise exception 'Silinmiş tahsilat onaylanamaz. Önce "İşleme al" ile geri getirin.';
  end if;
  update tahsilat set durum = p_durum where id = any(p_idler) and durum <> p_durum;
  get diagnostics n = row_count;
  return n;
end $function$;
