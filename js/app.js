/**
 * JS Parfume - Atelier Boutique POS & Inventory Frontend Application Controller
 * High-End Mobile-First UI, Native App Experience, Minimalist Aesthetics.
 */

// Application State
let C = null; // Calculated data from engine
const routeFromHash = () => location.hash.slice(1).split(/[?&]/)[0] || 'toko';
let page = routeFromHash();
let txViewMode = (typeof localStorage !== 'undefined' && localStorage.getItem('txViewMode')) || (typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table') || 'cards';
let txFilterJenis = 'Semua';
let txFilterStatus = 'Semua';
let txSearchQuery = '';
let txFiltersOpen = false;
let recordSortOrder = (typeof localStorage !== 'undefined' && localStorage.getItem('recordSortOrder')) || 'newest';
let settingsPanel = (typeof localStorage !== 'undefined' && localStorage.getItem('settingsPanel')) || 'formula';

// DOM Helpers & Formatters
const $ = s => document.querySelector(s);
const Rp = x => (N(x) < 0 ? '-' : '') + 'Rp ' + Math.round(Math.abs(N(x))).toLocaleString('id-ID');
const Pc = x => E(x) ? '0%' : (x * 100).toFixed(1) + '%';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
const today = () => new Date().toISOString().slice(0, 10);
const fmt = (v, y) => E(v) ? '-' : y == 'rp' ? Rp(v) : y == 'pc' ? Pc(v) : typeof v == 'number' ? Q(v).toLocaleString('id-ID') : String(v);

const FAB_ACTIONS = {
  ringkasan: ['transaksi', 'Catat penjualan'],
  transaksi: ['transaksi', 'Tambah transaksi'],
  pembelian: ['pembelian', 'Tambah pembelian'],
  pemakaian: ['pemakaian', 'Tambah pemakaian'],
  aroma: ['aroma', 'Tambah aroma'],
  bahan: ['bahan', 'Tambah bahan'],
  botol: ['botol', 'Tambah botol']
};

function updateFab() {
  const fab = $('#fab-add');
  if (!fab) return;
  const action = FAB_ACTIONS[page];
  fab.hidden = !action;
  fab.dataset.t = action ? action[0] : '';
  fab.title = action ? action[1] : '';
  fab.setAttribute('aria-label', action ? action[1] : 'Tambah data');
}

function sortDateRecords(records, order = recordSortOrder) {
  const direction = order === 'oldest' ? 1 : -1;
  return [...records].sort((a, b) => {
    const first = a.t || a;
    const second = b.t || b;
    return String(first.tgl || '').localeCompare(String(second.tgl || '')) * direction ||
      (N(first.id) - N(second.id)) * direction;
  });
}

function dailyCashSummary() {
  const date = today();
  const sales = (C?.T || []).filter(x => x.t.tgl === date && x.t.status === 'Sudah Dibayar');
  const purchases = sortDateRecords(D.pembelian.filter(p => p.tgl === date), 'newest')
    .map(p => ({ ...p, total: N(p.harga) + N(p.ongkir) }));
  const investment = sm(purchases.filter(p => p.modal_awal === 'Ya'), 'total');
  const operating = sm(purchases.filter(p => p.modal_awal !== 'Ya'), 'total');
  const income = sm(sales, 'pend');
  return {
    date, sales, purchases, income, investment, operating,
    expenses: investment + operating, net: income - investment - operating,
    cash: sm(sales, 'cash'), transfer: sm(sales, 'trf'), other: sm(sales, 'nom')
  };
}

function openDailyCashSummary() {
  const summary = dailyCashSummary();
  const dateLabel = new Date(`${summary.date}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
  const salesRows = sortDateRecords(summary.sales, 'newest').map(x => `
    <div class="flex items-start justify-between gap-3 border-b border-zinc-100 py-2.5">
      <div><div class="font-semibold text-zinc-800">#${esc(x.t.nomor)} · ${esc(x.t.pelanggan || 'Pelanggan')}</div><div class="text-[11px] text-zinc-500">${esc(x.t.metode || 'Pembayaran')} · ${esc(x.t.jenis || 'Penjualan')}</div></div>
      <strong class="font-mono text-emerald-700">${Rp(x.pend)}</strong>
    </div>
  `).join('') || '<p class="py-2 text-zinc-500">Belum ada pemasukan lunas hari ini.</p>';
  const expenseRows = summary.purchases.map(p => `
    <div class="flex items-start justify-between gap-3 border-b border-zinc-100 py-2.5">
      <div><div class="font-semibold text-zinc-800">${esc(p.nama || 'Pengeluaran')}</div><div class="text-[11px] text-zinc-500">${esc(p.kategori || 'Lain-lain')} · ${p.modal_awal === 'Ya' ? 'Investasi' : 'Non-investasi'}</div></div>
      <strong class="font-mono text-rose-700">${Rp(p.total)}</strong>
    </div>
  `).join('') || '<p class="py-2 text-zinc-500">Belum ada pengeluaran yang dicatat hari ini.</p>';

  $('#f').dataset.t = 'cash-summary';
  $('#f').innerHTML = `
    <div class="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3 mb-4">
      <div><h3 class="font-bold text-lg text-zinc-900">Arus Kas Hari Ini</h3><p class="text-xs text-zinc-500">${esc(dateLabel)}</p></div>
      <button type="button" class="b" data-a="x" aria-label="Tutup">✕</button>
    </div>
    <div class="grid grid-cols-2 gap-2.5 mb-4">
      <div class="rounded-xl bg-emerald-50 p-3"><div class="text-[11px] font-semibold text-emerald-800">Pemasukan lunas</div><strong class="text-sm text-emerald-800">${Rp(summary.income)}</strong></div>
      <div class="rounded-xl bg-rose-50 p-3"><div class="text-[11px] font-semibold text-rose-800">Total pengeluaran</div><strong class="text-sm text-rose-800">${Rp(summary.expenses)}</strong></div>
      <div class="rounded-xl bg-amber-50 p-3"><div class="text-[11px] font-semibold text-amber-800">Investasi</div><strong class="text-sm text-amber-800">${Rp(summary.investment)}</strong></div>
      <div class="rounded-xl bg-zinc-100 p-3"><div class="text-[11px] font-semibold text-zinc-700">Non-investasi</div><strong class="text-sm text-zinc-800">${Rp(summary.operating)}</strong></div>
      <div class="col-span-2 rounded-xl bg-zinc-900 p-3"><div class="text-[11px] font-semibold text-zinc-300">Perubahan kas bersih hari ini</div><strong class="text-base text-white">${Rp(summary.net)}</strong><div class="mt-1 text-[10px] text-zinc-400">Cash ${Rp(summary.cash)} · Transfer ${Rp(summary.transfer)}${summary.other ? ` · Lainnya ${Rp(summary.other)}` : ''}</div></div>
    </div>
    <div class="grid sm:grid-cols-2 gap-4 text-xs">
      <section><h4 class="font-bold text-zinc-800 mb-1">Pemasukan</h4><div class="max-h-48 overflow-y-auto">${salesRows}</div></section>
      <section><h4 class="font-bold text-zinc-800 mb-1">Pengeluaran</h4><div class="max-h-48 overflow-y-auto">${expenseRows}</div></section>
    </div>
    <div class="flex justify-end mt-4"><button type="button" class="b p py-2 px-4 text-xs font-bold" data-a="x">Tutup</button></div>
  `;
  md(true);
}

function openUnpaidSummary() {
  const unpaid = (C?.T || []).filter(x => N(x.belum) > 0);
  const byCustomer = new Map();
  unpaid.forEach(x => {
    const name = String(x.t.pelanggan || 'Pelanggan').trim() || 'Pelanggan';
    const key = name.toLocaleLowerCase('id-ID');
    if (!byCustomer.has(key)) byCustomer.set(key, { name, total: 0, invoices: new Map() });
    const customer = byCustomer.get(key);
    customer.total += N(x.belum);
    const invoiceKey = `${x.t.tgl || ''}:${x.t.nomor || x.t.id}`;
    if (!customer.invoices.has(invoiceKey)) {
      customer.invoices.set(invoiceKey, { nomor: x.t.nomor, tgl: x.t.tgl, total: 0, orders: 0 });
    }
    const invoice = customer.invoices.get(invoiceKey);
    invoice.total += N(x.belum);
    invoice.orders++;
  });
  const customers = [...byCustomer.values()];
  const total = customers.reduce((sum, customer) => sum + customer.total, 0);
  const rows = customers.sort((a, b) => b.total - a.total).map(customer => `
    <div class="flex items-start justify-between gap-3 border-b border-zinc-100 py-3">
      <div class="min-w-0">
        <div class="font-bold text-zinc-800">${esc(customer.name)}</div>
        <div class="mt-1 space-y-0.5 text-[11px] text-zinc-500">${[...customer.invoices.values()].map(invoice => `
          <div>Nota #${esc(invoice.nomor || '-')} · ${esc(invoice.tgl || '-')} · ${invoice.orders} order · ${Rp(invoice.total)}</div>
        `).join('')}</div>
      </div>
      <strong class="shrink-0 font-mono text-rose-700">${Rp(customer.total)}</strong>
    </div>
  `).join('') || '<p class="py-3 text-zinc-500">Tidak ada transaksi yang belum dibayar.</p>';

  $('#f').dataset.t = 'unpaid-summary';
  $('#f').innerHTML = `
    <div class="flex items-start justify-between gap-3 border-b border-zinc-100 pb-3 mb-4">
      <div><h3 class="font-bold text-lg text-zinc-900">Belum Dibayar</h3><p class="text-xs text-zinc-500">Daftar pelanggan yang masih memiliki tunggakan</p></div>
      <button type="button" class="b" data-a="x" aria-label="Tutup">✕</button>
    </div>
    <div class="rounded-xl bg-rose-50 border border-rose-100 p-3 mb-3 flex items-center justify-between">
      <span class="text-xs font-bold text-rose-800">Total tunggakan</span>
      <strong class="text-base font-mono text-rose-700">${Rp(total)}</strong>
    </div>
    <div class="max-h-[55vh] overflow-y-auto text-xs">${rows}</div>
    <div class="flex justify-end mt-4"><button type="button" class="b p py-2 px-4 text-xs font-bold" data-a="x">Tutup</button></div>
  `;
  md(true);
}

function openMobileMenu() {
  const menu = $('#mobile-menu');
  const items = $('#mobile-menu-items');
  if (!menu || !items) return;
  items.innerHTML = `
    <div class="mobile-menu-links">
      ${NAV.map(([key, label, icon]) => `
        <a href="#${key}" class="mobile-menu-link ${key === page ? 'active' : ''}" data-a="close-mobile-menu">
          <span class="mobile-menu-icon">${icon}</span><span>${esc(label)}</span>
        </a>
      `).join('')}
    </div>
    <div class="mobile-menu-section">
      <h3>Toko Online</h3>
      <a href="#dashboardonline" data-a="close-mobile-menu">Ringkasan toko</a>
      <a href="#katalogonline" data-a="close-mobile-menu">Kelola katalog</a>
      <a href="#pesananonline" data-a="close-mobile-menu">Pesanan online</a>
      <a href="#toko" data-a="close-mobile-menu">Toko</a>
    </div>
  `;
  menu.hidden = false;
  menu.setAttribute('aria-hidden', 'false');
  const trigger = $('#mobile-menu-trigger');
  if (trigger) trigger.setAttribute('aria-expanded', 'true');
}

function closeMobileMenu() {
  const menu = $('#mobile-menu');
  if (!menu) return;
  menu.hidden = true;
  menu.setAttribute('aria-hidden', 'true');
  const trigger = $('#mobile-menu-trigger');
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

function salesChart(transactions, purchases = [], days = 30) {
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const dateKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const points = Array.from({ length: days }, (_, i) => {
    const date = new Date(end);
    date.setDate(end.getDate() - days + 1 + i);
    return { date, key: dateKey(date), revenue: 0, investment: 0, operating: 0 };
  });
  const byDate = new Map(points.map(point => [point.key, point]));
  (transactions || []).forEach(x => {
    const point = byDate.get(x.t.tgl);
    if (point) point.revenue += N(x.pend);
  });
  (purchases || []).forEach(p => {
    const point = byDate.get(p.tgl);
    if (point) point[p.modal_awal === 'Ya' ? 'investment' : 'operating'] += N(p.harga) + N(p.ongkir);
  });

  const series = [
    { key: 'revenue', label: 'Penjualan', color: '#047857' },
    { key: 'investment', label: 'Investasi', color: '#d97706' },
    { key: 'operating', label: 'Non-investasi', color: '#e11d48' }
  ];
  const totals = Object.fromEntries(series.map(item => [item.key, points.reduce((sum, point) => sum + point[item.key], 0)]));
  const max = Math.max(...points.flatMap(point => series.map(item => point[item.key])));
  if (!max) {
    return '<div class="card-box p-8 mb-6 text-center text-sm text-zinc-500">Belum ada data penjualan atau pengeluaran selama 30 hari terakhir.</div>';
  }

  const width = 720, height = 250, left = 76, right = 18, top = 18, bottom = 38;
  const plotWidth = width - left - right, plotHeight = height - top - bottom;
  const step = Math.pow(10, Math.floor(Math.log10(max || 1))) / 2;
  const limit = Math.ceil(max / step) * step || 1;
  const coords = Object.fromEntries(series.map(item => [item.key, points.map((point, i) => ({
    x: left + (i / (days - 1)) * plotWidth,
    y: top + plotHeight - (point[item.key] / limit) * plotHeight
  }))]));
  const line = key => coords[key].map((point, i) => `${i ? 'L' : 'M'}${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(' ');
  const area = `${line('revenue')} L${coords.revenue[coords.revenue.length - 1].x.toFixed(1)},${top + plotHeight} L${left},${top + plotHeight} Z`;
  const xLabels = [0, 6, 12, 18, 24, 29].map(i => {
    const point = points[i];
    return `<text x="${coords.revenue[i].x}" y="${height - 10}" text-anchor="middle" class="fill-zinc-400" font-size="11">${point.date.toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit' })}</text>`;
  }).join('');
  const grid = Array.from({ length: 5 }, (_, i) => {
    const value = limit * (4 - i) / 4;
    const y = top + (plotHeight * i / 4);
    return `<g><line x1="${left}" y1="${y}" x2="${width - right}" y2="${y}" stroke="#e4e4e7" stroke-dasharray="3 4"/><text x="${left - 10}" y="${y + 4}" text-anchor="end" class="fill-zinc-400" font-size="10">${Math.round(value / 1000)}k</text></g>`;
  }).join('');
  const paths = series.map(item => `<path d="${line(item.key)}" fill="none" stroke="${item.color}" stroke-width="${item.key === 'revenue' ? 3 : 2}" stroke-linecap="round" stroke-linejoin="round"></path>`).join('');
  const dots = series.map(item => coords[item.key].map((point, i) => points[i][item.key]
    ? `<circle cx="${point.x}" cy="${point.y}" r="2.5" fill="${item.color}"><title>${item.label} ${points[i].key}: ${Rp(points[i][item.key])}</title></circle>`
    : '').join('')).join('');
  const legend = series.map(item => `<span class="inline-flex items-center gap-1.5 text-[11px] text-zinc-600"><i class="w-2.5 h-2.5 rounded-full" style="background:${item.color}"></i>${item.label}: ${Rp(totals[item.key])}</span>`).join('');

  return `
    <section class="card-box p-4 sm:p-5 mb-6">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <h3 class="font-bold text-sm text-zinc-900">Grafik Penjualan & Pengeluaran</h3>
          <p class="text-xs text-zinc-400 mt-0.5">Pendapatan dan belanja harian · 30 hari terakhir</p>
        </div>
      </div>
      <div class="w-full overflow-hidden">
        <svg viewBox="0 0 ${width} ${height}" class="w-full h-auto" role="img" aria-label="Grafik penjualan, investasi dan belanja non-investasi selama 30 hari terakhir">
          <defs><linearGradient id="sales-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#10b981" stop-opacity=".22"/><stop offset="100%" stop-color="#10b981" stop-opacity="0"/></linearGradient></defs>
          ${grid}
          <path d="${area}" fill="url(#sales-area)"></path>
          ${paths}
          ${dots}${xLabels}
        </svg>
      </div>
      <div class="flex flex-wrap gap-x-4 gap-y-2 mt-2">${legend}</div>
    </section>
  `;
}

// SVG Icon Library (Clean & Crisp - No tacky emojis!)
const ICONS = {
  dashboard: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z"/></svg>`,
  pos: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m11.356-1.993l1.263 12c.07.665-.45 1.243-1.119 1.243H4.25a1.125 1.125 0 01-1.12-1.243l1.264-12A1.125 1.125 0 015.513 7.5h12.974c.576 0 1.059.435 1.119 1.007zM8.625 10.5a.375.375 0 11-.75 0 .375.375 0 01.75 0zm7.5 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"/></svg>`,
  inventory: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5M10 11.25h4M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z"/></svg>`,
  cart: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z"/></svg>`,
  users: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003a6.375 6.375 0 00-12.75 0v.003m12.75 0v.003c0 .351-.028.696-.081 1.034A11.96 11.96 0 0112 21.75a11.96 11.96 0 01-2.919-.351 6.375 6.375 0 01-.081-1.034m6-11.25a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm6.75 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"/></svg>`,
  settings: `<svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75"/></svg>`,
  plus: `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15"/></svg>`,
  edit: `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L10.582 16.07a4.5 4.5 0 01-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 011.13-1.897l8.932-8.931zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0115.75 21H5.25A2.25 2.25 0 013 18.75V8.25A2.25 2.25 0 015.25 6H10"/></svg>`,
  trash: `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0"/></svg>`,
  search: `<svg class="w-4 h-4 text-zinc-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"/></svg>`,
  package: `<svg class="w-5 h-5 text-zinc-700" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9"/></svg>`,
  beaker: `<svg class="w-5 h-5 text-zinc-700" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.942A4.5 4.5 0 0115.897 17H8.103a4.5 4.5 0 01-2.333-.758L4.2 15.3m15.6 0A2.25 2.25 0 0021 13.5v-2.25A2.25 2.25 0 0018.75 9h-.9M4.2 15.3A2.25 2.25 0 013 13.5v-2.25A2.25 2.25 0 015.25 9h.9"/></svg>`,
  droplet: `<svg class="w-5 h-5 text-zinc-700" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3c-4.5 5.5-6.75 9.5-6.75 12.5a6.75 6.75 0 0013.5 0C18.75 12.5 16.5 8.5 12 3z"/></svg>`,
  bottle: `<svg class="w-5 h-5 text-zinc-700" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 3h6m-5 0v3m4-3v3m-5 3h6a2 2 0 012 2v9a3 3 0 01-3 3H10a3 3 0 01-3-3v-9a2 2 0 012-2z"/></svg>`,
  arrowRight: `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3"/></svg>`,
  check: `<svg class="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>`,
  alert: `<svg class="w-4 h-4 text-amber-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>`
};

// Dropdown Options
const OPT = {
  jenis: ['Paket', 'Request', 'Bibit Saja', 'Botol Saja'],
  status: ['Sudah Dibayar', 'Menunggu Konfirmasi', 'Belum Dibayar'],
  metode: ['', 'Cash', 'Transfer'],
  kat: ['Bibit', 'Bahan', 'Botol', 'Lain-lain'],
  ya: ['', 'Ya'],
  perlu: [
    'Tester ke customer',
    'Pemakaian pribadi',
    'Konten / sampel',
    'Pemakaian lain (di luar penjualan)'
  ]
};

// Standard CRUD Form Schemas
const F = {
  pembelian: [
    ['tgl', 'Tanggal Pembelian', 'date'],
    ['toko', 'Nama Toko / Sumber'],
    ['kategori', 'Kategori Barang', 'sel', OPT.kat],
    ['nama', 'Nama Barang / Pengeluaran', 'dl'],
    ['jumlah', 'Jumlah (Bibit: ml, Botol: pcs)', 'num'],
    ['satuan', 'Satuan Bahan (contoh: ml, pcs)',],
    ['ukuran', 'Ukuran Botol (ml)', 'num'],
    ['harga', 'Harga Total Beli (Rp)', 'num'],
    ['ongkir', 'Ongkir Pengiriman (Rp)', 'num'],
    ['modal_awal', 'Termasuk Modal Awal (Investasi)?', 'sel', OPT.ya],
    ['catatan', 'Catatan Tambahan']
  ],
  pemakaian: [
    ['tgl', 'Tanggal Pemakaian', 'date'],
    ['perlu', 'Tujuan Keperluan', 'sel', OPT.perlu],
    ['botol', 'Botol yang Digunakan', 'selbot2'],
    ['jumlah', 'Jumlah Botol (pcs)', 'num'],
    ['aroma', 'Aroma Bibit', 'selaro'],
    ['bibit', 'Bibit per Botol (ml)', 'num'],
    ['alkohol', 'Alkohol per Botol (ml)', 'num'],
    ['fix', 'Fixative per Botol (ml)', 'num'],
    ['catatan', 'Catatan']
  ],
  bahan: [
    ['nama', 'Nama Bahan / Pelengkap'],
    ['satuan', 'Satuan (ml / pcs / lembar)'],
    ['harga_jual', 'Harga Jual Satuan (Rp)', 'num'],
    ['manual', 'Terpakai Manual', 'num']
  ],
  aroma: [
    ['nama', 'Nama Aroma'],
  ],
  botol: [
    ['nama', 'Nama / Seri Botol'],
    ['ukuran', 'Kapasitas Ukuran (ml)', 'num'],
    ['harga_jual', 'Harga Jual Standar (Rp)', 'num']
  ]
};

// Navigation Items
const NAV = [
  ['ringkasan', 'Dashboard', ICONS.dashboard],
  ['transaksi', 'Kasir & Transaksi', ICONS.pos],
  ['pelanggan', 'Pelanggan', ICONS.users],
  ['pembelian', 'Belanja & Modal', ICONS.cart],
  ['pemakaian', 'Pemakaian Toko', ICONS.beaker],
  ['aroma', 'Stok Bibit Aroma', ICONS.droplet],
  ['bahan', 'Bahan & Kemasan', ICONS.package],
  ['botol', 'Koleksi Botol', ICONS.bottle],
  ['perbandingan', 'Analisis Laba Rugi', ICONS.dashboard],
  ['stokmenipis', 'Peringatan & Belanja Ulang', ICONS.alert],
  ['pengaturan', 'Pengaturan', ICONS.settings]
];

const ALL = NAV.map(n => n[0]).filter(x => !['pengaturan', 'pelanggan', 'stokmenipis'].includes(x));

function getLowStockItems() {
  return [
    ...C.A.map(a => ({ key: `Bibit:${a.n}`, kategori: 'Bibit', nama: a.n, n: 'Bibit ' + a.n, s: 'ml', r: a.q - a.u, st: C.stt(a.q - a.u, a.q) })),
    ...Object.values(C.Bh).map(b => ({ key: `Bahan:${b.nama}`, kategori: 'Bahan', nama: b.nama, n: b.nama, s: b.satuan, r: b.q - b.u, st: C.stt(b.q - b.u, b.q) })),
    ...Object.values(C.Bt).filter(b => b.nama != 'Bawa Sendiri').map(b => ({ key: `Botol:${b.nama}`, kategori: 'Botol', nama: b.nama, n: b.nama, s: 'pcs', r: b.q - b.u, st: C.stt(b.q - b.u, b.q) }))
  ].filter(x => x.st && x.st != 'AMAN');
}

// Validation & Units
const sat = p => p.kategori == 'Lain-lain' ? '' : p.kategori == 'Bibit' ? 'ml' : p.kategori == 'Botol' ? 'pcs' : (C?.Bh?.[p.nama] || {}).satuan || '';
const pcek = p => !p.nama ? 'CEK: isi nama barang' : p.nama !== p.nama.trim() ? 'CEK: nama spasi berlebih' : !p.kategori ? 'CEK: pilih kategori' : p.kategori == 'Lain-lain' ? (N(p.harga) + N(p.ongkir) ? 'OK' : 'CEK: isi harga pengeluaran') : (E(p.jumlah) || E(p.harga)) ? 'CEK: lengkapi jumlah & harga' : 'OK';
const kv = (t, r) => ({ t, kv: 1, h: ['Keterangan', 'Nilai'], r });

// Customer Avatar Generator
const getAvatarStyle = name => {
  const styles = [
    'bg-zinc-900 text-white',
    'bg-zinc-800 text-zinc-100',
    'bg-zinc-700 text-white',
    'bg-stone-800 text-stone-100',
    'bg-neutral-800 text-neutral-100'
  ];
  let hash = 0;
  for (let i = 0; i < (name || '').length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return styles[Math.abs(hash) % styles.length];
};

// Views Definition
const V = {
  ringkasan: c => [],
  transaksi: c => {
    const records = sortDateRecords(c.T);
    return [{
      t: 'Transaksi Penjualan',
      crud: 'transaksi',
      ids: records.map(x => x.t.id),
      readOnly: records.map(x => Boolean(x.t.onlineOrder)),
      h: ['No', 'Tanggal', 'Pelanggan', 'Jenis', 'Botol', 'Jml', 'Keterangan Racikan', 'Tester', 'Catatan', 'Harga Standar', 'Diskon', 'Selisih', 'Pendapatan', 'Modal', 'Laba', 'Margin', 'Status', 'Metode', 'Cek'],
      ty: ['', '', '', '', '', 'n', '', '', '', 'rp', 'rp', 'rp', 'rp', 'rp', 'rp', 'pc'],
      r: records.map(x => [
        x.t.nomor, x.t.tgl, x.t.pelanggan, x.t.jenis, x.t.botol, x.j, x.ket,
        x.testerAroma, x.t.catatan, x.std, N(x.t.diskon), x.sel, x.pend, x.mod, x.laba, x.mar, x.t.status, x.t.metode, x.cek
      ])
    }];
  },
  pembelian: c => [
    (() => {
      const records = sortDateRecords(D.pembelian);
      return {
      t: 'Riwayat Pembelian & Pengeluaran',
      crud: 'pembelian',
      ids: records.map(p => p.id),
      h: ['Tanggal', 'Toko / Sumber', 'Kategori', 'Nama Barang', 'Jumlah', 'Harga Total', 'Ongkir', 'Satuan', 'Harga / Satuan', 'Catatan', 'Modal Awal', 'Cek'],
      ty: ['', '', '', '', 'n', 'rp', 'rp', '', 'rp'],
      r: records.map(p => [
        p.tgl, p.toko, p.kategori, p.nama, p.jumlah, p.harga, p.ongkir,
        sat(p), N(p.jumlah) ? N(p.harga) / N(p.jumlah) : '', p.catatan, p.modal_awal, pcek(p)
      ])
      };
    })()
  ],
  pemakaian: c => [{
    t: 'Pemakaian Non-Penjualan (Tester, Sampel, Pribadi)',
    crud: 'pemakaian',
    ids: D.pemakaian.map(u => u.id),
    h: ['Tanggal', 'Keperluan', 'Botol', 'Jml', 'Aroma', 'Bibit (ml)', 'Alkohol (ml)', 'Fixative (ml)', 'Biaya Bibit', 'Biaya Alk & Fix', 'Biaya Botol', 'Total Biaya', 'Cek'],
    ty: ['', '', '', 'n', '', 'n', 'n', 'n', 'rp', 'rp', 'rp', 'rp'],
    r: c.U.map(x => [
      x.u.tgl, x.u.perlu, x.u.botol, x.jm, x.u.aroma, x.bi, x.al, x.fx,
      x.ob, x.op, x.obt, x.tot, x.cek
    ])
  }],
  aroma: c => [{
    t: 'Stok & Modal Bibit per Aroma',
    crud: 'aroma',
    ids: [...c.A.map(a => (D.aroma || []).find(z => z.nama === a.n)?.id ?? null), null],
    h: ['Nama Aroma', 'Pembelian (kali)', 'Total Ongkir', 'Total Beli', 'Stok Masuk (ml)', 'Modal / ml', 'Harga Jual / ml', 'Terpakai (ml)', 'Sisa Stok (ml)', 'Status'],
    ty: ['', 'n', 'rp', 'rp', 'n', 'rp', 'rp', 'n', 'n', ''],
    r: [
      ...c.A.map(a => [a.n, a.c, a.o, a.h, a.q, a.m, window.priceForAroma(c.S, a.n), a.u, a.q - a.u, c.stt(a.q - a.u, a.q)]),
      ['TOTAL (Rata-rata)', sm(c.A, 'c'), sm(c.A, 'o'), sm(c.A, 'h'), c.tot, c.avg, c.S.hargaBibit, sm(c.A, 'u') + c.nb, c.tot - sm(c.A, 'u') - c.nb, '']
    ]
  }],
  bahan: c => [
    {
      t: 'Stok & Modal Bahan Cair dan Kemasan',
      crud: 'bahan',
      ids: Object.values(c.Bh).map(b => b.id),
      h: ['Nama Barang', 'Satuan', 'Dibeli', 'Total Harga Beli', 'Total Ongkir', 'Modal / Satuan', 'Harga Jual Standar', 'Terpakai', 'Sisa Stok', 'Status'],
      ty: ['', '', 'n', 'rp', 'rp', 'rp', 'rp', 'n', 'n', ''],
      r: Object.values(c.Bh).map(b => [b.nama, b.satuan, b.q, b.h, b.o, b.m, b.harga_jual, b.u, b.q - b.u, c.stt(b.q - b.u, b.q)])
    },
    {
      t: 'Stok Stiker Botol per Ukuran',
      h: ['Ukuran Botol (ml)', 'Stok Awal (pcs)', 'Terpakai (pcs)', 'Sisa (pcs)', 'Status'],
      ty: ['n', 'n', 'n', 'n', ''],
      r: c.stk.map(s => [s.z, s.aw, s.u, s.s, c.stt(s.s, s.aw)])
    }
  ],
  botol: c => [{
    t: 'Stok, Modal & Harga Jual Botol',
    crud: 'botol',
    ids: Object.values(c.Bt).map(b => b.id),
    h: ['Seri / Nama Botol', 'Ukuran (ml)', 'Dibeli (pcs)', 'Total Beli', 'Total Ongkir', 'Modal / pcs', 'Harga Jual / pcs', 'Laba / pcs', 'Terpakai', 'Sisa Stok', 'Status'],
    ty: ['', 'n', 'n', 'rp', 'rp', 'rp', 'rp', 'rp', 'n', 'n', ''],
    r: Object.values(c.Bt).map(b => {
      const bs = b.nama == 'Bawa Sendiri';
      return [
        b.nama, b.ukuran, b.q, b.h, b.o, b.m, b.harga_jual,
        N(b.harga_jual) - b.m, b.u, bs ? '-' : b.q - b.u, bs ? '-' : c.stt(b.q - b.u, b.q)
      ];
    })
  }],
  perbandingan: c => {
    const g = c.g, S = c.S, R = c.R, gb = c.gb, P = D.pembelian;
    const bl = f => sm(P.filter(f), x => N(x.harga) + N(x.ongkir));
    const bn = n => bl(p => String(p.nama).toLowerCase() == String(n).toLowerCase());
    const pu = n => [gb(n).u * gb(n).m, (gb(n).q - gb(n).u) * gb(n).m];
    const core = [R.alk, R.fix, R.plastik, R.sticker, R.tester];
    const ex = Object.values(c.Bh).filter(b => !core.includes(b.nama));
    const Bt = Object.values(c.Bt);

    const k1 = [
      ['Bibit parfum', bl(p => p.kategori == 'Bibit'), sm(c.A, a => a.u * a.m) + c.nb * c.avg, sm(c.A, a => (a.q - a.u) * a.m) - c.nb * c.avg],
      ['Alkohol & fixative', bn(R.alk) + bn(R.fix), pu(R.alk)[0] + pu(R.fix)[0], pu(R.alk)[1] + pu(R.fix)[1]],
      ['Kemasan (plastik, sticker, tester)', bn(R.plastik) + bn(R.sticker) + bn(R.tester), pu(R.plastik)[0] + pu(R.sticker)[0] + pu(R.tester)[0], pu(R.plastik)[1] + pu(R.sticker)[1] + pu(R.tester)[1]],
      ['Botol', bl(p => p.kategori == 'Botol'), sm(Bt, b => b.u * b.m), sm(Bt, b => (b.q - b.u) * b.m)],
      ['Barang tambahan', 0, sm(ex, b => b.u * b.m), sm(ex, b => (b.q - b.u) * b.m)],
      ['Pengeluaran operasional', g.ops, g.ops, 0]
    ];
    k1[4][1] = bl(p => p.kategori == 'Bahan') - k1[1][1] - k1[2][1];
    const nilai = sm(k1, x => x[3]);
    const hm = (n, u, m, j) => [n, u, m, j, N(j) - m, N(j) ? (N(j) - m) / N(j) : '', m ? (N(j) - m) / m : ''];

    return [
      kv('Evaluasi Finansial Menyeluruh', [
        ['TOTAL OMSET (PENDAPATAN)', g.pend, 'rp'],
        ['(-) Modal pokok penjualan (HPP)', g.mod, 'rp'],
        ['LABA KOTOR PRODUK', g.kotor, 'rp'],
        ['(-) Biaya tester & sampel promosi', g.tes, 'rp'],
        ['(-) Biaya operasional toko', g.ops, 'rp'],
        ['LABA BERSIH BERJALAN', g.bersih, 'rp'],
        ['Total belanja modal keluar', g.belanja, 'rp'],
        ['Nilai aset stok tersisa (modal)', nilai, 'rp'],
        ['Pendapatan sudah diterima di kas', g.pend - g.belum, 'rp'],
        ['Pendapatan belum masuk (piutang)', g.belum, 'rp'],
        ['Arus kas bersih (terima - belanja)', g.pend - g.belum - g.belanja, 'rp']
      ]),
      {
        t: 'Harga Modal vs Harga Jual Produk',
        h: ['Nama Barang', 'Satuan', 'Modal / Satuan', 'Harga Jual', 'Laba / Satuan', 'Margin', 'Markup'],
        ty: ['', '', 'rp', 'rp', 'rp', 'pc', 'pc'],
        r: [
          hm('Bibit parfum (rata-rata)', 'ml', c.avg, c.tot ? sm(c.A, a => a.q * window.priceForAroma(S, a.n)) / c.tot : S.hargaBibit),
          ...Object.values(c.Bh).map(b => hm(b.nama, b.satuan, b.m, b.harga_jual)),
          ...Bt.map(b => hm(b.nama, 'pcs', b.m, b.harga_jual))
        ]
      }
    ];
  }
};

/**
 * Render Transaction Cards (Modern Boutique Mobile POS Experience)
 */
function filterTransactions(transactions) {
  let list = [...(transactions || [])];
  if (txFilterJenis && txFilterJenis !== 'Semua') {
    list = list.filter(x => x.t.jenis === txFilterJenis);
  }
  if (txFilterStatus && txFilterStatus !== 'Semua') {
    list = list.filter(x => x.t.status === txFilterStatus);
  }
  if (txSearchQuery) {
    const q = txSearchQuery.toLowerCase();
    list = list.filter(x =>
      String(x.t.pelanggan || '').toLowerCase().includes(q) ||
      String(x.t.nomor || '').toLowerCase().includes(q) ||
      String(x.ket || '').toLowerCase().includes(q) ||
      String(x.t.tgl || '').toLowerCase().includes(q) ||
      String(x.t.status || '').toLowerCase().includes(q) ||
      String(x.t.jenis || '').toLowerCase().includes(q)
    );
  }
  return sortDateRecords(list);
}

function emptyTransactions() {
  return `
    <div class="card-box p-12 text-center bg-white">
      <div class="w-12 h-12 bg-zinc-100 text-zinc-400 rounded-full mx-auto flex items-center justify-center mb-3">
        ${ICONS.search}
      </div>
      <h4 class="font-bold text-zinc-800 text-sm">Tidak ada transaksi ditemukan</h4>
      <p class="text-xs text-zinc-400 mt-1 mb-4">Coba sesuaikan filter atau kata kunci pencarian Anda</p>
      <button class="b p text-xs py-2 px-4" data-a="add" data-t="transaksi">+ Buat Transaksi</button>
    </div>
  `;
}

function renderTxCards(list) {
  if (!list.length) {
    return emptyTransactions();
  }

  return '<div class="grid grid-cols-1 md:grid-cols-2 gap-3.5" id="tx-cards-container">' + list.map(x => {
    const t = x.t;
    const isPaid = t.status === 'Sudah Dibayar';
    const isWait = t.status === 'Menunggu Konfirmasi';
    const badgeClass = isPaid ? 'badge-paid' : isWait ? 'badge-pending' : 'badge-unpaid';

    const avatarInitial = (t.pelanggan || 'P').trim().charAt(0).toUpperCase();
    const avatarStyle = getAvatarStyle(t.pelanggan);
    const hasWarning = x.cek && x.cek !== 'OK';

    // Parse ket items for cleaner chip visual
    const rawKet = x.ket || '';
    const ketChips = rawKet.split('•').map(s => s.trim()).filter(Boolean);

    return `
      <div class="tx-card flex flex-col justify-between">
        <div>
          <!-- Header: Order Number & Status -->
          <div class="flex items-center justify-between gap-2 pb-2.5 border-b border-zinc-100">
            <div class="flex items-center gap-2">
              <span class="font-mono font-bold text-zinc-900 text-xs bg-zinc-100 px-2 py-0.5 rounded">#${esc(t.nomor || '-')}</span>
              <span class="text-xs text-zinc-400 font-medium">${esc(t.tgl || '-')}</span>
            </div>
            <span class="badge ${badgeClass}">
              <span class="badge-dot"></span>
              <span>${esc(t.status || 'Belum')}</span>
            </span>
          </div>

          <!-- Customer & Order Type -->
          <div class="flex items-center gap-3 py-3">
            <div class="w-9 h-9 rounded-full ${avatarStyle} flex items-center justify-center font-bold text-xs shrink-0">
              ${avatarInitial}
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <h4 class="font-bold text-sm text-zinc-900 truncate">${esc(t.pelanggan || 'Pelanggan')}</h4>
                <span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 border border-zinc-200">${esc(t.jenis)}</span>
                ${t.onlineOrder ? '<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">Online</span>' : ''}
              </div>
              <div class="text-[11px] text-zinc-400 mt-0.5">${t.metode ? 'Metode: ' + esc(t.metode) : 'Belum pilih metode bayar'}</div>
            </div>
          </div>

          <!-- Recipe Chips -->
          <div class="flex flex-wrap gap-1.5 mb-3">
            ${ketChips.map(chip => `<span class="inline-block bg-zinc-50 border border-zinc-200/80 rounded-md px-2 py-0.5 text-[11px] text-zinc-700 font-medium">${esc(chip)}</span>`).join('')}
          </div>

          ${hasWarning ? `<div class="mb-3 text-xs font-semibold text-rose-700 bg-rose-50 px-3 py-1.5 rounded-lg border border-rose-200 flex items-center gap-1.5">${ICONS.alert} ${esc(x.cek)}</div>` : ''}
        </div>

        <!-- Financial Summary & Actions -->
        <div>
          <div class="grid grid-cols-3 gap-2 py-2.5 px-3 bg-zinc-50 rounded-xl border border-zinc-100 text-center mb-3">
            <div>
              <div class="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Harga Jual</div>
              <div class="text-xs sm:text-sm font-extrabold text-zinc-900 mt-0.5">${Rp(x.pend)}</div>
            </div>
            <div>
              <div class="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Modal (HPP)</div>
              <div class="text-xs sm:text-sm font-semibold text-zinc-500 mt-0.5">${Rp(x.mod)}</div>
            </div>
            <div>
              <div class="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Laba Bersih</div>
              <div class="text-xs sm:text-sm font-extrabold text-emerald-600 mt-0.5">${Rp(x.laba)}</div>
            </div>
          </div>

          <div class="flex items-center justify-between pt-1">
            <span class="text-[11px] font-medium text-zinc-400">
              ${x.mar ? 'Margin: <b class="text-zinc-700">' + Pc(x.mar) + '</b>' : ''}
            </span>
            <div class="flex items-center gap-1.5">
            <button class="b py-1.5 px-2.5 text-xs" data-a="print" data-id="${esc(t.id)}">
              <span>Cetak</span>
            </button>
            <button class="b py-1.5 px-2.5 text-xs" data-a="share" data-id="${esc(t.id)}">
              <span>WA/PDF</span>
            </button>
            ${t.onlineOrder ? '<span class="text-[10px] text-zinc-400">Kelola dari Pesanan Online</span>' : `
              <button class="b py-1.5 px-3 text-xs" data-a="edit" data-t="transaksi" data-id="${esc(t.id)}">
                ${ICONS.edit}
                <span>Ubah</span>
              </button>
              <button class="b r py-1.5 px-3 text-xs" data-a="del" data-t="transaksi" data-id="${esc(t.id)}">
                ${ICONS.trash}
                <span>Hapus</span>
              </button>
            `}
            </div>
          </div>
        </div>
      </div>
    `;
  }).join('') + '</div>';
}

/**
 * Render Standard Table
 */
function tbl(s, k) {
  const cr = s.crud;
  let h = `
    <div class="card-box mb-5 overflow-hidden">
      <div class="flex flex-wrap gap-2 items-center justify-between p-3.5 sm:p-4 bg-white border-b border-zinc-100">
        <div>
          <h3 class="text-sm font-bold text-zinc-900 tracking-tight">${esc(s.t)}</h3>
          <div class="text-[11px] text-zinc-400">Total ${s.r.length} baris data</div>
        </div>
        ${cr ? `
          <div class="flex items-center gap-2">
            <input class="i !w-40 sm:!w-48 !py-1.5 text-xs" placeholder="Cari di tabel..." data-q="${k}">
            <button class="b p text-xs font-bold py-1.5 px-3" data-a="add" data-t="${cr}">+ Tambah Data</button>
          </div>
        ` : ''}
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-left" id="t${k}">
          <thead>
            <tr>
              ${s.h.map(x => `<th>${esc(x)}</th>`).join('')}
              ${cr ? '<th class="text-center">Aksi</th>' : ''}
            </tr>
          </thead>
          <tbody>
  `;

  s.r.forEach((r, i) => {
    const row = s.kv ? [r[0], fmt(r[1], r[2])] : r.map((v, j) => fmt(v, (s.ty || [])[j]));
    const isHighlight = /^(TOTAL|LABA|SALDO|OMSET)/.test(row[0]);
    h += `<tr class="${isHighlight ? 'font-bold bg-zinc-50 text-zinc-900' : ''}">` + row.map((v, j) => {
      const isWarn = /KURANG|HABIS|CEK/.test(v);
      const isMenipis = /MENIPIS/.test(v);
      const isRight = (s.kv ? j == 1 : (s.ty || [])[j]) ? 'text-right font-mono' : '';
      return `<td class="${isWarn ? 'text-rose-600 font-bold bg-rose-50/40 ' : isMenipis ? 'text-amber-600 font-semibold ' : ''}${isRight}">${esc(v)}</td>`;
    }).join('') + (cr ? `<td class="text-center whitespace-nowrap">${cr === 'transaksi' ? `<button class="b text-xs py-1 px-2.5 mr-1" data-a="print" data-id="${esc(s.ids[i])}">Cetak</button><button class="b text-xs py-1 px-2.5 mr-1" data-a="share" data-id="${esc(s.ids[i])}">WA/PDF</button>` : ''}${cr === 'aroma' && i < s.r.length - 1 ? `<button class="b text-xs py-1 px-2.5 mr-1" data-a="aroma-price" data-name="${esc(s.r[i][0])}">Harga</button>` : ''}${s.readOnly?.[i] ? '<span class="text-[10px] text-zinc-400">Pesanan Online</span>' : `<button class="b text-xs py-1 px-2.5 mr-1" data-a="edit" data-t="${cr}" data-id="${esc(s.ids[i])}">Ubah</button><button class="b r text-xs py-1 px-2.5" data-a="del" data-t="${cr}" data-id="${esc(s.ids[i])}">Hapus</button>`}</td>` : '') + '</tr>';
  });

  return h + '</tbody></table></div></div>';
}

function invoiceTransactions(transaction) {
  const t = transaction.t;
  if (E(t.nomor)) return [transaction];
  const matches = C?.T?.filter(item =>
    String(item.t.nomor) === String(t.nomor) &&
    String(item.t.pelanggan || '') === String(t.pelanggan || '') &&
    String(item.t.tgl || '') === String(t.tgl || '')
  ) || [];
  return matches.length ? matches : [transaction];
}

function printReceiptMarkup(x, invoice = [x]) {
  const t = x.t;
  const orderDate = t.tgl
    ? new Date(`${t.tgl}T00:00:00`).toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
    : '-';

  return `
    <article class="receipt-sheet">
      <header class="receipt-header">
        <img src="/image/tanpa%20teks.png" alt="Logo JS Parfume">
        <h1>JS PARFUME</h1>
        <p>House of Jivana Scent</p>
      </header>
      <div class="receipt-rule"></div>
      <div class="receipt-meta">
        <div><span>No. Nota</span><strong>#${esc(t.nomor || '-')}</strong></div>
        <div><span>Tanggal</span><strong>${esc(orderDate)}</strong></div>
        <div><span>Pelanggan</span><strong>${esc(t.pelanggan || '-')}</strong></div>
      </div>
      <div class="receipt-rule"></div>
      ${invoice.map(item => `<section class="receipt-items">
        <div class="receipt-product-name">${esc(item.t.jenis || 'Penjualan')} × ${esc(item.j)}</div>
        <p>${esc(item.ket || item.t.botol || '-')}</p>
        <div class="text-right font-mono">${Rp(item.pend)}</div>
      </section>`).join('')}
      <div class="receipt-rule receipt-rule-strong"></div>
      <div class="receipt-total"><span>TOTAL</span><strong>${Rp(sm(invoice, 'pend'))}</strong></div>
      <div class="receipt-meta receipt-payment">
        <div><span>Status</span><strong>${esc(t.status || '-')}</strong></div>
        <div><span>Metode bayar</span><strong>${esc(t.metode || '-')}</strong></div>
      </div>
      <footer class="receipt-footer">
        <div class="receipt-ornament">&diams; &bull; &diams;</div>
        <p><strong>IG &amp; TikTok</strong> @jivanascent.id</p>
        <p><strong>WhatsApp</strong> 085894122396</p>
        <div class="receipt-ornament">&diams; &bull; &diams;</div>
        <p>Terima kasih telah berbelanja.</p>
        <p>Semoga harimu seharum pilihanmu.</p>
      </footer>
    </article>
  `;
}

window.printReceipt = function(id) {
  const transaction = C?.T?.find(x => String(x.t.id) === String(id));
  const receipt = $('#receipt-print');
  if (!transaction || !receipt) {
    alert('Nota tidak ditemukan. Muat ulang halaman lalu coba kembali.');
    return;
  }
  receipt.innerHTML = printReceiptMarkup(transaction, invoiceTransactions(transaction));
  document.body.classList.add('printing-receipt');
  const startPrint = () => window.requestAnimationFrame(() => window.print());
  const logo = receipt.querySelector('img');
  if (!logo || logo.complete) startPrint();
  else {
    logo.addEventListener('load', startPrint, { once: true });
    logo.addEventListener('error', () => {
      console.error('Gagal memuat logo pada struk.');
      startPrint();
    }, { once: true });
  }
};

window.repeatOrder = function(id) {
  const source = D.transaksi.find(t => String(t.id) === String(id));
  if (!source) {
    alert('Transaksi tidak ditemukan. Muat ulang halaman lalu coba kembali.');
    return;
  }
  const siblings = D.transaksi.filter(t =>
    String(t.nomor) === String(source.nomor) &&
    String(t.pelanggan || '').trim().toLocaleLowerCase('id-ID') === String(source.pelanggan || '').trim().toLocaleLowerCase('id-ID')
  );
  const draft = {
    ...source,
    nomor: Math.max(0, ...D.transaksi.map(t => N(t.nomor))) + 1,
    tgl: today(),
    status: 'Belum Dibayar',
    metode: '',
    orders: siblings.length ? siblings.map(({ id: _id, nomor: _nomor, tgl: _tgl, pelanggan: _pelanggan, status: _status, metode: _metode, ...order }) => ({ ...order })) : [source]
  };
  delete draft.id;
  location.hash = 'transaksi';
  form('transaksi', null, draft);
};

async function addLowStockToReorderList(key) {
  const item = getLowStockItems().find(x => x.key === key);
  if (!item) throw new Error('Barang tidak ditemukan pada peringatan stok. Muat ulang halaman lalu coba kembali.');
  const current = Array.isArray(D.settings.reorderList) ? D.settings.reorderList : [];
  if (current.some(x => x.key === key)) return;
  await put('settings', {
    ...D.settings,
    reorderList: [...current, { key, kategori: item.kategori, nama: item.nama, satuan: item.s }]
  });
}

async function removeReorderItem(key) {
  const current = Array.isArray(D.settings.reorderList) ? D.settings.reorderList : [];
  await put('settings', {
    ...D.settings,
    reorderList: current.filter(item => item.key !== key)
  });
}

function createPurchaseFromReorder(key) {
  const item = (Array.isArray(D.settings.reorderList) ? D.settings.reorderList : []).find(x => x.key === key);
  if (!item) {
    alert('Barang tidak ditemukan di daftar belanja ulang.');
    return;
  }
  location.hash = 'pembelian';
  form('pembelian', null, { tgl: today(), kategori: item.kategori, nama: item.nama });
}

async function ensurePurchaseInventory(record) {
  const name = String(record.nama || '').trim();
  if (!name || record.kategori === 'Lain-lain') return;
  const matches = rows => rows.some(item => String(item.nama || '').trim().toLocaleLowerCase('id-ID') === name.toLocaleLowerCase('id-ID'));
  if (record.kategori === 'Bibit' && !matches(D.aroma)) {
    await put('aroma', { nama: name });
  } else if (record.kategori === 'Bahan' && !matches(D.bahan)) {
    await put('bahan', { nama: name, satuan: String(record.satuan || 'pcs').trim(), harga_jual: 0, manual: 0 });
  } else if (record.kategori === 'Botol' && !matches(D.botol)) {
    await put('botol', { nama: name, ukuran: N(record.ukuran), harga_jual: 0 });
  }
}

async function shareReceiptPdf(id) {
  const transaction = C?.T?.find(x => String(x.t.id) === String(id));
  if (!transaction) throw new Error('Nota tidak ditemukan. Muat ulang halaman lalu coba kembali.');
  const JsPDF = window.jspdf?.jsPDF;
  if (!JsPDF) throw new Error('Pembuat PDF belum termuat. Periksa koneksi internet lalu coba lagi.');

  const response = await fetch('/image/tanpa%20teks.png');
  if (!response.ok) throw new Error(`Logo nota gagal dimuat (${response.status}).`);
  const logoBlob = await response.blob();
  const bitmap = await createImageBitmap(logoBlob);
  const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Logo nota tidak dapat diproses untuk PDF.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const gray = Math.round(pixels.data[i] * 0.299 + pixels.data[i + 1] * 0.587 + pixels.data[i + 2] * 0.114);
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = gray;
  }
  context.putImageData(pixels, 0, 0);
  const logoData = canvas.toDataURL('image/jpeg', 0.82);

  const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: [80, 210] });
  const pageWidth = 80, pageHeight = 210, margin = 6, contentWidth = pageWidth - margin * 2;
  let y = 8;
  const nextPageIfNeeded = height => {
    if (y + height > pageHeight - 8) {
      doc.addPage([pageWidth, pageHeight]);
      y = 8;
    }
  };
  const addText = (value, size = 9, bold = false, align = 'left') => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(String(value ?? ''), contentWidth);
    const height = lines.length * (size * 0.45 + 1);
    nextPageIfNeeded(height);
    doc.text(lines, align === 'center' ? pageWidth / 2 : margin, y, { align });
    y += height + 1;
  };
  const addPair = (label, value, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(8);
    const left = doc.splitTextToSize(String(label), 30);
    const right = doc.splitTextToSize(String(value), contentWidth - 32);
    const lineCount = Math.max(left.length, right.length);
    const height = lineCount * 4.6;
    nextPageIfNeeded(height);
    doc.text(left, margin, y);
    doc.text(right, pageWidth - margin, y, { align: 'right' });
    y += height + 1;
  };
  const separator = () => {
    nextPageIfNeeded(4);
    doc.setDrawColor(90);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(margin, y, pageWidth - margin, y);
    doc.setLineDashPattern([], 0);
    y += 3;
  };
  const ornament = () => {
    nextPageIfNeeded(6);
    const centerY = y + 1.5;
    doc.setDrawColor(120);
    doc.setFillColor(80);
    doc.line(margin, centerY, pageWidth / 2 - 7, centerY);
    doc.line(pageWidth / 2 + 7, centerY, pageWidth - margin, centerY);
    [pageWidth / 2 - 3, pageWidth / 2, pageWidth / 2 + 3].forEach(x => doc.circle(x, centerY, 0.7, 'F'));
    y += 5;
  };

  doc.addImage(logoData, 'JPEG', (pageWidth - 20) / 2, y, 20, 20);
  y += 26;
  addText('JS PARFUME', 13, true, 'center');
  addText('House of Jivana Scent', 8, false, 'center');
  separator();

  const t = transaction.t;
  const invoice = invoiceTransactions(transaction);
  const orderDate = t.tgl ? new Date(`${t.tgl}T00:00:00`).toLocaleDateString('id-ID') : '-';
  addPair('No. Nota', `#${t.nomor || '-'}`, true);
  addPair('Tanggal', orderDate);
  addPair('Pelanggan', t.pelanggan || '-');
  separator();

  invoice.forEach(item => {
    addText(`${item.t.jenis || 'Penjualan'} × ${item.j}`, 9, true);
    addText(item.ket || item.t.botol || '-', 8);
    addPair('Harga order', Rp(item.pend));
  });
  separator();
  addPair('TOTAL', Rp(sm(invoice, 'pend')), true);
  separator();
  addPair('Status', t.status || '-');
  addPair('Metode bayar', t.metode || '-');
  ornament();
  addPair('IG & TikTok', '@jivanascent.id');
  addPair('WhatsApp', '085894122396');
  ornament();
  addText('Terima kasih telah berbelanja.', 9, true, 'center');
  addText('Semoga harimu seharum pilihanmu.', 8, false, 'center');

  const customerName = String(t.pelanggan || 'Pelanggan')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'Pelanggan';
  const fileName = `Nota-JS-Parfume-${customerName}.pdf`;
  const file = new File([doc.output('blob')], fileName, { type: 'application/pdf' });
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Nota JS Parfume - ${t.pelanggan || 'Pelanggan'}`, text: 'Terima kasih telah berbelanja di JS Parfume.' });
    } catch (error) {
      if (error.name !== 'AbortError') throw error;
    }
    return;
  }

  doc.save(fileName);
  alert('PDF nota telah diunduh. Lampirkan file tersebut saat mengirim melalui WhatsApp.');
}

window.addEventListener('afterprint', () => {
  const receipt = $('#receipt-print');
  if (receipt) receipt.innerHTML = '';
  document.body.classList.remove('printing-receipt');
});

function renderCustomerHistory() {
  const grouped = new Map();
  (C.T || []).forEach(x => {
    const name = String(x.t.pelanggan || '').trim();
    if (!name) return;
    const key = name.toLocaleLowerCase('id-ID');
    if (!grouped.has(key)) grouped.set(key, { name, orders: [] });
    grouped.get(key).orders.push(x);
  });

  const customers = [...grouped.entries()].map(([key, customer]) => {
    customer.orders.sort((a, b) => String(b.t.tgl || '').localeCompare(String(a.t.tgl || '')) || N(b.t.nomor) - N(a.t.nomor));
    return { key, ...customer, total: sm(customer.orders, 'pend') };
  }).sort((a, b) => String(b.orders[0]?.t.tgl || '').localeCompare(String(a.orders[0]?.t.tgl || '')));

  return `
    <section class="card-box p-4 sm:p-5 mb-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="font-bold text-sm">Riwayat Pelanggan</h2>
          <p class="text-xs text-zinc-500 mt-1">Riwayat diambil dari transaksi yang sudah tersimpan.</p>
        </div>
        <input class="i !w-full sm:!w-64 text-xs" type="search" placeholder="Cari nama pelanggan..." aria-label="Cari pelanggan" data-customer-search>
      </div>
    </section>
    ${customers.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
      ${customers.map(customer => {
        const orderCount = new Set(customer.orders.map(x => String(x.t.nomor || x.t.id))).size;
        const recent = customer.orders.slice(0, 8);
        const latest = customer.orders[0];
        return `
          <article class="card-box p-4 sm:p-5" data-customer-card data-customer-name="${esc(customer.key)}">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <h3 class="font-bold text-sm text-zinc-900 truncate">${esc(customer.name)}</h3>
                <p class="text-xs text-zinc-500 mt-1">${orderCount} pesanan · Terakhir ${esc(latest.t.tgl || '-')}</p>
              </div>
              ${latest.t.onlineOrder ? '<span class="text-[10px] text-zinc-400">Pesanan Online</span>' : `<button class="b p shrink-0 text-xs py-2 px-3" data-a="repeat-order" data-id="${esc(latest.t.id)}">Pesan Ulang</button>`}
            </div>
            <div class="mt-3 pt-3 border-t border-zinc-100 flex items-center justify-between text-xs">
              <span class="text-zinc-500">Total transaksi</span>
              <strong class="font-mono text-zinc-900">${Rp(customer.total)}</strong>
            </div>
            <details class="mt-3 border-t border-zinc-100 pt-3">
              <summary class="cursor-pointer text-xs font-semibold text-zinc-700">Lihat riwayat (${orderCount})</summary>
              <div class="space-y-2 mt-3">
                ${recent.map(x => `
                  <div class="flex items-start justify-between gap-3 rounded-lg bg-zinc-50 p-2.5">
                    <div class="min-w-0">
                      <div class="text-xs font-semibold text-zinc-800">Nota #${esc(x.t.nomor || '-')} · ${esc(x.t.tgl || '-')}</div>
                      <div class="text-[11px] text-zinc-500 truncate mt-0.5">${esc(x.ket || x.t.jenis || '-')}</div>
                      <div class="text-[11px] font-mono text-zinc-700 mt-1">${Rp(x.pend)}</div>
                    </div>
                    ${x.t.onlineOrder ? '<span class="text-[10px] text-zinc-400">Online</span>' : `<button class="b shrink-0 text-[11px] py-1.5 px-2.5" data-a="repeat-order" data-id="${esc(x.t.id)}">Pesan Ulang</button>`}
                  </div>
                `).join('')}
                ${customer.orders.length > recent.length ? `<p class="text-[11px] text-zinc-400">Menampilkan 8 pesanan terbaru.</p>` : ''}
              </div>
            </details>
          </article>
        `;
      }).join('')}
    </div>` : `
      <div class="card-box p-10 text-center">
        <h3 class="font-bold text-sm text-zinc-800">Belum ada riwayat pelanggan</h3>
        <p class="text-xs text-zinc-500 mt-1">Nama pelanggan akan muncul setelah transaksi disimpan.</p>
      </div>
    `}
  `;
}

function renderStockReorder() {
  const lowStock = getLowStockItems();
  const reorderList = (Array.isArray(D.settings.reorderList) ? D.settings.reorderList : [])
    .filter(item => item && item.key && item.nama && item.kategori);
  const queued = new Set(reorderList.map(item => item.key));

  return `
    <section class="card-box p-4 sm:p-5 mb-4">
      <h2 class="font-bold text-sm">Peringatan Stok</h2>
      <p class="text-xs text-zinc-500 mt-1">Daftar ini mengikuti batas stok menipis pada Pengaturan.</p>
    </section>
    ${lowStock.length ? `<div class="grid grid-cols-1 lg:grid-cols-2 gap-3.5 mb-6">
      ${lowStock.map(item => `
        <article class="card-box p-4 flex items-center justify-between gap-3">
          <div class="min-w-0">
            <h3 class="font-bold text-sm text-zinc-900 truncate">${esc(item.n)}</h3>
            <p class="text-xs text-zinc-500 mt-1">Sisa ${Q(item.r).toLocaleString('id-ID')} ${esc(item.s || '')}</p>
          </div>
          <div class="flex shrink-0 flex-col items-end gap-2">
            <span class="text-[10px] font-bold px-2 py-1 rounded-full ${item.st === 'HABIS' ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}">${esc(item.st)}</span>
            <button class="b text-xs py-1.5 px-2.5" data-a="add-reorder" data-key="${esc(item.key)}" ${queued.has(item.key) ? 'disabled' : ''}>
              ${queued.has(item.key) ? 'Sudah di daftar' : 'Tambah ke daftar'}
            </button>
          </div>
        </article>
      `).join('')}
    </div>` : `
      <div class="card-box p-8 text-center mb-6">
        <h3 class="font-bold text-sm text-zinc-800">Stok aman</h3>
        <p class="text-xs text-zinc-500 mt-1">Belum ada barang yang masuk batas menipis.</p>
      </div>
    `}
    <section class="card-box p-4 sm:p-5">
      <div class="flex items-center justify-between gap-3 mb-3">
        <div>
          <h2 class="font-bold text-sm">Daftar Belanja Ulang</h2>
          <p class="text-xs text-zinc-500 mt-1">Tersimpan bersama pengaturan dan tersinkron ke Supabase.</p>
        </div>
        <span class="badge ${reorderList.length ? 'badge-pending' : 'badge-paid'}">${reorderList.length} barang</span>
      </div>
      ${reorderList.length ? `<div class="divide-y divide-zinc-100">
        ${reorderList.map(item => `
          <div class="flex flex-wrap items-center justify-between gap-2 py-3">
            <div>
              <div class="text-sm font-semibold text-zinc-800">${esc(item.nama)}</div>
              <div class="text-[11px] text-zinc-500">${esc(item.kategori)}${item.satuan ? ' · ' + esc(item.satuan) : ''}</div>
            </div>
            <div class="flex items-center gap-2">
              <button class="b p text-xs py-1.5 px-3" data-a="reorder-purchase" data-key="${esc(item.key)}">Catat Pembelian</button>
              <button class="b r text-xs py-1.5 px-3" data-a="remove-reorder" data-key="${esc(item.key)}">Hapus</button>
            </div>
          </div>
        `).join('')}
      </div>` : `<p class="text-xs text-zinc-500 py-3">Belum ada barang di daftar. Tambahkan dari peringatan stok di atas.</p>`}
    </section>
  `;
}

/**
 * Render Complete Active Screen
 */
function render() {
  if (window.Storefront?.isPublicRoute(location.hash)) {
    window.Storefront.renderPublic();
    return;
  }
  if (window.Storefront?.isSellerRoute(page)) {
    window.Storefront.renderSellerPage();
    return;
  }
  document.body.classList.remove('store-app-mode');
  document.body.classList.remove('login-app-mode');
  C = calc(D);
  updateFab();

  // 1. Sidebar Desktop Navigation
  $('#nav').innerHTML = `
    <div>
      <!-- Brand Logo -->
      <div class="flex items-center gap-3 px-2 py-4 mb-5 border-b border-zinc-900">
        <img src="/icons/logo-192.png" alt="Logo JS Parfume" class="w-11 h-11 object-contain shrink-0">
        <div>
          <div class="font-extrabold text-white tracking-tight leading-none text-sm">JS PARFUME</div>
          <div class="text-[10px] text-zinc-400 font-medium tracking-wide uppercase mt-1">Atelier POS</div>
        </div>
      </div>

      <!-- Nav Items -->
      <div class="space-y-1">
        ${NAV.map(n => {
          const isActive = n[0] === page;
          return `
            <a href="#${n[0]}" class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${isActive ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'}">
              <span class="${isActive ? 'text-white' : 'text-zinc-500'}">${n[2]}</span>
              <span>${esc(n[1])}</span>
            </a>
          `;
        }).join('')}
      </div>
      <div class="mt-4 border-t border-zinc-800 pt-3">
        <p class="px-3 pb-2 text-[10px] font-bold tracking-wider text-zinc-500">TOKO ONLINE</p>
        <div class="space-y-1">
          <a href="#dashboardonline" class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-zinc-400 hover:bg-zinc-900 hover:text-white">
            <span>Ringkasan toko</span>
          </a>
          <a href="#katalogonline" class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-zinc-400 hover:bg-zinc-900 hover:text-white">
            <span>Kelola katalog</span>
          </a>
          <a href="#pesananonline" class="flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-zinc-400 hover:bg-zinc-900 hover:text-white">
            <span>Pesanan online</span>
          </a>
        </div>
      </div>
      <a href="#toko" class="mt-4 flex items-center justify-between rounded-xl border border-emerald-900/70 bg-emerald-950/50 px-3 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-900/50">
        <span>Kembali ke Toko Online</span>
        <span aria-hidden="true">→</span>
      </a>
    </div>

    <!-- Bottom Footer Card: Database Status -->
    <div class="p-3 bg-zinc-900/90 rounded-xl border border-zinc-800/80 text-xs">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <span class="w-2 h-2 rounded-full ${sb ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'}"></span>
          <span class="font-bold text-white text-[11px]">${sb ? 'Supabase Cloud' : 'Mode Lokal'}</span>
        </div>
        <span class="text-[10px] text-zinc-400 font-medium">${sb ? 'Online' : 'Browser'}</span>
      </div>
      ${sb ? '<button class="b mt-2 w-full text-[10px] py-1 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 border-zinc-700" onclick="logoutApp()">Keluar</button>' : ''}
      ${sb ? '<button class="b mt-2 w-full text-[10px] py-1 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 border-zinc-700" onclick="localStorage.removeItem(\'sbcfg\');location.reload()">Putuskan Cloud</button>' : ''}
    </div>
  `;

  // 2. Mobile Header Indicator
  const logoutButton = $('#logout-app');
  if (logoutButton) logoutButton.hidden = !sb;
  const mobSub = $('#mob-sub');
  if (mobSub) {
    const curNav = NAV.find(n => n[0] == page);
    mobSub.textContent = curNav ? curNav[1] : 'Dashboard';
  }
  const mobDbText = $('#mob-db-text');
  const mobDbDot = $('#mob-db-dot');
  if (mobDbText) {
    mobDbText.textContent = sb ? 'Supabase Cloud' : 'Mode Lokal';
    if (mobDbDot) {
      mobDbDot.className = `w-2 h-2 rounded-full ${sb ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-400'}`;
    }
  }

  // 3. Mobile Bottom Nav Active State
  document.querySelectorAll('.bottom-nav .nav-item').forEach(item => {
    const navKey = item.dataset.nav;
    const isActive =
      (navKey === 'ringkasan' && page === 'ringkasan') ||
      (navKey === 'transaksi' && ['transaksi', 'pelanggan'].includes(page)) ||
      (navKey === 'pembelian' && page === 'pembelian') ||
      (navKey === 'stok' && ['aroma', 'bahan', 'botol', 'stokmenipis'].includes(page)) ||
      (navKey === 'perbandingan' && page === 'perbandingan') ||
      (navKey === 'menu' && !['ringkasan', 'transaksi', 'pelanggan', 'pembelian', 'aroma', 'bahan', 'botol', 'stokmenipis', 'perbandingan'].includes(page));
    item.classList.toggle('active', !!isActive);
  });

  // 4. Update Autocomplete Datalist
  $('#nm').innerHTML = [...C.names, ...D.bahan.map(b => b.nama), ...D.botol.map(b => b.nama)].map(x => '<option value="' + esc(x) + '">').join('');

  if (page == 'pengaturan') {
    $('#bar').innerHTML = '';
    return pg();
  }

  // 5. Top Bar (Header & Quick Export)
  const curTitle = NAV.find(n => n[0] == page)[1];
  const exportActions = ['pelanggan', 'stokmenipis'].includes(page) ? '' : `
    <div class="flex flex-wrap items-center gap-2">
      ${page === 'ringkasan' ? '' : `<button class="b text-xs py-2 px-3 bg-white border border-zinc-200 shadow-sm" onclick="xp([page],'x')"><span>Excel</span></button><button class="b text-xs py-2 px-3 bg-white border border-zinc-200 shadow-sm" onclick="xp([page],'p')"><span>PDF</span></button>`}
      <button class="b p text-xs py-2 px-3.5 shadow-sm" onclick="xp(ALL,'x')"><span>Ekspor Lengkap</span></button>
    </div>
  `;
  let barHtml = `
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div>
        <h1 class="text-xl sm:text-2xl font-extrabold text-zinc-900 tracking-tight">${esc(curTitle)}</h1>
        <p class="text-xs text-zinc-500 mt-0.5">Sistem Manajemen Stok & Kasir Penjualan JS Parfume</p>
      </div>
      ${exportActions}
    </div>
  `;

  // Sub-tabs for Inventory views
  if (['aroma', 'bahan', 'botol'].includes(page)) {
    barHtml += `
      <div class="flex bg-zinc-200/70 p-1 rounded-xl mb-6 text-xs font-semibold">
        <a href="#aroma" class="flex-1 py-2 text-center rounded-lg transition-all ${page == 'aroma' ? 'bg-white text-zinc-900 shadow-sm font-bold' : 'text-zinc-600 hover:text-zinc-900'}">Bibit Aroma</a>
        <a href="#bahan" class="flex-1 py-2 text-center rounded-lg transition-all ${page == 'bahan' ? 'bg-white text-zinc-900 shadow-sm font-bold' : 'text-zinc-600 hover:text-zinc-900'}">Bahan & Kemasan</a>
        <a href="#botol" class="flex-1 py-2 text-center rounded-lg transition-all ${page == 'botol' ? 'bg-white text-zinc-900 shadow-sm font-bold' : 'text-zinc-600 hover:text-zinc-900'}">Koleksi Botol</a>
      </div>
    `;
  }

  $('#bar').innerHTML = barHtml;

  if (page === 'pelanggan') {
    $('#view').innerHTML = renderCustomerHistory();
    return;
  }
  if (page === 'stokmenipis') {
    $('#view').innerHTML = renderStockReorder();
    return;
  }

  let h = '';

  // 6. DASHBOARD (Ringkasan POS) - Completely Redesigned, Modern & Non-AI-Slop!
  if (page == 'ringkasan') {
    const g = C.g;
    const lowStock = getLowStockItems();

    const recentTx = sortDateRecords(C.T || [], 'newest').slice(0, 4);
    const cashToday = dailyCashSummary();

    h = `
      <!-- KPI Metrics Row -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5 mb-6">
        <!-- Card 1: Omset -->
        <div class="card-box p-4 sm:p-5 flex flex-col justify-between">
          <div class="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">Total Omset</div>
          <div class="text-xl sm:text-2xl font-extrabold text-zinc-900 tracking-tight mt-1">${Rp(g.pend)}</div>
          <div class="text-xs text-zinc-500 mt-2 flex items-center gap-1.5">
            <span class="font-semibold text-zinc-700">${g.baru} pesanan</span> • <span>${g.botol} botol</span>
          </div>
        </div>

        <!-- Card 2: Laba Bersih -->
        <div class="card-box p-4 sm:p-5 flex flex-col justify-between">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">Laba Bersih</span>
            <span class="badge badge-paid text-[10px]">${g.pend ? ((g.bersih/g.pend)*100).toFixed(1) : 0}% Margin</span>
          </div>
          <div class="text-xl sm:text-2xl font-extrabold text-emerald-600 tracking-tight mt-1">${Rp(g.bersih)}</div>
          <div class="text-xs text-zinc-500 mt-2">Setelah tester & ops</div>
        </div>

        <!-- Card 3: Saldo Kas -->
        <button type="button" class="card-box p-4 sm:p-5 flex flex-col justify-between text-left w-full hover:border-zinc-400 transition-colors" data-a="cash-summary" aria-label="Buka rincian arus kas hari ini">
          <div class="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">Saldo Kas Bersih</div>
          <div class="text-xl sm:text-2xl font-extrabold text-zinc-900 tracking-tight mt-1">${Rp(g.saldo)}</div>
          <div class="text-xs text-zinc-500 mt-2">Hari ini: ${Rp(cashToday.net)} · Ketuk untuk rincian kas</div>
        </button>

        <!-- Card 4: Piutang -->
        <button id="unpaid-summary-card" type="button" class="card-box p-4 sm:p-5 flex flex-col justify-between text-left w-full ${g.belum > 0 ? 'border-rose-200 bg-rose-50/20 hover:border-rose-300' : 'hover:border-zinc-400'} transition-colors" aria-label="Buka daftar pelanggan belum dibayar">
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-bold ${g.belum > 0 ? 'text-rose-700' : 'text-zinc-400'} uppercase tracking-wider">Belum Dibayar</span>
            ${g.belum > 0 ? `<span class="badge badge-unpaid text-[10px]">${g.belumN || 0} Nota</span>` : ''}
          </div>
          <div class="text-xl sm:text-2xl font-extrabold ${g.belum > 0 ? 'text-rose-600' : 'text-zinc-900'} tracking-tight mt-1">${Rp(g.belum)}</div>
          <div class="text-xs text-zinc-500 mt-2">${g.belum > 0 ? 'Menunggu pelunasan' : 'Semua transaksi lunas'}</div>
        </button>
      </div>

      ${salesChart(C.T, D.pembelian)}

      <!-- Quick Action Bar -->
      <div class="card-box p-4 mb-6 bg-white flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <button class="b p text-xs font-bold py-2 px-4 shadow-sm" data-a="add" data-t="transaksi">
            ${ICONS.plus}
            <span>Catat Penjualan</span>
          </button>
          <button class="b text-xs font-semibold py-2 px-3.5" data-a="add" data-t="pembelian">
            <span>+ Belanja Bahan</span>
          </button>
          <a href="#stokmenipis" class="b text-xs font-semibold py-2 px-3.5 flex items-center">Belanja Ulang</a>
        </div>
        ${lowStock.length ? `
          <div class="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200">
            ${ICONS.alert}
            <span class="font-bold">${lowStock.length} barang menipis</span>
            <a href="#stokmenipis" class="underline ml-1 font-semibold">Buka daftar belanja</a>
          </div>
        ` : ''}
      </div>

      <!-- Visual Arus Kas Card -->
      <div class="card-box p-5 mb-6">
        <div class="flex items-center justify-between pb-3 mb-4 border-b border-zinc-100">
          <div>
            <h3 class="font-bold text-sm text-zinc-900">Ringkasan Arus Kas Masuk & Keluar</h3>
            <p class="text-xs text-zinc-400">Keseimbangan kas operasional toko secara aktual</p>
          </div>
          <span class="text-xs font-mono font-bold text-zinc-700">Saldo: ${Rp(g.saldo)}</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
          <div class="p-3.5 bg-zinc-50 rounded-xl border border-zinc-100">
            <div class="text-[11px] font-bold text-zinc-400 uppercase">Uang Masuk (Kas & Bank)</div>
            <div class="text-base font-extrabold text-zinc-900 mt-1">${Rp(g.masuk)}</div>
            <div class="text-[11px] text-zinc-500 mt-0.5">Cash: ${Rp(g.cash)} • Trf: ${Rp(g.trf)}</div>
          </div>
          <div class="p-3.5 bg-zinc-50 rounded-xl border border-zinc-100">
            <div class="text-[11px] font-bold text-zinc-400 uppercase">Pengeluaran Belanja Berjalan</div>
            <div class="text-base font-extrabold text-rose-600 mt-1">${Rp(g.belanja - g.mawal)}</div>
            <div class="text-[11px] text-zinc-500 mt-0.5">Bahan, botol & operasional toko</div>
          </div>
          <div class="p-3.5 bg-zinc-50 rounded-xl border border-zinc-100">
            <div class="text-[11px] font-bold text-zinc-400 uppercase">Total Piutang Belum Masuk</div>
            <div class="text-base font-extrabold text-amber-600 mt-1">${Rp(g.belum)}</div>
            <div class="text-[11px] text-zinc-500 mt-0.5">Pendapatan tertunda</div>
          </div>
        </div>

        <!-- Collapsible Detailed Accounting Breakdown -->
        <details class="text-xs">
          <summary class="cursor-pointer text-zinc-600 font-semibold py-1 hover:text-zinc-900 select-none">
            Lihat Rincian Akuntansi Lengkap
          </summary>
          <div class="mt-3 overflow-x-auto border rounded-xl">
            <table class="w-full text-left">
              <tbody>
                <tr><td>Harga standar barang</td><td class="text-right font-mono">${Rp(g.std)}</td></tr>
                <tr><td>Diskon penjualan</td><td class="text-right font-mono text-rose-600">-${Rp(g.dsk)}</td></tr>
                <tr><td>Modal pokok penjualan (HPP)</td><td class="text-right font-mono">${Rp(g.mod)}</td></tr>
                <tr><td>Biaya tester & sampel promosi</td><td class="text-right font-mono">${Rp(g.tes)}</td></tr>
                <tr><td>Biaya operasional lainnya</td><td class="text-right font-mono">${Rp(g.ops)}</td></tr>
                <tr class="font-bold bg-zinc-50"><td>LABA BERSIH OPERASIONAL</td><td class="text-right font-mono text-emerald-600">${Rp(g.bersih)}</td></tr>
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <!-- Recent Transactions Section -->
      <div class="mb-6">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-bold text-sm text-zinc-900">Transaksi Penjualan Terkini</h3>
          <a href="#transaksi" class="text-xs font-semibold text-zinc-600 hover:text-zinc-900 flex items-center gap-1">
            <span>Lihat Semua</span>
            ${ICONS.arrowRight}
          </a>
        </div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          ${recentTx.map(x => {
            const t = x.t;
            const isPaid = t.status === 'Sudah Dibayar';
            const badgeClass = isPaid ? 'badge-paid' : 'badge-pending';
            return `
              <div class="tx-card">
                <div class="flex items-center justify-between pb-2 border-b border-zinc-100 text-xs">
                  <span class="font-mono font-bold text-zinc-800">#${esc(t.nomor)} • ${esc(t.pelanggan)}</span>
                  <span class="badge ${badgeClass}"><span class="badge-dot"></span>${esc(t.status)}</span>
                </div>
                <div class="py-2 text-xs text-zinc-600 truncate font-medium">
                  ${esc(x.ket || '-')}
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-zinc-100 text-xs">
                  <span class="text-zinc-400">Laba: <b class="text-emerald-600">${Rp(x.laba)}</b></span>
                  <span class="font-extrabold text-zinc-900 font-mono">${Rp(x.pend)}</span>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;

    $('#view').innerHTML = h;
    return;
  }

  // 7. TRANSAKSI (Kasir View: Modern Segmented Controls, Search, Cards/Table Switch)
  if (page == 'transaksi') {
    const jenisTabs = ['Semua', 'Paket', 'Request', 'Bibit Saja', 'Botol Saja'];
    const statusTabs = ['Semua', 'Sudah Dibayar', 'Menunggu Konfirmasi', 'Belum Dibayar'];
    const activeFilters = [
      txFilterJenis !== 'Semua' ? txFilterJenis : '',
      txFilterStatus !== 'Semua' ? txFilterStatus : ''
    ].filter(Boolean);

    h += `
      <div class="card-box p-3 sm:p-4 mb-5">
        <div class="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div class="relative flex-1 min-w-0">
            <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              ${ICONS.search}
            </span>
            <input id="tx-search" class="i !pl-9 !py-2 text-xs" placeholder="Cari nama, nota, atau racikan" value="${esc(txSearchQuery)}" oninput="onTxSearch(this.value)">
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="b text-xs py-2 px-3 flex items-center gap-1.5" data-a="toggle-tx-filters" aria-expanded="${txFiltersOpen}">
              <span>Filter</span>
              ${activeFilters.length ? `<span class="w-5 h-5 rounded-full bg-zinc-900 text-white text-[10px] inline-flex items-center justify-center">${activeFilters.length}</span>` : ''}
              <span class="text-zinc-400">${txFiltersOpen ? '−' : '+'}</span>
            </button>
            <label class="sr-only" for="tx-sort-order">Urutkan transaksi</label>
            <select id="tx-sort-order" class="i !w-auto !py-2 text-xs" aria-label="Urutkan transaksi" onchange="setRecordSortOrder(this.value)">
              <option value="newest" ${recordSortOrder === 'newest' ? 'selected' : ''}>Terbaru</option>
              <option value="oldest" ${recordSortOrder === 'oldest' ? 'selected' : ''}>Terlama</option>
            </select>
            <div class="seg-group" role="group" aria-label="Tampilan transaksi">
              <button class="seg-btn ${txViewMode == 'cards' ? 'active' : ''}" onclick="setTxView('cards')">Kartu</button>
              <button class="seg-btn ${txViewMode == 'table' ? 'active' : ''}" onclick="setTxView('table')">Tabel</button>
            </div>
            <a href="#pelanggan" class="px-2 py-2 text-xs font-semibold text-zinc-500 hover:text-zinc-900">Pelanggan</a>
            <button class="b p text-xs font-bold py-2 px-3.5 shadow-sm" data-a="add" data-t="transaksi">
              ${ICONS.plus}
              <span>Transaksi Baru</span>
            </button>
          </div>
        </div>
        ${activeFilters.length ? `
          <div class="flex items-center justify-between gap-2 mt-2 text-[11px] text-zinc-500">
            <span>Filter aktif: ${activeFilters.map(esc).join(' · ')}</span>
            <button type="button" class="font-semibold hover:text-zinc-900" data-a="reset-tx-filters">Reset</button>
          </div>
        ` : ''}
        <div class="${txFiltersOpen ? 'grid' : 'hidden'} sm:grid-cols-2 gap-4 mt-3 pt-3 border-t border-zinc-100">
          <div>
            <div class="text-[11px] font-semibold text-zinc-500 mb-1.5">Jenis transaksi</div>
            <div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter jenis transaksi">
              ${jenisTabs.map(j => `
                <button class="px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${txFilterJenis === j ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'}" aria-pressed="${txFilterJenis === j}" onclick="setTxFilterJenis('${j}')">${j}</button>
              `).join('')}
            </div>
          </div>
          <div>
            <div class="text-[11px] font-semibold text-zinc-500 mb-1.5">Status pembayaran</div>
            <div class="flex flex-wrap gap-1.5" role="group" aria-label="Filter status pembayaran">
              ${statusTabs.map(s => `
                <button class="px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${txFilterStatus === s ? 'bg-zinc-900 text-white' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'}" aria-pressed="${txFilterStatus === s}" onclick="setTxFilterStatus('${s}')">${s}</button>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    const filteredTx = filterTransactions(C.T);
    if (txViewMode == 'cards') {
      h += renderTxCards(filteredTx);
      $('#view').innerHTML = h;
      return;
    }
    if (filteredTx.length) V.transaksi({ ...C, T: filteredTx }).forEach((s, k) => (h += tbl(s, k)));
    else h += emptyTransactions();
    $('#view').innerHTML = h;
    return;
  }

  // 8. Other standard views
  if (page === 'pembelian') {
    h += `
      <div class="flex justify-end mb-3">
        <label class="flex items-center gap-2 text-xs font-semibold text-zinc-600">
          Urutkan
          <select class="i !w-auto !py-2 text-xs" aria-label="Urutkan belanja" onchange="setRecordSortOrder(this.value)">
            <option value="newest" ${recordSortOrder === 'newest' ? 'selected' : ''}>Terbaru</option>
            <option value="oldest" ${recordSortOrder === 'oldest' ? 'selected' : ''}>Terlama</option>
          </select>
        </label>
      </div>
    `;
  }
  V[page](C).forEach((s, k) => (h += tbl(s, k)));
  $('#view').innerHTML = h;
}

/**
 * Filter & Search Handlers for Transactions
 */
window.onTxSearch = function(q) {
  txSearchQuery = q;
  render();
  const search = $('#tx-search');
  if (search) {
    search.focus();
    search.setSelectionRange(q.length, q.length);
  }
};

window.setTxFilterJenis = function(jenis) {
  txFilterJenis = jenis;
  render();
};

window.setTxFilterStatus = function(status) {
  txFilterStatus = status;
  render();
};

window.setTxView = function(mode) {
  txViewMode = mode;
  localStorage.setItem('txViewMode', mode);
  render();
};

window.setRecordSortOrder = function(order) {
  recordSortOrder = order === 'oldest' ? 'oldest' : 'newest';
  localStorage.setItem('recordSortOrder', recordSortOrder);
  render();
};

/**
 * Export Document to Excel or PDF
 */
function xp(pgs, m) {
  const st = today();
  const nm = pgs.length > 1 ? 'Laporan_Lengkap' : pgs[0];
  const fr = s => s.r.map(r => s.kv ? [r[0], fmt(r[1], r[2])] : r.map((v, j) => fmt(v, (s.ty || [])[j])));

  if (m == 'x') {
    const wb = XLSX.utils.book_new();
    pgs.forEach(p => {
      const a = [];
      V[p](C).forEach(s => a.push([s.t], s.h, ...s.r.map(r => s.kv ? [r[0], r[1]] : r), []));
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a), p.slice(0, 31));
    });
    XLSX.writeFile(wb, 'JS_Parfume_' + nm + '_' + st + '.xlsx');
  } else {
    const d = new jspdf.jsPDF('l', 'pt', 'a4');
    d.setFontSize(14);
    d.text('JS Parfume - ' + (pgs.length > 1 ? 'Laporan Lengkap' : NAV.find(n => n[0] == pgs[0])[1]) + ' (' + st + ')', 30, 35);
    pgs.forEach(p => {
      const ss = V[p](C);
      ss.forEach(s => d.autoTable({
        startY: d.lastAutoTable ? d.lastAutoTable.finalY + 14 : 50,
        head: [[{ content: NAV.find(n => n[0] == p)[1] + ' - ' + s.t, colSpan: s.h.length, styles: { fillColor: [24, 24, 27] } }], s.h],
        body: fr(s),
        styles: { fontSize: 7, font: 'helvetica' },
        headStyles: { fillColor: [24, 24, 27] }
      }));
    });
    d.save('JS_Parfume_' + nm + '_' + st + '.pdf');
  }
}

/**
 * Modal Toggle
 */
const md = on => {
  $('#modal').classList.toggle('hidden', !on);
  $('#modal').classList.toggle('flex', on);
  if (on) document.body.style.overflow = 'hidden';
  else document.body.style.overflow = '';
};

/**
 * Default Values for New Entries
 */
const def = t =>
  t == 'transaksi' ? { nomor: Math.max(0, ...D.transaksi.map(x => N(x.nomor))) + 1, tgl: today(), jenis: 'Paket', status: D.settings.defaultStatus || 'Sudah Dibayar', metode: D.settings.defaultMetode || 'Transfer', jumlah: 1 } :
  t == 'pembelian' ? { tgl: today(), kategori: 'Bibit' } :
  t == 'pemakaian' ? { tgl: today(), perlu: OPT.perlu[0], jumlah: 1 } : t == 'aroma' ? {} : {};

function transactionOrderMarkup(index, r = {}) {
  const field = key => `${key}_${index}`;
  const kinds = [
    ['Paket', ICONS.package, 'Paket Jadi'],
    ['Request', ICONS.beaker, 'Racikan Bebas'],
    ['Bibit Saja', ICONS.droplet, 'Bibit Murni'],
    ['Botol Saja', ICONS.bottle, 'Botol Saja']
  ];
  return `
    <section class="tx-order p-3.5 bg-zinc-50 rounded-xl border border-zinc-200/80" data-order-index="${index}">
      <div class="flex items-center justify-between gap-2 mb-2">
        <h4 class="tx-order-title text-xs font-bold text-zinc-700 uppercase tracking-wider">Order ${index + 1}</h4>
        ${index ? `<button type="button" class="b r text-[11px] py-1 px-2" data-a="remove-tx-order">Hapus order</button>` : ''}
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
        ${kinds.map(([jenis, icon, label]) => `
          <button type="button" class="type-card ${r.jenis === jenis ? 'active' : ''}" onclick="switchJenis('${jenis}', ${index})">
            ${icon}<span class="mt-1">${label}</span>
          </button>
        `).join('')}
      </div>
      <input type="hidden" name="${field('jenis')}" value="${esc(r.jenis || 'Paket')}">
      <div id="tx-dynamic-section-${index}" class="space-y-3"></div>
      <div id="tx-tester-section-${index}" class="mt-3"></div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
        <label class="block"><span class="text-xs font-semibold text-zinc-600 block mb-1">Diskon (Rp)</span><input name="${field('diskon')}" class="i text-xs font-mono" type="number" placeholder="0" value="${esc(r.diskon ?? '')}" oninput="updateLiveCalc()"></label>
        <label class="block"><span class="text-xs font-semibold text-zinc-600 block mb-1">Harga Jual Aktual (Rp)</span><input name="${field('harga_aktual')}" class="i text-xs font-mono" type="number" placeholder="Otomatis sistem" value="${esc(r.harga_aktual ?? '')}" oninput="updateLiveCalc()"></label>
        <label class="block"><span class="text-xs font-semibold text-zinc-600 block mb-1">Ongkir Ditagih (Rp)</span><input name="${field('ongkir_tagih')}" class="i text-xs font-mono" type="number" placeholder="0" value="${esc(r.ongkir_tagih ?? '')}"></label>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
        <label class="block"><span class="text-xs font-semibold text-zinc-600 block mb-1">Biaya Admin Pesanan (Rp)</span><input name="${field('order_fee')}" class="i text-xs font-mono" type="number" value="${esc(r.order_fee ?? '')}"></label>
        <label class="block"><span class="text-xs font-semibold text-zinc-600 block mb-1">Ongkir Kurir (Rp)</span><input name="${field('ongkir_kurir')}" class="i text-xs font-mono" type="number" value="${esc(r.ongkir_kurir ?? '')}"></label>
      </div>
      <label class="block mt-3"><span class="text-xs font-semibold text-zinc-600 block mb-1">Catatan Order (opsional)</span><input name="${field('catatan')}" class="i text-xs" placeholder="Keterangan botol atau aroma khusus..." value="${esc(r.catatan ?? '')}"></label>
    </section>
  `;
}

function addTransactionOrder(initialValues = {}) {
  const list = $('#tx-orders');
  if (!list) return;
  const indices = [...list.querySelectorAll('.tx-order')].map(section => N(section.dataset.orderIndex));
  const index = indices.length ? Math.max(...indices) + 1 : 0;
  const initial = { jenis: 'Paket', jumlah: 1, ...initialValues };
  list.insertAdjacentHTML('beforeend', transactionOrderMarkup(index, initial));
  renderTxDynamicFields(index, initial.jenis, initial);
  updateLiveCalc();
}

/**
 * Modern Kasir Form & Modal Controller (Native Boutique App Feel)
 */
function form(t, id, initialValues) {
  const r = id ? D[t].find(o => o.id == id) : { ...def(t), ...(initialValues || {}) };
  const f = $('#f');
  f.dataset.t = t;
  f.dataset.id = id || '';

  // 1. FORM TRANSAKSI: Smart Boutique POS
  if (t === 'transaksi') {
    const curJenis = r.jenis || 'Paket';
    const isEdit = !!id;
    let transactionOrders = [];
    if (isEdit) {
      transactionOrders = D.transaksi.filter(order =>
        String(order.nomor) === String(r.nomor) &&
        String(order.pelanggan || '').trim().toLocaleLowerCase('id-ID') === String(r.pelanggan || '').trim().toLocaleLowerCase('id-ID')
      );
    } else if (Array.isArray(r.orders) && r.orders.length) {
      transactionOrders = r.orders;
    }
    if (!transactionOrders.length) transactionOrders = [r];
    transactionOrders = transactionOrders.map(order => ({ ...order }));
    const orderMarkup = transactionOrders.map((order, index) => transactionOrderMarkup(index, order)).join('');

    f.innerHTML = `
      <div class="sm:hidden w-10 h-1 bg-zinc-300 rounded-full mx-auto mb-4"></div>
      <div class="flex items-center justify-between pb-3 mb-4 border-b border-zinc-100">
        <div>
          <h3 class="font-bold text-lg text-zinc-900 tracking-tight">${isEdit ? 'Ubah Transaksi #' + r.nomor : 'Kasir Transaksi Baru'}</h3>
          <p class="text-xs text-zinc-400 mt-0.5">Tambahkan satu atau beberapa order untuk pelanggan yang sama</p>
        </div>
        <button type="button" class="w-8 h-8 rounded-full bg-zinc-100 hover:bg-zinc-200 flex items-center justify-center text-zinc-500 font-bold transition-all" data-a="x">✕</button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <div>
          <label class="text-xs font-semibold text-zinc-600 block mb-1">No. Nota</label>
          <input name="nomor" class="i text-sm font-bold font-mono" type="number" value="${esc(r.nomor ?? '')}" required>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-600 block mb-1">Tanggal</label>
          <input name="tgl" class="i text-sm" type="date" value="${esc(r.tgl ?? today())}" required>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-600 block mb-1">Nama Pelanggan</label>
          <input name="pelanggan" class="i text-sm font-semibold" placeholder="Nama customer..." value="${esc(r.pelanggan ?? '')}" required>
        </div>
      </div>
      <div id="tx-orders" class="space-y-3">${orderMarkup}</div>
      <button type="button" class="b text-xs font-semibold py-2 px-3 mb-4" data-a="add-tx-order">${ICONS.plus}<span>Tambah Order</span></button>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
        <div>
          <label class="text-xs font-semibold text-zinc-600 block mb-1">Status Pembayaran</label>
          <select name="status" class="i text-xs font-bold" required>
            ${OPT.status.map(s => `<option ${(s == r.status) ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-600 block mb-1">Metode Pembayaran</label>
          <select name="metode" class="i text-xs font-bold">
            ${OPT.metode.map(m => `<option ${(m == r.metode) ? 'selected' : ''}>${m || '-- Belum Ditentukan --'}</option>`).join('')}
          </select>
        </div>
      </div>
      <div id="tx-live-calc" class="p-4 bg-zinc-950 text-white rounded-xl mb-5 flex items-center justify-between gap-3 shadow-sm">
        <div>
          <div class="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Total Tagihan Semua Order</div>
          <div id="calc-std" class="text-xl font-extrabold font-mono mt-0.5 text-white">Rp 0</div>
        </div>
        <div class="text-right">
          <div class="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Estimasi Laba Bersih</div>
          <div id="calc-laba" class="text-lg font-bold font-mono text-emerald-400 mt-0.5">Rp 0</div>
        </div>
      </div>
      <div class="flex items-center gap-2.5 justify-end pt-1">
        <button type="button" class="b py-2.5 px-5 text-xs font-semibold" data-a="x">Batal</button>
        <button class="b p py-2.5 px-6 font-bold text-xs">Simpan Transaksi</button>
      </div>
    `;

    transactionOrders.forEach((order, index) => {
      renderTxDynamicFields(index, order.jenis || curJenis, order);
    });
    md(true);
    updateLiveCalc();
    return;
  }

  // 2. FORM FOR OTHER TABLES
  let h = `
    <div class="sm:hidden w-10 h-1 bg-zinc-300 rounded-full mx-auto mb-4"></div>
    <div class="flex items-center justify-between pb-3 mb-4 border-b border-zinc-100">
      <h3 class="font-bold text-base text-zinc-900 tracking-tight">${id ? 'Ubah Data' : 'Tambah Data Baru'}</h3>
      <button type="button" class="w-8 h-8 rounded-full bg-zinc-100 flex items-center justify-center text-zinc-500 font-bold" data-a="x">✕</button>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
  `;

  F[t].forEach(([k, l, ty, o]) => {
    const v = r[k] ?? '';
    let i;
    if (['sel', 'selbot', 'selaro', 'selbot2'].includes(ty)) {
      const L = ty == 'sel' ? o : ['', ...(ty == 'selaro' ? C.names : ty == 'selbot' ? D.botol.map(b => b.nama) : [...D.botol.map(b => b.nama), C.R.tester])];
      i = '<select name="' + k + '" class="i text-xs font-semibold">' + L.map(x => '<option' + (x == v ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>';
    } else {
      i = '<input name="' + k + '" class="i text-xs" type="' + (ty == 'date' ? 'date' : ty == 'num' ? 'number" step="any' : 'text') + '" value="' + esc(v) + '"' + (ty == 'dl' ? ' list="nm"' : '') + '>';
    }
    h += '<label class="block"><span class="text-xs font-semibold text-zinc-600 block mb-1">' + l + '</span>' + i + '</label>';
  });

  f.innerHTML = h + '</div><div class="flex gap-2.5 mt-5 justify-end pt-2"><button type="button" class="b py-2.5 px-5 text-xs font-semibold" data-a="x">Batal</button><button class="b p py-2.5 px-6 font-bold text-xs">Simpan Data</button></div>';
  md(true);
}

function openAromaPriceForm(name) {
  const f = $('#f');
  f.dataset.t = 'aroma-price';
  f.dataset.id = '';
  f.dataset.aromaName = name;
  f.innerHTML = `
    <div class="flex items-center justify-between pb-3 mb-4 border-b border-zinc-100">
      <div><h2 class="text-base font-bold text-zinc-900">Harga Jual Bibit</h2><p class="text-xs text-zinc-500">${esc(name)}</p></div>
      <button type="button" class="b text-xs py-1.5 px-2.5" data-a="x" aria-label="Tutup">Tutup</button>
    </div>
    <label class="text-xs font-semibold text-zinc-600 block mb-1">Harga per ml (Rp)</label>
    <input class="i text-sm font-mono" name="harga" type="number" min="0" step="any" value="${window.priceForAroma(D.settings, name)}" required>
    <p class="text-[11px] text-zinc-500 mt-2">Harga khusus ini hanya berlaku untuk aroma ${esc(name)}.</p>
    <div class="flex justify-end pt-4"><button class="b p py-2 px-5 font-bold text-xs">Simpan Harga</button></div>
  `;
  md(true);
}

/**
 * Render Dynamic Form Fields Based on Transaction Type
 */
function renderTxDynamicFields(index, jenis, r = {}) {
  const field = key => `${key}_${index}`;
  const dyn = $(`#tx-dynamic-section-${index}`);
  if (!dyn) return;

  const botolOptions = D.botol.map(b => `<option value="${esc(b.nama)}" ${(b.nama == r.botol) ? 'selected' : ''}>${esc(b.nama)} (${b.ukuran ? b.ukuran + 'ml • ' : ''}Rp ${Math.round(b.harga_jual || 0).toLocaleString('id-ID')})</option>`).join('');
  const aromaOptions = ['<option value="">-- Pilih Varian Aroma --</option>', ...C.names.map(a => `<option value="${esc(a)}" ${(a == r.a1) ? 'selected' : ''}>${esc(a)}</option>`)].join('');
  const testerWrap = $(`#tx-tester-section-${index}`);
  if (testerWrap) {
    const testerAroma = getTesterAroma(r);
    const noTester = testerDeclined(r);
    testerWrap.innerHTML = jenis === 'Botol Saja' ? '' : `
      <label class="block">
        <span class="text-xs font-semibold text-zinc-700 block mb-1">Tester Gratis</span>
        <select name="${field('testerAroma')}" class="i text-xs font-semibold" onchange="updateLiveCalc()" required>
          <option value="">-- Pilih tester --</option>
          <option value="__none__" ${noTester ? 'selected' : ''}>Tanpa tester gratis</option>
          ${C.names.map(name => `<option value="${esc(name)}" ${name === testerAroma ? 'selected' : ''}>${esc(name)}</option>`).join('')}
        </select>
        <span class="text-[11px] text-zinc-500">Jika tidak meminta tester, stok tester dan bibit tester tidak akan dikurangi.</span>
      </label>
    `;
  }

  // 1. KASUS BOTOL SAJA (Ultra-Simple)
  if (jenis === 'Botol Saja') {
    dyn.innerHTML = `
      <div class="flex items-center gap-1.5 text-xs font-bold text-zinc-800 uppercase tracking-wider mb-2">
        ${ICONS.bottle}
        <span>Pembelian Botol Saja</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="sm:col-span-2">
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Pilih Seri Botol</label>
          <select name="${field('botol')}" class="i text-xs font-semibold" onchange="updateLiveCalc()" required>
            <option value="">-- Pilih Seri Botol --</option>
            ${botolOptions}
          </select>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Jumlah (pcs)</label>
          <div class="flex items-center gap-2">
            <button type="button" class="stepper-btn" onclick="stepVal('inp-jml-${index}', -1)">-</button>
            <input id="inp-jml-${index}" name="${field('jumlah')}" class="i text-xs font-extrabold font-mono text-center" type="number" min="1" value="${esc(r.jumlah || 1)}" oninput="updateLiveCalc()" required>
            <button type="button" class="stepper-btn" onclick="stepVal('inp-jml-${index}', 1)">+</button>
          </div>
        </div>
      </div>
      <p class="text-[11px] text-zinc-500 mt-2">Hanya menjual botol kosong. Stok botol otomatis berkurang tanpa memotong bibit/alkohol.</p>
    `;
    return;
  }

  // 2. KASUS BIBIT SAJA
  if (jenis === 'Bibit Saja') {
    dyn.innerHTML = `
      <div class="flex items-center gap-1.5 text-xs font-bold text-zinc-800 uppercase tracking-wider mb-2">
        ${ICONS.droplet}
        <span>Bibit Murni Tanpa Campuran</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Pilihan Aroma</label>
          <select name="${field('a1')}" class="i text-xs font-semibold" onchange="updateLiveCalc()" required>
            ${aromaOptions}
          </select>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Isi Bibit (ml)</label>
          <input name="${field('isi')}" class="i text-xs font-bold font-mono" type="number" step="any" placeholder="ml bibit..." value="${esc(r.isi || r.m1 || '')}" oninput="updateLiveCalc()" required>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Botol (opsional)</label>
          <select name="${field('botol')}" class="i text-xs font-semibold" onchange="updateLiveCalc()">
            <option value="">-- Tanpa botol --</option>
            ${botolOptions}
          </select>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Jumlah Porsi</label>
          <input name="${field('jumlah')}" class="i text-xs font-bold font-mono text-center" type="number" min="1" value="${esc(r.jumlah || 1)}" oninput="updateLiveCalc()">
        </div>
      </div>
    `;
    return;
  }

  // 3. KASUS PAKET JADI
  if (jenis === 'Paket') {
    const paketSizes = D.settings.paket || [];
    dyn.innerHTML = `
      <div class="flex items-center gap-1.5 text-xs font-bold text-zinc-800 uppercase tracking-wider mb-2">
        ${ICONS.package}
        <span>Paket Lengkap (Parfum Siap Pakai)</span>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div class="sm:col-span-2">
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Pilih Botol</label>
          <select name="${field('botol')}" class="i text-xs font-semibold" onchange="updateLiveCalc()" required>
            <option value="">-- Pilih Botol --</option>
            ${botolOptions}
          </select>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Jumlah Botol</label>
          <div class="flex items-center gap-2">
            <button type="button" class="stepper-btn" onclick="stepVal('inp-jml-${index}', -1)">-</button>
            <input id="inp-jml-${index}" name="${field('jumlah')}" class="i text-xs font-bold font-mono text-center" type="number" min="1" value="${esc(r.jumlah || 1)}" oninput="updateLiveCalc()">
            <button type="button" class="stepper-btn" onclick="stepVal('inp-jml-${index}', 1)">+</button>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-zinc-200">
        <div>
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Ukuran Paket</label>
          <select name="${field('isi')}" class="i text-xs font-bold" onchange="updateLiveCalc()">
            ${paketSizes.map(p => `<option value="${p.ml}" ${(r.isi == p.ml) ? 'selected' : ''}>Ukuran ${p.ml}ml • Rp ${Math.round(p.harga).toLocaleString('id-ID')}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="text-xs font-semibold text-zinc-700 block mb-1">Varian Aroma</label>
          <select name="${field('a1')}" class="i text-xs font-semibold" required>
            ${aromaOptions}
          </select>
        </div>
      </div>
    `;
    return;
  }

  // 4. KASUS REQUEST (Racikan Bebas)
  dyn.innerHTML = `
    <div class="flex items-center gap-1.5 text-xs font-bold text-zinc-800 uppercase tracking-wider mb-2">
      ${ICONS.beaker}
      <span>Request Racikan Bebas</span>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div class="sm:col-span-2">
        <label class="text-xs font-semibold text-zinc-700 block mb-1">Jenis Botol</label>
        <select name="${field('botol')}" class="i text-xs font-semibold" onchange="onReqBotolChange(this, ${index}); updateLiveCalc()" required>
          <option value="">-- Pilih Botol --</option>
          ${botolOptions}
        </select>
      </div>
      <div>
        <label class="text-xs font-semibold text-zinc-700 block mb-1">Jumlah Botol</label>
        <input name="${field('jumlah')}" class="i text-xs font-bold font-mono text-center" type="number" min="1" value="${esc(r.jumlah || 1)}" oninput="updateLiveCalc()">
      </div>
    </div>

    <div id="tx-bawa-sendiri-wrap-${index}" class="${r.botol == 'Bawa Sendiri' ? '' : 'hidden'}">
      <label class="text-xs font-semibold text-zinc-700 block mb-1">Ukuran Botol Bawa Sendiri (ml)</label>
      <input name="${field('botol_sendiri')}" class="i text-xs font-mono" type="number" placeholder="ml botol..." value="${esc(r.botol_sendiri || '')}" oninput="updateLiveCalc()">
    </div>

    <div class="pt-3 border-t border-zinc-200">
      <div class="text-xs font-bold text-zinc-800 mb-2">Formulasi Bibit & Alkohol</div>
      <div class="grid grid-cols-3 gap-3 mb-2.5">
        <div class="col-span-2">
          <label class="text-[11px] font-semibold text-zinc-500 block mb-1">Aroma Utama (Aroma 1)</label>
          <select name="${field('a1')}" class="i text-xs font-semibold">
            ${aromaOptions}
          </select>
        </div>
        <div>
          <label class="text-[11px] font-semibold text-zinc-500 block mb-1">Bibit (ml)</label>
          <input name="${field('m1')}" class="i text-xs font-bold font-mono" type="number" step="any" placeholder="0" value="${esc(r.m1 ?? '')}" oninput="updateLiveCalc()">
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div>
          <label class="text-[11px] font-semibold text-zinc-500 block mb-1">Alkohol (ml)</label>
          <input name="${field('alkohol')}" class="i text-xs font-mono" type="number" step="any" placeholder="ml..." value="${esc(r.alkohol ?? '')}" oninput="updateLiveCalc()">
        </div>
        <div>
          <label class="text-[11px] font-semibold text-zinc-500 block mb-1">Fixative (ml)</label>
          <input name="${field('fix')}" class="i text-xs font-mono" type="number" step="any" placeholder="ml..." value="${esc(r.fix ?? '')}">
        </div>
      </div>

      <!-- Optional Aroma Mix 2-5 -->
      <details class="mt-3 text-xs">
        <summary class="cursor-pointer text-zinc-700 font-semibold py-1 select-none">+ Campur Varian Aroma 2 s/d 5 (opsional)</summary>
        <div class="space-y-2 mt-2 p-3 bg-white rounded-xl border border-zinc-200">
          ${[2, 3, 4, 5].map(i => `
            <div class="grid grid-cols-3 gap-2">
              <div class="col-span-2">
                <select name="${field('a' + i)}" class="i text-xs">
                  <option value="">Aroma ${i} (opsional)</option>
                  ${C.names.map(a => `<option value="${esc(a)}" ${(a == r['a' + i]) ? 'selected' : ''}>${esc(a)}</option>`).join('')}
                </select>
              </div>
              <div>
                <input name="${field('m' + i)}" class="i text-xs font-mono" type="number" step="any" placeholder="ml..." value="${esc(r['m' + i] ?? '')}" oninput="updateLiveCalc()">
              </div>
            </div>
          `).join('')}
        </div>
      </details>
    </div>
  `;
}

function withTesterNote(note, aroma) {
  const lines = String(note || '').split(/\r?\n/).filter(line => !/^Tester aroma:\s*/i.test(line));
  if (aroma === '__none__') lines.push('Tester aroma: Tidak meminta tester');
  else if (aroma) lines.push(`Tester aroma: ${aroma}`);
  return lines.join('\n').trim() || null;
}

/**
 * Stepper Value Helper
 */
window.stepVal = function(id, delta) {
  const inp = document.getElementById(id);
  if (!inp) return;
  const cur = parseInt(inp.value, 10) || 1;
  const next = Math.max(1, cur + delta);
  inp.value = next;
  updateLiveCalc();
};

/**
 * Switch Jenis Handler
 */
window.switchJenis = function(jenis, index) {
  const section = document.querySelector(`.tx-order[data-order-index="${index}"]`);
  const inp = section?.querySelector(`[name="jenis_${index}"]`);
  if (inp) inp.value = jenis;
  section?.querySelectorAll('.type-card').forEach(card => {
    card.classList.toggle('active', card.textContent.includes(
      jenis === 'Paket' ? 'Paket Jadi' :
      jenis === 'Request' ? 'Racikan Bebas' :
      jenis === 'Bibit Saja' ? 'Bibit Murni' : 'Botol Saja'
    ));
  });
  renderTxDynamicFields(index, jenis);
  updateLiveCalc();
};

window.onReqBotolChange = function(input, index) {
  const wrap = $(`#tx-bawa-sendiri-wrap-${index}`);
  if (wrap) wrap.classList.toggle('hidden', input.value !== 'Bawa Sendiri');
};

/**
 * Real-Time POS Live Calculation
 */
window.updateLiveCalc = function() {
  const f = $('#f');
  if (!f || f.dataset.t !== 'transaksi') return;

  const d = Object.fromEntries(new FormData(f));
  let total = 0;
  let profit = 0;
  f.querySelectorAll('.tx-order').forEach(section => {
    const index = section.dataset.orderIndex;
    const value = key => d[`${key}_${index}`] ?? '';
    const jns = value('jenis') || 'Paket';
    const jml = N(value('jumlah')) || 1;
    const bo = value('botol');
    const botolData = D.botol.find(b => b.nama == bo) || {};
    const botolHarga = N(botolData.harga_jual);
    const botolModal = N(botolData.m || C?.Bt?.[bo]?.m);
    let std = 0;
    let modEst = 0;

    if (jns === 'Botol Saja') {
      std = jml * botolHarga;
      modEst = jml * botolModal;
    } else if (jns === 'Bibit Saja') {
      const ml = N(value('isi'));
      std = jml * (ml * window.priceForAroma(D.settings, value('a1')) + botolHarga);
      modEst = jml * (ml * N(C?.avg || 0) + botolModal);
    } else if (jns === 'Paket') {
      const ml = N(value('isi'));
      const pr = (D.settings.paket.find(p => N(p.ml) == ml) || {}).harga || 0;
      const hb = D.settings.paketBotol == 'Ya' ? 0 : jml * botolHarga;
      std = jml * pr + hb;
      modEst = jml * (ml * N(C?.avg || 0) * 0.75 + botolModal);
    } else {
      const blendMl = [1, 2, 3, 4, 5].reduce((sum, i) => sum + N(value('m' + i)), 0);
      const alk = N(value('alkohol'));
      const bibitHarga = [1, 2, 3, 4, 5].reduce((sum, i) => sum + N(value('m' + i)) * window.priceForAroma(D.settings, value('a' + i)), 0);
      std = jml * (bibitHarga + alk * 200 + botolHarga);
      modEst = blendMl * N(C?.avg || 0) + jml * botolModal;
    }

    const tester = value('testerAroma');
    if (tester && tester !== '__none__' && jns !== 'Botol Saja') {
      modEst += N(D.settings.testerQty) * N(C?.Bh?.[D.settings.ref.tester]?.m);
      modEst += N(D.settings.testerQty) * N(D.settings.testerMl) * N(C?.A?.find(a => a.n === tester)?.m);
    }
    const dsk = N(value('diskon'));
    const pend = (!E(value('harga_aktual')) ? N(value('harga_aktual')) : std - dsk) +
      N(value('ongkir_tagih')) + N(value('order_fee'));
    total += pend;
    profit += pend - modEst - N(value('ongkir_kurir') || value('ongkir_tagih'));
  });

  const stdEl = $('#calc-std');
  const labaEl = $('#calc-laba');
  if (stdEl) stdEl.textContent = Rp(total);
  if (labaEl) {
    labaEl.textContent = Rp(profit);
    labaEl.className = `text-lg font-bold font-mono mt-0.5 ${profit >= 0 ? 'text-emerald-400' : 'text-rose-400'}`;
  }
};

/**
 * Settings & Supabase Configuration Page
 */
function packageRowMarkup(p, i) {
  return `
    <div class="package-row grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-xl border border-zinc-200 p-3" data-package-index="${i}">
      <label class="block">
        <span class="text-[11px] font-semibold text-zinc-600 block mb-1">Isi (ml)</span>
        <input class="i text-xs font-mono" name="pk_ml${i}" data-package-field="ml" type="number" min="0.1" step="any" value="${esc(p.ml ?? '')}" required>
      </label>
      <label class="block">
        <span class="text-[11px] font-semibold text-zinc-600 block mb-1">Harga (Rp)</span>
        <input class="i text-xs font-mono" name="pk_h${i}" data-package-field="harga" type="number" min="1" step="1" value="${esc(p.harga ?? '')}" required>
      </label>
      <button type="button" class="b r px-2.5" data-a="remove-package" aria-label="Hapus paket ${i + 1}">${ICONS.trash}</button>
    </div>
  `;
}

function renumberPackageRows(list) {
  list.querySelectorAll('.package-row').forEach((row, i) => {
    row.dataset.packageIndex = i;
    row.querySelector('[data-package-field="ml"]').name = `pk_ml${i}`;
    row.querySelector('[data-package-field="harga"]').name = `pk_h${i}`;
    row.querySelector('button').setAttribute('aria-label', `Hapus paket ${i + 1}`);
  });
}

function pg() {
  const S = D.settings;
  const R = S.ref;
  const bn = D.bahan.map(b => b.nama);
  const activePanel = ['formula', 'cloud', 'operational'].includes(settingsPanel) ? settingsPanel : 'formula';
  const lb = (l, i) => '<label class="block"><span class="text-xs font-semibold text-zinc-700 block mb-1">' + l + '</span>' + i + '</label>';
  const sel = (k, l, o, v) => lb(l, '<select name="' + k + '" class="i text-xs font-semibold">' + o.map(x => '<option' + (x == v ? ' selected' : '') + '>' + esc(x) + '</option>').join('') + '</select>');
  const num = (k, l, v) => lb(l, '<input class="i text-xs font-mono" type="number" step="any" name="' + k + '" value="' + v + '">');
  const panelButton = (key, label) => `<button type="button" class="b text-xs py-2 px-3 ${activePanel === key ? 'p font-bold' : ''}" data-a="settings-panel" data-panel="${key}" aria-pressed="${activePanel === key}">${label}</button>`;

  const formulaPanel = `
    <div class="card-box p-5 sm:p-7">
        <h2 class="text-base font-bold text-zinc-900 tracking-tight mb-1">Formula Standar & Harga Toko</h2>
        <p class="text-xs text-zinc-400 mb-5">Atur harga default bibit, komposisi paket, dan batas stok menipis. Harga khusus tiap aroma dapat diubah dari halaman Stok Bibit Aroma.</p>

        <form id="ps" class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          ${[
            ['hargaBibit', 'Harga jual bibit default (Rp/ml)', S.hargaBibit],
            ['pBibit', '% Bibit paket', S.pBibit * 100],
            ['pAlk', '% Alkohol paket', S.pAlk * 100],
            ['pFix', '% Fixative paket', S.pFix * 100],
            ['testerQty', 'Tester bonus / beli (pcs)', S.testerQty],
            ['testerMl', 'Bibit per tester (ml)', S.testerMl],
            ['plastikQty', 'Plastik / beli (pcs)', S.plastikQty],
            ['batasMenipis', 'Batas MENIPIS (% awal)', S.batasMenipis * 100],
            ['stickerPerBotol', 'Sticker per botol', S.stickerPerBotol],
            ['stickerPerLembar', 'Sticker / lembar A3', S.stickerPerLembar],
            ['stickerPerUkuran', 'Sticker / ukuran per lembar', S.stickerPerUkuran]
          ].map(x => num(...x)).join('')}
          ${sel('ongkirModal', 'Ongkir beli ikut modal?', ['Ya', 'Tidak'], S.ongkirModal)}
          ${sel('paketBotol', 'Harga paket termasuk botol?', ['Ya', 'Tidak'], S.paketBotol)}
          ${[['alk', 'Bahan alkohol'], ['fix', 'Bahan fixative'], ['plastik', 'Bahan plastik'], ['sticker', 'Bahan sticker A3'], ['tester', 'Bahan botol tester']].map(([k, l]) => sel('r_' + k, l, bn, R[k])).join('')}
          <div class="col-span-2 lg:col-span-4">
            <h3 class="text-xs font-bold text-zinc-700 mb-2">Daftar Paket</h3>
            <div id="package-list" class="grid sm:grid-cols-2 gap-2.5">${S.paket.map(packageRowMarkup).join('')}</div>
            <div class="flex flex-wrap items-center gap-3 mt-3">
              <button type="button" class="b text-xs py-2 px-3" data-a="add-package">${ICONS.plus}<span>Tambah Paket</span></button>
              <span class="text-[11px] text-zinc-400">Tambahkan atau hapus ukuran dan harga paket sesuai kebutuhan.</span>
            </div>
            <p id="package-error" class="text-xs text-rose-700 mt-2" role="alert"></p>
          </div>
          <div class="col-span-2 lg:col-span-4 pt-3 border-t">
            <button class="b p py-2 px-5 font-bold text-xs">Simpan Perubahan Pengaturan</button>
          </div>
        </form>
    </div>
  `;

  const cloudPanel = `
    <div class="card-box p-5 sm:p-7">
        <h2 class="text-base font-bold text-zinc-900 tracking-tight mb-1">Koneksi Database Cloud (Supabase)</h2>
        <p class="text-xs text-zinc-500 mb-5">
          ${sb ? '<span class="text-emerald-700 font-bold">✓ Terhubung ke Supabase Cloud.</span> Data Anda tersinkronisasi online secara real-time.' : '<span class="text-zinc-400">Mode Lokal aktif. Data disimpan di memori browser ini.</span>'}
        </p>

        <form id="sc" class="grid sm:grid-cols-2 gap-3.5">
          ${lb('Project URL', '<input class="i text-xs font-mono" name="url" value="' + esc(cfg?.url || '') + '" placeholder="https://xxxx.supabase.co">')}
          ${lb('Supabase Publishable Key', '<input class="i text-xs font-mono" name="key" value="' + esc(cfg?.key || '') + '">')}
          <div class="sm:col-span-2 flex flex-wrap gap-2.5 pt-3 border-t">
            <button class="b p text-xs font-bold py-2 px-4 shadow-sm">Simpan & Hubungkan</button>
            <button type="button" class="b text-xs py-2 px-4" onclick="localStorage.removeItem('sbcfg');location.reload()">Putuskan Cloud</button>
            ${sb ? '<button type="button" class="b text-xs font-semibold py-2 px-4 text-zinc-700" onclick="load().then(render).catch(e=>alert(e.message))">Sinkronkan Ulang</button>' : '<span class="text-xs text-zinc-500 self-center">Mode lokal aktif</span>'}
          </div>
        </form>
    </div>
  `;

  const operationalPanel = `
    <div class="card-box p-5 sm:p-7">
      <h2 class="text-base font-bold text-zinc-900 tracking-tight mb-1">Operasional Kasir</h2>
      <p class="text-xs text-zinc-500 mb-5">Atur pilihan awal agar pencatatan transaksi harian lebih cepat.</p>
      <form id="po" class="grid sm:grid-cols-2 gap-3.5">
        ${sel('defaultStatus', 'Status pembayaran awal', OPT.status, S.defaultStatus || 'Sudah Dibayar')}
        ${sel('defaultMetode', 'Metode pembayaran awal', ['Transfer', 'Cash'], S.defaultMetode || 'Transfer')}
        <div class="sm:col-span-2 flex justify-end pt-3 border-t">
          <button class="b p text-xs font-bold py-2 px-5">Simpan Pengaturan Operasional</button>
        </div>
      </form>
    </div>
  `;

  $('#view').innerHTML = `
    <div class="max-w-4xl space-y-5">
      <nav class="flex flex-wrap gap-2" aria-label="Menu pengaturan">
        ${panelButton('formula', 'Formula & Harga')}
        ${panelButton('cloud', 'Koneksi Cloud')}
        ${panelButton('operational', 'Operasional')}
      </nav>
      ${activePanel === 'cloud' ? cloudPanel : activePanel === 'operational' ? operationalPanel : formulaPanel}
    </div>
  `;
}

// Global Event Handlers
document.onclick = e => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const { a, t, id, key, name } = b.dataset;
  if (a == 'cash-summary') {
    openDailyCashSummary();
    return;
  }
  if (a == 'mobile-menu') {
    openMobileMenu();
    return;
  }
  if (a == 'close-mobile-menu') {
    closeMobileMenu();
    return;
  }
  if (a == 'toggle-tx-filters') {
    txFiltersOpen = !txFiltersOpen;
    render();
    return;
  }
  if (a == 'reset-tx-filters') {
    txFilterJenis = 'Semua';
    txFilterStatus = 'Semua';
    render();
    return;
  }
  if (a == 'settings-panel') {
    settingsPanel = ['formula', 'cloud', 'operational'].includes(b.dataset.panel) ? b.dataset.panel : 'formula';
    localStorage.setItem('settingsPanel', settingsPanel);
    pg();
    return;
  }
  if (a == 'add-package') {
    const list = $('#package-list');
    const index = list.querySelectorAll('.package-row').length;
    list.insertAdjacentHTML('beforeend', packageRowMarkup({}, index));
    list.querySelector('.package-row:last-child [data-package-field="ml"]').focus();
    return;
  }
  if (a == 'add-tx-order') {
    addTransactionOrder();
    return;
  }
  if (a == 'remove-tx-order') {
    const list = $('#tx-orders');
    if (list.querySelectorAll('.tx-order').length <= 1) {
      alert('Transaksi harus memiliki minimal satu order.');
      return;
    }
    b.closest('.tx-order').remove();
    list.querySelectorAll('.tx-order').forEach((section, index) => {
      section.querySelector('.tx-order-title').textContent = `Order ${index + 1}`;
    });
    updateLiveCalc();
    return;
  }
  if (a == 'remove-package') {
    const list = $('#package-list');
    if (list.querySelectorAll('.package-row').length <= 1) {
      alert('Minimal harus ada satu paket.');
      return;
    }
    b.closest('.package-row').remove();
    renumberPackageRows(list);
    return;
  }
  if (a == 'print') {
    window.printReceipt(id);
    return;
  }
  if (a == 'share') {
    shareReceiptPdf(id).catch(error => alert(error.message || 'Gagal menyiapkan PDF nota.'));
    return;
  }
  if (a == 'repeat-order') {
    window.repeatOrder(id);
    return;
  }
  if (a == 'add-reorder') {
    addLowStockToReorderList(key).catch(error => alert(error.message || 'Gagal menambahkan barang ke daftar belanja.'));
    return;
  }
  if (a == 'remove-reorder') {
    removeReorderItem(key).catch(error => alert(error.message || 'Gagal menghapus barang dari daftar belanja.'));
    return;
  }
  if (a == 'reorder-purchase') {
    createPurchaseFromReorder(key);
    return;
  }
  if (a == 'aroma-price') {
    openAromaPriceForm(name);
    return;
  }
  if (a == 'add') form(t);
  if (a == 'edit') form(t, +id);
  if (a == 'del') del(t, +id).catch(err => alert(err.message || 'Gagal menghapus data.'));
  if (a == 'x') md(false);
};

document.addEventListener('click', event => {
  const trigger = event.target instanceof Element ? event.target.closest('#unpaid-summary-card') : null;
  if (trigger) openUnpaidSummary();
});

document.oninput = e => {
  if (e.target.matches('[data-customer-search]')) {
    const query = e.target.value.trim().toLocaleLowerCase('id-ID');
    document.querySelectorAll('[data-customer-card]').forEach(card => {
      card.hidden = !card.dataset.customerName.includes(query);
    });
    return;
  }
  const q = e.target.dataset.q;
  if (q == null) return;
  const v = e.target.value.toLowerCase();
  document.querySelectorAll('#t' + q + ' tbody tr').forEach(r => {
    r.style.display = r.textContent.toLowerCase().includes(v) ? '' : 'none';
  });
};

document.onsubmit = async e => {
  e.preventDefault();
  const f = e.target;
  const d = Object.fromEntries(new FormData(f));
  const n = k => +d[k];

  if (f.id == 'login-form') {
    const button = f.querySelector('button[type="submit"]');
    const errorEl = $('#login-error');
    if (button) { button.disabled = true; button.textContent = 'Memeriksa...'; }
    if (errorEl) errorEl.textContent = '';
    try {
      await signIn(d.email.trim(), d.password);
      await start();
    } catch (err) {
      if (errorEl) errorEl.textContent = err.message || 'Login gagal. Periksa email dan kata sandi.';
      if (button) { button.disabled = false; button.textContent = 'Masuk'; }
    }
    return;
  }

  if (f.id == 'f') {
    const t = f.dataset.t;
    if (t === 'aroma-price') {
      const name = f.dataset.aromaName;
      const price = Number(d.harga);
      if (!name || !Number.isFinite(price) || price < 0) {
        alert('Masukkan harga bibit yang valid.');
        return;
      }
      const submitButton = f.querySelector('button[type=submit], button:not([type])');
      if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Menyimpan...'; }
      try {
        await put('settings', {
          ...D.settings,
          hargaBibitAroma: { ...(D.settings.hargaBibitAroma || {}), [name]: price }
        });
        md(false);
      } catch (err) {
        alert(err.message || 'Gagal menyimpan harga aroma.');
        if (submitButton) { submitButton.disabled = false; submitButton.textContent = 'Coba Simpan Lagi'; }
      }
      return;
    }
    const r = {};
    if (t === 'transaksi') {
      const common = {
        nomor: n('nomor'),
        tgl: d.tgl || null,
        pelanggan: d.pelanggan || null,
        status: d.status || null,
        metode: d.metode || null
      };
      const orderKeys = [
        'jenis', 'botol', 'botol_sendiri', 'jumlah', 'isi', 'alkohol', 'fix',
        'diskon', 'harga_aktual', 'ongkir_tagih', 'order_fee', 'ongkir_kurir',
        'catatan', 'a1', 'm1', 'a2', 'm2', 'a3', 'm3', 'a4', 'm4', 'a5', 'm5'
      ];
      const numKeys = new Set([
        'botol_sendiri', 'jumlah', 'isi', 'alkohol', 'fix', 'diskon',
        'harga_aktual', 'ongkir_tagih', 'order_fee', 'ongkir_kurir',
        'm1', 'm2', 'm3', 'm4', 'm5'
      ]);
      const records = [...f.querySelectorAll('.tx-order')].map((section, index) => {
        const orderIndex = section.dataset.orderIndex;
        const record = { ...common };
        if (f.dataset.id && index === 0) record.id = +f.dataset.id;
        orderKeys.forEach(key => {
          const value = d[`${key}_${orderIndex}`] ?? '';
          record[key] = numKeys.has(key) ? (value === '' ? null : +value) : (value === '' ? null : value);
        });
        record.catatan = withTesterNote(record.catatan, d[`testerAroma_${orderIndex}`]);
        return record;
      });

      const submitButton = f.querySelector('button[type=submit], button:not([type])');
      if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Menyimpan...'; }
      try {
        if (f.dataset.id) {
          const edited = D.transaksi.find(order => String(order.id) === String(f.dataset.id));
          const existing = edited ? D.transaksi.filter(order =>
            String(order.nomor) === String(edited.nomor) &&
            String(order.pelanggan || '').trim().toLocaleLowerCase('id-ID') === String(edited.pelanggan || '').trim().toLocaleLowerCase('id-ID')
          ) : [];
          const usedIds = new Set();
          for (let index = 0; index < records.length; index++) {
            const record = { ...records[index] };
            if (existing[index]) {
              record.id = existing[index].id;
              usedIds.add(String(existing[index].id));
              await put(t, record);
            } else {
              delete record.id;
              await put(t, record);
            }
          }
          const removedIds = existing
            .filter(order => !usedIds.has(String(order.id)))
            .map(order => order.id);
          if (removedIds.length) await deleteMany(t, removedIds);
        } else {
          await putMany(t, records);
        }
        md(false);
      } catch (err) {
        alert(err.message || 'Gagal menyimpan transaksi.');
        if (submitButton) { submitButton.disabled = false; submitButton.textContent = 'Coba Simpan Lagi'; }
      }
      return;
    } else {
      if (f.dataset.id) r.id = +f.dataset.id;
      F[t].forEach(([k, , ty]) => {
        const v = d[k] ?? '';
        r[k] = ty == 'num' ? (v === '' ? null : +v) : (ty == 'date' && v === '') ? null : v;
      });
    }

    if (t === 'pembelian' && r.kategori === 'Botol' &&
      !D.botol.some(item => String(item.nama || '').trim().toLocaleLowerCase('id-ID') === String(r.nama || '').trim().toLocaleLowerCase('id-ID')) &&
      !N(r.ukuran)) {
      alert('Isi ukuran botol dalam ml agar stok botol baru dapat masuk ke inventori.');
      return;
    }

    const submitButton = f.querySelector('button[type=submit], button:not([type])');
    if (submitButton) { submitButton.disabled = true; submitButton.textContent = 'Menyimpan...'; }
    try {
      await put(t, r);
      if (t === 'pembelian') {
        try {
          await ensurePurchaseInventory(r);
        } catch (error) {
          throw new Error(`Pembelian tersimpan, tetapi inventori gagal diperbarui: ${error.message}`);
        }
      }
      md(false);
    }
    catch (err) { alert(err.message || 'Gagal menyimpan data.'); if (submitButton) { submitButton.disabled = false; submitButton.textContent = 'Coba Simpan Lagi'; } }
  }

  if (f.id == 'ps') {
    const packageError = $('#package-error');
    const paket = [...f.querySelectorAll('.package-row')].map(row => ({
      ml: Number(row.querySelector('[data-package-field="ml"]').value),
      harga: Number(row.querySelector('[data-package-field="harga"]').value)
    }));
    if (!paket.length || paket.some(p => !Number.isFinite(p.ml) || p.ml <= 0 || !Number.isFinite(p.harga) || p.harga <= 0)) {
      if (packageError) packageError.textContent = 'Isi ukuran dan harga paket dengan angka lebih dari 0.';
      return;
    }
    if (new Set(paket.map(p => p.ml)).size !== paket.length) {
      if (packageError) packageError.textContent = 'Setiap ukuran paket harus berbeda.';
      return;
    }
    if (packageError) packageError.textContent = '';
    try {
      await put('settings', {
        ...D.settings,
        hargaBibit: n('hargaBibit'),
        hargaBibitVersion: 1,
        pBibit: n('pBibit') / 100,
        pAlk: n('pAlk') / 100,
        pFix: n('pFix') / 100,
        testerQty: n('testerQty'),
        testerMl: n('testerMl'),
        plastikQty: n('plastikQty'),
        batasMenipis: n('batasMenipis') / 100,
        stickerPerBotol: n('stickerPerBotol'),
        stickerPerLembar: n('stickerPerLembar'),
        stickerPerUkuran: n('stickerPerUkuran'),
        ongkirModal: d.ongkirModal,
        paketBotol: d.paketBotol,
        ref: {
          alk: d.r_alk,
          fix: d.r_fix,
          plastik: d.r_plastik,
          sticker: d.r_sticker,
          tester: d.r_tester
        },
        paketVersion: 2,
        paket
      });
    } catch (err) {
      alert(err.message || 'Gagal menyimpan pengaturan.');
    }
  }

  if (f.id == 'po') {
    try {
      await put('settings', {
        ...D.settings,
        defaultStatus: d.defaultStatus,
        defaultMetode: d.defaultMetode
      });
    } catch (err) {
      alert(err.message || 'Gagal menyimpan pengaturan operasional.');
    }
  }

  if (f.id == 'sc') {
    localStorage.sbcfg = JSON.stringify({ url: d.url.trim(), key: d.key.trim() });
    location.reload();
  }
};

window.onhashchange = async () => {
  closeMobileMenu();
  page = routeFromHash();
  if (window.Storefront?.isPublicRoute(location.hash)) {
    window.Storefront.renderPublic();
    return;
  }
  try {
    const session = await getAuthSession();
    if (sb && !session) {
      showLogin();
      return;
    }
    if (D) render();
    else start();
  } catch (error) {
    const view = document.getElementById('view');
    if (view) view.innerHTML = `<section class="card-box p-5 text-sm text-rose-700">${esc(error.message || 'Gagal memeriksa sesi login.')}</section>`;
  }
};

// Wire Floating Action Button (FAB)
const fab = $('#fab-add');
if (fab) {
  fab.onclick = () => {
    const target = fab.dataset.t;
    if (target) form(target);
  };
}

/**
 * Start App
 */
let deferredInstallPrompt = null;

function showLogin(message = '') {
  document.body.classList.remove('store-app-mode');
  document.body.classList.add('login-app-mode');
  $('#bar').innerHTML = '';
  $('#view').innerHTML = `
    <section class="card-box max-w-md mx-auto mt-8 p-6 sm:p-8">
      <div class="flex flex-col items-center text-center mb-6">
        <img src="/icons/logo-192.png" alt="Logo JS Parfume" class="w-24 h-24 object-contain mb-4">
        <h1 class="text-xl font-extrabold text-zinc-900">Masuk ke JS Parfume</h1>
        <p class="text-sm text-zinc-500 mt-1">Gunakan akun yang sudah dibuat oleh administrator.</p>
      </div>
      <form id="login-form" class="space-y-4">
        <label class="block">
          <span class="text-xs font-semibold text-zinc-700 block mb-1">Email</span>
          <input class="i text-sm" name="email" type="email" autocomplete="username" required>
        </label>
        <label class="block">
          <span class="text-xs font-semibold text-zinc-700 block mb-1">Kata sandi</span>
          <input class="i text-sm" name="password" type="password" autocomplete="current-password" required>
        </label>
        <p id="login-error" class="text-sm text-rose-700" role="alert">${esc(message)}</p>
        <button type="submit" class="b p w-full py-2.5 text-sm font-bold">Masuk</button>
      </form>
      <p class="mt-4 text-center text-xs text-zinc-500">Pembeli? <a class="font-bold text-emerald-700" href="#toko">Kembali ke toko online</a></p>
    </section>
  `;
}

window.logoutApp = async function() {
  try {
    await signOut();
    location.reload();
  } catch (err) {
    alert(err.message || 'Gagal keluar.');
  }
};

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const installButton = document.getElementById('install-app');
  if (installButton) installButton.hidden = false;
});

const installButton = document.getElementById('install-app');
if (installButton) {
  installButton.addEventListener('click', async () => {
    if (!deferredInstallPrompt) {
      alert('Buka menu browser Chrome (⋮), lalu pilih "Tambahkan ke layar utama" atau "Instal aplikasi".');
      return;
    }
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    installButton.hidden = true;
  });
}

window.addEventListener('appinstalled', () => {
  const installButton = document.getElementById('install-app');
  if (installButton) installButton.hidden = true;
});

async function start() {
  const sk = document.getElementById('skeleton');
  if (window.Storefront?.isPublicRoute(location.hash)) {
    if (sk) sk.remove();
    await window.Storefront.renderPublic();
    return;
  }
  try {
    const session = await getAuthSession();
    if (sb && !session) {
      if (sk) sk.remove();
      showLogin();
      return;
    }
    await load();
    if (sk) sk.remove();
    render();
  } catch (err) {
    if (sk) sk.remove();
    const view = document.getElementById('view');
    if (view) view.innerHTML = `<section class="card-box p-5 sm:p-7 max-w-2xl"><div class="text-sm font-bold text-rose-700 mb-2">Koneksi database belum berhasil</div><p class="text-sm text-zinc-600 leading-6">${esc(err.message || 'Periksa koneksi Supabase dan izin akses tabel.')}</p><p class="text-xs text-zinc-500 mt-3">Buka menu Pengaturan untuk memeriksa Project URL dan Publishable Key. Pastikan kebijakan RLS mengizinkan operasi yang diperlukan.</p><button class="b p px-4 py-2 mt-4 text-xs" onclick="location.reload()">Coba Lagi</button></section>`;
  }
}

// Initialize Backend & Launch
(async () => {
  const ready = await initBackend();
  if (ready) {
    start();
  }
})();
