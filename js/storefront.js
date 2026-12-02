(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const rupiah = value => `Rp ${Math.round(Number(value) || 0).toLocaleString('id-ID')}`;
  const safeImageUrl = value => {
    try {
      if (!String(value || '').trim()) return '';
      const url = new URL(value, location.origin);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  };
  const route = () => {
    const value = location.hash.slice(1).split(/[?&]/)[0];
    return value || 'toko';
  };
  const publicRoutes = new Set(['toko', 'produk', 'keranjang', 'checkout', 'lacak']);
  const sellerRoutes = new Set(['dashboardonline', 'katalogonline', 'pesananonline']);
  const routeIsPublic = hash => publicRoutes.has(String(hash || '').replace(/^#/, '').split(/[?&]/)[0] || 'toko');
  const routeIsSeller = value => sellerRoutes.has(value);
  const apiUrl = action => `/.netlify/functions/store-api?action=${encodeURIComponent(action)}`;
  const cartKey = 'js-parfume-store-cart';
  const whatsappAdmin = '6285894122396';
  let catalog = { products: [], bottles: [], bottleIncluded: false, pricing: {} };
  let catalogLoaded = false;
  let loading = false;
  let errorMessage = '';
  let sellerData = null;
  let sellerLoading = false;
  let sellerError = '';
  let sellerNotice = '';

  function readCart() {
    try {
      const value = JSON.parse(localStorage.getItem(cartKey) || '[]');
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
    }
  }

  function writeCart(items) {
    localStorage.setItem(cartKey, JSON.stringify(items));
  }

  function cartCount() {
    return readCart().reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  }

  function apiError(message) {
    return `<div class="store-alert" role="alert">${escapeHtml(message)}</div>`;
  }

  async function request(url, options = {}) {
    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
      });
    } catch {
      throw new Error('Layanan katalog tidak dapat dihubungi. Periksa internet; jika tetap gagal, fungsi Netlify toko belum aktif atau konfigurasinya belum lengkap.');
    }
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      throw new Error('Fungsi API toko belum aktif di Netlify. Deploy fungsi toko dan pastikan konfigurasi backend sudah lengkap.');
    }
    const payload = await response.json().catch(() => null);
    if (!payload || typeof payload !== 'object') {
      throw new Error('Jawaban dari layanan toko tidak valid. Periksa deployment fungsi Netlify.');
    }
    if (!response.ok) {
      if (response.status === 404 && url.includes('/.netlify/functions/store-api')) {
        throw new Error('Fungsi API toko belum ter-deploy di Netlify. Admin perlu deploy fungsi toko dan menyiapkan migrasi Supabase.');
      }
      throw new Error(payload.error || `Permintaan gagal (HTTP ${response.status}).`);
    }
    return payload;
  }

  function shell(content, seller = false) {
    document.body.classList.remove('login-app-mode');
    document.body.classList.add('store-app-mode');
    const bar = $('#bar');
    const view = $('#view');
    const skeleton = $('#skeleton');
    if (skeleton) skeleton.remove();
    if (bar) bar.innerHTML = '';
    if (!view) return;
    view.innerHTML = `
      <div class="store-shell ${seller ? 'store-seller-shell' : ''}">
        <header class="store-header">
          <a class="store-brand" href="#toko" aria-label="JS Parfume, beranda toko">
            <img src="/icons/logo-192.png" alt="">
            <span><strong>JS PARFUME</strong><small>Jivana Scent Atelier</small></span>
          </a>
          <nav class="store-nav" aria-label="Navigasi toko">
            ${seller ? '<a href="#dashboardonline">Ringkasan</a><a href="#katalogonline">Katalog</a><a href="#pesananonline">Pesanan</a>' : '<a href="#toko">Beranda</a><a href="#keranjang">Keranjang <b data-cart-count>' + cartCount() + '</b></a>'}
            <a class="store-nav-staff" href="${seller ? '#ringkasan' : '#katalogonline'}">${seller ? 'POS' : 'Penjual'}</a>
          </nav>
        </header>
        ${content}
        <footer class="store-footer">
          <span>JS Parfume · Jivana Scent Atelier</span>
          <span>Diracik dengan perhatian, dipilih untuk menemani harimu.</span>
        </footer>
      </div>
    `;
  }

  function productCard(product) {
    const variants = (product.variants || []).filter(variant => variant.is_active !== false);
    if (!variants.length) return '';
    const imageUrl = safeImageUrl(product.imageUrl);
    const lowestPrice = Math.min(...variants.map(variant => Number(variant.price) || 0));
    return `
      <a class="store-product" href="#produk?id=${encodeURIComponent(product.id)}">
        ${imageUrl ? `<img class="store-product-image" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(product.name)}" loading="lazy">` : '<div class="store-product-image store-product-placeholder"><span>JS</span></div>'}
        <div class="store-product-body">
          <p class="store-eyebrow">JIVANA SCENT ATELIER</p>
          <h3>${escapeHtml(product.name)}</h3>
          <p class="store-product-description">${escapeHtml(product.description || 'Temukan aroma yang cocok dengan karaktermu.')}</p>
          <strong class="store-product-price">Mulai ${rupiah(lowestPrice)}</strong>
          <span class="store-button store-button-outline store-product-link">Lihat detail produk <span aria-hidden="true">→</span></span>
        </div>
      </a>
    `;
  }

  function productFromHash() {
    const productId = new URLSearchParams(location.hash.split('?')[1] || '').get('id');
    return catalog.products.find(product => String(product.id) === String(productId));
  }

  function variantOptions(product, selectedId) {
    return (product?.variants || [])
      .filter(variant => variant.is_active !== false)
      .map(variant => `<option value="${escapeHtml(variant.id)}" data-ml="${escapeHtml(variant.sizeMl)}" data-price="${escapeHtml(variant.price)}" ${String(variant.id) === String(selectedId) ? 'selected' : ''}>${escapeHtml(variant.sizeMl)} ml · ${rupiah(variant.price)}</option>`)
      .join('');
  }

  function bottleOptions(minimumMl = 0, allowEmpty = false, selectedId = '') {
    const options = catalog.bottles
      .filter(bottle => !minimumMl || Number(bottle.sizeMl) >= minimumMl)
      .map(bottle => `<option value="${escapeHtml(bottle.id)}" ${String(bottle.id) === String(selectedId) ? 'selected' : ''}>${escapeHtml(bottle.name)} · ${escapeHtml(bottle.sizeMl)} ml${Number(bottle.price) ? ` · ${rupiah(bottle.price)}` : ''}</option>`)
      .join('');
    return `${allowEmpty ? '<option value="">Tanpa botol</option>' : ''}${options}`;
  }

  function requestAromaRow(productId, amountMl = 2) {
    const products = catalog.products.filter(product => product.variants?.some(variant => variant.is_active !== false));
    return `
      <div class="store-request-row">
        <label>Aroma
          <select class="store-select" name="requestProduct" required>
            ${products.map(product => `<option value="${escapeHtml(product.id)}" ${String(product.id) === String(productId) ? 'selected' : ''}>${escapeHtml(product.name)}</option>`).join('')}
          </select>
        </label>
        <label>Jumlah aroma (ml)
          <input class="store-select" name="requestMl" type="number" min="0.1" max="100" step="0.1" value="${escapeHtml(amountMl)}" required>
        </label>
        <button type="button" class="store-link-danger" data-action="remove-aroma-row" aria-label="Hapus pilihan aroma">Hapus</button>
      </div>
    `;
  }

  function renderProductDetail() {
    const product = productFromHash();
    if (!product) {
      shell(`${errorMessage ? apiError(errorMessage) : ''}<section class="store-page-heading"><p class="store-eyebrow">PRODUK TIDAK DITEMUKAN</p><h1>Produk tidak tersedia</h1><p>Produk mungkin sudah tidak ditampilkan di katalog.</p></section><a class="store-button store-button-dark" href="#toko">Kembali ke katalog</a>`);
      return;
    }
    const variants = (product.variants || []).filter(variant => variant.is_active !== false);
    const firstVariant = variants[0];
    const bottles = catalog.bottles.filter(bottle => Number(bottle.sizeMl) >= Number(firstVariant?.sizeMl || 0));
    const imageUrl = safeImageUrl(product.imageUrl);
    const mixableProducts = catalog.products.filter(item => item.variants?.some(variant => variant.is_active !== false));
    const secondProduct = mixableProducts.find(item => String(item.id) !== String(product.id));
    const content = `
      <nav class="store-breadcrumb" aria-label="Breadcrumb"><a href="#toko">Katalog</a><span aria-hidden="true">/</span><span>${escapeHtml(product.name)}</span></nav>
      <section class="store-product-detail">
        <div class="store-detail-image-wrap">${imageUrl ? `<img class="store-detail-image" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(product.name)}">` : '<div class="store-detail-image store-product-placeholder"><span>JS</span></div>'}</div>
        <div class="store-detail-copy">
          <p class="store-eyebrow">JIVANA SCENT ATELIER</p>
          <h1>${escapeHtml(product.name)}</h1>
          <p class="store-detail-description">${escapeHtml(product.description || 'Temukan aroma yang cocok dengan karaktermu. Setiap pesanan diracik dengan perhatian.')}</p>
          <div class="store-detail-meta"><span>${variants.length} pilihan ukuran</span><span>4 jenis pesanan</span><span>Konfirmasi lewat WhatsApp admin</span></div>
          <form id="product-config-form" data-product="${escapeHtml(product.id)}">
            <label class="store-config-label">Jenis pesanan
              <select class="store-select" name="orderType" data-order-type>
                <option value="Paket">Paket parfum</option>
                <option value="Request" ${mixableProducts.length < 2 ? 'disabled' : ''}>Request racikan</option>
                <option value="Bibit Saja">Bibit saja</option>
                <option value="Botol Saja">Botol saja</option>
              </select>
            </label>
            <section class="store-product-mode" data-product-mode="Paket">
              <div class="store-form-two">
                <label>Ukuran parfum
                  <select class="store-select" name="packageVariant" required>${variantOptions(product, firstVariant?.id)}</select>
                </label>
                <label>Pilihan botol
                  <select class="store-select" name="packageBottle" required>${bottleOptions(Number(firstVariant?.sizeMl || 0), false, bottles[0]?.id || '')}</select>
                </label>
              </div>
              <label>Jumlah<input class="store-select" name="packageQuantity" type="number" min="1" max="10" value="1" required></label>
              <p class="store-fine-print">${catalog.bottleIncluded ? 'Botol sudah termasuk dalam harga paket.' : 'Harga botol dapat berbeda sesuai pilihan ukuran.'}</p>
            </section>
            <section class="store-product-mode" data-product-mode="Request" hidden>
              <p class="store-fine-print">${mixableProducts.length < 2 ? 'Request tersedia setelah minimal dua aroma dipublikasikan di katalog.' : 'Pilih 2–5 aroma dan takaran masing-masing. Ukuran botol akan disesuaikan dengan racikan.'}</p>
              <div data-request-aromas>${requestAromaRow(product.id)}${requestAromaRow(secondProduct?.id || product.id)}</div>
              <button type="button" class="store-button store-button-outline store-add-aroma" data-action="add-aroma-row">Tambah aroma</button>
              <label>Botol racikan
                <select class="store-select" name="requestBottle" required>${bottleOptions(0, false)}</select>
              </label>
              <p class="store-fine-print">Takaran aroma dihitung per botol; sisa volume diisi base parfum sesuai ukuran botol.</p>
            </section>
            <section class="store-product-mode" data-product-mode="Bibit Saja" hidden>
              <label>Aroma bibit
                <select class="store-select" name="seedProduct" required>${catalog.products.map(item => `<option value="${escapeHtml(item.id)}" ${String(item.id) === String(product.id) ? 'selected' : ''}>${escapeHtml(item.name)}</option>`).join('')}</select>
              </label>
              <label>Jumlah bibit (ml)<input class="store-select" name="seedMl" type="number" min="1" max="500" step="1" value="${escapeHtml(firstVariant?.sizeMl || 10)}" required></label>
              <label>Botol (opsional)
                <select class="store-select" name="seedBottle">${bottleOptions(Number(firstVariant?.sizeMl || 0), true)}</select>
              </label>
              <p class="store-fine-print">Harga bibit dihitung per ml. Botol, bila dipilih, dihitung terpisah.</p>
            </section>
            <section class="store-product-mode" data-product-mode="Botol Saja" hidden>
              <label>Pilihan botol
                <select class="store-select" name="bottleOnlyBottle" required>${bottleOptions(0, false)}</select>
              </label>
              <label>Jumlah<input class="store-select" name="bottleOnlyQuantity" type="number" min="1" max="10" value="1" required></label>
            </section>
            <p class="store-config-error" data-product-error role="alert"></p>
            <div class="store-config-actions">
              <button type="button" class="store-button store-button-outline" data-action="add-configured-cart">Tambah ke keranjang</button>
              <button type="button" class="store-button store-button-dark" data-action="buy-now">Beli sekarang <span data-product-price></span></button>
            </div>
          </form>
        </div>
      </section>
    `;
    shell(content);
    updateProductMode($('#product-config-form'));
    refreshProductBottleChoices($('#product-config-form'));
    updateProductPrice($('#product-config-form'));
  }

  function updateProductMode(form) {
    if (!form) return;
    const type = $('[name="orderType"]', form)?.value || 'Paket';
    form.querySelectorAll('[data-product-mode]').forEach(section => {
      const active = section.dataset.productMode === type;
      section.hidden = !active;
      section.querySelectorAll('input, select, textarea').forEach(control => { control.disabled = !active; });
    });
  }

  function getProductBottleMinimum(form, type) {
    if (type === 'Paket') {
      const option = $('[name="packageVariant"] option:checked', form);
      return Number(option?.dataset.ml || 0);
    }
    if (type === 'Bibit Saja') return Number($('[name="seedMl"]', form)?.value || 0);
    if (type === 'Request') {
      const aromaTotal = [...form.querySelectorAll('[name="requestMl"]')]
        .reduce((sum, input) => sum + (Number(input.value) || 0), 0);
      const fixRate = Number.isFinite(Number(catalog.pricing.fixRate)) ? Number(catalog.pricing.fixRate) : 0.02;
      return aromaTotal * (1 + fixRate);
    }
    return 0;
  }

  function refreshProductBottleChoices(form) {
    if (!form) return;
    const type = $('[name="orderType"]', form)?.value;
    const name = type === 'Paket' ? 'packageBottle' : type === 'Request' ? 'requestBottle' : type === 'Bibit Saja' ? 'seedBottle' : '';
    if (!name) return;
    const select = form.elements.namedItem(name);
    const oldValue = select.value;
    const minimum = getProductBottleMinimum(form, type);
    select.innerHTML = bottleOptions(minimum, type === 'Bibit Saja', oldValue);
    if (!select.value && type !== 'Bibit Saja') select.selectedIndex = 0;
  }

  function quoteRequest(customAromas, bottle) {
    const pricing = catalog.pricing || {};
    const bibitPrices = pricing.bibitPrices || {};
    const aromaMl = customAromas.reduce((sum, item) => sum + Number(item.amountMl), 0);
    const fixRate = Number.isFinite(Number(pricing.fixRate)) ? Number(pricing.fixRate) : 0.02;
    const alcoholMl = Number(bottle.sizeMl) / (1 + fixRate) - aromaMl;
    if (alcoholMl < -0.001) throw new Error('Takaran aroma melebihi ukuran botol yang dipilih.');
    const fixMl = (aromaMl + Math.max(0, alcoholMl)) * fixRate;
    const aromaPrice = customAromas.reduce((sum, item) =>
      sum + Number(item.amountMl) * Number(bibitPrices[item.aromaName] ?? pricing.bibitPerMl ?? 0), 0);
    const price = Math.round(aromaPrice +
      Math.max(0, alcoholMl) * Number(pricing.alcoholPerMl || 0) +
      fixMl * Number(pricing.fixativePerMl || 0));
    return { price, alcoholMl: Math.max(0, alcoholMl), fixMl };
  }

  function quoteConfiguredProduct(form) {
    const type = $('[name="orderType"]', form).value;
    if (type === 'Paket') {
      const product = catalog.products.find(item => String(item.id) === form.dataset.product);
      const variant = product?.variants.find(item => String(item.id) === form.elements.namedItem('packageVariant').value && item.is_active !== false);
      const bottle = catalog.bottles.find(item => String(item.id) === form.elements.namedItem('packageBottle').value);
      const quantity = Number(form.elements.namedItem('packageQuantity').value);
      if (!product || !variant || !bottle || Number(bottle.sizeMl) < Number(variant.sizeMl) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new Error('Pilih ukuran, botol yang sesuai, dan jumlah antara 1–10.');
      }
      const bottlePrice = catalog.bottleIncluded ? 0 : Number(bottle.price) || 0;
      return {
        orderType: type, productId: product.id, variantId: variant.id, bottleId: bottle.id,
        name: product.name, sizeMl: Number(variant.sizeMl), bottleName: bottle.name,
        price: Number(variant.price), bottlePrice, quantity
      };
    }
    if (type === 'Request') {
      const rows = [...form.querySelectorAll('[data-request-aromas] .store-request-row')];
      if (rows.length < 2 || rows.length > 5) throw new Error('Request harus terdiri dari 2–5 pilihan aroma.');
      const customAromas = rows.map(row => {
        const aromaProduct = catalog.products.find(item => String(item.id) === row.querySelector('[name="requestProduct"]').value);
        const amountMl = Number(row.querySelector('[name="requestMl"]').value);
        if (!aromaProduct || !Number.isFinite(amountMl) || amountMl <= 0 || amountMl > 100) throw new Error('Periksa pilihan aroma dan jumlah ml request.');
        return { productId: aromaProduct.id, aromaName: aromaProduct.name, amountMl };
      });
      if (new Set(customAromas.map(item => String(item.productId))).size !== customAromas.length) {
        throw new Error('Setiap pilihan request harus menggunakan aroma yang berbeda.');
      }
      const bottle = catalog.bottles.find(item => String(item.id) === form.elements.namedItem('requestBottle').value);
      const fixRate = Number.isFinite(Number(catalog.pricing.fixRate)) ? Number(catalog.pricing.fixRate) : 0.02;
      const minimum = customAromas.reduce((sum, item) => sum + item.amountMl, 0) * (1 + fixRate);
      if (!bottle || Number(bottle.sizeMl) < minimum) throw new Error('Pilih botol yang cukup untuk seluruh takaran aroma.');
      const { price } = quoteRequest(customAromas, bottle);
      const bottlePrice = Number(bottle.price) || 0;
      return {
        orderType: type, productId: customAromas[0].productId, variantId: '',
        bottleId: bottle.id, name: `Request · ${customAromas.map(item => item.aromaName).join(' + ')}`,
        sizeMl: Number(bottle.sizeMl), bottleName: bottle.name, price,
        bottlePrice, quantity: 1, customAromas
      };
    }
    if (type === 'Bibit Saja') {
      const product = catalog.products.find(item => String(item.id) === form.elements.namedItem('seedProduct').value);
      const amountMl = Number(form.elements.namedItem('seedMl').value);
      const quantity = 1;
      const bottle = catalog.bottles.find(item => String(item.id) === form.elements.namedItem('seedBottle').value);
      if (!product || !Number.isFinite(amountMl) || amountMl < 1 || amountMl > 500) throw new Error('Masukkan jumlah bibit antara 1–500 ml.');
      if (bottle && Number(bottle.sizeMl) < amountMl) throw new Error('Ukuran botol harus cukup untuk jumlah bibit.');
      const pricing = catalog.pricing || {};
      const price = Math.round(amountMl * Number((pricing.bibitPrices || {})[product.name] ?? pricing.bibitPerMl ?? 0));
      return {
        orderType: type, productId: product.id, variantId: '', bottleId: bottle?.id || '',
        name: `Bibit ${product.name}`, sizeMl: amountMl, bottleName: bottle?.name || 'Tanpa botol',
        price, bottlePrice: Number(bottle?.price) || 0, quantity
      };
    }
    const bottle = catalog.bottles.find(item => String(item.id) === form.elements.namedItem('bottleOnlyBottle').value);
    const quantity = Number(form.elements.namedItem('bottleOnlyQuantity').value);
    if (!bottle || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) throw new Error('Pilih botol dan jumlah antara 1–10.');
    return {
      orderType: 'Botol Saja', productId: '', variantId: '', bottleId: bottle.id,
      name: bottle.name, sizeMl: Number(bottle.sizeMl), bottleName: bottle.name,
      price: 0, bottlePrice: Number(bottle.price) || 0, quantity
    };
  }

  function updateProductPrice(form) {
    if (!form) return;
    try {
      const item = quoteConfiguredProduct(form);
      $('[data-product-price]', form).textContent = `· ${rupiah((item.price + item.bottlePrice) * item.quantity)}`;
      $('[data-product-error]', form).textContent = '';
    } catch (error) {
      $('[data-product-price]', form).textContent = '';
      $('[data-product-error]', form).textContent = error.message;
    }
  }

  function renderStorefront() {
    document.body.classList.add('store-app-mode');
    const content = loading
      ? '<section class="store-loading"><span></span><p>Menyiapkan pilihan aroma...</p></section>'
      : `
        <section class="store-hero">
          <div class="store-hero-copy">
            <p class="store-eyebrow">JIVANA SCENT ATELIER · BEKASI</p>
            <h1>Aroma yang terasa <em>seperti dirimu.</em></h1>
            <p>Buka detail produk untuk memilih paket, request racikan, bibit, atau botol. Pesanan disiapkan dengan teliti.</p>
            <button type="button" class="store-button store-button-light" data-action="scroll-collection">Jelajahi koleksi <span aria-hidden="true">↓</span></button>
          </div>
          <div class="store-hero-mark" aria-hidden="true"><div class="store-hero-ring"></div><span>JS</span><small>SCENT ATELIER</small></div>
        </section>
        <section id="koleksi" class="store-collection">
          <div class="store-section-heading">
            <div><p class="store-eyebrow">DIBUAT UNTUKMU</p><h2>Koleksi aroma</h2></div>
            <p>Pilih produk untuk melihat detail aroma dan pilihan pembelian.</p>
          </div>
          ${errorMessage ? apiError(errorMessage) : ''}
          ${catalog.products.length
            ? `<div class="store-product-grid">${catalog.products.map(productCard).join('')}</div>`
            : '<div class="store-empty"><h3>Koleksi sedang disiapkan</h3><p>Silakan kembali lagi nanti atau hubungi kami untuk rekomendasi aroma.</p></div>'}
        </section>
        <section class="store-promise">
          <div><span>01</span><h3>Diracik saat dipesan</h3><p>Setiap pesanan disiapkan dengan perhatian.</p></div>
          <div><span>02</span><h3>Pilih botolmu</h3><p>Tentukan botol sesuai ukuran parfum pilihanmu.</p></div>
          <div><span>03</span><h3>Pesan tanpa akun</h3><p>Checkout sederhana menggunakan nama dan WhatsApp.</p></div>
        </section>
      `;
    shell(content);
    updateCartBadges();
  }

  function updateCartBadges() {
    document.querySelectorAll('[data-cart-count]').forEach(node => { node.textContent = cartCount(); });
  }

  function syncCartPrices() {
    const items = readCart().map(item => {
      const bottle = catalog.bottles.find(row => String(row.id) === String(item.bottleId));
      const type = item.orderType || 'Paket';
      const quantity = Number(item.quantity) || 1;
      if (type === 'Paket') {
        const product = catalog.products.find(row => String(row.id) === String(item.productId));
        const variant = product?.variants.find(row => String(row.id) === String(item.variantId) && row.is_active !== false);
        if (!product || !variant || !bottle || Number(bottle.sizeMl) < Number(variant.sizeMl)) return { ...item, unavailable: true };
        return {
          ...item, name: product.name, sizeMl: Number(variant.sizeMl), price: Number(variant.price),
          bottleName: bottle.name, bottlePrice: catalog.bottleIncluded ? 0 : Number(bottle.price || 0), quantity, unavailable: false
        };
      }
      if (type === 'Request') {
        const customAromas = (item.customAromas || []).map(selected => {
          const product = catalog.products.find(row => String(row.id) === String(selected.productId));
          return product ? { productId: product.id, aromaName: product.name, amountMl: Number(selected.amountMl) } : null;
        });
        if (!bottle || customAromas.length < 2 || customAromas.some(row => !row || !Number.isFinite(row.amountMl) || row.amountMl <= 0)) {
          return { ...item, unavailable: true };
        }
        const fixRate = Number.isFinite(Number(catalog.pricing.fixRate)) ? Number(catalog.pricing.fixRate) : 0.02;
        const minimum = customAromas.reduce((sum, row) => sum + row.amountMl, 0) * (1 + fixRate);
        if (Number(bottle.sizeMl) < minimum) return { ...item, unavailable: true };
        let price;
        try {
          price = quoteRequest(customAromas, bottle).price;
        } catch {
          return { ...item, unavailable: true };
        }
        return {
          ...item, name: `Request · ${customAromas.map(row => row.aromaName).join(' + ')}`,
          customAromas, sizeMl: Number(bottle.sizeMl), price, bottleName: bottle.name,
          bottlePrice: Number(bottle.price) || 0, quantity: 1, unavailable: false
        };
      }
      if (type === 'Bibit Saja') {
        const product = catalog.products.find(row => String(row.id) === String(item.productId));
        const amountMl = Number(item.sizeMl);
        if (!product || !Number.isFinite(amountMl) || amountMl < 1 || (item.bottleId && (!bottle || Number(bottle.sizeMl) < amountMl))) {
          return { ...item, unavailable: true };
        }
        const price = Math.round(amountMl * Number((catalog.pricing.bibitPrices || {})[product.name] ?? catalog.pricing.bibitPerMl ?? 0));
        return {
          ...item, name: `Bibit ${product.name}`, sizeMl: amountMl, price,
          bottleName: bottle?.name || 'Tanpa botol', bottlePrice: Number(bottle?.price) || 0, quantity: 1, unavailable: false
        };
      }
      if (type === 'Botol Saja' && bottle) {
        return {
          ...item, name: bottle.name, sizeMl: Number(bottle.sizeMl), price: 0,
          bottleName: bottle.name, bottlePrice: Number(bottle.price) || 0, unavailable: false
        };
      }
      return { ...item, unavailable: true };
    });
    writeCart(items);
    return items;
  }

  function cartLine(item, index) {
    const lineTotal = (Number(item.price) + Number(item.bottlePrice || 0)) * Number(item.quantity);
    const typeLabel = item.orderType || 'Paket';
    const detail = cartDetails(item);
    return `
      <article class="store-cart-line">
        <div><p class="store-cart-type">${escapeHtml(typeLabel)}</p><h3>${escapeHtml(item.name)}</h3><p>${detail}</p>${item.unavailable ? '<p class="store-unavailable">Produk, ukuran, atau botol sudah tidak tersedia. Hapus item ini untuk melanjutkan.</p>' : ''}<strong>${rupiah(lineTotal)}</strong></div>
        <div class="store-cart-controls">
          <label class="sr-only" for="cart-qty-${index}">Jumlah ${escapeHtml(item.name)}</label>
          ${['Paket', 'Botol Saja'].includes(typeLabel) ? `<input id="cart-qty-${index}" class="store-quantity" type="number" min="1" max="10" value="${escapeHtml(item.quantity)}" data-action="cart-quantity" data-index="${index}">` : ''}
          <button class="store-link-danger" data-action="remove-cart" data-index="${index}">Hapus</button>
        </div>
      </article>
    `;
  }

  function cartDetails(item) {
    if (item.orderType === 'Request') {
      return (item.customAromas || []).map(row => `${escapeHtml(row.aromaName)} ${escapeHtml(row.amountMl)} ml`).join(' · ');
    }
    return `${escapeHtml(item.sizeMl)} ml · ${escapeHtml(item.bottleName || 'Tanpa botol')}`;
  }

  function renderCart() {
    const cart = syncCartPrices();
    const subtotal = cart.reduce((sum, item) => sum + (Number(item.price) + Number(item.bottlePrice || 0)) * Number(item.quantity), 0);
    const unavailable = cart.some(item => item.unavailable);
    const content = `
      <section class="store-page-heading"><p class="store-eyebrow">PESANANMU</p><h1>Keranjang</h1><p>Periksa aroma, ukuran, dan botol pilihan sebelum checkout.</p></section>
      ${errorMessage ? apiError(errorMessage) : ''}
      ${cart.length ? `
        <div class="store-cart-layout">
          <div class="store-cart-lines">${cart.map(cartLine).join('')}</div>
          <aside class="store-summary">
            <h2>Ringkasan</h2><div class="store-summary-row"><span>Subtotal produk</span><strong>${rupiah(subtotal)}</strong></div>
            <p class="store-fine-print">Biaya pengiriman akan dikonfirmasi penjual sebelum pesanan diproses.</p>
            ${unavailable ? '<button class="store-button store-button-dark store-full-button" disabled>Hapus item yang tidak tersedia</button>' : '<a class="store-button store-button-dark store-full-button" href="#checkout">Lanjutkan checkout</a>'}
            <a class="store-quiet-link" href="#toko">Lanjut belanja</a>
          </aside>
        </div>` : `<div class="store-empty"><h2>Keranjangmu masih kosong</h2><p>Pilih aroma dari koleksi untuk mulai memesan.</p><a class="store-button store-button-dark" href="#toko">Lihat koleksi</a></div>`}
    `;
    shell(content);
  }

  function renderCheckout() {
    const cart = syncCartPrices();
    const subtotal = cart.reduce((sum, item) => sum + (Number(item.price) + Number(item.bottlePrice || 0)) * Number(item.quantity), 0);
    const unavailable = cart.some(item => item.unavailable);
    const content = `
      <section class="store-page-heading"><p class="store-eyebrow">HAMPIR SELESAI</p><h1>Detail pemesanan</h1><p>Pesan tanpa membuat akun. Pastikan nomor WhatsApp aktif.</p></section>
      ${errorMessage ? apiError(errorMessage) : ''}
      ${cart.length && !unavailable ? `
        <div class="store-checkout-layout">
          <form id="store-checkout-form" class="store-form">
            <h2>Informasi pembeli</h2>
            <label>Nama lengkap<input name="name" autocomplete="name" maxlength="80" required></label>
            <label>Nomor WhatsApp<input name="phone" type="tel" autocomplete="tel" placeholder="08xxxxxxxxxx" maxlength="32" required></label>
            <div class="store-form-two">
              <label>Pengiriman<select name="shippingMethod" class="store-select"><option value="pickup">Ambil di toko</option><option value="local">Kurir lokal</option><option value="expedition">Ekspedisi</option></select></label>
              <label>Pembayaran<select name="paymentMethod" class="store-select"><option value="transfer">Transfer bank</option><option value="cod">Bayar saat pesanan diterima (COD)</option><option value="pickup">Bayar saat ambil</option></select></label>
            </div>
            <label data-address-label hidden>Alamat pengiriman<textarea name="address" rows="3" maxlength="500" placeholder="Nama jalan, kecamatan, kota, dan patokan"></textarea></label>
            <label>Catatan pengiriman (opsional)<input name="shippingNote" maxlength="300"></label>
            <label>Catatan untuk penjual (opsional)<textarea name="note" rows="3" maxlength="1000"></textarea></label>
            <button type="submit" class="store-button store-button-dark store-full-button">Kirim pesanan · ${rupiah(subtotal)}</button>
          </form>
          <aside class="store-summary"><h2>Isi pesanan</h2>${cart.map(item => `<div class="store-summary-row store-summary-item"><span>${escapeHtml(item.quantity)} × ${escapeHtml(item.name)}<small>${escapeHtml(item.orderType || 'Paket')} · ${cartDetails(item)}</small></span><strong>${rupiah((Number(item.price) + Number(item.bottlePrice || 0)) * Number(item.quantity))}</strong></div>`).join('')}<div class="store-summary-row store-summary-total"><span>Total sementara</span><strong>${rupiah(subtotal)}</strong></div><p class="store-fine-print">Pengiriman belum termasuk. Penjual akan mengonfirmasi ongkir dan ketersediaan pesanan.</p></aside>
        </div>
      ` : `<div class="store-empty"><h2>${cart.length ? 'Periksa keranjangmu' : 'Belum ada barang untuk dipesan'}</h2><p>${cart.length ? 'Ada produk yang sudah tidak tersedia atau berubah. Perbarui pilihanmu sebelum checkout.' : ''}</p><a class="store-button store-button-dark" href="#keranjang">Kembali ke keranjang</a></div>`}
    `;
    shell(content);
    const form = $('#store-checkout-form');
    if (form) {
      const shipping = $('[name="shippingMethod"]', form);
      const payment = $('[name="paymentMethod"]', form);
      const addressLabel = $('[data-address-label]', form);
      const updateShippingFields = () => {
        const requiresAddress = shipping.value !== 'pickup';
        addressLabel.hidden = !requiresAddress;
        $('[name="address"]', form).required = requiresAddress;
        const pickup = shipping.value === 'pickup';
        const pickupPayment = [...payment.options].find(option => option.value === 'pickup');
        pickupPayment.disabled = !pickup;
        if (!pickup && payment.value === 'pickup') payment.value = 'transfer';
      };
      shipping.addEventListener('change', updateShippingFields);
      updateShippingFields();
    }
  }

  function trackingToken() {
    const match = location.hash.match(/[?&]token=([^&]+)/);
    return match ? decodeURIComponent(match[1]) : sessionStorage.getItem('js-store-tracking-token') || '';
  }

  async function renderTracking() {
    const token = trackingToken();
    let orderContent = '<p>Masukkan tautan pelacakan pesanan yang diberikan setelah checkout.</p>';
    if (token) {
      orderContent = '<div class="store-loading"><span></span><p>Memeriksa pesanan...</p></div>';
      shell(`<section class="store-page-heading"><p class="store-eyebrow">STATUS PESANAN</p><h1>Lacak pesanan</h1></section>${orderContent}`);
      try {
        const result = await request(apiUrl('track-order'), { method: 'POST', body: JSON.stringify({ token }) });
        const order = result.order;
        const labels = {
          pending_confirmation: 'Menunggu konfirmasi penjual', confirmed: 'Pesanan dikonfirmasi', processing: 'Sedang diracik',
          ready_for_pickup: 'Siap diambil', shipped: 'Dalam pengiriman', completed: 'Selesai', cancelled: 'Dibatalkan'
        };
        const payment = { unpaid: 'Belum dibayar', awaiting_verification: 'Menunggu verifikasi', paid: 'Sudah dibayar', refunded: 'Dikembalikan' };
        const rows = result.items.map(item => {
          const draft = item.transaction_draft || {};
          const composition = [1, 2, 3, 4, 5]
            .filter(index => draft[`a${index}`] && Number(draft[`m${index}`]) > 0)
            .map(index => `${escapeHtml(draft[`a${index}`])} ${escapeHtml(draft[`m${index}`])} ml`)
            .join(' · ');
          return `<div class="store-summary-row"><span>${escapeHtml(item.quantity)} × ${escapeHtml(item.aroma_name)} · ${escapeHtml(draft.jenis || 'Paket')} · ${escapeHtml(item.size_ml)} ml<small>${composition || escapeHtml(item.bottle_name)}${composition ? ` · ${escapeHtml(item.bottle_name)}` : ''}</small></span><strong>${rupiah(item.line_total)}</strong></div>`;
        }).join('');
        const whatsappUrl = sessionStorage.getItem('js-store-whatsapp-token') === token
          ? sessionStorage.getItem('js-store-whatsapp-url') || ''
          : '';
        shell(`
          <section class="store-page-heading"><p class="store-eyebrow">STATUS PESANAN</p><h1>Lacak pesanan</h1></section>
          <article class="store-tracking-card">
            <div class="store-tracking-top"><div><p class="store-eyebrow">NOMOR PESANAN</p><h2>${escapeHtml(order.order_code)}</h2></div><span class="store-status">${escapeHtml(labels[order.order_status] || order.order_status)}</span></div>
            <p>Pembayaran: <strong>${escapeHtml(payment[order.payment_status] || order.payment_status)}</strong></p>
            <div class="store-tracking-items">${rows}</div>
            <div class="store-summary-row store-summary-total"><span>Total saat ini</span><strong>${rupiah(order.total)}</strong></div>
            ${whatsappUrl ? `<a class="store-button store-button-dark" href="${escapeHtml(whatsappUrl)}" target="_blank" rel="noopener noreferrer">Lanjutkan konfirmasi di WhatsApp</a>` : ''}
          </article>`);
      } catch (error) {
        shell(`<section class="store-page-heading"><p class="store-eyebrow">STATUS PESANAN</p><h1>Lacak pesanan</h1></section>${apiError(error.message)}<a class="store-button store-button-dark" href="#toko">Kembali ke toko</a>`);
      }
      return;
    }
    shell(`
      <section class="store-page-heading"><p class="store-eyebrow">STATUS PESANAN</p><h1>Lacak pesanan</h1><p>Gunakan tautan pelacakan yang disimpan setelah checkout.</p></section>
      <div class="store-empty">${orderContent}<a class="store-button store-button-dark" href="#toko">Kembali ke toko</a></div>
    `);
  }

  async function loadCatalog() {
    loading = true;
    errorMessage = '';
    try {
      catalog = await request(apiUrl('catalog'));
    } catch (error) {
      errorMessage = error.message;
    } finally {
      loading = false;
      catalogLoaded = true;
      renderPublic();
    }
  }

  async function renderPublic() {
    document.body.classList.add('store-app-mode');
    if (route() === 'lacak') return renderTracking();
    if (!catalogLoaded) {
      if (loading) {
        shell('<section class="store-loading"><span></span><p>Menyiapkan pilihan aroma...</p></section>');
        return;
      }
      return loadCatalog();
    }
    if (route() === 'produk') return renderProductDetail();
    if (route() === 'keranjang') return renderCart();
    if (route() === 'checkout') return renderCheckout();
    renderStorefront();
  }

  function sellerNavPage(content) {
    const titles = {
      dashboardonline: 'Ringkasan toko',
      katalogonline: 'Kelola katalog',
      pesananonline: 'Pesanan online'
    };
    return `
      <section class="store-page-heading"><p class="store-eyebrow">RUANG PENJUAL</p><h1>${titles[route()] || 'Ruang penjual'}</h1><p>Kelola toko online JS Parfume dari satu tempat.</p></section>
      ${sellerError ? apiError(sellerError) : ''}
      ${sellerNotice ? `<div class="store-success" role="status">${escapeHtml(sellerNotice)}</div>` : ''}
      ${sellerLoading ? '<div class="store-loading"><span></span><p>Memuat data toko...</p></div>' : content}
    `;
  }

  function productEditor(product) {
    const variants = product.variants || [];
    const imageUrl = safeImageUrl(product.image_url);
    const prices = variants.map(variant => Number(variant.price)).filter(Number.isFinite);
    const priceSummary = prices.length ? `${rupiah(Math.min(...prices))}–${rupiah(Math.max(...prices))}` : 'Harga belum diatur';
    return `
      <details class="seller-product" data-seller-product="${escapeHtml(product.id)}" data-search="${escapeHtml(product.aroma.name.toLowerCase())}" data-published="${product.is_published ? 'published' : 'draft'}">
        <summary class="seller-product-summary">
          <span class="seller-product-name"><strong>${escapeHtml(product.aroma.name)}</strong><small>${variants.length} ukuran · ${escapeHtml(priceSummary)}</small></span>
          <span class="seller-product-summary-end"><span class="seller-publish-badge ${product.is_published ? 'is-published' : ''}">${product.is_published ? 'Tayang' : 'Draft'}</span><span class="seller-edit-label">Atur produk <span aria-hidden="true">⌄</span></span></span>
        </summary>
        <div class="seller-product-editor">
          <form class="seller-product-form" data-catalog-form="product" data-id="${escapeHtml(product.id)}">
            <label class="store-toggle seller-publish-toggle"><input name="is_published" type="checkbox" ${product.is_published ? 'checked' : ''}><span>Tampilkan produk di toko</span></label>
            <label>Deskripsi<textarea name="description" rows="2" maxlength="500">${escapeHtml(product.description)}</textarea></label>
            <label>Foto produk (JPG, PNG, WebP · maks. 5 MB)<input name="image_file" type="file" accept="image/jpeg,image/png,image/webp"><span class="seller-image-current">${imageUrl ? `Foto saat ini: <a href="${escapeHtml(imageUrl)}" target="_blank" rel="noopener noreferrer">lihat foto</a>` : 'Belum ada foto.'}</span></label>
            <input type="hidden" name="image_url" value="${escapeHtml(product.image_url || '')}">
          </form>
          <div class="seller-variants">
            <h3>Ukuran dan harga</h3>
            ${variants.map(variant => `
              <form class="seller-variant-row" data-catalog-form="variant" data-id="${escapeHtml(variant.id)}" data-product="${escapeHtml(product.id)}">
                <label>ml<input name="size_ml" type="number" min="1" step="1" value="${escapeHtml(variant.size_ml)}" required></label>
                <label>Harga jual<input name="price" type="number" min="0" step="500" value="${escapeHtml(variant.price)}" required></label>
                <label class="store-toggle"><input name="is_active" type="checkbox" ${variant.is_active ? 'checked' : ''}><span>Aktif</span></label>
                <label class="store-toggle"><input name="price_override" type="checkbox" ${variant.price_override ? 'checked' : ''}><span>Harga khusus</span></label>
              </form>
            `).join('')}
            <form class="seller-variant-row seller-new-variant" data-catalog-form="variant" data-product="${escapeHtml(product.id)}">
              <label>Ukuran baru (ml)<input name="size_ml" type="number" min="1" step="1" placeholder="20" required></label>
              <label>Harga jual<input name="price" type="number" min="0" step="500" placeholder="25000" required></label>
              <input name="is_active" type="hidden" value="on"><input name="price_override" type="hidden" value="on">
            </form>
            <button type="button" class="store-button store-button-outline seller-add-variant" data-action="add-variant-row" data-product="${escapeHtml(product.id)}">Tambah ukuran</button>
          </div>
        </div>
      </details>
    `;
  }

  function orderCard(order) {
    const statuses = [
      ['pending_confirmation', 'Menunggu konfirmasi'], ['confirmed', 'Dikonfirmasi'], ['processing', 'Diproses'],
      ['ready_for_pickup', 'Siap diambil'], ['shipped', 'Dikirim'], ['completed', 'Selesai'], ['cancelled', 'Dibatalkan']
    ];
    const payments = [['unpaid', 'Belum dibayar'], ['awaiting_verification', 'Menunggu verifikasi'], ['paid', 'Lunas'], ['refunded', 'Dikembalikan']];
    const fulfillment = [['not_started', 'Belum diproses'], ['ready_for_pickup', 'Siap diambil'], ['shipped', 'Dikirim'], ['delivered', 'Diterima']];
    return `
      <article class="seller-order">
        <div class="seller-order-head"><div><p class="store-eyebrow">${escapeHtml(new Date(order.created_at).toLocaleString('id-ID'))}</p><h2>${escapeHtml(order.order_code)} · ${escapeHtml(order.buyer_name)}</h2><p>${escapeHtml(order.buyer_phone)} · ${escapeHtml(order.shipping_method)}</p></div><strong>${rupiah(order.total)}</strong></div>
        <div class="seller-order-items">${order.items.map(item => {
          const draft = item.transaction_draft || {};
          const aromas = [1, 2, 3, 4, 5]
            .filter(index => draft[`a${index}`] && Number(draft[`m${index}`]) > 0)
            .map(index => `${escapeHtml(draft[`a${index}`])} ${escapeHtml(draft[`m${index}`])} ml`)
            .join(' + ');
          return `<div><strong>${escapeHtml(draft.jenis || 'Paket')}</strong> · ${escapeHtml(item.quantity)} × ${aromas || escapeHtml(item.aroma_name)} · ${escapeHtml(item.size_ml)} ml · ${escapeHtml(item.bottle_name)}</div>`;
        }).join('')}</div>
        <div class="seller-order-items"><strong>Alamat:</strong> ${escapeHtml(order.shipping_address || 'Ambil di toko')} ${order.shipping_note ? `· ${escapeHtml(order.shipping_note)}` : ''}</div>
        <form class="seller-order-form" data-action="save-order" data-id="${escapeHtml(order.id)}">
          <label>Status pesanan<select name="orderStatus" class="store-select">${statuses.map(([value, label]) => `<option value="${value}" ${order.order_status === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
          <label>Pembayaran<select name="paymentStatus" class="store-select">${payments.map(([value, label]) => `<option value="${value}" ${order.payment_status === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
          <label>Pengiriman<select name="fulfillmentStatus" class="store-select">${fulfillment.map(([value, label]) => `<option value="${value}" ${order.fulfillment_status === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
          <label>Ongkir (Rp)<input name="shippingFee" type="number" min="0" step="1000" value="${escapeHtml(order.shipping_fee)}"></label>
          <button class="store-button store-button-dark" type="submit">Simpan perubahan</button>
        </form>
      </article>
    `;
  }

  function notificationStatusLabel(status) {
    return ({
      sent: 'terkirim',
      partial: 'sebagian terkirim',
      failed: 'gagal',
      not_configured: 'kunci VAPID belum lengkap',
      no_subscriptions: 'belum ada perangkat aktif'
    })[status] || status;
  }

  async function renderSellerPage() {
    document.body.classList.add('store-app-mode');
    const currentRoute = route();
    if (!sellerData && !sellerLoading) await refreshSellerData();
    if (!sellerData) {
      shell(sellerNavPage(`<div class="store-empty"><h2>Data toko belum tersedia</h2><button class="store-button store-button-dark" data-action="retry-seller">Coba lagi</button></div>`), true);
      return;
    }
    let content = '';
    if (currentRoute === 'dashboardonline') {
      const activeProducts = sellerData.products.filter(product => product.is_published).length;
      const pendingOrders = sellerData.orders.filter(order => order.order_status === 'pending_confirmation').length;
      const inProgressOrders = sellerData.orders.filter(order => ['confirmed', 'processing', 'ready_for_pickup', 'shipped'].includes(order.order_status)).length;
      const potentialRevenue = sellerData.orders
        .filter(order => order.order_status !== 'cancelled')
        .reduce((sum, order) => sum + Number(order.total || 0), 0);
      content = `
        <div class="seller-toolbar"><button class="store-button store-button-outline" data-action="enable-push">Aktifkan notifikasi pesanan</button></div>
        <section class="seller-metrics" aria-label="Ringkasan toko">
          <article><span>Produk tayang</span><strong>${activeProducts}</strong><small>dari ${sellerData.products.length} produk katalog</small></article>
          <article><span>Perlu dikonfirmasi</span><strong>${pendingOrders}</strong><small>pesanan menunggu tindakan</small></article>
          <article><span>Sedang diproses</span><strong>${inProgressOrders}</strong><small>pesanan aktif</small></article>
          <article><span>Nilai pesanan</span><strong>${rupiah(potentialRevenue)}</strong><small>tidak termasuk pesanan batal</small></article>
        </section>
        <div class="seller-dashboard-grid">
          <section class="seller-dashboard-panel"><div class="seller-panel-heading"><h2>Pesanan terbaru</h2><a href="#pesananonline">Semua pesanan →</a></div>
            ${sellerData.orders.length ? `<div class="seller-orders">${sellerData.orders.slice(0, 3).map(orderCard).join('')}</div>` : '<div class="store-empty"><p>Pesanan baru akan muncul di sini.</p><a href="#toko">Lihat toko</a></div>'}
          </section>
          <aside class="seller-dashboard-panel seller-quick-links"><h2>Akses cepat</h2>
            <a href="#katalogonline"><span>Kelola produk</span><small>Foto, deskripsi, variasi, dan harga</small></a>
            <a href="#pesananonline"><span>Proses pesanan</span><small>Konfirmasi, pembayaran, dan pengiriman</small></a>
            <a href="#toko"><span>Lihat etalase</span><small>Tinjau pengalaman pembeli</small></a>
          </aside>
        </div>
        ${sellerData.notifications.length ? `<section class="seller-notification-log"><h2>Notifikasi terbaru</h2>${sellerData.notifications.slice(0, 4).map(event => `<p>${escapeHtml(new Date(event.created_at).toLocaleString('id-ID'))} · ${escapeHtml(notificationStatusLabel(event.status))} · terkirim ${escapeHtml(event.delivered_count)} / gagal ${escapeHtml(event.failure_count)}</p>`).join('')}</section>` : ''}
      `;
    } else if (currentRoute === 'katalogonline') {
      const existingAromas = new Set(sellerData.products.map(product => String(product.aroma_id)));
      const choices = sellerData.aromas.filter(aroma => !existingAromas.has(String(aroma.id)));
      content = `
        <div class="seller-toolbar">
          <button class="store-button store-button-outline" data-action="enable-push">Aktifkan notifikasi pesanan</button>
          <button class="store-button store-button-dark" data-action="save-all-catalog">Simpan semua perubahan</button>
        </div>
        <p class="seller-save-status" data-catalog-save-status role="status" aria-live="polite"></p>
        <form class="seller-add-product" data-action="create-product">
          <h2>Tambahkan aroma ke katalog</h2>
          <label>Aroma<select name="aroma_id" class="store-select" required><option value="">Pilih aroma</option>${choices.map(aroma => `<option value="${escapeHtml(aroma.id)}">${escapeHtml(aroma.name)}</option>`).join('')}</select></label>
          <button class="store-button store-button-dark" type="submit">Buat produk</button>
          ${!choices.length ? '<p class="store-fine-print">Semua aroma sudah memiliki produk katalog.</p>' : ''}
        </form>
        <div class="seller-catalog-controls">
          <label class="sr-only" for="seller-catalog-search">Cari produk katalog</label>
          <input id="seller-catalog-search" type="search" placeholder="Cari nama aroma..." data-catalog-search>
          <label class="sr-only" for="seller-catalog-status">Filter status produk</label>
          <select id="seller-catalog-status" class="store-select" data-catalog-status><option value="all">Semua status</option><option value="published">Tayang</option><option value="draft">Draft</option></select>
          <span>${sellerData.products.length} produk</span>
        </div>
        <div class="seller-products">${sellerData.products.map(productEditor).join('') || '<div class="store-empty">Belum ada aroma di inventori POS.</div>'}</div>
        <div class="seller-toolbar"><button class="store-button store-button-dark" data-action="save-all-catalog">Simpan semua perubahan</button></div>
        <section class="seller-bottles"><h2>Botol yang boleh dipilih pembeli</h2><p class="store-fine-print">Pilihan botol harus sesuai dengan ukuran parfum dan stok POS.</p>
          <div class="seller-bottle-list">${sellerData.bottles.filter(bottle => !/tester|bawa sendiri/i.test(bottle.name)).map(bottle => `<label class="store-toggle"><input type="checkbox" data-action="bottle-option" data-id="${escapeHtml(bottle.id)}" ${bottle.enabled ? 'checked' : ''}><span>${escapeHtml(bottle.name)} · ${escapeHtml(bottle.sizeMl)} ml · ${rupiah(bottle.price)}</span></label>`).join('')}</div>
        </section>
      `;
    } else if (currentRoute === 'pesananonline') {
      content = `
        <div class="seller-toolbar"><button class="store-button store-button-outline" data-action="enable-push">Aktifkan notifikasi pesanan</button></div>
        ${sellerData.notifications.length ? `<section class="seller-notification-log"><h2>Notifikasi terbaru</h2>${sellerData.notifications.slice(0, 5).map(event => `<p>${escapeHtml(new Date(event.created_at).toLocaleString('id-ID'))} · ${escapeHtml(notificationStatusLabel(event.status))} · terkirim ${escapeHtml(event.delivered_count)} / gagal ${escapeHtml(event.failure_count)}</p>`).join('')}</section>` : ''}
        <section class="seller-orders">${sellerData.orders.map(orderCard).join('') || '<div class="store-empty"><h2>Belum ada pesanan online</h2><p>Pesanan baru akan muncul di sini.</p></div>'}</section>
      `;
    }
    shell(sellerNavPage(content), true);
  }

  async function refreshSellerData() {
    sellerLoading = true;
    sellerError = '';
    try {
      sellerData = await window.storeBackend.sellerData();
    } catch (error) {
      sellerError = error.message;
    } finally {
      sellerLoading = false;
    }
  }

  function setCatalogSaveStatus(message, isError = false) {
    const status = $('[data-catalog-save-status]');
    if (!status) return;
    status.textContent = message;
    status.classList.toggle('is-error', isError);
  }

  async function saveAllCatalog() {
    const view = $('#view');
    const productForms = [...view.querySelectorAll('form[data-catalog-form="product"]')];
    const variantForms = [...view.querySelectorAll('form[data-catalog-form="variant"]')];
    const productsToSave = [];
    const variantsToSave = [];

    for (const form of productForms) {
      if (!form.checkValidity()) {
        form.closest('details')?.setAttribute('open', '');
        form.reportValidity();
        return;
      }
      const file = form.elements.namedItem('image_file').files[0];
      if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setCatalogSaveStatus('Foto harus berformat JPG, PNG, atau WebP.', true);
        return;
      }
      if (file && file.size > 5 * 1024 * 1024) {
        setCatalogSaveStatus('Ukuran setiap foto maksimal 5 MB.', true);
        return;
      }
      const data = Object.fromEntries(new FormData(form));
      const product = sellerData.products.find(item => String(item.id) === form.dataset.id);
      const isPublished = data.is_published === 'on';
      const imageUrl = data.image_url || '';
      if (file || !product ||
          String(product.description || '') !== String(data.description || '') ||
          String(product.image_url || '') !== imageUrl ||
          Boolean(product.is_published) !== isPublished) {
        productsToSave.push({ form, data, file, isPublished, imageUrl });
      }
    }

    for (const form of variantForms) {
      const isNew = form.classList.contains('seller-new-variant');
      const size = form.elements.namedItem('size_ml').value.trim();
      const price = form.elements.namedItem('price').value.trim();
      if (isNew && !size && !price) continue;
      if (!form.checkValidity()) {
        form.closest('details')?.setAttribute('open', '');
        form.reportValidity();
        setCatalogSaveStatus('Lengkapi ukuran dan harga sebelum menyimpan.', true);
        return;
      }
      const data = Object.fromEntries(new FormData(form));
      const record = {
        product_id: Number(form.dataset.product),
        size_ml: Number(data.size_ml),
        price: Number(data.price),
        is_active: data.is_active === 'on',
        price_override: data.price_override === 'on'
      };
      if (form.dataset.id) {
        record.id = Number(form.dataset.id);
        const original = sellerData.products
          .flatMap(product => product.variants)
          .find(variant => String(variant.id) === form.dataset.id);
        if (original &&
            Number(original.size_ml) === record.size_ml &&
            Number(original.price) === record.price &&
            Boolean(original.is_active) === record.is_active &&
            Boolean(original.price_override) === record.price_override) continue;
      }
      variantsToSave.push(record);
    }

    if (!productsToSave.length && !variantsToSave.length) {
      setCatalogSaveStatus('Tidak ada perubahan katalog untuk disimpan.');
      return;
    }

    const controls = [...view.querySelectorAll('input, textarea, select, button')];
    const disabledStates = controls.map(control => control.disabled);
    const saveButtons = [...view.querySelectorAll('[data-action="save-all-catalog"]')];
    controls.forEach(control => { control.disabled = true; });
    saveButtons.forEach(button => { button.textContent = 'Menyimpan...'; });
    setCatalogSaveStatus(`Menyimpan ${productsToSave.length + variantsToSave.length} perubahan...`);
    let saved = false;

    try {
      for (const product of productsToSave) {
        const imageUrl = product.file
          ? await window.storeBackend.uploadProductImage(Number(product.form.dataset.id), product.file)
          : product.imageUrl || null;
        await window.storeBackend.saveProduct({
          id: Number(product.form.dataset.id),
          description: product.data.description || '',
          image_url: imageUrl,
          is_published: product.isPublished
        });
      }

      for (const record of variantsToSave) {
        await window.storeBackend.saveVariant(record);
      }

      await refreshSellerData();
      if (sellerError) throw new Error(sellerError);
      sellerNotice = 'Semua perubahan katalog berhasil disimpan.';
      saved = true;
      await renderSellerPage();
    } catch (error) {
      sellerNotice = '';
      setCatalogSaveStatus(`Penyimpanan berhenti: ${error.message}. Perubahan sebelum error mungkin sudah tersimpan; periksa lalu coba lagi.`, true);
      saveButtons.forEach(button => { button.textContent = 'Coba simpan lagi'; });
    } finally {
      controls.forEach((control, index) => {
        if (control.isConnected) control.disabled = disabledStates[index];
      });
      saveButtons.forEach(button => {
        if (button.isConnected) {
          button.disabled = false;
          if (saved) button.textContent = 'Simpan semua perubahan';
        }
      });
    }
  }

  function decodeVapidKey(value) {
    const padding = '='.repeat((4 - value.length % 4) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  }

  async function enablePush(button) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      throw new Error('Browser ini belum mendukung notifikasi push. Gunakan Chrome Android atau Safari pada iOS 16.4+ setelah menambahkan PWA ke Layar Utama.');
    }
    if (Notification.permission === 'denied') throw new Error('Izin notifikasi diblokir di pengaturan browser. Aktifkan izin situs, lalu coba lagi.');
    const config = await request(apiUrl('push-config'));
    if (!config.publicKey) throw new Error('VAPID_PUBLIC_KEY belum terpasang pada environment Production Netlify.');
    if (!config.configured) throw new Error('Pasangan VAPID belum lengkap. Pastikan VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY tersedia untuk Production, lalu deploy ulang.');
    if (button) { button.disabled = true; button.textContent = 'Menyiapkan notifikasi...'; }
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') throw new Error('Izin notifikasi belum diberikan.');
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(config.publicKey)
      });
    }
    await window.storeBackend.savePushSubscription(subscription.toJSON());
    if (button) button.textContent = 'Notifikasi aktif di perangkat ini';
  }

  function whatsappOrderUrl(cart, data, orderCode, token) {
    const itemLines = cart.map((item, index) => {
      const description = item.orderType === 'Request'
        ? (item.customAromas || []).map(row => `${row.aromaName} ${row.amountMl} ml`).join(' + ')
        : item.orderType === 'Bibit Saja'
          ? `${item.name} · ${item.sizeMl} ml`
          : item.orderType === 'Botol Saja'
            ? item.bottleName
            : `${item.name} · ${item.sizeMl} ml`;
      return `${index + 1}. ${item.orderType || 'Paket'} — ${description} · ${item.bottleName || 'Tanpa botol'} · ${item.quantity}x · ${rupiah((Number(item.price) + Number(item.bottlePrice || 0)) * Number(item.quantity))}`;
    });
    const shippingLabels = { pickup: 'Ambil di toko', local: 'Kurir lokal', expedition: 'Ekspedisi' };
    const paymentLabels = { transfer: 'Transfer bank', cod: 'COD', pickup: 'Bayar saat ambil' };
    const total = cart.reduce((sum, item) => sum + (Number(item.price) + Number(item.bottlePrice || 0)) * Number(item.quantity), 0);
    const trackingUrl = `${location.origin}${location.pathname}#lacak?token=${encodeURIComponent(token)}`;
    const message = [
      'Halo Admin JS Parfume, saya ingin mengonfirmasi pesanan:',
      `No. pesanan: ${orderCode}`,
      `Nama: ${data.name}`,
      `WhatsApp pembeli: ${data.phone}`,
      `Alamat: ${data.address || 'Ambil di toko'}`,
      `Pengantaran: ${shippingLabels[data.shippingMethod] || data.shippingMethod}`,
      `Pembayaran: ${paymentLabels[data.paymentMethod] || data.paymentMethod}`,
      'Detail produk:',
      ...itemLines,
      `Subtotal produk: ${rupiah(total)}`,
      `Catatan pengiriman: ${data.shippingNote || '-'}`,
      `Catatan tambahan: ${data.note || '-'}`,
      `Lacak pesanan: ${trackingUrl}`
    ].join('\n');
    const url = new URL(`https://wa.me/${whatsappAdmin}`);
    url.searchParams.set('text', message);
    return url.href;
  }

  async function submitCheckout(form, whatsappWindow) {
    const cart = syncCartPrices();
    if (!cart.length) throw new Error('Keranjang masih kosong.');
    if (cart.some(item => item.unavailable)) throw new Error('Perbarui keranjang: ada pilihan produk yang sudah tidak tersedia.');
    const data = Object.fromEntries(new FormData(form));
    const expectedSubtotal = cart.reduce((sum, item) => sum + (Number(item.price) + Number(item.bottlePrice || 0)) * Number(item.quantity), 0);
    const items = cart.map(item => ({
      orderType: item.orderType || 'Paket',
      productId: item.productId || '',
      variantId: item.variantId || '',
      bottleId: item.bottleId || '',
      sizeMl: Number(item.sizeMl),
      customAromas: (item.customAromas || []).map(row => ({ productId: row.productId, amountMl: Number(row.amountMl) })),
      quantity: Number(item.quantity)
    }));
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    button.textContent = 'Menyimpan pesanan...';
    const result = await request(apiUrl('create-order'), { method: 'POST', body: JSON.stringify({ ...data, expectedSubtotal, items }) });
    const whatsappUrl = whatsappOrderUrl(cart, data, result.orderCode, result.trackingToken);
    writeCart([]);
    sessionStorage.setItem('js-store-tracking-token', result.trackingToken);
    sessionStorage.setItem('js-store-whatsapp-url', whatsappUrl);
    sessionStorage.setItem('js-store-whatsapp-token', result.trackingToken);
    if (whatsappWindow && !whatsappWindow.closed) {
      whatsappWindow.location.href = whatsappUrl;
      whatsappWindow.opener = null;
    }
    history.replaceState(null, '', `#lacak?token=${encodeURIComponent(result.trackingToken)}`);
    await renderTracking();
  }

  function addConfiguredProduct(buyNow) {
    const form = $('#product-config-form');
    const item = quoteConfiguredProduct(form);
    const cart = readCart();
    if (buyNow) {
      writeCart([item]);
    } else {
      const fingerprint = JSON.stringify([item.orderType, item.productId, item.variantId, item.bottleId, item.customAromas || [], item.sizeMl]);
      const existing = cart.find(row => JSON.stringify([row.orderType || 'Paket', row.productId, row.variantId, row.bottleId || '', row.customAromas || [], row.sizeMl]) === fingerprint);
      if (existing && ['Paket', 'Botol Saja'].includes(item.orderType)) {
        existing.quantity = Math.min(10, Number(existing.quantity || 1) + Number(item.quantity));
      } else {
        cart.push(item);
      }
      writeCart(cart);
    }
    updateCartBadges();
    if (buyNow) {
      location.hash = '#checkout';
    } else {
      const error = $('[data-product-error]', form);
      error.className = 'store-config-error is-success';
      error.textContent = 'Produk berhasil ditambahkan ke keranjang.';
      setTimeout(() => {
        if (error.isConnected) {
          error.className = 'store-config-error';
          error.textContent = '';
        }
      }, 1800);
    }
  }

  async function saveOrder(form) {
    const session = await window.storeBackend.session;
    if (!session?.access_token) throw new Error('Sesi login berakhir. Silakan masuk kembali.');
    const data = Object.fromEntries(new FormData(form));
    await request(apiUrl('update-order'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ action: 'update-order', orderId: form.dataset.id, ...data, shippingFee: Number(data.shippingFee) })
    });
    await window.storeBackend.reloadPos();
    await refreshSellerData();
    await renderSellerPage();
  }

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;
    try {
      if (action === 'add-configured-cart') {
        addConfiguredProduct(false);
      } else if (action === 'buy-now') {
        addConfiguredProduct(true);
      } else if (action === 'add-aroma-row') {
        const form = $('#product-config-form');
        const rows = form.querySelectorAll('[data-request-aromas] .store-request-row');
        if (rows.length >= 5) throw new Error('Request maksimal 5 pilihan aroma.');
        const selected = new Set([...rows].map(row => row.querySelector('[name="requestProduct"]').value));
        const nextProduct = catalog.products.find(product =>
          product.variants?.some(variant => variant.is_active !== false) && !selected.has(String(product.id)));
        const firstProduct = catalog.products.find(product => product.variants?.some(variant => variant.is_active !== false));
        const row = document.createElement('div');
        row.innerHTML = requestAromaRow(nextProduct?.id || firstProduct?.id || '');
        form.querySelector('[data-request-aromas]').append(row.firstElementChild);
        refreshProductBottleChoices(form);
        updateProductPrice(form);
      } else if (action === 'remove-aroma-row') {
        const form = button.closest('#product-config-form');
        if (form.querySelectorAll('[data-request-aromas] .store-request-row').length <= 2) {
          throw new Error('Request harus memiliki minimal 2 pilihan aroma.');
        }
        button.closest('.store-request-row').remove();
        refreshProductBottleChoices(form);
        updateProductPrice(form);
      } else if (action === 'remove-cart') {
        const cart = readCart();
        cart.splice(Number(button.dataset.index), 1);
        writeCart(cart);
        renderCart();
      } else if (action === 'enable-push') {
        await enablePush(button);
      } else if (action === 'save-all-catalog') {
        await saveAllCatalog();
      } else if (action === 'add-variant-row') {
        const section = button.closest('.seller-variants');
        const template = section?.querySelector('form.seller-new-variant');
        if (!template) throw new Error('Baris ukuran baru tidak ditemukan.');
        const row = template.cloneNode(true);
        row.reset();
        button.before(row);
        row.elements.namedItem('size_ml').focus();
      } else if (action === 'retry-seller') {
        sellerData = null;
        await renderSellerPage();
      } else if (action === 'scroll-collection') {
        $('#koleksi')?.scrollIntoView({ behavior: 'smooth' });
      }
    } catch (error) {
      if (route() === 'produk') {
        const message = $('[data-product-error]');
        if (message) message.textContent = error.message;
        return;
      }
      if (routeIsSeller(route())) sellerError = error.message;
      else errorMessage = error.message;
      if (routeIsSeller(route())) await renderSellerPage();
      else if (route() === 'checkout') renderCheckout();
      else if (route() === 'produk') renderProductDetail();
      else renderStorefront();
    }
  });

  document.addEventListener('change', event => {
    if (event.target.closest('form[data-catalog-form]')) {
      sellerNotice = '';
      $('.store-success')?.remove();
      setCatalogSaveStatus('');
    }
    if (event.target.matches('[data-action="cart-quantity"]')) {
      const cart = readCart();
      const index = Number(event.target.dataset.index);
      const quantity = Number(event.target.value);
      if (cart[index] && Number.isInteger(quantity) && quantity > 0 && quantity <= 10) {
        cart[index].quantity = quantity;
        writeCart(cart);
        renderCart();
      }
    }
    if (event.target.matches('[data-action="bottle-option"]')) {
      const checkbox = event.target;
      window.storeBackend.saveBottleOption(Number(checkbox.dataset.id), checkbox.checked)
        .then(refreshSellerData).then(renderSellerPage)
        .catch(error => {
          sellerError = error.message;
          checkbox.checked = !checkbox.checked;
          renderSellerPage();
        });
    }
    const productForm = event.target.closest('#product-config-form');
    if (productForm) {
      if (event.target.matches('[name="orderType"]')) updateProductMode(productForm);
      if (event.target.matches('[name="orderType"], [name="packageVariant"], [name="seedMl"], [name="requestMl"]')) {
        refreshProductBottleChoices(productForm);
      }
      updateProductPrice(productForm);
    }
    if (event.target.matches('[data-catalog-status]')) {
      applyCatalogFilters();
    }
  });

  document.addEventListener('input', event => {
    if (event.target.matches('#product-config-form input[name="seedMl"], #product-config-form input[name="requestMl"]')) {
      const form = event.target.closest('#product-config-form');
      refreshProductBottleChoices(form);
      updateProductPrice(form);
    }
    if (event.target.matches('[data-catalog-search]')) applyCatalogFilters();
  });

  function applyCatalogFilters() {
    const search = $('[data-catalog-search]')?.value.trim().toLowerCase() || '';
    const status = $('[data-catalog-status]')?.value || 'all';
    document.querySelectorAll('[data-seller-product]').forEach(product => {
      const matchesSearch = product.dataset.search.includes(search);
      const matchesStatus = status === 'all' || product.dataset.published === status;
      product.hidden = !matchesSearch || !matchesStatus;
    });
  }

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.dataset.catalogForm) {
      event.preventDefault();
      return;
    }
    const action = form.dataset.action;
    if (form.id === 'store-checkout-form') {
      event.preventDefault();
      const whatsappWindow = window.open('about:blank', '_blank');
      if (whatsappWindow) {
        whatsappWindow.document.title = 'Menyiapkan konfirmasi pesanan';
        whatsappWindow.document.body.textContent = 'Pesanan sedang disimpan. WhatsApp akan dibuka setelah berhasil.';
      }
      try {
        await submitCheckout(form, whatsappWindow);
      } catch (error) {
        if (whatsappWindow && !whatsappWindow.closed) whatsappWindow.close();
        if (error.message.includes('Harga katalog berubah')) {
          catalogLoaded = false;
          errorMessage = error.message;
          await loadCatalog();
          errorMessage = 'Harga katalog berubah. Periksa kembali total terbaru sebelum mengirim pesanan.';
          renderCheckout();
          return;
        }
        errorMessage = error.message;
        renderCheckout();
      }
      return;
    }
    if (!action) return;
    event.preventDefault();
    const button = $('button[type="submit"]', form);
    if (button) { button.disabled = true; button.textContent = 'Menyimpan...'; }
    try {
      const data = Object.fromEntries(new FormData(form));
      if (action === 'create-product') {
        await window.storeBackend.saveProduct({ aroma_id: Number(data.aroma_id), is_published: false, description: '' });
      } else if (action === 'save-order') {
        await saveOrder(form);
        return;
      }
      await refreshSellerData();
      await renderSellerPage();
    } catch (error) {
      sellerError = error.message;
      await renderSellerPage();
    }
  });

  window.Storefront = {
    isPublicRoute: routeIsPublic,
    isSellerRoute: routeIsSeller,
    renderPublic,
    renderSellerPage
  };
})();
