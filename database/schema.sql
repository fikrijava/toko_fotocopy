-- Skema database CetakKilat (SQLite)
-- File ini dijalankan otomatis oleh db.js saat server pertama kali dinyalakan.

PRAGMA foreign_keys = ON;

-- Pengguna sistem: karyawan dan pemilik
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT    NOT NULL UNIQUE,
  name          TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('karyawan', 'pemilik')),
  password_hash TEXT    NOT NULL,
  salt          TEXT    NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Sesi login (cookie). Sesi berakhir setelah 30 menit tidak aktif.
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT    PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

-- Kategori layanan (Print, Fotokopi, Jilid, ...)
CREATE TABLE IF NOT EXISTS categories (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT    NOT NULL UNIQUE
);

-- Daftar harga. Layanan yang memiliki kode dipakai rumus hitung otomatis
-- dan tidak dapat dihapus; layanan tanpa kode menjadi "layanan tambahan".
CREATE TABLE IF NOT EXISTS services (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL REFERENCES categories(id),
  code        TEXT    UNIQUE,
  name        TEXT    NOT NULL,
  unit        TEXT    NOT NULL DEFAULT 'lembar',
  price       INTEGER NOT NULL CHECK (price >= 0)
);

-- Pesanan
CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  code           TEXT    NOT NULL UNIQUE,
  customer_name  TEXT    NOT NULL,
  phone          TEXT,
  source         TEXT    NOT NULL CHECK (source IN ('Datang langsung', 'WhatsApp')),
  service        TEXT    NOT NULL CHECK (service IN ('Print', 'Fotokopi')),
  paper          TEXT    NOT NULL CHECK (paper IN ('A4', 'F4', 'A3')),
  color          TEXT    NOT NULL CHECK (color IN ('Hitam putih', 'Berwarna')),
  sides          TEXT    NOT NULL CHECK (sides IN ('1 sisi', 'Bolak-balik')),
  pages          INTEGER NOT NULL CHECK (pages > 0),
  copies         INTEGER NOT NULL CHECK (copies > 0),
  binding        TEXT    NOT NULL CHECK (binding IN ('Tanpa jilid', 'Mika', 'Spiral')),
  payment_method TEXT    NOT NULL CHECK (payment_method IN ('Tunai', 'QRIS', 'Bayar saat ambil')),
  paid           INTEGER NOT NULL DEFAULT 0,
  print_cost     INTEGER NOT NULL,
  binding_cost   INTEGER NOT NULL,
  extras_cost    INTEGER NOT NULL DEFAULT 0,
  total          INTEGER NOT NULL,
  status         TEXT    NOT NULL DEFAULT 'Diterima'
                 CHECK (status IN ('Diterima', 'Dicetak', 'Siap diambil', 'Selesai', 'Dibatalkan')),
  notes          TEXT,
  created_by     INTEGER REFERENCES users(id),
  created_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Layanan tambahan dalam satu pesanan (misalnya laminating)
CREATE TABLE IF NOT EXISTS order_extras (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
  name       TEXT    NOT NULL,
  price      INTEGER NOT NULL,
  qty        INTEGER NOT NULL CHECK (qty > 0),
  subtotal   INTEGER NOT NULL
);

-- Riwayat perubahan status pesanan: siapa mengubah apa dan kapan
CREATE TABLE IF NOT EXISTS order_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  action     TEXT    NOT NULL,
  user_id    INTEGER REFERENCES users(id),
  created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- Bahan habis pakai. Bahan dengan kode berkurang otomatis saat pesanan disimpan.
CREATE TABLE IF NOT EXISTS materials (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  code      TEXT    UNIQUE,
  name      TEXT    NOT NULL,
  unit      TEXT    NOT NULL,
  stock     INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 0
);

-- Riwayat keluar-masuk stok
CREATE TABLE IF NOT EXISTS stock_movements (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  change      INTEGER NOT NULL,
  reason      TEXT    NOT NULL,
  order_id    INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  user_id     INTEGER REFERENCES users(id),
  created_at  TEXT    NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders(status);
