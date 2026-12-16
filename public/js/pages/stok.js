// Halaman Stok Bahan: sisa stok, peringatan hampir habis, tambah/kurangi stok, riwayat.

import { get, post, put, del } from '../api.js';
import { esc, angka, modal, toast, confirmDialog, showModalError, tanggal } from '../ui.js';

const rim = (m) => (m.unit === 'lembar' && m.code && m.code.startsWith('KERTAS') ? ` <span class="muted small">(${(m.stock / 500).toLocaleString('id-ID', { maximumFractionDigits: 1 })} rim)</span>` : '');

export async function render(main, ctx) {
  const { materials } = await get('/api/materials');
  if (!ctx.stillHere()) return;
  const low = materials.filter((m) => m.stock < m.min_stock);

  main.innerHTML = `
    <div class="page-head"><h1>Stok Bahan</h1>${ctx.isOwner ? '<button class="btn primary" id="add">+ Tambah bahan baru</button>' : ''}</div>
    ${low.length ? `<div class="notice warn" role="alert"><b>⚠</b><div>${low.length} bahan berada di bawah batas minimum. ${ctx.isOwner ? 'Segera belanja ulang.' : 'Laporkan ke pemilik.'}</div></div>` : '<div class="notice info">✓ Semua stok bahan di atas batas minimum.</div>'}
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>No</th><th>Bahan</th><th class="num">Sisa</th><th class="num">Batas minimum</th><th>Status</th><th>Aksi</th></tr></thead>
      <tbody>${materials.map((m, i) => {
        const isLow = m.stock < m.min_stock;
        return `<tr class="${isLow ? 'low' : ''}">
          <td>${i + 1}</td><td><b>${esc(m.name)}</b>${m.code ? ' <span class="tag" title="Berkurang otomatis saat pesanan disimpan">otomatis</span>' : ''}</td>
          <td class="num"><b>${angka(m.stock)} ${esc(m.unit)}</b>${rim(m)}</td><td class="num">${angka(m.min_stock)} ${esc(m.unit)}</td>
          <td><span class="pill ${isLow ? '' : 'st-Selesai'}" style="${isLow ? 'background:#FEE2E2;color:#7F1D1D' : ''}">${isLow ? '⚠ Hampir habis' : 'Aman'}</span></td>
          <td class="nowrap"><button class="link" data-act="in" data-id="${m.id}">+ Tambah</button>
            <button class="link" data-act="out" data-id="${m.id}">− Pakai</button>
            <button class="link" data-act="log" data-id="${m.id}">Riwayat</button>
            ${ctx.isOwner ? `<button class="link" data-act="edit" data-id="${m.id}">Edit</button>${m.code ? '' : `<button class="link del" data-act="del" data-id="${m.id}">Hapus</button>`}` : ''}</td>
        </tr>`;
      }).join('')}</tbody></table></div>
    <p class="muted small">Bahan bertanda <span class="tag">otomatis</span> berkurang sendiri saat pesanan disimpan (kertas sesuai jumlah lembar, mika dan spiral sesuai jumlah jilid). Tinta dan bahan lain dicatat manual melalui tombol − Pakai.</p>`;

  const refresh = () => render(main, ctx);
  main.querySelector('#add')?.addEventListener('click', () => editMaterial(null, refresh));
  main.querySelector('tbody').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const m = materials.find((x) => x.id === Number(b.dataset.id));
    if (b.dataset.act === 'in' || b.dataset.act === 'out') adjust(m, b.dataset.act === 'in' ? 1 : -1, refresh);
    if (b.dataset.act === 'log') showLog(m);
    if (b.dataset.act === 'edit') editMaterial(m, refresh);
    if (b.dataset.act === 'del' && await confirmDialog(`Hapus ${m.name}?`, 'Bahan dan riwayat stoknya akan dihapus.', 'Ya, hapus', true)) {
      try { await del(`/api/materials/${m.id}`); toast(`${m.name} dihapus.`); refresh(); } catch (ex) { toast(ex.message, 'error'); }
    }
  });
}

async function adjust(m, sign, refresh) {
  const isPaper = m.unit === 'lembar' && m.code?.startsWith('KERTAS');
  const ok = await modal({
    title: `${sign > 0 ? 'Tambah' : 'Kurangi'} stok ${m.name}`,
    body: `<p class="muted" style="margin:0">Sisa sekarang: <b>${angka(m.stock)} ${esc(m.unit)}</b></p>
      <div class="field"><label for="jml">Jumlah (${esc(m.unit)})</label><input id="jml" class="input" type="number" min="1" value="${isPaper && sign > 0 ? 500 : 1}" inputmode="numeric">
      ${isPaper ? '<span class="muted small">1 rim = 500 lembar</span>' : ''}</div>
      <div class="field"><label for="ket">Keterangan</label><input id="ket" class="input" maxlength="120" value="${sign > 0 ? 'Belanja / tambah stok' : 'Pemakaian manual'}"></div>`,
    actions: [{ label: 'Batal', kind: 'plain', value: null }, { label: 'Simpan', kind: 'primary', value: true }],
    onAction: async (v, wrap) => {
      const qty = Math.floor(Number(wrap.querySelector('#jml').value));
      if (!(qty > 0)) { showModalError(wrap, 'Isi jumlah lebih dari 0.'); return true; }
      try {
        await post(`/api/materials/${m.id}/adjust`, { change: sign * qty, reason: wrap.querySelector('#ket').value });
        toast(`Stok ${m.name} ${sign > 0 ? 'ditambah' : 'dikurangi'} ${angka(qty)} ${m.unit}.`);
        return false;
      } catch (ex) { showModalError(wrap, ex.message); return true; }
    },
  });
  if (ok) refresh();
}

async function showLog(m) {
  const { movements } = await get(`/api/materials/${m.id}/movements`);
  await modal({
    title: `Riwayat stok ${m.name}`,
    wide: true,
    body: movements.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Waktu</th><th class="num">Perubahan</th><th>Keterangan</th><th>Oleh</th></tr></thead><tbody>
      ${movements.map((x) => `<tr><td class="nowrap">${esc(tanggal(x.created_at, true))}</td><td class="num" style="color:${x.change < 0 ? 'var(--merah)' : 'var(--hijau)'};font-weight:700">${x.change > 0 ? '+' : ''}${angka(x.change)}</td><td>${esc(x.reason)}</td><td>${esc(x.user_name || '-')}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Belum ada riwayat.</p>',
  });
}

async function editMaterial(m, refresh) {
  const ok = await modal({
    title: m ? `Edit ${m.name}` : 'Tambah bahan baru',
    body: `<div class="field"><label for="m-name">Nama bahan</label><input id="m-name" class="input" maxlength="60" value="${esc(m?.name || '')}" placeholder="Contoh: Kertas HVS 80 gsm"></div>
      <div class="row"><div class="field"><label for="m-unit">Satuan</label><input id="m-unit" class="input" maxlength="20" value="${esc(m?.unit || '')}" placeholder="lembar, botol, set"></div>
      <div class="field"><label for="m-min">Batas minimum</label><input id="m-min" class="input" type="number" min="0" value="${m?.min_stock ?? 0}"></div></div>
      ${m ? '' : '<div class="field"><label for="m-stock">Stok awal</label><input id="m-stock" class="input" type="number" min="0" value="0"></div>'}`,
    actions: [{ label: 'Batal', kind: 'plain', value: null }, { label: 'Simpan', kind: 'primary', value: true }],
    onAction: async (v, wrap) => {
      const body = { name: wrap.querySelector('#m-name').value, unit: wrap.querySelector('#m-unit').value, min_stock: wrap.querySelector('#m-min').value };
      if (!m) body.stock = wrap.querySelector('#m-stock').value;
      try {
        if (m) await put(`/api/materials/${m.id}`, body); else await post('/api/materials', body);
        toast(m ? 'Data bahan diperbarui.' : `Bahan "${body.name.trim()}" ditambahkan.`);
        return false;
      } catch (ex) { showModalError(wrap, ex.message); return true; }
    },
  });
  if (ok) refresh();
}
