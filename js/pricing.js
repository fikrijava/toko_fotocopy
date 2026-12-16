// Rumus harga CetakKilat.
// File ini dipakai dua kali: oleh browser (untuk menampilkan total secara langsung)
// dan oleh server (untuk menghitung total yang disimpan ke database),
// sehingga hasil hitungan di layar dan di database selalu sama.

export const PILIHAN = {
  source: ['Datang langsung', 'WhatsApp'],
  service: ['Print', 'Fotokopi'],
  paper: ['A4', 'F4', 'A3'],
  color: ['Hitam putih', 'Berwarna'],
  sides: ['1 sisi', 'Bolak-balik'],
  binding: ['Tanpa jilid', 'Mika', 'Spiral'],
  payment_method: ['Tunai', 'QRIS', 'Bayar saat ambil'],
};

// prices: objek { KODE: harga } dari tabel services, misalnya { PRINT_HP: 250, ... }
// spec: { service, paper, color, sides, pages, copies, binding }
// extras: [{ price, qty }]
export function hitungHarga(spec, prices, extras = []) {
  const warna = spec.color === 'Berwarna' ? 'WARNA' : 'HP';
  const layanan = spec.service === 'Fotokopi' ? 'FOTOKOPI' : 'PRINT';
  let perHalaman = prices[`${layanan}_${warna}`] ?? 0;
  if (spec.paper === 'F4') perHalaman += prices.TAMBAH_F4 ?? 0;
  if (spec.paper === 'A3') perHalaman *= 2; // A3 dihitung dua kali harga A4

  const pages = Math.max(0, Math.floor(Number(spec.pages) || 0));
  const copies = Math.max(0, Math.floor(Number(spec.copies) || 0));
  const printCost = perHalaman * pages * copies;

  let jilidSatuan = 0;
  if (spec.binding === 'Mika') jilidSatuan = prices.JILID_MIKA ?? 0;
  if (spec.binding === 'Spiral') jilidSatuan = prices.JILID_SPIRAL ?? 0;
  const bindingCost = jilidSatuan * copies;

  const extrasCost = extras.reduce((sum, e) => sum + (Number(e.price) || 0) * (Math.floor(Number(e.qty)) || 0), 0);

  return {
    perHalaman,
    printCost,
    bindingCost,
    extrasCost,
    total: printCost + bindingCost + extrasCost,
  };
}

// Jumlah lembar kertas yang terpakai (untuk mengurangi stok otomatis)
export function lembarKertas(spec) {
  const pages = Math.max(0, Math.floor(Number(spec.pages) || 0));
  const copies = Math.max(0, Math.floor(Number(spec.copies) || 0));
  const perRangkap = spec.sides === 'Bolak-balik' ? Math.ceil(pages / 2) : pages;
  return perRangkap * copies;
}

export const rupiah = (n) => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
