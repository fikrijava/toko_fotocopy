// Halaman Kategori Layanan (khusus pemilik): tambah, ubah, hapus kategori.

import { get, post, put, del } from '../api.js';
import { esc, modal, toast, confirmDialog, showModalError } from '../ui.js';

export async function render(main, ctx) {
  const { categories } = await get('/api/categories');
  if (!ctx.stillHere()) return;

  main.innerHTML = `
    <div class="page-head"><h1>Kategori Layanan</h1><button class="btn primary" id="add">+ Tambah Kategori</button></div>
    <div class="table-wrap" style="max-width:720px"><table class="tbl">
      <thead><tr><th style="width:56px">No</th><th>Nama Kategori</th><th class="num">Jumlah Layanan</th><th>Aksi</th></tr></thead>
      <tbody>${categories.map((c, i) => `<tr><td>${i + 1}</td><td><b>${esc(c.name)}</b></td><td class="num">${c.service_count}</td>
        <td class="nowrap"><button class="link" data-act="edit" data-id="${c.id}">Edit</button> | <button class="link del" data-act="del" data-id="${c.id}">Hapus</button></td></tr>`).join('')
        || '<tr><td colspan="4" class="empty">Belum ada kategori.</td></tr>'}</tbody>
    </table></div>
    <p class="muted small">Kategori yang masih memiliki layanan tidak dapat dihapus. Layanan diatur di menu Daftar Harga.</p>`;

  const refresh = () => render(main, ctx);
  main.querySelector('#add').addEventListener('click', () => edit(null, refresh));
  main.querySelector('tbody').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const c = categories.find((x) => x.id === Number(b.dataset.id));
    if (b.dataset.act === 'edit') return edit(c, refresh);
    if (await confirmDialog(`Hapus kategori "${c.name}"?`, 'Kategori yang dihapus tidak muncul lagi di Daftar Harga.', 'Ya, hapus', true)) {
      try { await del(`/api/categories/${c.id}`); toast(`Kategori "${c.name}" dihapus.`); refresh(); }
      catch (ex) { toast(ex.message, 'error'); }
    }
  });
}

async function edit(c, refresh) {
  const ok = await modal({
    title: c ? 'Ubah kategori' : 'Tambah kategori',
    body: `<div class="field"><label for="k-name">${c ? 'Nama kategori' : 'Nama kategori baru'}</label>
      <input id="k-name" class="input" maxlength="40" value="${esc(c?.name || '')}" placeholder="Contoh: Laminating"></div>`,
    actions: [{ label: 'Batal', kind: 'plain', value: null }, { label: 'Simpan', kind: 'primary', value: true }],
    onAction: async (v, wrap) => {
      const input = wrap.querySelector('#k-name');
      const name = input.value.trim();
      if (!name) { input.classList.add('invalid'); showModalError(wrap, 'Nama kategori wajib diisi.'); return true; }
      try {
        if (c) await put(`/api/categories/${c.id}`, { name }); else await post('/api/categories', { name });
        toast(c ? `Kategori diperbarui menjadi "${name}".` : `Kategori "${name}" ditambahkan.`);
        return false;
      } catch (ex) { showModalError(wrap, ex.message); return true; }
    },
  });
  if (ok) refresh();
}
