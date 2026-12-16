// Titik awal aplikasi: masuk langsung tanpa password, menu samping, dan perpindahan halaman (router berbasis #hash).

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
];

const root = document.getElementById('root');
const state = { user: null };

// Akun yang terakhir dipilih diingat di browser ini (jika penyimpanan browser tersedia).
const KEY = 'ck_akun';
const ingat = (id) => { try { localStorage.setItem(KEY, String(id)); } catch { /* abaikan */ } };
const akunTerakhir = () => { try { return Number(localStorage.getItem(KEY)) || null; } catch { return null; } };

// Masuk tanpa password sebagai akun tertentu (tanpa id: pemilik).
async function masuk(userId = akunTerakhir()) {
  const { user } = await post('/api/masuk', { user_id: userId });
  state.user = user;
  ingat(user.id);
  return user;
}

// Jika sesi habis (30 menit tidak dipakai), masuk lagi otomatis dengan akun yang sama.
setUnauthorizedHandler(async () => {
  if (!state.user) return;
  try { await masuk(state.user.id); renderApp(); }
  catch (ex) { renderError(ex.message); }
});

function renderError(message) {
  document.title = 'CetakKilat';
  root.innerHTML = `
    <div class="login-wrap">
      <div class="login-card">
        <h1>Tidak dapat membuka CetakKilat</h1>
        <div class="notice warn" role="alert">${esc(message)}</div>
        <button class="btn primary big block" type="button" id="retry">Coba lagi</button>
      </div>
    </div>`;
  root.querySelector('#retry').addEventListener('click', () => location.reload());
}

function renderLogin() {
  document.title = 'Masuk – CetakKilat';
  root.innerHTML = `
    <div class="login-wrap">
      <section class="login-card" aria-labelledby="login-title">
        <h1 id="login-title">Selamat datang di CetakKilat</h1>
        <p class="muted">Panel kerja karyawan dan pemilik untuk mengelola layanan fotokopi dan print.</p>
        ${state.user ? `<div class="notice info">Sesi aktif sebagai <b>${esc(state.user.name)}</b>.</div>` : ''}
        <button class="btn primary big block" type="button" id="login-button">
          ${state.user ? 'Lanjutkan ke CetakKilat' : 'Masuk ke CetakKilat'}
        </button>
        <p class="login-hint">Tidak perlu memasukkan username atau password.</p>
        <div id="login-error" role="alert"></div>
      </section>
    </div>`;
  root.querySelector('#login-button').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      if (!state.user) await masuk();
      if (!location.hash || location.hash === '#/') location.hash = '#/beranda';
      renderApp();
    } catch (ex) {
      root.querySelector('#login-error').innerHTML = `<div class="notice warn">${esc(ex.message)}</div>`;
      button.disabled = false;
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
        <div class="who">
          <label for="akun">Masuk sebagai</label>
          <select id="akun" class="input"><option>${esc(state.user.name)}</option></select>
          <span>${esc(state.user.role)}</span>
        </div>
        <nav class="nav" aria-label="Menu utama">
          ${pages.map((p) => `<a href="#/${p.path}" data-path="${p.path}">${esc(p.label)}</a>`).join('')}
        </nav>
      </aside>
      <main class="main" id="main" tabindex="-1"></main>
    </div>`;
  isiPilihanAkun();
  route();
}

// Daftar akun aktif untuk berganti orang atau peran tanpa password.
async function isiPilihanAkun() {
  const sel = root.querySelector('#akun');
  try {
    const { users } = await get('/api/akun');
    sel.innerHTML = users.map((u) => `<option value="${u.id}"${u.id === state.user.id ? ' selected' : ''}>${esc(u.name)}</option>`).join('');
  } catch { return; }
  sel.addEventListener('change', async () => {
    try {
      const user = await masuk(Number(sel.value));
      // menu khusus pemilik tidak bisa dibuka karyawan: kembali ke Beranda
      const path = location.hash.replace(/^#\/?/, '').split('?')[0];
      if (!allowedPages().some((p) => p.path === path)) location.hash = '#/beranda';
      renderApp();
      toast(`Sekarang masuk sebagai ${user.name}.`);
    } catch (ex) { toast(ex.message, 'error'); }
  });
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
    state.user = (await get('/api/me')).user;
    renderLogin();
  } catch (ex) {
    renderError(ex.message);
  }
})();

// dipakai halaman lain untuk pindah halaman
export function go(path) {
  if (location.hash === `#/${path}`) route();
  else location.hash = `#/${path}`;
}
export { toast };
