// Titik awal aplikasi: login, menu samping, dan perpindahan halaman (router berbasis #hash).

import { get, post, setUnauthorizedHandler } from './api.js';
import { esc, toast } from './ui.js';
import * as beranda from './pages/beranda.js';
import * as inputPesanan from './pages/input.js';
import * as antrean from './pages/antrean.js';
import * as stok from './pages/stok.js';
import * as kategori from './pages/kategori.js';
import * as harga from './pages/harga.js';
import * as laporan from './pages/laporan.js';
import * as pengguna from './pages/pengguna.js';
import * as password from './pages/password.js';
import * as bantuan from './pages/bantuan.js';

// Daftar menu. role: 'pemilik' berarti hanya tampil untuk pemilik.
const PAGES = [
  { path: 'beranda', label: 'Beranda', mod: beranda },
  { path: 'input', label: 'Input Pesanan', mod: inputPesanan },
  { path: 'antrean', label: 'Antrean Pesanan', mod: antrean },
  { path: 'stok', label: 'Stok Bahan', mod: stok },
  { path: 'kategori', label: 'Kategori Layanan', mod: kategori, role: 'pemilik' },
  { path: 'harga', label: 'Daftar Harga', mod: harga },
  { path: 'laporan', label: 'Laporan Penjualan', mod: laporan, role: 'pemilik' },
  { path: 'bantuan', label: 'Bantuan', mod: bantuan },
  { path: 'pengguna', label: 'Pengguna', mod: pengguna, role: 'pemilik' },
  { path: 'password', label: 'Ganti Password', mod: password },
];

const root = document.getElementById('root');
const state = { user: null };

setUnauthorizedHandler((message) => {
  if (!state.user) return;
  state.user = null;
  renderLogin(message || 'Sesi berakhir. Silakan masuk kembali.');
});

// ---------------------------------------------------------------- login
function renderLogin(message = '') {
  document.title = 'Masuk – CetakKilat';
  root.innerHTML = `
    <div class="login-wrap">
      <form class="login-card" novalidate>
        <h1>Masuk Karyawan</h1>
        ${message ? `<div class="notice info" role="status">${esc(message)}</div>` : ''}
        <div class="field"><label for="usr">Username</label><input id="usr" class="input" name="username" autocomplete="username" required></div>
        <div class="field"><label for="pwd">Password</label><input id="pwd" class="input" type="password" name="password" autocomplete="current-password" required></div>
        <div class="err" role="alert" hidden></div>
        <button class="btn primary big block" type="submit">Masuk</button>
        <div class="login-hint">Akun contoh: <b>pemilik</b> / pemilik123 · <b>kasir1</b> / kasir123 · <b>operator1</b> / operator123.<br>Ganti password setelah masuk.</div>
      </form>
    </div>`;
  const form = root.querySelector('form');
  const err = form.querySelector('.err');
  form.username.focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const { user } = await post('/api/login', { username: form.username.value, password: form.password.value });
      state.user = user;
      if (!location.hash || location.hash === '#/') location.hash = '#/beranda';
      renderApp();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      form.password.classList.add('invalid');
      form.password.select();
    } finally {
      btn.disabled = false;
    }
  });
}

// ---------------------------------------------------------------- kerangka aplikasi
function allowedPages() {
  return PAGES.filter((p) => !p.role || p.role === state.user.role);
}

function renderApp() {
  const pages = allowedPages();
  root.innerHTML = `
    <div class="layout">
      <aside class="sidebar">
        <div class="who"><b>${esc(state.user.name)}</b><span>${esc(state.user.role)}</span></div>
        <nav class="nav" aria-label="Menu utama">
          ${pages.map((p) => `<a href="#/${p.path}" data-path="${p.path}">${esc(p.label)}</a>`).join('')}
          <button type="button" id="logout">Logout</button>
        </nav>
      </aside>
      <main class="main" id="main" tabindex="-1"></main>
    </div>`;
  root.querySelector('#logout').addEventListener('click', async () => {
    try { await post('/api/logout'); } catch { /* tetap keluar */ }
    state.user = null;
    location.hash = '';
    renderLogin('Anda sudah keluar.');
  });
  route();
}

let renderToken = 0;
async function route() {
  if (!state.user) return;
  const path = (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'beranda';
  const page = allowedPages().find((p) => p.path === path);
  const main = document.getElementById('main');
  if (!main) return;
  if (!page) {
    const exists = PAGES.some((p) => p.path === path);
    main.innerHTML = `<div class="notice warn">${exists ? 'Menu ini hanya dapat dibuka oleh pemilik.' : 'Halaman tidak ditemukan.'}</div>`;
    return;
  }
  root.querySelectorAll('.nav a').forEach((a) => {
    if (a.dataset.path === page.path) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  document.title = `${page.label} – CetakKilat`;
  const token = ++renderToken;
  main.innerHTML = `<div class="page-head"><h1>${esc(page.label)}</h1></div><p class="muted">Memuat…</p>`;
  try {
    await page.mod.render(main, { user: state.user, isOwner: state.user.role === 'pemilik', stillHere: () => token === renderToken });
  } catch (ex) {
    if (token === renderToken && ex.status !== 401) {
      main.innerHTML = `<div class="page-head"><h1>${esc(page.label)}</h1></div><div class="notice warn" role="alert">${esc(ex.message)}</div>`;
    }
  }
}

window.addEventListener('hashchange', route);

// ---------------------------------------------------------------- mulai
(async function start() {
  try {
    const { user } = await get('/api/me');
    state.user = user;
    renderApp();
  } catch (ex) {
    renderLogin(ex.status === 0 ? ex.message : '');
  }
})();

// dipakai halaman lain untuk pindah halaman
export function go(path) {
  if (location.hash === `#/${path}`) route();
  else location.hash = `#/${path}`;
}
export { toast };
