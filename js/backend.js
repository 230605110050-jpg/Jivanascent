/**
 * JS Parfume — Supabase data layer
 * Reads and writes the existing schema. Never seeds or migrates a connected database.
 */
const TB = ['aroma', 'pembelian', 'transaksi', 'pemakaian', 'bahan', 'botol'];
const cfg = (() => {
  try { return JSON.parse(localStorage.getItem('sbcfg') || 'null') || { url: 'https://zltpnseaeeeiwefpvzgb.supabase.co', key: 'sb_publishable_QdAnPyKAE3BfweMSaKocuQ_EoZ54yhq' }; }
  catch { return { url: 'https://zltpnseaeeeiwefpvzgb.supabase.co', key: 'sb_publishable_QdAnPyKAE3BfweMSaKocuQ_EoZ54yhq' }; }
})();
let D = null;
let sb = null;
let backendError = '';
const persist = () => { try { if (D) localStorage.setItem('jsp', JSON.stringify(D)); } catch {} };
const defaultSettings = () => (typeof SEED !== 'undefined' ? structuredClone(SEED.settings) : {});

const mergeSettings = data => {
  const defaults = defaultSettings();
  const incoming = data && typeof data === 'object' ? data : {};
  const storedSalePrice = Number(incoming.hargaBibit);
  const paket = Array.isArray(incoming.paket) ? [...incoming.paket] : [...(defaults.paket || [])];
  if (Number(incoming.paketVersion || 0) < 2 && !paket.some(p => Number(p.ml) === 20)) {
    paket.push({ ml: 20, harga: 25000 });
  }
  return {
    ...defaults,
    ...incoming,
    hargaBibit: Number.isFinite(storedSalePrice) && storedSalePrice > 0
      ? storedSalePrice
      : Number(defaults.hargaBibit) || 1500,
    hargaBibitVersion: 1,
    hargaBibitAroma: incoming.hargaBibitAroma && typeof incoming.hargaBibitAroma === 'object' && !Array.isArray(incoming.hargaBibitAroma)
      ? incoming.hargaBibitAroma
      : {},
    ref: { ...(defaults.ref || {}), ...(incoming.ref || {}) },
    reorderList: Array.isArray(incoming.reorderList) ? incoming.reorderList : [],
    paket,
    paketVersion: 2
  };
};

async function load() {
  if (!sb) {
    try { D = JSON.parse(localStorage.getItem('jsp') || 'null') || structuredClone(SEED); }
    catch { D = structuredClone(SEED); }
    D.settings = mergeSettings(D.settings);
    D.storeReservations = [];
    return;
  }
  const tables = await Promise.all(TB.map(async table => {
    const { data, error } = await sb.from(table).select('*').order('id', { ascending: true });
    return { table, data, error };
  }));
  const failed = tables.find(x => x.error);
  if (failed) {
    backendError = `${failed.table}: ${failed.error.message}`;
    throw new Error(`Tidak dapat membaca tabel ${backendError}. Periksa izin RLS dan nama tabel.`);
  }
  const { data: settingsRow, error: settingsError } = await sb.from('settings').select('data').eq('id', 1).maybeSingle();
  if (settingsError) throw new Error(`Gagal membaca settings: ${settingsError.message}`);
  const { data: storeReservations, error: reservationsError } = await sb
    .from('store_stock_reservations')
    .select('id,order_id,transaction_draft,state,expires_at,store_orders(payment_status,payment_method,shipping_fee,order_status)');
  if (reservationsError && !['PGRST205', '42P01'].includes(reservationsError.code)) {
    throw new Error(`Gagal membaca reservasi stok toko online: ${reservationsError.message}`);
  }
  const fresh = {};
  tables.forEach(x => fresh[x.table] = x.data || []);
  // Defaults are used only for missing settings; no database rows are inserted automatically.
  fresh.settings = mergeSettings(settingsRow?.data);
  fresh.storeReservations = storeReservations || [];
  D = fresh;
  backendError = '';
  persist();
}

async function refreshAfterMutation() {
  await load();
  if (typeof render === 'function') render();
}

async function put(table, record) {
  if (!sb) {
    if (table === 'settings') D.settings = record;
    else {
      if (!TB.includes(table)) throw new Error(`Tabel ${table} tidak diizinkan.`);
      const idx = record.id == null ? -1 : D[table].findIndex(x => String(x.id) === String(record.id));
      if (idx >= 0) D[table][idx] = { ...D[table][idx], ...record };
      else D[table].push({ ...record, id: Date.now() });
    }
    persist(); if (typeof render === 'function') render(); return true;
  }
  if (table === 'settings') {
    const { error } = await sb.from('settings').upsert({ id: 1, data: record });
    if (error) throw new Error(`Gagal menyimpan pengaturan: ${error.message}`);
    D.settings = record;
  } else {
    if (!TB.includes(table)) throw new Error(`Tabel ${table} tidak diizinkan.`);
    const payload = { ...record };
    delete payload.id;
    let query;
    if (record.id != null) query = sb.from(table).update(payload).eq('id', record.id).select().single();
    else query = sb.from(table).insert(payload).select().single();
    const { data, error } = await query;
    if (error) throw new Error(`Gagal menyimpan ${table}: ${error.message}`);
    if (!data) throw new Error(`Supabase tidak mengembalikan data ${table} setelah penyimpanan.`);
  }
  await refreshAfterMutation();
  return true;
}

async function putMany(table, records) {
  if (!TB.includes(table)) throw new Error(`Tabel ${table} tidak diizinkan.`);
  if (!Array.isArray(records) || records.length === 0) throw new Error('Tidak ada data untuk disimpan.');
  if (records.some(record => record.id != null)) throw new Error('Penyimpanan massal hanya menerima data baru.');

  if (!sb) {
    const firstId = Math.max(Date.now(), ...D[table].map(record => N(record.id) + 1));
    D[table].push(...records.map((record, index) => ({ ...record, id: firstId + index })));
    persist();
    if (typeof render === 'function') render();
    return true;
  }

  const { data, error } = await sb.from(table).insert(records).select();
  if (error) throw new Error(`Gagal menyimpan ${table}: ${error.message}`);
  if (!data || data.length !== records.length) throw new Error(`Supabase tidak mengembalikan semua data ${table} setelah penyimpanan.`);
  await refreshAfterMutation();
  return true;
}

async function del(table, id) {
  if (!TB.includes(table)) throw new Error(`Tabel ${table} tidak diizinkan.`);
  if (!confirm('Hapus data ini secara permanen?')) return false;
  if (!sb) { D[table] = D[table].filter(x => String(x.id) !== String(id)); persist(); if (typeof render === 'function') render(); return true; }
  const { data, error } = await sb.from(table).delete().eq('id', id).select('id');
  if (error) throw new Error(`Gagal menghapus ${table}: ${error.message}`);
  if (!data?.length) throw new Error('Data tidak terhapus. Periksa izin RLS atau pastikan data masih tersedia.');
  await refreshAfterMutation();
  return true;
}

async function deleteMany(table, ids) {
  if (!TB.includes(table)) throw new Error(`Tabel ${table} tidak diizinkan.`);
  if (!Array.isArray(ids) || ids.length === 0) return true;
  if (!sb) {
    const remove = new Set(ids.map(id => String(id)));
    D[table] = D[table].filter(record => !remove.has(String(record.id)));
    persist();
    if (typeof render === 'function') render();
    return true;
  }
  const { data, error } = await sb.from(table).delete().in('id', ids).select('id');
  if (error) throw new Error(`Gagal menghapus data ${table}: ${error.message}`);
  if (!data) throw new Error(`Data ${table} tidak terhapus.`);
  await refreshAfterMutation();
  return true;
}

// Import is intentionally disabled: the connected database already contains user data.
async function imp() {
  alert('Impor otomatis dinonaktifkan untuk melindungi data Supabase yang sudah ada. Tambahkan data melalui menu CRUD.');
}

async function initBackend() {
  if (cfg?.url && cfg?.key && window.supabase) {
    sb = window.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { headers: { 'x-client-info': 'jivana-scent-bms/2.0' } }
    });
  }
  return true;
}

async function getAuthSession() {
  if (!sb) return null;
  const { data, error } = await sb.auth.getSession();
  if (error) throw new Error(`Gagal memeriksa sesi login: ${error.message}`);
  return data.session;
}

async function signIn(email, password) {
  if (!sb) throw new Error('Koneksi Supabase belum dikonfigurasi.');
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Login gagal: ${error.message}`);
}

async function signOut() {
  if (!sb) return;
  const { error } = await sb.auth.signOut();
  if (error) throw new Error(`Gagal keluar: ${error.message}`);
}

async function storeSellerData() {
  if (!sb) throw new Error('Koneksi Supabase belum dikonfigurasi.');
  const [products, variants, bottles, orders, items, notifications, sessionResult] = await Promise.all([
    sb.from('store_products').select('id,aroma_id,description,image_url,is_published,sort_order').order('sort_order').order('id'),
    sb.from('store_variants').select('id,product_id,size_ml,price,price_override,is_active').order('size_ml'),
    sb.from('store_bottle_options').select('id,bottle_id,is_active'),
    sb.from('store_orders').select('*').order('created_at', { ascending: false }).limit(100),
    sb.from('store_order_items').select('*'),
    sb.from('store_notification_events').select('*').order('created_at', { ascending: false }).limit(20),
    sb.auth.getSession()
  ]);
  for (const result of [products, variants, bottles, orders, items, notifications, sessionResult]) {
    if (result.error) throw new Error(`Gagal memuat data toko penjual: ${result.error.message}`);
  }
  const aromas = D.aroma.map(aroma => ({ id: aroma.id, name: aroma.nama }));
  const bottleRows = D.botol.map(bottle => ({ id: bottle.id, name: bottle.nama, sizeMl: Number(bottle.ukuran), price: Number(bottle.harga_jual || 0) }));
  const aromaById = new Map(aromas.map(aroma => [String(aroma.id), aroma]));
  const enrichedProducts = (products.data || []).map(product => ({
    ...product,
    aroma: aromaById.get(String(product.aroma_id)) || { name: 'Aroma tidak ditemukan' },
    variants: (variants.data || []).filter(variant => String(variant.product_id) === String(product.id))
  }));
  return {
    products: enrichedProducts,
    bottles: bottleRows.map(bottle => ({
      ...bottle,
      enabled: (bottles.data || []).some(option => String(option.bottle_id) === String(bottle.id) && option.is_active)
    })),
    orders: (orders.data || []).map(order => ({
      ...order,
      items: (items.data || []).filter(item => item.order_id === order.id)
    })),
    notifications: notifications.data || [],
    userId: sessionResult.data.session?.user?.id || '',
    aromas
  };
}

async function storeSaveProduct(record) {
  if (!sb) throw new Error('Koneksi Supabase belum dikonfigurasi.');
  const { id, ...values } = record;
  const query = id != null
    ? sb.from('store_products').update(values).eq('id', id).select().single()
    : sb.from('store_products').insert(values).select().single();
  const { data, error } = await query;
  if (error) throw new Error(`Gagal menyimpan produk toko: ${error.message}`);
  return data;
}

async function storeUploadProductImage(productId, file) {
  if (!sb) throw new Error('Koneksi Supabase belum dikonfigurasi.');
  const session = await getAuthSession();
  if (!session?.access_token) throw new Error('Silakan masuk kembali sebelum mengunggah foto.');
  if (!Number.isInteger(productId) || productId < 1) throw new Error('Produk untuk foto tidak valid.');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file?.type)) {
    throw new Error('Format foto harus JPG, PNG, atau WebP.');
  }
  if (file.size > 5 * 1024 * 1024) throw new Error('Ukuran foto maksimal 5 MB.');

  const path = `products/${productId}/cover`;
  const storage = sb.storage.from('store-product-images');
  const { error } = await storage.upload(path, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert: true
  });
  if (error) throw new Error(`Gagal mengunggah foto produk: ${error.message}`);
  const { data } = storage.getPublicUrl(path);
  if (!data?.publicUrl) throw new Error('Supabase tidak memberikan URL foto produk.');
  return `${data.publicUrl}?v=${Date.now()}`;
}

async function storeSaveVariant(record) {
  if (!sb) throw new Error('Koneksi Supabase belum dikonfigurasi.');
  const { id, ...values } = record;
  const query = id != null
    ? sb.from('store_variants').update(values).eq('id', id).select().single()
    : sb.from('store_variants').insert(values).select().single();
  const { data, error } = await query;
  if (error) throw new Error(`Gagal menyimpan ukuran produk: ${error.message}`);
  return data;
}

async function storeSaveBottleOption(bottleId, active) {
  if (!sb) throw new Error('Koneksi Supabase belum dikonfigurasi.');
  const query = active
    ? sb.from('store_bottle_options').upsert({ bottle_id: bottleId, is_active: true }, { onConflict: 'bottle_id' }).select().single()
    : sb.from('store_bottle_options').update({ is_active: false }).eq('bottle_id', bottleId).select().single();
  const { error } = await query;
  if (error) throw new Error(`Gagal memperbarui pilihan botol: ${error.message}`);
}

async function storeSavePushSubscription(subscription) {
  if (!sb) throw new Error('Koneksi Supabase belum dikonfigurasi.');
  const session = await getAuthSession();
  if (!session) throw new Error('Silakan masuk kembali sebelum mengaktifkan notifikasi.');
  const { error } = await sb.from('store_push_subscriptions').upsert({
    user_id: session.user.id,
    endpoint: subscription.endpoint,
    subscription,
    user_agent: navigator.userAgent.slice(0, 500)
  }, { onConflict: 'endpoint' });
  if (error) throw new Error(`Gagal menyimpan perangkat notifikasi: ${error.message}`);
}

window.storeBackend = {
  sellerData: storeSellerData,
  saveProduct: storeSaveProduct,
  uploadProductImage: storeUploadProductImage,
  saveVariant: storeSaveVariant,
  saveBottleOption: storeSaveBottleOption,
  savePushSubscription: storeSavePushSubscription,
  reloadPos: load,
  get session() { return getAuthSession(); }
};

window.addEventListener('online', () => { if (sb) refreshAfterMutation().catch(e => console.error(e)); });
