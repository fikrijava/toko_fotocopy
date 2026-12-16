// Halaman Ganti Password.

import { post } from '../api.js';
import { toast } from '../ui.js';

export async function render(main) {
  main.innerHTML = `
    <div class="page-head"><h1>Ganti Password</h1></div>
    <form class="panel" style="max-width:460px;display:flex;flex-direction:column;gap:14px" novalidate>
      <div class="field"><label for="old">Password lama</label><input id="old" class="input" type="password" autocomplete="current-password"></div>
      <div class="field"><label for="new">Password baru</label><input id="new" class="input" type="password" autocomplete="new-password" placeholder="minimal 6 karakter"></div>
      <div class="field"><label for="new2">Ulangi password baru</label><input id="new2" class="input" type="password" autocomplete="new-password"></div>
      <div class="err" role="alert" hidden></div>
      <button class="btn primary" type="submit">Simpan password</button>
    </form>`;
  const form = main.querySelector('form');
  const err = form.querySelector('.err');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const [o, n, n2] = ['#old', '#new', '#new2'].map((s) => form.querySelector(s).value);
    const show = (m) => { err.textContent = m; err.hidden = false; };
    err.hidden = true;
    if (n.length < 6) return show('Password baru minimal 6 karakter.');
    if (n !== n2) return show('Ulangi password baru belum sama.');
    try {
      await post('/api/password', { old_password: o, new_password: n });
      form.reset();
      toast('Password berhasil diganti.');
    } catch (ex) { show(ex.message); }
  });
  form.querySelector('#old').focus();
}
