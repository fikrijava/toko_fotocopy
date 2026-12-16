// Halaman Daftar Harga. Karyawan hanya melihat; pemilik dapat menambah, mengubah, dan menghapus.

import { get, post, put, del } from '../api.js';
import { esc, rupiah, modal, toast, confirmDialog, showModalError } from '../ui.js';

let filter = '';

export async function render(main, ctx) {
  const [{ services }, { categories }] = await Promise.all([get('/api/services'), get('/api/categories')]);
  if (!ctx.stillHere()) return;
  const shown = filter ? services.filter((s) => String(s.category_id) === filter) : services;

  main.innerHTML = `
    <div class="page-head"><h1>Daftar Harga</h1>${ctx.isOwner ? '<button class="btn primary" id="add">+ Tambah Harga</button>' : ''}</div>
    <div class="toolbar"><label class="label" for="cat">Kategori</label>
      <select id="cat" class="input" style="max-width:260px"><option value="">Semua kategori</option>
      ${categories.map((c) => `<option value="${c.id}" ${String(c.id) === filter ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div>
    <div class="table-wrap" style="max-width:900px"><table class="tbl">
      <thead><tr><th style="width:56px">No</th><th>Layanan</th><th>Kategori</th><th class="num">Harga</th>${ctx.isOwner ? '<th>Aksi</th>' : ''}</tr></thead>
      <tbody>${shown.map((s, i) => `<tr><td>${i + 1}</td>
        <td><b>${esc(s.name)}</b>${s.code ? ' <span class="tag" title="Dipakai untuk hitung total otomatis">hitung otomatis</span>' : ''}</td>
        <td>${esc(s.category)}</td><td class="num"><b>${rupiah(s.price)}</b> <span class="muted small">/${esc(s.unit)}</span></td>
        ${ctx.isOwner ? `<td class="nowrap"><button class="link" data-act="edit" data-id="${s.id}">Edit</button>${s.code ? '' : ` | <button class="link del" data-act="del" data-id="${s.id}">Hapus</button>`}</td>` : ''}</tr>`).join('')
        || `<tr><td colspan="${ctx.isOwner ? 5 : 4}" class="empty">Belum ada layanan pada kategori ini.</td></tr>`}</tbody>
    </table></div>
    <div class="notice info" style="max-width:900px"><div>Aturan hitung: harga per halaman untuk kertas A4. Kertas F4 ditambah biaya <b>Tambahan kertas F4</b>, kertas A3 dihitung <b>2 kali</b> harga A4. Jilid dihitung per rangkap. Layanan tanpa label "hitung otomatis" dapat dipilih sebagai layanan tambahan di Input Pesanan.</div></div>
    ${ctx.isOwner ? '' : '<p class="muted small">Perubahan harga hanya dapat dilakukan oleh pemilik.</p>'}`;

  const refresh = () => render(main, ctx);
  main.querySelector('#cat').addEventListener('change', (e) => { filter = e.target.value; refresh(); });
  if (!ctx.isOwner) return;
  main.querySelector('#add').addEventListener('click', () => edit(null, categories, refresh));
  main.querySelector('tbody').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const s = services.find((x) => x.id === Number(b.dataset.id));
    if (b.dataset.act === 'edit') return edit(s, categories, refresh);
    if (await confirmDialog(`Hapus "${s.name}"?`, 'Layanan ini tidak dapat dipilih lagi di Input Pesanan. Pesanan lama tidak berubah.', 'Ya, hapus', true)) {
      try { await del(`/api/services/${s.id}`); toast(`"${s.name}" dihapus.`); refresh(); } catch (ex) { toast(ex.message, 'error'); }
    }
  });
}

async function edit(s, categories, refresh) {
  const ok = await modal({
    title: s ? `Ubah ${s.name}` : 'Tambah layanan',
    body: `<div class="field"><label for="s-name">Nama layanan</label><input id="s-name" class="input" maxlength="60" value="${esc(s?.name || '')}" placeholder="Contoh: Laminating KTP"></div>
      <div class="field"><label for="s-cat">Kategori</label><select id="s-cat" class="input" ${s?.code ? 'disabled' : ''}>
        ${categories.map((c) => `<option value="${c.id}" ${c.id === s?.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
        ${s?.code ? '<span class="muted small">Kategori layanan hitung otomatis tidak dapat dipindah.</span>' : ''}</div>
      <div class="row"><div class="field"><label for="s-price">Harga (Rp)</label><input id="s-price" class="input" type="number" min="0" step="50" value="${s?.price ?? ''}"></div>
      <div class="field"><label for="s-unit">Per</label><input id="s-unit" class="input" maxlength="20" value="${esc(s?.unit || 'lembar')}"></div></div>`,
    actions: [{ label: 'Batal', kind: 'plain', value: null }, { label: 'Simpan', kind: 'primary', value: true }],
    onAction: async (v, wrap) => {
      const body = { name: wrap.querySelector('#s-name').value, category_id: wrap.querySelector('#s-cat').value,
        price: wrap.querySelector('#s-price').value, unit: wrap.querySelector('#s-unit').value };
      if (body.price === '') { showModalError(wrap, 'Harga wajib diisi.'); return true; }
      try {
        if (s) await put(`/api/services/${s.id}`, body); else await post('/api/services', body);
        toast(s ? 'Harga diperbarui. Pesanan baru langsung memakai harga ini.' : `"${body.name.trim()}" ditambahkan.`);
        return false;
      } catch (ex) { showModalError(wrap, ex.message); return true; }
    },
  });
  if (ok) refresh();
}
