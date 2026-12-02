create table if not exists settings(id int primary key, data jsonb not null);
create table if not exists aroma(id bigint generated always as identity primary key, nama text);
create table if not exists pembelian(id bigint generated always as identity primary key, tgl date, toko text, kategori text, nama text, jumlah numeric, harga numeric, ongkir numeric, catatan text, modal_awal text);
create table if not exists transaksi(id bigint generated always as identity primary key, nomor numeric, tgl date, pelanggan text, jenis text, botol text, botol_sendiri numeric, jumlah numeric, isi numeric, alkohol numeric, a1 text, m1 numeric, a2 text, m2 numeric, a3 text, m3 numeric, a4 text, m4 numeric, a5 text, m5 numeric, fix numeric, diskon numeric, harga_aktual numeric, ongkir_tagih numeric, order_fee numeric, ongkir_kurir numeric, status text, metode text, catatan text);
create table if not exists pemakaian(id bigint generated always as identity primary key, tgl date, perlu text, botol text, jumlah numeric, aroma text, bibit numeric, alkohol numeric, fix numeric, catatan text);
create table if not exists bahan(id bigint generated always as identity primary key, nama text, satuan text, harga_jual numeric, manual numeric);
create table if not exists botol(id bigint generated always as identity primary key, nama text, ukuran numeric, harga_jual numeric);
do $$ declare t text; begin foreach t in array array['settings','aroma','pembelian','transaksi','pemakaian','bahan','botol'] loop
  execute format('alter table %I enable row level security',t);
  execute format('drop policy if exists admin_all on %I',t);
  execute format('drop policy if exists public_all on %I',t);
  execute format('drop policy if exists authenticated_all on %I',t);
  execute format('create policy authenticated_all on %I for all to authenticated using(true) with check(true)',t);
  execute format('revoke all on table %I from anon',t);
  execute format('grant select, insert, update, delete on table %I to authenticated',t);
end loop; end $$;

revoke all on all sequences in schema public from anon;
grant usage, select on all sequences in schema public to authenticated;

notify pgrst, 'reload schema';
