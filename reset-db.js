// Menghapus database lalu membuatnya ulang dengan data contoh.
// Jalankan saat server mati:  npm run reset-db

import { rmSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'database');
for (const f of ['cetakkilat.db', 'cetakkilat.db-wal', 'cetakkilat.db-shm']) {
  const p = path.join(dir, f);
  if (existsSync(p)) rmSync(p);
}
await import('./db.js');
console.log('Database sudah dikosongkan dan diisi ulang dengan data contoh.');
