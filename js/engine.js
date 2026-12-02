/**
 * JS Parfume - Calculation Engine (Business Logic)
 * Mengkalkulasi HPP, modal, laba kotor/bersih, stok aroma, bahan, botol, dan status stok.
 */

// Math & Utility Helpers
const N = x => +x || 0;
const E = v => v === '' || v == null;
const Q = n => Math.round(N(n) * 100) / 100;
const sm = (a, f) => a.reduce((s, r, i) => s + N(typeof f == 'function' ? f(r, i) : r[f]), 0);
const priceForAroma = (S, name) => N(S.hargaBibitAroma?.[name] ?? S.hargaBibit ?? 600);
const testerDeclined = t => /^Tester aroma:\s*Tidak meminta tester$/im.test(String(t?.catatan || ''));
const getTesterAroma = t => {
  if (testerDeclined(t)) return '';
  const match = String(t?.catatan || '').match(/^Tester aroma:\s*(.+)$/im);
  return match?.[1]?.trim() || t?.a1 || '';
};

/**
 * Kalkulasi seluruh data parfum (transaksi, pemakaian, pembelian, stok)
 * @param {Object} D - Data state { settings, pembelian, transaksi, pemakaian, bahan, botol }
 * @returns {Object} Hasil kalkulasi lengkap
 */
function calc(D) {
  const S = D.settings;
  const R = S.ref;
  const P = D.pembelian;
  const ya = S.ongkirModal == 'Ya';
  const lc = s => String(s || '').toLowerCase();

  const by = (n, category) => {
    const r = P.filter(p => lc(p.nama) == lc(n) && (!category || p.kategori == category));
    const q = sm(r, 'jumlah');
    const h = sm(r, 'harga');
    const o = sm(r, 'ongkir');
    return { c: r.length, q, h, o, m: q ? (h + (ya ? o : 0)) / q : 0 };
  };

  const names = [...new Set([...(D.aroma || []).map(a => a.nama), ...P.filter(p => p.kategori == 'Bibit' && p.nama).map(p => p.nama)].filter(Boolean))];
  const am = {};
  const Bh = {};
  const Bt = {};

  const A = names.map(n => (am[n] = { n, ...by(n, 'Bibit'), u: 0 }));
  const materials = [...D.bahan];
  P.filter(p => p.kategori == 'Bahan' && p.nama).forEach(p => {
    if (!materials.some(b => lc(b.nama) == lc(p.nama))) {
      materials.push({ nama: p.nama, satuan: p.satuan || 'pcs', harga_jual: 0, manual: 0 });
    }
  });
  const bottles = [...D.botol];
  P.filter(p => p.kategori == 'Botol' && p.nama).forEach(p => {
    if (!bottles.some(b => lc(b.nama) == lc(p.nama))) {
      bottles.push({ nama: p.nama, ukuran: N(p.ukuran), harga_jual: 0 });
    }
  });
  materials.forEach(b => Bh[b.nama] = { ...b, ...by(b.nama, 'Bahan'), u: N(b.manual) });
  bottles.forEach(b => Bt[b.nama] = { ...b, ...by(b.nama, 'Botol'), u: 0 });

  const mA = n => am[n] ? am[n].m : 0;
  const gb = n => Bh[n] || { m: 0, q: 0, harga_jual: 0, u: 0 };

  const tot = sm(A, 'q');
  const avg = tot ? sm(A, a => a.q * a.m) / tot : 0;
  const hB = N(S.hargaBibit);
  const hA = N(gb(R.alk).harga_jual);
  const hF = N(gb(R.fix).harga_jual);
  const pB = S.pBibit;
  const pA = S.pAlk;
  const pF = S.pFix;
  const seen = {};
  const unp = {};

  const onlineSales = [];
  const shippingApplied = new Set();
  (D.storeReservations || []).forEach((reservation, index) => {
    if (reservation.state !== 'committed' || !reservation.transaction_draft) return;
    const order = Array.isArray(reservation.store_orders) ? reservation.store_orders[0] : reservation.store_orders;
    const transaction = { ...reservation.transaction_draft };
    const orderId = reservation.order_id || reservation.id || index;
    transaction.id = `online-${reservation.id || index}`;
    transaction.onlineOrder = true;
    transaction.harga_aktual = N(transaction.harga_aktual || reservation.line_total);
    transaction.status = order?.payment_status === 'paid'
      ? 'Sudah Dibayar'
      : order?.payment_status === 'awaiting_verification'
        ? 'Menunggu Konfirmasi'
        : 'Belum Dibayar';
    transaction.metode = order?.payment_status === 'paid'
      ? order.payment_method === 'transfer' ? 'Transfer' : 'Cash'
      : null;
    if (order?.shipping_fee && !shippingApplied.has(String(orderId))) {
      transaction.ongkir_tagih = N(order.shipping_fee);
      shippingApplied.add(String(orderId));
    }
    onlineSales.push(transaction);
  });
  const T = [...D.transaksi, ...onlineSales].filter(t => t.jenis).map(t => {
    const o = { t };
    const j = N(t.jumlah) || 1;
    const ar = [1, 2, 3, 4, 5].map(i => [t['a' + i], N(t['m' + i])]);
    const s = sm(ar, r => r[1]);
    const req = t.jenis == 'Request';
    const pk = t.jenis == 'Paket';
    const bs = t.jenis == 'Bibit Saja';
    const btl = t.jenis == 'Botol Saja';
    const has = !E(t.nomor);

    o.baru = has && !seen[t.nomor] ? 1 : 0;
    if (has) seen[t.nomor] = 1;

    const bo = t.botol;
    const uk = !bo ? 0 : bo == 'Bawa Sendiri' ? N(t.botol_sendiri) : N(Bt[bo]?.ukuran);
    const isi = btl ? 0 : req ? s + N(t.alkohol) : (!E(t.isi) ? N(t.isi) : uk);
    const bpb = btl ? 0 : pk ? isi * pB : bs ? isi : s;
    const alk = btl ? 0 : j * (pk ? isi * pA : bs ? 0 : N(t.alkohol));
    const fix = btl ? 0 : j * (!E(t.fix) ? N(t.fix) : pk ? isi * pF : bs ? 0 : pF * (s + N(t.alkohol)));
    const at = btl ? [0, 0, 0, 0, 0] : ar.map((r, i) => j * (i == 0 ? (!req && E(t.m1) ? bpb - sm(ar.slice(1), x => x[1]) : N(t.m1)) : r[1]));
    const bib = sm(at, x => x);
    const bibitHargaJual = sm(at, (amount, i) => amount * priceForAroma(S, ar[i][0]));
    const pl = o.baru * S.plastikQty;
    const ts = btl || testerDeclined(t) ? 0 : S.testerQty;
    const tb = ts * S.testerMl;
    const testerAroma = btl ? '' : getTesterAroma(t);
    const st = btl || !bo ? 0 : (bo == 'Bawa Sendiri' && ![8, 10, 30, 50].includes(uk)) ? 0 : j * S.stickerPerBotol;
    const pr = (S.paket.find(p => N(p.ml) == isi) || {}).harga;
    const hc = btl ? 0 : pk ? j * (pr != null ? N(pr) : isi * (pB * hB + pA * hA + pF * hF)) : bibitHargaJual + alk * hA + fix * hF;
    const hb = !bo || (pk && S.paketBotol == 'Ya') ? 0 : j * N(Bt[bo]?.harga_jual);
    const std = hc + hb;
    const hr = !E(t.harga_aktual) ? N(t.harga_aktual) : std - N(t.diskon);
    const sel = hr - (std - N(t.diskon));
    const pend = hr + N(t.ongkir_tagih) + N(t.order_fee);
    const bb = at.reduce((z, x, i) => z + x * (E(ar[i][0]) ? 0 : mA(ar[i][0])), 0) + tb * (E(testerAroma) ? 0 : mA(testerAroma));
    const bc = alk * gb(R.alk).m + fix * gb(R.fix).m;
    const bd = j * (bo ? N(Bt[bo]?.m) : 0);
    const be = pl * gb(R.plastik).m + ts * gb(R.tester).m + st * gb(R.sticker).m / S.stickerPerLembar;
    const bf = !E(t.ongkir_kurir) ? N(t.ongkir_kurir) : N(t.ongkir_tagih);
    const mod = bb + bc + bd + be + bf;
    const laba = pend - mod;
    const paid = t.status == 'Sudah Dibayar';

    let bl = 0;
    if (!paid && has && !unp[t.nomor]) {
      unp[t.nomor] = 1;
      bl = 1;
    }

    const ket = btl
      ? ('Botol: ' + (bo || '(pilih botol)') + (j > 1 ? ' (' + j + ' pcs)' : ''))
      : ar.map((r, i) => (r[0] || at[i] > 0) ? (r[0] || '(aroma?)') + ' ' + Q(at[i] / j) + 'ml' : '').filter(Boolean).join(' + ') + ' | Alkohol ' + Q(alk / j) + 'ml | Fixative ' + Q(fix / j) + 'ml' + (j > 1 ? ' (per botol, x' + j + ')' : '');

    const cek = btl
      ? (!bo ? 'CEK: pilih jenis botol' : bo == 'Bawa Sendiri' ? 'CEK: botol bawa sendiri tidak bisa dibeli' : !has ? 'CEK: isi No. Pembelian' : (!E(t.diskon) && !E(t.harga_aktual)) ? 'CEK: isi Diskon ATAU Harga aktual, jangan keduanya' : !t.status ? 'CEK: status pembayaran belum dipilih' : (paid && !t.metode) ? 'CEK: pilih metode pembayaran (Cash / Transfer)' : 'OK')
      : (bo && !uk) ? (bo == 'Bawa Sendiri' ? 'CEK: isi ukuran botol bawa sendiri (ml)' : 'CEK: jenis botol tidak dikenal / ukuran belum diisi') :
        !has ? 'CEK: isi No. Pembelian' :
        at.some((v, i) => E(ar[i][0]) && v > 0) ? 'CEK: aroma belum diisi (stok tidak terpotong)' :
        (!req && isi <= 0) ? 'CEK: isi ml atau pilih botol' :
        (req && !bib) ? 'CEK: isi ml bibit' :
        (!req && Math.abs(bib - j * bpb) > .01) ? 'CEK: total bibit aroma harus = ' + Q(bpb) + ' ml per botol' :
        (uk > 0 && req && bpb + N(t.alkohol) > uk + .001) ? 'CEK: bibit+alkohol melebihi ukuran botol' :
        (uk > 0 && !req && isi > uk + .001) ? 'CEK: isi melebihi ukuran botol' :
        (!E(t.diskon) && !E(t.harga_aktual)) ? 'CEK: isi Diskon ATAU Harga aktual, jangan keduanya' :
        !t.status ? 'CEK: status pembayaran belum dipilih' :
        (paid && !t.metode) ? 'CEK: pilih metode pembayaran (Cash / Transfer)' : 'OK';

    return Object.assign(o, {
      j, uk, isi, at, bib, pl, ts, tb, st, hc, hb, std, sel, pend,
      bb, bc, bd, be, bf, mod, laba,
      mar: pend ? laba / pend : '',
      belum: paid ? 0 : pend,
      bl,
      cash: paid && t.metode == 'Cash' ? pend : 0,
      trf: paid && t.metode == 'Transfer' ? pend : 0,
      nom: paid && t.metode != 'Cash' && t.metode != 'Transfer' ? pend : 0,
      ket, cek, alk, fix, testerAroma
    });
  });

  const U = D.pemakaian.map(u => {
    const jm = N(u.jumlah);
    const bo = u.botol;
    const uk = !bo ? 0 : bo == R.tester ? 2 : N(Bt[bo]?.ukuran);
    const bi = jm * N(u.bibit);
    const al = jm * N(u.alkohol);
    const fx = jm * N(u.fix);
    const nb = E(u.aroma) ? bi : 0;
    const ob = bi * (E(u.aroma) ? avg : mA(u.aroma));
    const op = al * gb(R.alk).m + fx * gb(R.fix).m;
    const obt = jm * (!bo ? 0 : bo == R.tester ? gb(R.tester).m : N(Bt[bo]?.m));
    const cek = !jm ? '' :
      (bo && !uk) ? 'CEK: jenis botol tidak dikenal' :
      (N(u.bibit) > 0 && E(u.aroma)) ? 'CEK: aroma belum dipilih (stok aroma belum terpotong)' :
      (uk > 0 && N(u.bibit) + N(u.alkohol) + N(u.fix) > uk + .001) ? 'CEK: isi melebihi ukuran botol' : 'OK';
    return { u, jm, uk, bi, al, fx, nb, ob, op, obt, tot: ob + op + obt, cek };
  });

  T.forEach(x => {
    x.at.forEach((v, i) => {
      const a = am[x.t['a' + (i + 1)]];
      if (a) a.u += v;
    });
    const a1 = am[x.testerAroma];
    if (a1) a1.u += x.tb;
    if (Bt[x.t.botol]) Bt[x.t.botol].u += x.j;
    if (Bt[R.tester]) Bt[R.tester].u += x.ts;
  });

  U.forEach(x => {
    const a = am[x.u.aroma];
    if (a) a.u += x.bi;
    if (Bt[x.u.botol]) Bt[x.u.botol].u += x.jm;
  });

  const nb = sm(U, 'nb');
  gb(R.alk).u += sm(T, 'alk') + sm(U, 'al');
  gb(R.fix).u += sm(T, 'fix') + sm(U, 'fx');
  gb(R.plastik).u += sm(T, 'pl');
  gb(R.sticker).u += sm(T, 'st') / S.stickerPerLembar;
  gb(R.tester).u += sm(T, 'ts') + sm(U, x => x.u.botol == R.tester ? x.jm : 0);

  const activeReservationDrafts = (D.storeReservations || [])
    .filter(r => r.state == 'committed' || (r.state == 'active' && new Date(r.expires_at).getTime() > Date.now()))
    .map(r => r.transaction_draft)
    .filter(Boolean);
  let reservationCalc = null;
  if (activeReservationDrafts.length) {
    reservationCalc = calc({
      ...D,
      storeReservations: [],
      transaksi: [...D.transaksi, ...activeReservationDrafts]
    });
    A.forEach(a => {
      a.u = reservationCalc.A.find(x => x.n == a.n)?.u ?? a.u;
    });
    Object.keys(Bh).forEach(name => {
      if (reservationCalc.Bh[name]) Bh[name].u = reservationCalc.Bh[name].u;
    });
    Object.keys(Bt).forEach(name => {
      if (reservationCalc.Bt[name]) Bt[name].u = reservationCalc.Bt[name].u;
    });
  }

  const g = {
    baru: sm(T, 'baru'),
    botol: sm(T, x => x.j),
    pend: sm(T, 'pend'),
    mod: sm(T, 'mod'),
    tes: sm(U, 'tot'),
    ops: sm(P.filter(p => p.kategori == 'Lain-lain'), x => N(x.harga) + N(x.ongkir)),
    belum: sm(T, 'belum'),
    belumN: sm(T, 'bl'),
    cash: sm(T, 'cash'),
    trf: sm(T, 'trf'),
    nom: sm(T, 'nom'),
    bf: sm(T, 'bf'),
    std: sm(T, 'std'),
    dsk: sm(T, x => x.t.diskon),
    sel: sm(T, 'sel'),
    ot: sm(T, x => x.t.ongkir_tagih),
    of: sm(T, x => x.t.order_fee),
    belanja: sm(P, x => N(x.harga) + N(x.ongkir)),
    mawal: sm(P.filter(p => p.modal_awal == 'Ya'), x => N(x.harga) + N(x.ongkir))
  };

  g.kotor = g.pend - g.mod;
  g.bersih = g.kotor - g.tes - g.ops;
  g.masuk = g.cash + g.trf + g.nom;
  g.saldo = g.masuk - (g.belanja - g.mawal) - g.bf;

  const stt = (s, a) => !a ? '' : s < 0 ? 'KURANG!' : s == 0 ? 'HABIS' : s <= a * S.batasMenipis ? 'MENIPIS' : 'AMAN';
  const stk = [8, 10, 30, 50].map(z => {
    const aw = S.stickerPerUkuran * gb(R.sticker).q;
    const u = sm(T, x => x.uk == z ? x.st : 0);
    return { z, aw, u, s: aw - u };
  });
  if (reservationCalc) {
    stk.forEach(item => {
      const reserved = reservationCalc.stk.find(x => x.z == item.z);
      if (reserved) {
        item.u = reserved.u;
        item.s = reserved.s;
      }
    });
  }

  return { S, R, A, Bh, Bt, T, U, tot, avg, nb, g, names, gb, mA, stt, stk };
}

// Global exposure
if (typeof window !== 'undefined') {
  window.N = N;
  window.E = E;
  window.Q = Q;
  window.sm = sm;
  window.priceForAroma = priceForAroma;
  window.testerDeclined = testerDeclined;
  window.getTesterAroma = getTesterAroma;
  window.calc = calc;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { calc };
}
