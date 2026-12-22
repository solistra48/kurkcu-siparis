-- Tahsilat Yönetimi'nde teslimde alınan ödeme silinince sipariş yeniden bekleyenlere (yeni siparişe) dönmez.
-- Yalnız ödeme silinir: sipariş teslim edilmiş kalır, tutarı müşterinin borcuna (cari) yazılır. Geri getirilince yeniden ödenmiş sayılır.
-- Teslimin kendisini geri almak isteyen Anasayfa'daki "Teslimi geri al"ı kullanır.
create or replace function public.tahsilat_durum(p_idler bigint[], p_durum text)
 returns integer
 language plpgsql
 set search_path to 'public'
as $function$
declare n integer;
begin
  if p_durum not in ('islemde', 'onaylandi', 'muhasebelesti', 'silindi') then raise exception 'Geçersiz durum'; end if;
  if p_durum = 'silindi' then
    if exists (select 1 from tahsilat where id = any(p_idler) and durum in ('onaylandi', 'muhasebelesti')) then
      raise exception 'Onaylanmış tahsilat silinemez. Önce "İşleme al" deyin.';
    end if;
  elsif p_durum in ('onaylandi', 'muhasebelesti') and exists (select 1 from tahsilat where id = any(p_idler) and durum = 'silindi') then
    raise exception 'Silinmiş tahsilat onaylanamaz. Önce "İşleme al" ile geri getirin.';
  end if;
  update tahsilat set durum = p_durum where id = any(p_idler) and durum <> p_durum;
  get diagnostics n = row_count;
  -- Teslim edilmiş siparişin ödeme durumu kalan ödemelere göre: hiç ödeme kalmadıysa cari, varsa tahsil edildi
  update siparis s set odeme_durumu = case when exists (select 1 from tahsilat t where t.siparis_id = s.id and t.durum <> 'silindi') then 'tahsil_edildi' else 'cari' end
  where s.durum = 'teslim' and s.id in (select siparis_id from tahsilat where id = any(p_idler) and siparis_id is not null)
    and s.odeme_durumu is distinct from case when exists (select 1 from tahsilat t where t.siparis_id = s.id and t.durum <> 'silindi') then 'tahsil_edildi' else 'cari' end;
  return n;
end $function$;

-- GERİ ALMA: 122_geri_alma.sql
