// Koneksi database SQLite memakai modul bawaan Node.js (node:sqlite).
// Saat pertama kali dijalankan, file database/cetakkilat.db dibuat lalu diisi data awal.

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { hitungHarga, lembarKertas } from './public/js/pricing.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_DIR = path.join(__dirname, 'database');
export const DB_FILE = process.env.CETAKKILAT_DB || path.join(DB_DIR, 'cetakkilat.db');

if (!existsSync(DB_DIR)) mkdirSync(DB_DIR, { recursive: true });

export const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
db.exec(readFileSync(path.join(DB_DIR, 'schema.sql'), 'utf8'));

// ---------- password ----------
export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const hash = scryptSync(String(password), salt, 64).toString('hex');
  return { hash, salt };
}

// ---------- transaksi ----------
export function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

// ---------- harga ----------
export function priceMap() {
  const map = {};
  for (const s of db.prepare('SELECT code, price FROM services WHERE code IS NOT NULL').all()) map[s.code] = s.price;
  return map;
}

// ---------- data awal ----------
function seed() {
  const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (userCount > 0) return;

  transaction(() => {
    const addUser = db.prepare('INSERT INTO users (username, name, role, password_hash, salt) VALUES (?, ?, ?, ?, ?)');
    const users = [
      ['pemilik', 'Pak Hendra', 'pemilik', 'pemilik123'],
      ['kasir1', 'Rina Wulandari', 'karyawan', 'kasir123'],
      ['operator1', 'Dimas Pratama', 'karyawan', 'operator123'],
    ];
    for (const [u, name, role, pw] of users) {
      const { hash, salt } = hashPassword(pw);
      addUser.run(u, name, role, hash, salt);
    }

    const addCat = db.prepare('INSERT INTO categories (name) VALUES (?)');
    const cat = {};
    for (const c of ['Print', 'Fotokopi', 'Jilid', 'Lainnya']) cat[c] = Number(addCat.run(c).lastInsertRowid);

    const addSvc = db.prepare('INSERT INTO services (category_id, code, name, unit, price) VALUES (?, ?, ?, ?, ?)');
    addSvc.run(cat.Print, 'PRINT_HP', 'Print hitam putih A4', 'halaman', 250);
    addSvc.run(cat.Print, 'PRINT_WARNA', 'Print berwarna A4', 'halaman', 1000);
    addSvc.run(cat.Print, 'TAMBAH_F4', 'Tambahan kertas F4', 'halaman', 50);
    addSvc.run(cat.Fotokopi, 'FOTOKOPI_HP', 'Fotokopi hitam putih A4', 'halaman', 250);
    addSvc.run(cat.Fotokopi, 'FOTOKOPI_WARNA', 'Fotokopi berwarna A4', 'halaman', 1000);
    addSvc.run(cat.Jilid, 'JILID_MIKA', 'Jilid mika', 'buku', 1500);
    addSvc.run(cat.Jilid, 'JILID_SPIRAL', 'Jilid spiral', 'buku', 4000);
    addSvc.run(cat.Lainnya, null, 'Laminating', 'lembar', 3000);
    addSvc.run(cat.Lainnya, null, 'Scan dokumen', 'lembar', 2000);

    const addMat = db.prepare('INSERT INTO materials (code, name, unit, stock, min_stock) VALUES (?, ?, ?, ?, ?)');
    addMat.run('KERTAS_A4', 'Kertas A4 70 gsm', 'lembar', 3000, 2500);
    addMat.run('KERTAS_F4', 'Kertas F4 70 gsm', 'lembar', 1000, 1500);
    addMat.run('KERTAS_A3', 'Kertas A3 80 gsm', 'lembar', 400, 200);
    addMat.run('MIKA', 'Mika jilid', 'lembar', 40, 20);
    addMat.run('SPIRAL', 'Ring spiral', 'buah', 25, 20);
    addMat.run(null, 'Tinta hitam', 'botol', 4, 2);
    addMat.run(null, 'Tinta warna (set)', 'set', 1, 2);

    seedOrders();
  });
  console.log('Database baru dibuat dan diisi data contoh.');
}

// Pesanan contoh 7 hari terakhir supaya Beranda dan Laporan tidak kosong.
function seedOrders() {
  const prices = priceMap();
  const users = db.prepare('SELECT id FROM users ORDER BY id').all().map((u) => u.id);
  const names = ['Bu Sari', 'Pak Andi', 'Toko Maju', 'Kantor Desa', 'Ibu Lestari', 'Pak Budi', 'CV Sinar', 'Bu Rahma', 'Pak Joko', 'Koperasi Mandiri'];
  const specs = [
    { service: 'Print', paper: 'A4', color: 'Hitam putih', sides: 'Bolak-balik', pages: 24, copies: 1, binding: 'Mika' },
    { service: 'Fotokopi', paper: 'F4', color: 'Hitam putih', sides: '1 sisi', pages: 10, copies: 3, binding: 'Tanpa jilid' },
    { service: 'Print', paper: 'A4', color: 'Berwarna', sides: '1 sisi', pages: 12, copies: 1, binding: 'Tanpa jilid' },
    { service: 'Print', paper: 'A3', color: 'Berwarna', sides: '1 sisi', pages: 4, copies: 1, binding: 'Tanpa jilid' },
    { service: 'Fotokopi', paper: 'A4', color: 'Hitam putih', sides: 'Bolak-balik', pages: 40, copies: 2, binding: 'Spiral' },
    { service: 'Print', paper: 'F4', color: 'Hitam putih', sides: '1 sisi', pages: 8, copies: 2, binding: 'Tanpa jilid' },
  ];
  const insert = db.prepare(`INSERT INTO orders
    (code, customer_name, phone, source, service, paper, color, sides, pages, copies, binding,
     payment_method, paid, print_cost, binding_cost, extras_cost, total, status, created_by, created_at, updated_at)
    VALUES ('TMP', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`);
  const setCode = db.prepare('UPDATE orders SET code = ? WHERE id = ?');
  const log = db.prepare('INSERT INTO order_logs (order_id, action, user_id, created_at) VALUES (?, ?, ?, ?)');

  let k = 0;
  for (let day = 6; day >= 0; day--) {
    const perDay = day === 0 ? 5 : 4 + (day % 3);
    for (let i = 0; i < perDay; i++, k++) {
      const spec = specs[k % specs.length];
      const cost = hitungHarga(spec, prices);
      const d = new Date();
      d.setDate(d.getDate() - day);
      d.setHours(8 + i * 2, (k * 17) % 60, 0, 0);
      if (d > new Date()) d.setTime(Date.now() - (perDay - i) * 12 * 60_000); // jangan sampai di masa depan
      const at = localStamp(d);
      let status = 'Selesai';
      if (day === 0) status = ['Selesai', 'Siap diambil', 'Dicetak', 'Diterima', 'Diterima'][i];
      const method = ['Tunai', 'QRIS', 'Bayar saat ambil'][k % 3];
      const paid = status === 'Selesai' || method !== 'Bayar saat ambil' ? 1 : 0;
      const finalMethod = status === 'Selesai' && method === 'Bayar saat ambil' ? 'Tunai' : method;
      const userId = users[1 + (k % 2)];
      const r = insert.run(names[k % names.length], null, k % 2 ? 'WhatsApp' : 'Datang langsung', spec.service, spec.paper,
        spec.color, spec.sides, spec.pages, spec.copies, spec.binding, finalMethod, paid,
        cost.printCost, cost.bindingCost, cost.total, status, userId, at, at);
      const id = Number(r.lastInsertRowid);
      setCode.run(orderCode(id), id);
      log.run(id, 'Pesanan dibuat', userId, at);
      if (status !== 'Diterima') log.run(id, `Status diubah ke ${status}`, userId, at);
    }
  }
}

export const orderCode = (id) => 'CK-' + String(id).padStart(4, '0');

export function localStamp(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export { lembarKertas };

seed();
