import { describe, expect, it } from 'vitest';
import { calc } from '../js/engine.js';

function inventoryData() {
  return {
    settings: {
      ref: { alk: 'Alkohol', fix: 'Fixative', plastik: 'Plastik', sticker: 'Sticker', tester: 'Tester' },
      ongkirModal: 'Tidak',
      pBibit: 0.75,
      pAlk: 0.23,
      pFix: 0.02,
      paket: [],
      paketBotol: 'Tidak',
      testerQty: 1,
      testerMl: 0.5,
      plastikQty: 1,
      stickerPerBotol: 1,
      stickerPerLembar: 80,
      stickerPerUkuran: 20,
      batasMenipis: 0.2
    },
    pembelian: [
      { kategori: 'Bibit', nama: 'Aroma Baru', jumlah: 100, harga: 50000 },
      { kategori: 'Bahan', nama: 'Bahan Baru', satuan: 'ml', jumlah: 20, harga: 10000 },
      { kategori: 'Botol', nama: 'Botol Baru', ukuran: 30, jumlah: 5, harga: 15000 },
      { kategori: 'Lain-lain', nama: 'Biaya Operasional', jumlah: 2, harga: 5000 }
    ],
    aroma: [],
    bahan: [],
    botol: [],
    transaksi: [],
    pemakaian: [],
    storeReservations: []
  };
}

describe('inventory from purchases', () => {
  it('includes new stock purchases by category but excludes other expenses', () => {
    const result = calc(inventoryData());

    expect(result.A.find(item => item.n === 'Aroma Baru').q).toBe(100);
    expect(result.Bh['Bahan Baru']).toMatchObject({ q: 20, satuan: 'ml' });
    expect(result.Bt['Botol Baru']).toMatchObject({ q: 5, ukuran: 30 });
    expect(result.Bh['Biaya Operasional']).toBeUndefined();
    expect(result.Bt['Biaya Operasional']).toBeUndefined();
    expect(result.A.find(item => item.n === 'Biaya Operasional')).toBeUndefined();
  });
});

describe('multiple orders in one transaction', () => {
  it('calculates mixed order types under one customer and invoice', () => {
    const data = inventoryData();
    data.transaksi = [
      {
        nomor: 47,
        tgl: '2026-12-01',
        pelanggan: 'Nia',
        jenis: 'Request',
        botol: 'Botol Baru',
        jumlah: 1,
        a1: 'Aroma Baru',
        m1: 18,
        a2: 'Vanilla',
        m2: 12,
        status: 'Belum Dibayar',
        harga_aktual: 30000
      },
      {
        nomor: 47,
        tgl: '2026-12-01',
        pelanggan: 'Nia',
        jenis: 'Paket',
        botol: 'Botol Baru',
        jumlah: 1,
        isi: 30,
        a1: 'Aroma Baru',
        status: 'Belum Dibayar',
        harga_aktual: 25000
      }
    ];

    const result = calc(data);

    expect(result.T.map(item => item.t.jenis)).toEqual(['Request', 'Paket']);
    expect(result.g.pend).toBe(55000);
    expect(result.g.belum).toBe(55000);
    expect(result.g.baru).toBe(1);
    expect(result.g.belumN).toBe(1);
  });
});
