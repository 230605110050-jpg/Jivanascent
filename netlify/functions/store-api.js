const { createHash, randomBytes, randomUUID } = require('node:crypto');
const webpush = require('web-push');
const { calc } = require('../../js/engine.js');

const PAGE_SIZE = 1000;
const DEFAULT_SETTINGS = {
  hargaBibit: 1500,
  hargaBibitAroma: {},
  pBibit: 0.75,
  pAlk: 0.23,
  pFix: 0.02,
  testerQty: 1,
  testerMl: 0.5,
  plastikQty: 1,
  ongkirModal: 'Tidak',
  paketBotol: 'Tidak',
  batasMenipis: 0.2,
  paket: [],
  stickerPerBotol: 1,
  stickerPerLembar: 80,
  stickerPerUkuran: 20,
  ref: {
    alk: 'Alkohol ethanol 96%',
    fix: 'Fixative',
    plastik: 'Plastik packaging plong 10x15',
    sticker: 'Sticker A3 (80 pcs/lembar)',
    tester: 'Botol tester 2ml (bonus)'
  }
};

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const configuredVapidSubject = (process.env.VAPID_SUBJECT || 'mailto:admin@jivanascent.id').trim();
const VAPID_SUBJECT = /^[^\s@]+@[^\s@]+$/.test(configuredVapidSubject)
  ? `mailto:${configuredVapidSubject}`
  : configuredVapidSubject;
const ALLOWED_ORIGINS = new Set([
  'https://jivanascentid.netlify.app',
  ...(process.env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean)
]);

function response(statusCode, body, origin) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': origin || 'https://jivanascentid.netlify.app',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Vary': 'Origin'
    },
    body: JSON.stringify(body)
  };
}

function getOrigin(event) {
  const headers = event.headers || {};
  return headers.origin || headers.Origin || '';
}

function readBody(event) {
  try {
    return JSON.parse(event.body || '{}');
  } catch {
    throw Object.assign(new Error('Format permintaan tidak valid.'), { statusCode: 400 });
  }
}

function requireBackend() {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    throw Object.assign(
      new Error('Backend toko belum dikonfigurasi. Admin perlu memasang rahasia Supabase di Netlify.'),
      { statusCode: 503 }
    );
  }
}

function validateVapidConfiguration() {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return false;
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    return true;
  } catch (error) {
    console.error('VAPID configuration validation failed:', error.message);
    return false;
  }
}

function supabaseHeaders(extra = {}) {
  return {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

async function supabaseRequest(path, options = {}) {
  const result = await fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: supabaseHeaders(options.headers || {})
  });
  const text = await result.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!result.ok) {
    const message = typeof data === 'object' && data
      ? data.message || data.error_description || data.error || JSON.stringify(data)
      : String(data || `Supabase mengembalikan HTTP ${result.status}.`);
    throw Object.assign(new Error(message), { statusCode: result.status, code: data?.code });
  }
  return data;
}

async function fetchRows(table, query = 'select=*') {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const batch = await supabaseRequest(`/rest/v1/${table}?${query}`, {
      headers: { Range: `${offset}-${offset + PAGE_SIZE - 1}` }
    });
    if (!Array.isArray(batch)) throw new Error(`Respons tabel ${table} tidak valid.`);
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) return rows;
    if (rows.length >= 50000) throw new Error(`Tabel ${table} terlalu besar untuk diproses sekaligus.`);
  }
}

async function getStockSnapshot() {
  const revisions = await fetchRows('store_stock_revision', 'select=revision&id=eq.1');
  if (!revisions.length) throw new Error('Versi stok toko belum tersedia. Jalankan migrasi toko online.');

  const [
    aroma, pembelian, transaksi, pemakaian, bahan, botol,
    settingsRows, reservations
  ] = await Promise.all([
    fetchRows('aroma'),
    fetchRows('pembelian'),
    fetchRows('transaksi'),
    fetchRows('pemakaian'),
    fetchRows('bahan'),
    fetchRows('botol'),
    fetchRows('settings', 'select=id,data&id=eq.1'),
    fetchRows('store_stock_reservations', 'select=id,order_id,transaction_draft,state,expires_at,store_orders(payment_status,payment_method,shipping_fee,order_status)&state=in.(active,committed)')
  ]);
  if (!settingsRows.length) throw new Error('Pengaturan toko belum tersedia di Supabase.');

  const rawSettings = settingsRows[0].data || {};
  const settings = {
    ...DEFAULT_SETTINGS,
    ...rawSettings,
    ref: { ...DEFAULT_SETTINGS.ref, ...(rawSettings.ref || {}) },
    paket: Array.isArray(rawSettings.paket) ? rawSettings.paket : DEFAULT_SETTINGS.paket
  };
  const storeReservations = reservations.filter(row =>
    row.state === 'committed' ||
    (row.state === 'active' && new Date(row.expires_at).getTime() > Date.now())
  );
  const data = {
    aroma, pembelian, transaksi, pemakaian, bahan, botol, settings, storeReservations
  };
  return { revision: Number(revisions[0].revision), data };
}

function resources(calculation) {
  const result = new Map();
  calculation.A.forEach(item => result.set(`Bibit ${item.n}`, Number(item.q) - Number(item.u)));
  Object.values(calculation.Bh).forEach(item => result.set(`Bahan ${item.nama}`, Number(item.q) - Number(item.u)));
  Object.values(calculation.Bt).forEach(item => result.set(`Botol ${item.nama}`, Number(item.q) - Number(item.u)));
  calculation.stk.forEach(item => result.set(`Stiker ${item.z}ml`, Number(item.s)));
  return result;
}

function findShortages(before, after) {
  const beforeResources = resources(before);
  const problems = [];
  resources(after).forEach((availableAfter, name) => {
    const availableBefore = beforeResources.get(name) || 0;
    if (availableAfter < -0.001 && availableAfter < availableBefore - 0.001) {
      problems.push({ name, available: Math.max(0, availableBefore) });
    }
  });
  return problems;
}

function cleanText(value, maxLength) {
  return String(value || '').trim().slice(0, maxLength);
}

function makeTransactionDraft(item, orderId, buyerName) {
  const draft = {
    nomor: `ONLINE-${orderId}`,
    tgl: new Date().toISOString().slice(0, 10),
    pelanggan: buyerName,
    jenis: item.order_type,
    botol: item.bottle_name === 'Tanpa botol' ? '' : item.bottle_name,
    jumlah: item.quantity,
    isi: item.size_ml,
    a1: item.aromas?.[0]?.name || item.aroma_name,
    m1: item.order_type === 'Bibit Saja' ? item.size_ml : null,
    alkohol: item.alcohol_ml ?? null,
    fix: item.fix_ml ?? null,
    catatan: item.order_type === 'Botol Saja' ? '' : `Tester aroma: ${item.aromas?.[0]?.name || item.aroma_name}`,
    harga_aktual: Number(item.line_total),
    status: 'Belum Dibayar',
    metode: null
  };
  if (item.order_type === 'Request') {
    item.aromas.forEach((aroma, index) => {
      draft[`a${index + 1}`] = aroma.name;
      draft[`m${index + 1}`] = aroma.amountMl;
    });
  }
  return draft;
}

async function buildOrder(body, snapshot, orderId, orderCode, tokenHash) {
  const name = cleanText(body.name, 80);
  const phone = cleanText(body.phone, 32);
  const digits = phone.replace(/\D/g, '');
  const shippingMethod = body.shippingMethod;
  const paymentMethod = body.paymentMethod;
  const address = cleanText(body.address, 500);
  const shippingNote = cleanText(body.shippingNote, 300);
  const customerNote = cleanText(body.note, 1000);
  const inputItems = Array.isArray(body.items) ? body.items : [];
  const expectedSubtotal = Number(body.expectedSubtotal);

  if (name.length < 2) throw Object.assign(new Error('Masukkan nama pembeli.'), { statusCode: 400 });
  if (digits.length < 8 || digits.length > 15) throw Object.assign(new Error('Nomor WhatsApp tidak valid.'), { statusCode: 400 });
  if (!['pickup', 'local', 'expedition'].includes(shippingMethod)) {
    throw Object.assign(new Error('Pilih metode pengiriman yang tersedia.'), { statusCode: 400 });
  }
  if (shippingMethod !== 'pickup' && address.length < 8) {
    throw Object.assign(new Error('Alamat pengiriman perlu diisi.'), { statusCode: 400 });
  }
  if (!['transfer', 'cod', 'pickup'].includes(paymentMethod) || (paymentMethod === 'pickup' && shippingMethod !== 'pickup')) {
    throw Object.assign(new Error('Metode pembayaran tidak sesuai dengan pengiriman.'), { statusCode: 400 });
  }
  if (!inputItems.length || inputItems.length > 20) {
    throw Object.assign(new Error('Keranjang kosong atau jumlah jenis barang melewati batas.'), { statusCode: 400 });
  }
  if (!Number.isFinite(expectedSubtotal) || expectedSubtotal < 0) {
    throw Object.assign(new Error('Ringkasan harga keranjang tidak valid. Muat ulang halaman checkout.'), { statusCode: 400 });
  }

  const products = await fetchRows('store_products', 'select=id,aroma_id,is_published');
  const variants = await fetchRows('store_variants', 'select=id,product_id,size_ml,price,is_active');
  const bottleOptions = await fetchRows('store_bottle_options', 'select=bottle_id,is_active');
  const productById = new Map(products.filter(item => item.is_published).map(item => [String(item.id), item]));
  const variantById = new Map(variants.filter(item => item.is_active).map(item => [String(item.id), item]));
  const bottleOptionIds = new Set(bottleOptions.filter(item => item.is_active).map(item => String(item.bottle_id)));
  const aromaById = new Map(snapshot.data.aroma.map(item => [String(item.id), item]));
  const bottleById = new Map(snapshot.data.botol.map(item => [String(item.id), item]));
  const settings = snapshot.data.settings;
  const materialPrice = name => Number(snapshot.data.bahan.find(row => row.nama === name)?.harga_jual || 0);
  const aromaPrice = name => Number(settings.hargaBibitAroma?.[name] ?? settings.hargaBibit ?? 0);
  const orderItems = [];
  let subtotal = 0;
  let quantityTotal = 0;

  for (const input of inputItems) {
    const type = input.orderType || 'Paket';
    if (!['Paket', 'Request', 'Bibit Saja', 'Botol Saja'].includes(type)) {
      throw Object.assign(new Error('Jenis pesanan tidak didukung.'), { statusCode: 400 });
    }
    const quantity = type === 'Request' || type === 'Bibit Saja' ? 1 : Number(input.quantity);
    const bottleId = String(input.bottleId || '');
    const bottle = bottleById.get(bottleId);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
      throw Object.assign(new Error('Jumlah produk harus antara 1 dan 10.'), { statusCode: 400 });
    }
    const needsBottle = type !== 'Bibit Saja' || Boolean(bottleId);
    if (needsBottle && (!bottle || !bottleOptionIds.has(bottleId))) {
      throw Object.assign(new Error('Pilih botol yang tersedia.'), { statusCode: 400 });
    }

    let product = null;
    let variant = null;
    let aromas = [];
    let sizeMl = Number(input.sizeMl);
    let unitPrice = 0;
    let bottlePrice = 0;
    let aromaName = '';
    let alcoholMl = null;
    let fixMl = null;

    if (type === 'Paket') {
      product = productById.get(String(input.productId));
      variant = variantById.get(String(input.variantId));
      if (!product || !variant || String(variant.product_id) !== String(product.id)) {
        throw Object.assign(new Error('Ada produk atau ukuran yang sudah tidak tersedia. Muat ulang katalog.'), { statusCode: 409 });
      }
      const aroma = aromaById.get(String(product.aroma_id));
      if (!aroma?.nama) throw new Error('Aroma produk tidak ditemukan di data inventaris.');
      if (Number(bottle.ukuran) < Number(variant.size_ml)) {
        throw Object.assign(new Error('Pilih botol yang sesuai dengan ukuran parfum.'), { statusCode: 400 });
      }
      aromas = [{ name: aroma.nama, amountMl: Number(variant.size_ml) }];
      aromaName = aroma.nama;
      sizeMl = Number(variant.size_ml);
      unitPrice = Number(variant.price);
      bottlePrice = settings.paketBotol === 'Ya' ? 0 : Number(bottle.harga_jual || 0);
    } else if (type === 'Request') {
      const selectedAromas = Array.isArray(input.customAromas) ? input.customAromas : [];
      if (selectedAromas.length < 2 || selectedAromas.length > 5) {
        throw Object.assign(new Error('Request harus terdiri dari 2–5 pilihan aroma.'), { statusCode: 400 });
      }
      aromas = selectedAromas.map(selected => {
        const selectedProduct = productById.get(String(selected.productId));
        const aroma = selectedProduct && aromaById.get(String(selectedProduct.aroma_id));
        const amountMl = Number(selected.amountMl);
        if (!selectedProduct || !aroma?.nama || !Number.isFinite(amountMl) || amountMl <= 0 || amountMl > 100) {
          throw Object.assign(new Error('Periksa pilihan aroma dan jumlah ml request.'), { statusCode: 400 });
        }
        return { productId: selectedProduct.id, name: aroma.nama, amountMl };
      });
      if (new Set(aromas.map(aroma => String(aroma.productId))).size !== aromas.length) {
        throw Object.assign(new Error('Setiap pilihan request harus menggunakan aroma yang berbeda.'), { statusCode: 400 });
      }
      if (String(aromas[0].productId) !== String(input.productId)) {
        throw Object.assign(new Error('Produk utama request tidak sesuai dengan pilihan aroma.'), { statusCode: 400 });
      }
      product = productById.get(String(aromas[0].productId));
      sizeMl = Number(bottle.ukuran);
      const aromaMl = aromas.reduce((sum, aroma) => sum + aroma.amountMl, 0);
      const fixRate = Number.isFinite(Number(settings.pFix)) ? Number(settings.pFix) : 0.02;
      alcoholMl = sizeMl / (1 + fixRate) - aromaMl;
      if (!Number.isFinite(sizeMl) || sizeMl <= 0 || alcoholMl < -0.001) {
        throw Object.assign(new Error('Takaran aroma melebihi ukuran botol yang dipilih.'), { statusCode: 400 });
      }
      alcoholMl = Math.max(0, alcoholMl);
      fixMl = (aromaMl + alcoholMl) * fixRate;
      unitPrice = aromas.reduce((sum, aroma) => sum + aroma.amountMl * aromaPrice(aroma.name), 0) +
        alcoholMl * materialPrice(settings.ref.alk) + fixMl * materialPrice(settings.ref.fix);
      unitPrice = Math.round(unitPrice);
      bottlePrice = Number(bottle.harga_jual || 0);
      aromaName = aromas.map(aroma => `${aroma.name} ${aroma.amountMl} ml`).join(' + ');
    } else if (type === 'Bibit Saja') {
      product = productById.get(String(input.productId));
      const aroma = product && aromaById.get(String(product.aroma_id));
      const amountMl = Number(input.sizeMl);
      if (!product || !aroma?.nama || !Number.isFinite(amountMl) || amountMl < 1 || amountMl > 500) {
        throw Object.assign(new Error('Aroma bibit atau jumlah ml tidak valid.'), { statusCode: 400 });
      }
      if (bottle && Number(bottle.ukuran) < amountMl) {
        throw Object.assign(new Error('Ukuran botol harus cukup untuk jumlah bibit.'), { statusCode: 400 });
      }
      aromas = [{ name: aroma.nama, amountMl }];
      aromaName = aroma.nama;
      sizeMl = amountMl;
      unitPrice = Math.round(amountMl * aromaPrice(aroma.nama));
      bottlePrice = Number(bottle?.harga_jual || 0);
    } else {
      if (!bottle) throw Object.assign(new Error('Pilih botol yang tersedia.'), { statusCode: 400 });
      sizeMl = Number(bottle.ukuran);
      bottlePrice = Number(bottle.harga_jual || 0);
      aromaName = 'Botol Saja';
    }

    if (!Number.isFinite(unitPrice) || unitPrice < 0 || !Number.isFinite(bottlePrice) || bottlePrice < 0) {
      throw new Error('Harga produk tidak valid di katalog toko.');
    }
    const lineTotal = (unitPrice + bottlePrice) * quantity;
    const item = {
      product_id: product ? Number(product.id) : null,
      variant_id: variant ? Number(variant.id) : null,
      order_type: type,
      aroma_name: aromaName,
      size_ml: sizeMl,
      bottle_id: bottle ? Number(bottle.id) : null,
      bottle_name: bottle?.nama || 'Tanpa botol',
      quantity,
      unit_price: unitPrice,
      bottle_unit_price: bottlePrice,
      line_total: lineTotal,
      aromas,
      alcohol_ml: alcoholMl,
      fix_ml: fixMl
    };
    item.transaction_draft = makeTransactionDraft(item, orderId, name);
    orderItems.push(item);
    subtotal += lineTotal;
    quantityTotal += quantity;
  }

  if (quantityTotal > 30) {
    throw Object.assign(new Error('Maksimal 30 botol untuk satu pesanan.'), { statusCode: 400 });
  }
  if (Math.abs(expectedSubtotal - subtotal) > 0.01) {
    throw Object.assign(new Error('Harga katalog berubah. Periksa kembali total terbaru sebelum mengirim pesanan.'), { statusCode: 409 });
  }

  const baseline = calc(snapshot.data);
  const proposed = calc({
    ...snapshot.data,
    storeReservations: [
      ...snapshot.data.storeReservations,
      ...orderItems.map(item => ({
        state: 'active',
        expires_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
        transaction_draft: item.transaction_draft
      }))
    ]
  });
  const shortages = findShortages(baseline, proposed);
  if (shortages.length) {
    throw Object.assign(
      new Error(`Stok belum mencukupi: ${shortages.slice(0, 3).map(item => item.name).join(', ')}.`),
      { statusCode: 409 }
    );
  }

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  return {
    revision: snapshot.revision,
    order: {
      id: orderId,
      order_code: orderCode,
      tracking_token_hash: tokenHash,
      buyer_name: name,
      buyer_phone: phone,
      shipping_method: shippingMethod,
      shipping_address: address,
      shipping_note: shippingNote,
      shipping_fee: 0,
      payment_method: paymentMethod,
      subtotal,
      total: subtotal,
      customer_note: customerNote,
      expires_at: expiresAt,
      items: orderItems
    }
  };
}

async function notifySellers(order) {
  let status = 'not_configured';
  let delivered = 0;
  let failed = 0;
  let errorSummary = null;

  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
    try {
      webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
      const subscriptions = await fetchRows('store_push_subscriptions', 'select=id,subscription');
      if (!subscriptions.length) {
        status = 'no_subscriptions';
        errorSummary = 'Belum ada perangkat penjual yang mengaktifkan notifikasi.';
      } else {
        const results = await Promise.allSettled(subscriptions.map(async row => {
          try {
            await webpush.sendNotification(row.subscription, JSON.stringify({
              title: 'Pesanan baru JS Parfume',
              body: `Pesanan ${order.order_code} menunggu konfirmasi.`,
              url: '/#pesananonline',
              tag: `js-order-${order.id}`
            }));
            delivered += 1;
          } catch (error) {
            failed += 1;
            if (error.statusCode === 404 || error.statusCode === 410) {
              await supabaseRequest(`/rest/v1/store_push_subscriptions?id=eq.${row.id}`, { method: 'DELETE' });
            }
            throw error;
          }
        }));
        const rejected = results.filter(result => result.status === 'rejected');
        status = delivered && failed ? 'partial' : delivered ? 'sent' : 'failed';
        if (rejected.length) errorSummary = `${rejected.length} perangkat gagal menerima notifikasi.`;
      }
    } catch (error) {
      status = 'failed';
      errorSummary = 'Pengiriman push gagal. Periksa konfigurasi push di Netlify.';
      console.error('Push delivery failed:', error.message);
    }
  } else {
    errorSummary = 'Kunci VAPID belum dikonfigurasi.';
  }

  try {
    await supabaseRequest('/rest/v1/store_notification_events', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        order_id: order.id,
        status,
        delivered_count: delivered,
        failure_count: failed,
        error_summary: errorSummary
      })
    });
  } catch (error) {
    console.error('Could not record push delivery result:', error.message);
  }
}

async function createOrder(body, event) {
  const orderId = randomUUID();
  const orderCode = `ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomBytes(3).toString('hex').toUpperCase()}`;
  const trackingToken = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(trackingToken).digest('hex');
  const headers = event.headers || {};
  const remoteAddress = headers['x-nf-client-connection-ip'] ||
    headers['X-Nf-Client-Connection-Ip'] ||
    event.requestContext?.identity?.sourceIp ||
    'unknown';
  const clientHash = createHash('sha256').update(`${SERVICE_KEY}:${remoteAddress}`).digest('hex');
  const canCheckout = await supabaseRequest('/rest/v1/rpc/consume_store_checkout_limit', {
    method: 'POST',
    body: JSON.stringify({ p_client_hash: clientHash })
  });
  if (canCheckout !== true) {
    throw Object.assign(new Error('Terlalu banyak percobaan checkout dari jaringan ini. Silakan tunggu 10 menit sebelum mencoba lagi.'), { statusCode: 429 });
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const snapshot = await getStockSnapshot();
    const prepared = await buildOrder(body, snapshot, orderId, orderCode, tokenHash);
    try {
      await supabaseRequest('/rest/v1/rpc/create_store_order_atomic', {
        method: 'POST',
        body: JSON.stringify({
          p_expected_revision: prepared.revision,
          p_order: prepared.order
        })
      });
      await notifySellers({ id: orderId, order_code: orderCode });
      return { orderCode, trackingToken, expiresAt: prepared.order.expires_at };
    } catch (error) {
      if (error.message.includes('STOCK_VERSION_CHANGED') && attempt === 0) continue;
      if (error.message.includes('STOCK_VERSION_CHANGED')) {
        throw Object.assign(new Error('Stok berubah saat pesanan diproses. Silakan coba pesan kembali.'), { statusCode: 409 });
      }
      throw error;
    }
  }
  throw Object.assign(new Error('Pesanan belum dapat diproses. Silakan coba lagi.'), { statusCode: 409 });
}

async function trackOrder(token) {
  const normalizedToken = String(token || '').trim();
  if (normalizedToken.length < 32 || normalizedToken.length > 128) {
    throw Object.assign(new Error('Tautan pelacakan tidak valid.'), { statusCode: 400 });
  }
  const tokenHash = createHash('sha256').update(normalizedToken).digest('hex');
  const orders = await fetchRows(
    'store_orders',
    `select=id,order_code,order_status,payment_status,fulfillment_status,shipping_method,shipping_fee,total,created_at&id=not.is.null&tracking_token_hash=eq.${tokenHash}`
  );
  if (!orders.length) throw Object.assign(new Error('Pesanan tidak ditemukan.'), { statusCode: 404 });
  const order = orders[0];
  const items = await fetchRows(
    'store_order_items',
    `select=aroma_name,size_ml,bottle_name,quantity,unit_price,line_total,transaction_draft&order_id=eq.${order.id}`
  );
  return { order, items };
}

async function verifySeller(event) {
  const authorization = event.headers?.authorization || event.headers?.Authorization || '';
  const token = authorization.replace(/^Bearer\s+/i, '');
  if (!token) throw Object.assign(new Error('Login penjual diperlukan.'), { statusCode: 401 });
  const result = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` }
  });
  if (!result.ok) throw Object.assign(new Error('Sesi penjual tidak valid. Silakan login kembali.'), { statusCode: 401 });
  return result.json();
}

async function updateOrder(event, body) {
  await verifySeller(event);
  const orderId = String(body.orderId || '');
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
    throw Object.assign(new Error('Nomor pesanan tidak valid.'), { statusCode: 400 });
  }
  const currentRows = await fetchRows(
    'store_orders',
    `select=id,order_status,payment_status,fulfillment_status,shipping_fee,subtotal,expires_at&id=eq.${orderId}`
  );
  if (!currentRows.length) throw Object.assign(new Error('Pesanan tidak ditemukan.'), { statusCode: 404 });
  const current = currentRows[0];
  const patch = {};

  if (body.orderStatus !== undefined) {
    const allowed = ['pending_confirmation', 'confirmed', 'processing', 'ready_for_pickup', 'shipped', 'completed', 'cancelled'];
    if (!allowed.includes(body.orderStatus)) throw Object.assign(new Error('Status pesanan tidak valid.'), { statusCode: 400 });
    if (current.order_status === 'completed' && body.orderStatus !== 'completed') {
      throw Object.assign(new Error('Pesanan selesai tidak dapat dibuka kembali.'), { statusCode: 409 });
    }
    if (body.orderStatus !== 'cancelled' && current.order_status === 'pending_confirmation' &&
        new Date(current.expires_at).getTime() <= Date.now()) {
      await supabaseRequest(`/rest/v1/store_orders?id=eq.${orderId}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ order_status: 'cancelled' })
      });
      throw Object.assign(new Error('Reservasi pesanan sudah kedaluwarsa dan dilepas.'), { statusCode: 409 });
    }
    patch.order_status = body.orderStatus;
  }
  if (body.paymentStatus !== undefined) {
    const allowed = ['unpaid', 'awaiting_verification', 'paid', 'refunded'];
    if (!allowed.includes(body.paymentStatus)) throw Object.assign(new Error('Status pembayaran tidak valid.'), { statusCode: 400 });
    patch.payment_status = body.paymentStatus;
  }
  if (body.fulfillmentStatus !== undefined) {
    const allowed = ['not_started', 'ready_for_pickup', 'shipped', 'delivered'];
    if (!allowed.includes(body.fulfillmentStatus)) throw Object.assign(new Error('Status pengiriman tidak valid.'), { statusCode: 400 });
    patch.fulfillment_status = body.fulfillmentStatus;
  }
  if (body.shippingFee !== undefined) {
    const fee = Number(body.shippingFee);
    if (!Number.isFinite(fee) || fee < 0) throw Object.assign(new Error('Biaya pengiriman tidak valid.'), { statusCode: 400 });
    patch.shipping_fee = fee;
    patch.total = Number(current.subtotal) + fee;
  }
  if (!Object.keys(patch).length) throw Object.assign(new Error('Tidak ada perubahan pesanan.'), { statusCode: 400 });

  return supabaseRequest(`/rest/v1/store_orders?id=eq.${orderId}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(patch)
  });
}

exports.handler = async event => {
  const origin = getOrigin(event);
  if (origin && !ALLOWED_ORIGINS.has(origin) && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return response(403, { error: 'Origin tidak diizinkan.' }, '');
  }
  if (event.httpMethod === 'OPTIONS') return response(204, {}, origin);
  if (!['GET', 'POST'].includes(event.httpMethod)) return response(405, { error: 'Metode tidak diizinkan.' }, origin);

  try {
    requireBackend();
    const body = event.httpMethod === 'POST' ? readBody(event) : {};
    const action = event.queryStringParameters?.action || body.action;
    if (event.httpMethod === 'GET' && action === 'catalog') {
      const [catalog, settingsRows, materials] = await Promise.all([
        supabaseRequest('/rest/v1/rpc/get_public_store_catalog', { method: 'POST', body: '{}' }),
        fetchRows('settings', 'select=data&id=eq.1'),
        fetchRows('bahan', 'select=nama,harga_jual')
      ]);
      if (!settingsRows.length) throw new Error('Pengaturan toko belum tersedia di Supabase.');
      const rawSettings = settingsRows[0].data || {};
      const settings = {
        ...DEFAULT_SETTINGS,
        ...rawSettings,
        ref: { ...DEFAULT_SETTINGS.ref, ...(rawSettings.ref || {}) }
      };
      const materialPrice = name => Number(materials.find(row => row.nama === name)?.harga_jual || 0);
      return response(200, {
        ...catalog,
        pricing: {
          bibitPerMl: Number(settings.hargaBibit) || 0,
          bibitPrices: settings.hargaBibitAroma || {},
          alcoholPerMl: materialPrice(settings.ref.alk),
          fixativePerMl: materialPrice(settings.ref.fix),
          fixRate: Number.isFinite(Number(settings.pFix)) ? Number(settings.pFix) : 0.02
        }
      }, origin);
    }
    if (event.httpMethod === 'GET' && action === 'push-config') {
      return response(200, {
        publicKey: VAPID_PUBLIC_KEY || null,
        configured: validateVapidConfiguration()
      }, origin);
    }
    if (event.httpMethod === 'POST' && action === 'create-order') {
      const result = await createOrder(body, event);
      return response(201, result, origin);
    }
    if (event.httpMethod === 'POST' && action === 'track-order') {
      return response(200, await trackOrder(body.token), origin);
    }
    if (event.httpMethod === 'POST' && action === 'update-order') {
      return response(200, await updateOrder(event, body), origin);
    }
    return response(404, { error: 'Aksi tidak ditemukan.' }, origin);
  } catch (error) {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500) console.error('Store API error:', error.message);
    return response(statusCode, { error: error.message || 'Permintaan toko gagal.' }, origin);
  }
};
