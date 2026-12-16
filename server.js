// Server CetakKilat: melayani file tampilan (folder public) dan API JSON.
// Hanya memakai modul bawaan Node.js, jadi tidak perlu "npm install".
// Jalankan dengan:  node server.js   lalu buka http://localhost:3000

import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { db, hashPassword, transaction, priceMap, orderCode, localStamp, lembarKertas } from './db.js';
import { hitungHarga, PILIHAN } from './public/js/pricing.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT) || 3000;
const SESSION_MINUTES = 30;
const STATUS_FLOW = ['Diterima', 'Dicetak', 'Siap diambil', 'Selesai'];

// ---------------------------------------------------------------- utilitas
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'object' && !Buffer.isBuffer(body) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(data);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) fail(413, 'Data terlalu besar.');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { fail(400, 'Format data tidak valid.'); }
}

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const text = (v, max = 100) => String(v ?? '').trim().slice(0, max);
const int = (v) => (Number.isFinite(Number(v)) ? Math.floor(Number(v)) : NaN);
function oneOf(value, list, label) {
  if (!list.includes(value)) fail(400, `${label} tidak valid.`);
  return value;
}
const today = () => localStamp().slice(0, 10);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

// ---------------------------------------------------------------- sesi login
function createSession(userId) {
  const token = randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, Date.now() + SESSION_MINUTES * 60_000);
  return token;
}

function currentUser(req) {
  const token = parseCookies(req.headers.cookie).ck_session;
  if (!token) return null;
  const row = db.prepare(`SELECT s.token, s.expires_at, u.id, u.username, u.name, u.role, u.active
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
  if (!row) return null;
  if (row.expires_at < Date.now() || !row.active) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  // sesi diperpanjang setiap ada aktivitas
  db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run(Date.now() + SESSION_MINUTES * 60_000, token);
  return { id: row.id, username: row.username, name: row.name, role: row.role, token };
}

// Cookie sesi (tanpa Max-Age) hilang saat browser ditutup; masa berlaku 30 menit diatur di server.
const sessionCookie = (token, maxAge = null) =>
  `ck_session=${token}; HttpOnly; SameSite=Strict; Path=/${maxAge === null ? '' : `; Max-Age=${maxAge}`}`;

// percobaan login gagal (dibatasi 5 kali per menit per username)
const failedLogins = new Map();

// ---------------------------------------------------------------- data pesanan
function orderRow(o) {
  return o && { ...o, paid: !!o.paid };
}

function getOrder(id) {
  const o = db.prepare(`SELECT o.*, u.name AS created_by_name FROM orders o
    LEFT JOIN users u ON u.id = o.created_by WHERE o.id = ?`).get(id);
  if (!o) fail(404, 'Pesanan tidak ditemukan.');
  o.extras = db.prepare('SELECT name, price, qty, subtotal FROM order_extras WHERE order_id = ?').all(id);
  o.logs = db.prepare(`SELECT l.action, l.created_at, u.name AS user_name FROM order_logs l
    LEFT JOIN users u ON u.id = l.user_id WHERE l.order_id = ? ORDER BY l.id`).all(id);
  return orderRow(o);
}

function addLog(orderId, action, userId) {
  db.prepare('INSERT INTO order_logs (order_id, action, user_id, created_at) VALUES (?, ?, ?, ?)').run(orderId, action, userId, localStamp());
}

function moveStock(code, change, reason, orderId, userId) {
  const m = db.prepare('SELECT id, name, stock, unit FROM materials WHERE code = ?').get(code);
  if (!m || change === 0) return null;
  const newStock = Math.max(0, m.stock + change);
  db.prepare('UPDATE materials SET stock = ? WHERE id = ?').run(newStock, m.id);
  db.prepare('INSERT INTO stock_movements (material_id, change, reason, order_id, user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(m.id, newStock - m.stock, reason, orderId, userId, localStamp());
  if (m.stock + change < 0) return `Stok ${m.name} tidak mencukupi (tercatat ${m.stock} ${m.unit}). Periksa stok fisik.`;
  return null;
}

function materialUsage(o) {
  const usage = [[`KERTAS_${o.paper}`, lembarKertas(o)]];
  if (o.binding === 'Mika') usage.push(['MIKA', o.copies]);
  if (o.binding === 'Spiral') usage.push(['SPIRAL', o.copies]);
  return usage;
}

// ---------------------------------------------------------------- daftar rute API
const routes = [];
const route = (method, pattern, handler, opts = {}) =>
  routes.push({ method, regex: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>\\d+)')}$`), handler, auth: opts.auth ?? true, role: opts.role });

// ----- login & akun
route('POST', '/api/login', async ({ body, res }) => {
  const username = text(body.username, 40).toLowerCase();
  const password = String(body.password ?? '');
  if (!username || !password) fail(400, 'Username dan password wajib diisi.');

  const rec = failedLogins.get(username);
  if (rec && rec.count >= 5 && Date.now() - rec.at < 60_000) fail(429, 'Terlalu banyak percobaan. Coba lagi dalam 1 menit.');

  const u = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  let ok = false;
  if (u && u.active) {
    const { hash } = hashPassword(password, u.salt);
    ok = timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(u.password_hash, 'hex'));
  }
  if (!ok) {
    failedLogins.set(username, { count: (rec && Date.now() - rec.at < 60_000 ? rec.count : 0) + 1, at: Date.now() });
    fail(401, 'Username atau password salah.');
  }
  failedLogins.delete(username);
  const token = createSession(u.id);
  send(res, 200, { user: { id: u.id, username: u.username, name: u.name, role: u.role } },
    { 'Set-Cookie': sessionCookie(token) });
}, { auth: false });

route('POST', '/api/logout', ({ user, res }) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(user.token);
  send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) });
});

route('GET', '/api/me', ({ user }) => ({ user: { id: user.id, username: user.username, name: user.name, role: user.role } }));

route('POST', '/api/password', ({ user, body }) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  const { hash } = hashPassword(String(body.old_password ?? ''), u.salt);
  if (hash !== u.password_hash) fail(400, 'Password lama salah.');
  const pw = String(body.new_password ?? '');
  if (pw.length < 6) fail(400, 'Password baru minimal 6 karakter.');
  const h = hashPassword(pw);
  db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(h.hash, h.salt, user.id);
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(user.id, user.token);
  return { ok: true };
});

// ----- beranda
route('GET', '/api/dashboard', () => {
  const t = today();
  const s = db.prepare(`SELECT COUNT(*) AS orders,
      COALESCE(SUM(total), 0) AS revenue,
      COALESCE(SUM(CASE WHEN paid = 1 THEN total ELSE 0 END), 0) AS cash
    FROM orders WHERE date(created_at) = ? AND status <> 'Dibatalkan'`).get(t);
  const active = db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE status IN ('Diterima','Dicetak','Siap diambil')`).get().n;
  const unpaid = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM orders WHERE paid = 0 AND status <> 'Dibatalkan'`).get();
  const lowStock = db.prepare('SELECT id, name, unit, stock, min_stock FROM materials WHERE stock < min_stock ORDER BY name').all();
  const recent = db.prepare(`SELECT id, code, customer_name, service, paper, color, sides, pages, copies, binding, total, paid, status, created_at
    FROM orders ORDER BY id DESC LIMIT 6`).all().map(orderRow);
  return { today: t, orders: s.orders, revenue: s.revenue, cash: s.cash, active, unpaid, lowStock, recent };
});

// ----- harga untuk formulir pesanan
route('GET', '/api/prices', () => ({
  prices: priceMap(),
  extras: db.prepare(`SELECT s.id, s.name, s.unit, s.price FROM services s WHERE s.code IS NULL ORDER BY s.name`).all(),
  options: PILIHAN,
}));

// ----- pesanan
route('GET', '/api/orders', ({ query }) => {
  const where = [];
  const params = [];
  const status = query.get('status') || 'Aktif';
  if (status === 'Aktif') where.push(`o.status IN ('Diterima','Dicetak','Siap diambil')`);
  else if (status !== 'Semua') { where.push('o.status = ?'); params.push(oneOf(status, [...STATUS_FLOW, 'Dibatalkan'], 'Status')); }
  const q = text(query.get('q'), 60);
  if (q) { where.push('(o.code LIKE ? OR o.customer_name LIKE ? OR o.phone LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (query.get('unpaid') === '1') where.push(`o.paid = 0 AND o.status <> 'Dibatalkan'`);
  const date = query.get('date');
  if (date && isDate(date)) { where.push('date(o.created_at) = ?'); params.push(date); }
  const order = status === 'Aktif' ? 'o.id ASC' : 'o.id DESC';
  const sql = `SELECT o.id, o.code, o.customer_name, o.phone, o.source, o.service, o.paper, o.color, o.sides, o.pages, o.copies,
      o.binding, o.payment_method, o.paid, o.total, o.status, o.created_at, u.name AS created_by_name,
      (SELECT COUNT(*) FROM order_extras e WHERE e.order_id = o.id) AS extras_count
    FROM orders o LEFT JOIN users u ON u.id = o.created_by
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT 300`;
  return { orders: db.prepare(sql).all(...params).map(orderRow) };
});

route('GET', '/api/orders/:id', ({ params }) => ({ order: getOrder(int(params.id)) }));

route('POST', '/api/orders', ({ user, body }) => {
  const name = text(body.customer_name, 80);
  if (!name) fail(400, 'Nama pelanggan wajib diisi.');
  const phone = text(body.phone, 20).replace(/[^\d+]/g, '') || null;
  const spec = {
    source: oneOf(body.source, PILIHAN.source, 'Sumber pesanan'),
    service: oneOf(body.service, PILIHAN.service, 'Layanan'),
    paper: oneOf(body.paper, PILIHAN.paper, 'Ukuran kertas'),
    color: oneOf(body.color, PILIHAN.color, 'Warna'),
    sides: oneOf(body.sides, PILIHAN.sides, 'Sisi cetak'),
    binding: oneOf(body.binding, PILIHAN.binding, 'Jilid'),
    pages: int(body.pages),
    copies: int(body.copies),
  };
  const method = oneOf(body.payment_method, PILIHAN.payment_method, 'Cara pembayaran');
  if (!(spec.pages >= 1 && spec.pages <= 2000)) fail(400, 'Jumlah halaman harus 1–2000.');
  if (!(spec.copies >= 1 && spec.copies <= 500)) fail(400, 'Jumlah rangkap harus 1–500.');

  const extras = [];
  for (const e of Array.isArray(body.extras) ? body.extras.slice(0, 10) : []) {
    const svc = db.prepare('SELECT id, name, price FROM services WHERE id = ? AND code IS NULL').get(int(e.service_id));
    const qty = int(e.qty);
    if (!svc) fail(400, 'Layanan tambahan tidak ditemukan.');
    if (!(qty >= 1 && qty <= 1000)) fail(400, `Jumlah ${svc.name} tidak valid.`);
    extras.push({ ...svc, qty });
  }

  const cost = hitungHarga(spec, priceMap(), extras);
  const notes = text(body.notes, 300) || null;
  const now = localStamp();

  const result = transaction(() => {
    const r = db.prepare(`INSERT INTO orders (code, customer_name, phone, source, service, paper, color, sides, pages, copies,
        binding, payment_method, paid, print_cost, binding_cost, extras_cost, total, status, notes, created_by, created_at, updated_at)
        VALUES ('TMP', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Diterima', ?, ?, ?, ?)`)
      .run(name, phone, spec.source, spec.service, spec.paper, spec.color, spec.sides, spec.pages, spec.copies, spec.binding,
        method, method === 'Bayar saat ambil' ? 0 : 1, cost.printCost, cost.bindingCost, cost.extrasCost, cost.total, notes, user.id, now, now);
    const id = Number(r.lastInsertRowid);
    const code = orderCode(id);
    db.prepare('UPDATE orders SET code = ? WHERE id = ?').run(code, id);
    const addExtra = db.prepare('INSERT INTO order_extras (order_id, service_id, name, price, qty, subtotal) VALUES (?, ?, ?, ?, ?, ?)');
    for (const e of extras) addExtra.run(id, e.id, e.name, e.price, e.qty, e.price * e.qty);
    addLog(id, 'Pesanan dibuat', user.id);
    const warnings = [];
    for (const [mat, qty] of materialUsage(spec)) {
      const w = moveStock(mat, -qty, `Pemakaian pesanan ${code}`, id, user.id);
      if (w) warnings.push(w);
    }
    return { id, code, warnings };
  });
  return { order: getOrder(result.id), warnings: result.warnings };
});

route('POST', '/api/orders/:id/next', ({ user, params, body }) => {
  const o = getOrder(int(params.id));
  const i = STATUS_FLOW.indexOf(o.status);
  if (i < 0 || i === STATUS_FLOW.length - 1) fail(400, `Pesanan berstatus ${o.status} tidak dapat diubah lagi.`);
  const next = STATUS_FLOW[i + 1];
  transaction(() => {
    if (next === 'Selesai' && !o.paid) {
      if (!['Tunai', 'QRIS'].includes(body.payment_method)) fail(400, 'Pesanan belum lunas. Pilih cara pembayaran (Tunai atau QRIS) sebelum menyelesaikan.');
      const method = body.payment_method;
      db.prepare('UPDATE orders SET paid = 1, payment_method = ? WHERE id = ?').run(method, o.id);
      addLog(o.id, `Pembayaran ${method} diterima`, user.id);
    }
    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(next, localStamp(), o.id);
    addLog(o.id, `Status diubah ke ${next}`, user.id);
  });
  return { order: getOrder(o.id) };
});

route('POST', '/api/orders/:id/pay', ({ user, params, body }) => {
  const o = getOrder(int(params.id));
  if (o.paid) fail(400, 'Pesanan sudah lunas.');
  if (o.status === 'Dibatalkan') fail(400, 'Pesanan sudah dibatalkan.');
  const method = oneOf(body.payment_method, ['Tunai', 'QRIS'], 'Cara pembayaran');
  transaction(() => {
    db.prepare('UPDATE orders SET paid = 1, payment_method = ?, updated_at = ? WHERE id = ?').run(method, localStamp(), o.id);
    addLog(o.id, `Pembayaran ${method} diterima`, user.id);
  });
  return { order: getOrder(o.id) };
});

route('POST', '/api/orders/:id/cancel', ({ user, params, body }) => {
  const o = getOrder(int(params.id));
  if (o.status !== 'Diterima') fail(400, 'Hanya pesanan berstatus Diterima yang dapat dibatalkan.');
  const reason = text(body.reason, 120) || 'tanpa alasan';
  transaction(() => {
    db.prepare(`UPDATE orders SET status = 'Dibatalkan', updated_at = ? WHERE id = ?`).run(localStamp(), o.id);
    addLog(o.id, `Pesanan dibatalkan (${reason})`, user.id);
    for (const [mat, qty] of materialUsage(o)) moveStock(mat, qty, `Pembatalan pesanan ${o.code}`, o.id, user.id);
  });
  return { order: getOrder(o.id) };
});

// ----- stok bahan
route('GET', '/api/materials', () => ({
  materials: db.prepare('SELECT * FROM materials ORDER BY (stock < min_stock) DESC, name').all(),
}));

route('GET', '/api/materials/:id/movements', ({ params }) => ({
  movements: db.prepare(`SELECT m.change, m.reason, m.created_at, u.name AS user_name FROM stock_movements m
    LEFT JOIN users u ON u.id = m.user_id WHERE m.material_id = ? ORDER BY m.id DESC LIMIT 30`).all(int(params.id)),
}));

route('POST', '/api/materials/:id/adjust', ({ user, params, body }) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(int(params.id));
  if (!m) fail(404, 'Bahan tidak ditemukan.');
  const change = int(body.change);
  if (!change || Math.abs(change) > 100000) fail(400, 'Jumlah perubahan stok tidak valid.');
  if (m.stock + change < 0) fail(400, `Stok ${m.name} hanya ${m.stock} ${m.unit}.`);
  const reason = text(body.reason, 120) || (change > 0 ? 'Tambah stok' : 'Pemakaian manual');
  transaction(() => {
    db.prepare('UPDATE materials SET stock = stock + ? WHERE id = ?').run(change, m.id);
    db.prepare('INSERT INTO stock_movements (material_id, change, reason, user_id, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(m.id, change, reason, user.id, localStamp());
  });
  return { material: db.prepare('SELECT * FROM materials WHERE id = ?').get(m.id) };
});

function materialInput(body) {
  const name = text(body.name, 60);
  const unit = text(body.unit, 20);
  const min = int(body.min_stock);
  if (!name) fail(400, 'Nama bahan wajib diisi.');
  if (!unit) fail(400, 'Satuan wajib diisi.');
  if (!(min >= 0)) fail(400, 'Batas minimum tidak valid.');
  return { name, unit, min };
}

route('POST', '/api/materials', ({ user, body }) => {
  const { name, unit, min } = materialInput(body);
  const stock = int(body.stock) >= 0 ? int(body.stock) : 0;
  const r = transaction(() => {
    const r = db.prepare('INSERT INTO materials (name, unit, stock, min_stock) VALUES (?, ?, ?, ?)').run(name, unit, stock, min);
    if (stock) db.prepare('INSERT INTO stock_movements (material_id, change, reason, user_id, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(r.lastInsertRowid, stock, 'Stok awal', user.id, localStamp());
    return r;
  });
  return { id: Number(r.lastInsertRowid) };
}, { role: 'pemilik' });

route('PUT', '/api/materials/:id', ({ params, body }) => {
  const { name, unit, min } = materialInput(body);
  const r = db.prepare('UPDATE materials SET name = ?, unit = ?, min_stock = ? WHERE id = ?').run(name, unit, min, int(params.id));
  if (!r.changes) fail(404, 'Bahan tidak ditemukan.');
  return { ok: true };
}, { role: 'pemilik' });

route('DELETE', '/api/materials/:id', ({ params }) => {
  const m = db.prepare('SELECT * FROM materials WHERE id = ?').get(int(params.id));
  if (!m) fail(404, 'Bahan tidak ditemukan.');
  if (m.code) fail(400, `${m.name} dipakai untuk pengurangan stok otomatis dan tidak dapat dihapus.`);
  db.prepare('DELETE FROM materials WHERE id = ?').run(m.id);
  return { ok: true };
}, { role: 'pemilik' });

// ----- kategori layanan
route('GET', '/api/categories', () => ({
  categories: db.prepare(`SELECT c.id, c.name, COUNT(s.id) AS service_count FROM categories c
    LEFT JOIN services s ON s.category_id = c.id GROUP BY c.id ORDER BY c.id`).all(),
}));

function categoryName(body) {
  const name = text(body.name, 40);
  if (!name) fail(400, 'Nama kategori wajib diisi.');
  return name;
}

route('POST', '/api/categories', ({ body }) => {
  const name = categoryName(body);
  if (db.prepare('SELECT 1 FROM categories WHERE name = ? COLLATE NOCASE').get(name)) fail(400, `Kategori "${name}" sudah ada.`);
  return { id: Number(db.prepare('INSERT INTO categories (name) VALUES (?)').run(name).lastInsertRowid) };
}, { role: 'pemilik' });

route('PUT', '/api/categories/:id', ({ params, body }) => {
  const name = categoryName(body);
  if (db.prepare('SELECT 1 FROM categories WHERE name = ? COLLATE NOCASE AND id <> ?').get(name, int(params.id))) fail(400, `Kategori "${name}" sudah ada.`);
  const r = db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, int(params.id));
  if (!r.changes) fail(404, 'Kategori tidak ditemukan.');
  return { ok: true };
}, { role: 'pemilik' });

route('DELETE', '/api/categories/:id', ({ params }) => {
  const n = db.prepare('SELECT COUNT(*) AS n FROM services WHERE category_id = ?').get(int(params.id)).n;
  if (n > 0) fail(400, `Kategori masih memiliki ${n} layanan. Pindahkan atau hapus layanannya terlebih dahulu.`);
  const r = db.prepare('DELETE FROM categories WHERE id = ?').run(int(params.id));
  if (!r.changes) fail(404, 'Kategori tidak ditemukan.');
  return { ok: true };
}, { role: 'pemilik' });

// ----- daftar harga
route('GET', '/api/services', () => ({
  services: db.prepare(`SELECT s.id, s.code, s.name, s.unit, s.price, s.category_id, c.name AS category
    FROM services s JOIN categories c ON c.id = s.category_id ORDER BY c.id, s.id`).all(),
}));

function serviceInput(body) {
  const name = text(body.name, 60);
  const unit = text(body.unit, 20) || 'lembar';
  const price = int(body.price);
  const category = int(body.category_id);
  if (!name) fail(400, 'Nama layanan wajib diisi.');
  if (!(price >= 0 && price <= 10_000_000)) fail(400, 'Harga tidak valid.');
  if (!db.prepare('SELECT 1 FROM categories WHERE id = ?').get(category)) fail(400, 'Pilih kategori yang tersedia.');
  return { name, unit, price, category };
}

route('POST', '/api/services', ({ body }) => {
  const s = serviceInput(body);
  const r = db.prepare('INSERT INTO services (category_id, name, unit, price) VALUES (?, ?, ?, ?)').run(s.category, s.name, s.unit, s.price);
  return { id: Number(r.lastInsertRowid) };
}, { role: 'pemilik' });

route('PUT', '/api/services/:id', ({ params, body }) => {
  const old = db.prepare('SELECT * FROM services WHERE id = ?').get(int(params.id));
  if (!old) fail(404, 'Layanan tidak ditemukan.');
  const s = serviceInput({ category_id: old.category_id, ...body });
  // layanan utama (berkode) tetap di kategorinya agar rumus harga tidak berubah arti
  const category = old.code ? old.category_id : s.category;
  db.prepare('UPDATE services SET name = ?, unit = ?, price = ?, category_id = ? WHERE id = ?').run(s.name, s.unit, s.price, category, old.id);
  return { ok: true };
}, { role: 'pemilik' });

route('DELETE', '/api/services/:id', ({ params }) => {
  const s = db.prepare('SELECT * FROM services WHERE id = ?').get(int(params.id));
  if (!s) fail(404, 'Layanan tidak ditemukan.');
  if (s.code) fail(400, `${s.name} dipakai untuk hitung harga otomatis dan tidak dapat dihapus. Ubah harganya saja.`);
  db.prepare('DELETE FROM services WHERE id = ?').run(s.id);
  return { ok: true };
}, { role: 'pemilik' });

// ----- laporan penjualan
route('GET', '/api/reports', ({ query }) => {
  const from = isDate(query.get('from')) ? query.get('from') : today();
  const to = isDate(query.get('to')) ? query.get('to') : today();
  if (from > to) fail(400, 'Tanggal awal harus sebelum tanggal akhir.');
  const range = [from, to];
  const cond = `date(created_at) BETWEEN ? AND ? AND status <> 'Dibatalkan'`;
  const rows = db.prepare(`SELECT date(created_at) AS date, COUNT(*) AS orders, SUM(total) AS revenue,
      SUM(CASE WHEN paid = 1 THEN total ELSE 0 END) AS paid, SUM(CASE WHEN paid = 0 THEN total ELSE 0 END) AS unpaid
    FROM orders WHERE ${cond} GROUP BY date(created_at) ORDER BY date`).all(...range);
  const totals = db.prepare(`SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue,
      COALESCE(SUM(CASE WHEN paid = 1 THEN total ELSE 0 END),0) AS paid,
      COALESCE(SUM(CASE WHEN paid = 0 THEN total ELSE 0 END),0) AS unpaid,
      COALESCE(SUM(CASE WHEN paid = 1 AND payment_method = 'Tunai' THEN total ELSE 0 END),0) AS cash,
      COALESCE(SUM(CASE WHEN paid = 1 AND payment_method = 'QRIS' THEN total ELSE 0 END),0) AS qris
    FROM orders WHERE ${cond}`).get(...range);
  const byEmployee = db.prepare(`SELECT u.name, COUNT(*) AS orders, SUM(o.total) AS revenue FROM orders o
    LEFT JOIN users u ON u.id = o.created_by WHERE date(o.created_at) BETWEEN ? AND ? AND o.status <> 'Dibatalkan'
    GROUP BY o.created_by ORDER BY revenue DESC`).all(...range);
  const byService = db.prepare(`SELECT service || ' ' || color AS name, COUNT(*) AS orders, SUM(total) AS revenue
    FROM orders WHERE ${cond} GROUP BY service, color ORDER BY revenue DESC`).all(...range);
  const cancelled = db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE date(created_at) BETWEEN ? AND ? AND status = 'Dibatalkan'`).get(...range).n;
  return { from, to, rows, totals, byEmployee, byService, cancelled };
}, { role: 'pemilik' });

// ----- pengguna (khusus pemilik)
route('GET', '/api/users', () => ({
  users: db.prepare('SELECT id, username, name, role, active, created_at FROM users ORDER BY role DESC, id').all()
    .map((u) => ({ ...u, active: !!u.active })),
}), { role: 'pemilik' });

route('POST', '/api/users', ({ body }) => {
  const username = text(body.username, 30).toLowerCase();
  const name = text(body.name, 60);
  const role = oneOf(body.role, ['karyawan', 'pemilik'], 'Peran');
  const pw = String(body.password ?? '');
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) fail(400, 'Username 3–30 karakter: huruf kecil, angka, titik, atau garis bawah.');
  if (!name) fail(400, 'Nama wajib diisi.');
  if (pw.length < 6) fail(400, 'Password minimal 6 karakter.');
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) fail(400, `Username "${username}" sudah dipakai.`);
  const h = hashPassword(pw);
  const r = db.prepare('INSERT INTO users (username, name, role, password_hash, salt) VALUES (?, ?, ?, ?, ?)').run(username, name, role, h.hash, h.salt);
  return { id: Number(r.lastInsertRowid) };
}, { role: 'pemilik' });

route('POST', '/api/users/:id/reset', ({ params, body }) => {
  const pw = String(body.password ?? '');
  if (pw.length < 6) fail(400, 'Password minimal 6 karakter.');
  const h = hashPassword(pw);
  const r = db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(h.hash, h.salt, int(params.id));
  if (!r.changes) fail(404, 'Pengguna tidak ditemukan.');
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(int(params.id));
  return { ok: true };
}, { role: 'pemilik' });

route('POST', '/api/users/:id/active', ({ user, params, body }) => {
  const id = int(params.id);
  if (id === user.id) fail(400, 'Anda tidak dapat menonaktifkan akun sendiri.');
  const active = body.active ? 1 : 0;
  const r = db.prepare('UPDATE users SET active = ? WHERE id = ?').run(active, id);
  if (!r.changes) fail(404, 'Pengguna tidak ditemukan.');
  if (!active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  return { ok: true };
}, { role: 'pemilik' });

// ---------------------------------------------------------------- file statis
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json',
};

async function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return send(res, 400, 'Alamat tidak valid.'); }
  if (rel === '/' || rel === '') rel = '/index.html';
  const file = path.resolve(PUBLIC_DIR, '.' + rel);
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Akses ditolak.');
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error('bukan file');
    const data = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch {
    send(res, 404, 'Halaman tidak ditemukan.');
  }
}

// ---------------------------------------------------------------- server
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Metode tidak diizinkan.');
      return await serveStatic(req, res, url.pathname);
    }
    const match = routes.find((r) => r.method === req.method && r.regex.test(url.pathname));
    if (!match) fail(404, 'Alamat API tidak ditemukan.');
    const user = currentUser(req);
    if (match.auth && !user) fail(401, 'Sesi berakhir. Silakan masuk kembali.');
    if (match.role && user.role !== match.role) fail(403, 'Menu ini hanya untuk pemilik.');
    const body = ['POST', 'PUT'].includes(req.method) ? await readJson(req) : {};
    const params = url.pathname.match(match.regex).groups || {};
    const result = await match.handler({ req, res, user, body, params, query: url.searchParams });
    if (!res.writableEnded) send(res, 200, result ?? { ok: true });
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    console.error(err);
    send(res, 500, { error: 'Terjadi kesalahan di server.' });
  }
});

// hapus sesi kedaluwarsa setiap 10 menit
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()), 10 * 60_000).unref();

server.listen(PORT, () => {
  console.log(`CetakKilat berjalan di http://localhost:${PORT}`);
  console.log('Akun contoh: pemilik / pemilik123, kasir1 / kasir123, operator1 / operator123');
});
