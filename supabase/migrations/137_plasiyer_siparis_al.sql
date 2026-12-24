-- Plasiyer telefondan bütün müşterilere sipariş açabilir. Müşteri arama yetkisi (musteri_arama) artık yalnız Hesap Ekstresi içindir.
-- Müşteri tabloları kapalı kalır; plasiyer yalnız açtığı müşterinin sipariş için gereken kartını görür. Bakiye verilmez.
create or replace function public.siparis_musteri(p_musteri bigint) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select jsonb_build_object(
    'musteri', jsonb_build_object('id', m.id, 'aktif', m.aktif, 'mava_kodu', m.mava_kodu, 'ad', m.ad, 'soyad', m.soyad, 'unvan', m.unvan, 'cari_verilir', m.cari_verilir, 'fatura_ister', m.fatura_ister,
      'bakiye_goster', m.bakiye_goster, 'notlar', m.notlar, 'grup_id', m.grup_id, 'grup', (select jsonb_build_object('ad', g.ad) from musteri_grubu g where g.id = m.grup_id),
      'adresler', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'tip', a.tip, 'metin', a.metin, 'tarif', a.tarif, 'apartman', a.apartman, 'dis_kapi', a.dis_kapi, 'ic_kapi', a.ic_kapi, 'varsayilan', a.varsayilan,
          'enlem', a.enlem, 'boylam', a.boylam, 'konum_arama', a.konum_arama, 'konum_kaynak', a.konum_kaynak, 'konum_tarihi', a.konum_tarihi, 'konum_eden', a.konum_eden,
          'semt', (select jsonb_build_object('id', s.id, 'ad', s.ad, 'plasiyer_id', s.plasiyer_id) from semt s where s.id = a.semt_id), 'mahalle', null, 'sokak', null) order by a.id) from adres a where a.musteri_id = m.id), '[]'),
      'telefonlar', coalesce((select jsonb_agg(jsonb_build_object('numara', t.numara, 'ana', t.ana)) from musteri_telefon t where t.musteri_id = m.id), '[]')),
    'fiyatlar', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from musteri_fiyatlari(m.id) f),
    'bakiye_gorur', musteri_arayabilir() or m.id in (select benim_musterilerim()),
    'bekleyen', (select coalesce(jsonb_agg(jsonb_build_object('fis_no', s.fis_no, 'olusturuldu', s.olusturuldu, 'plasiyer', p.ad) order by s.id), '[]') from siparis s left join plasiyer p on p.id = s.plasiyer_id
      where s.musteri_id = m.id and s.durum = 'yeni' and s.plasiyer_id is distinct from benim_plasiyerim()))
  from musteri m where m.id = p_musteri and personel_mi() $f$;
revoke all on function public.siparis_musteri(bigint) from public, anon;
grant execute on function public.siparis_musteri(bigint) to authenticated;

do $d$
declare v text; y text;
begin
  v := pg_get_functiondef('public.siparis_kaydet(jsonb)'::regprocedure);
  y := replace(v, E'  if plasiyer_mi() and not musteri_arayabilir() then raise exception ''Sipariş alma yetkiniz kapalı. Merkezi arayın.''; end if;\n', '');
  if y = v then raise exception 'siparis_kaydet beklenen gibi değil'; end if;
  execute y;
  -- Aynı adlı müşteriler ayrılsın diye aramada telefon ve adres de gelir
  v := pg_get_functiondef('public.musteri_ara(text)'::regprocedure);
  y := replace(v, 'where musteri_arayabilir() and ', 'where ');
  if y = v then raise exception 'musteri_ara beklenen gibi değil'; end if;
  execute y;
end $d$;
