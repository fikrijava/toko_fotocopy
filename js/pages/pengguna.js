// Halaman Pengguna (khusus pemilik): tambah akun karyawan, reset password, nonaktifkan.

import { get, post } from '../api.js';
import { esc, modal, toast, confirmDialog, showModalError, tanggal } from '../ui.js';

export async function render(main, ctx) {
  const { users } = await get('/api/users');
  if (!ctx.stillHere()) return;

  main.innerHTML = `
    <div class="page-head"><h1>Pengguna</h1><button class="btn primary" id="add">+ Tambah Pengguna</button></div>
    <div class="table-wrap" style="max-width:960px"><table class="tbl">
      <thead><tr><th>Nama</th><th>Username</th><th>Peran</th><th>Status</th><th>Dibuat</th><th>Aksi</th></tr></thead>
      <tbody>${users.map((u) => `<tr>
        <td><b>${esc(u.name)}</b>${u.id === ctx.user.id ? ' <span class="tag">Anda</span>' : ''}</td><td>${esc(u.username)}</td>
        <td style="text-transform:capitalize">${esc(u.role)}</td>
        <td>${u.active ? '<span class="pill st-Selesai">Aktif</span>' : '<span class="pill st-Dibatalkan" style="text-decoration:none">Nonaktif</span>'}</td>
        <td class="nowrap">${esc(tanggal(u.created_at))}</td>
        <td class="nowrap"><button class="link" data-act="reset" data-id="${u.id}">Reset password</button>
          ${u.id === ctx.user.id ? '' : `| <button class="link ${u.active ? 'del' : ''}" data-act="toggle" data-id="${u.id}">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button>`}</td>
      </tr>`).join('')}</tbody></table></div>
    <p class="muted small">Karyawan dapat mencatat pesanan, mengubah status, dan mengelola stok. Pemilik juga dapat mengatur kategori, harga, laporan, dan pengguna.</p>`;

  const refresh = () => render(main, ctx);
  main.querySelector('#add').addEventListener('click', () => addUser(refresh));
  main.querySelector('tbody').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const u = users.find((x) => x.id === Number(b.dataset.id));
    if (b.dataset.act === 'reset') return resetPassword(u);
    const ok = await confirmDialog(u.active ? `Nonaktifkan ${u.name}?` : `Aktifkan ${u.name}?`,
      u.active ? 'Akun ini tidak dapat masuk lagi sampai diaktifkan kembali. Data pesanannya tetap tersimpan.' : 'Akun ini dapat masuk kembali.',
      u.active ? 'Ya, nonaktifkan' : 'Ya, aktifkan', u.active);
    if (!ok) return;
    try { await post(`/api/users/${u.id}/active`, { active: !u.active }); toast(`${u.name} ${u.active ? 'dinonaktifkan' : 'diaktifkan'}.`); refresh(); }
    catch (ex) { toast(ex.message, 'error'); }
  });
}

async function addUser(refresh) {
  const ok = await modal({
    title: 'Tambah pengguna',
    body: `<div class="field"><label for="u-name">Nama lengkap</label><input id="u-name" class="input" maxlength="60"></div>
      <div class="row"><div class="field"><label for="u-user">Username</label><input id="u-user" class="input" maxlength="30" autocomplete="off" placeholder="contoh: kasir2"></div>
      <div class="field"><label for="u-role">Peran</label><select id="u-role" class="input"><option value="karyawan">Karyawan</option><option value="pemilik">Pemilik</option></select></div></div>
      <div class="field"><label for="u-pass">Password awal</label><input id="u-pass" class="input" type="password" autocomplete="new-password" placeholder="minimal 6 karakter"></div>`,
    actions: [{ label: 'Batal', kind: 'plain', value: null }, { label: 'Simpan', kind: 'primary', value: true }],
    onAction: async (v, wrap) => {
      const body = { name: wrap.querySelector('#u-name').value, username: wrap.querySelector('#u-user').value,
        role: wrap.querySelector('#u-role').value, password: wrap.querySelector('#u-pass').value };
      try { await post('/api/users', body); toast(`Akun ${body.username.trim().toLowerCase()} dibuat.`); return false; }
      catch (ex) { showModalError(wrap, ex.message); return true; }
    },
  });
  if (ok) refresh();
}

async function resetPassword(u) {
  await modal({
    title: `Reset password ${u.name}`,
    body: `<div class="field"><label for="r-pass">Password baru</label><input id="r-pass" class="input" type="password" autocomplete="new-password" placeholder="minimal 6 karakter"></div>
      <p class="muted small" style="margin:0">Pengguna akan keluar dari semua perangkat dan harus masuk dengan password baru.</p>`,
    actions: [{ label: 'Batal', kind: 'plain', value: null }, { label: 'Simpan', kind: 'primary', value: true }],
    onAction: async (v, wrap) => {
      try { await post(`/api/users/${u.id}/reset`, { password: wrap.querySelector('#r-pass').value }); toast(`Password ${u.name} diganti.`); return false; }
      catch (ex) { showModalError(wrap, ex.message); return true; }
    },
  });
}
