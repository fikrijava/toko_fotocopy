// Komponen tampilan yang dipakai banyak halaman: escape teks, toast, modal, label status.

export { rupiah } from './pricing.js';

// Selalu pakai esc() untuk data dari database agar tidak bisa menyisipkan HTML.
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const angka = (n) => Number(n || 0).toLocaleString('id-ID');

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export function tanggal(s, withTime = false) {
  if (!s) return '';
  const [d, t] = String(s).split(' ');
  const [y, m, day] = d.split('-').map(Number);
  const dt = new Date(y, m - 1, day);
  const out = `${HARI[dt.getDay()]}, ${day} ${BULAN[m - 1]} ${y}`;
  return withTime && t ? `${out} ${t.slice(0, 5)}` : out;
}
export const jam = (s) => (s ? String(s).slice(11, 16) : '');
export function isoDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function statusPill(status) {
  const cls = status === 'Siap diambil' ? 'st-Siap' : `st-${status}`;
  return `<span class="pill ${cls}">${esc(status)}</span>`;
}
export const payLabel = (paid) => (paid ? '<span class="pay-yes">Lunas</span>' : '<span class="pay-no">Belum lunas</span>');

export function opsiCetak(o) {
  const parts = [o.service, o.paper, o.color.toLowerCase(), o.sides.toLowerCase(), `${o.pages} hal × ${o.copies}`];
  if (o.binding !== 'Tanpa jilid') parts.push(`jilid ${o.binding.toLowerCase()}`);
  return parts.join(' · ');
}

// ---------- toast ----------
let toastTimer;
export function toast(message, type = 'ok') {
  const el = document.getElementById('toast');
  el.textContent = (type === 'ok' ? '✓ ' : type === 'warn' ? '⚠ ' : '') + message;
  el.className = `toast show ${type === 'ok' ? '' : type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, type === 'ok' ? 3500 : 6000);
}

// ---------- modal ----------
// modal({ title, body, actions: [{ label, kind, value }], wide, onOpen })
// Mengembalikan Promise berisi value tombol yang diklik (null jika ditutup).
export function modal({ title, body, actions = [{ label: 'Tutup', kind: 'plain', value: null }], wide = false, onOpen, onAction }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    const last = document.activeElement;
    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-head"><h2 id="modal-title">${esc(title)}</h2><button type="button" class="x" aria-label="Tutup">×</button></div>
        <div class="modal-body">${body}</div>
        <div class="modal-foot">${actions.map((a, i) => `<button type="button" class="btn ${a.kind || ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>
      </div>`;
    root.appendChild(wrap);
    const close = (value) => {
      wrap.remove();
      document.removeEventListener('keydown', onKey);
      if (last && last.focus) last.focus();
      resolve(value);
    };
    const onKey = (e) => { if (e.key === 'Escape') close(null); };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('click', async (e) => {
      if (e.target === wrap || e.target.closest('.x')) return close(null);
      const btn = e.target.closest('[data-i]');
      if (!btn) return;
      const action = actions[Number(btn.dataset.i)];
      if (onAction && action.value !== null) {
        btn.disabled = true;
        const keep = await onAction(action.value, wrap).catch(() => true);
        btn.disabled = false;
        if (keep === true) return; // tetap terbuka (misalnya ada galat validasi)
      }
      close(action.value);
    });
    onOpen && onOpen(wrap);
    const first = wrap.querySelector('input, select, textarea') || wrap.querySelector('.modal-foot .btn:last-child');
    first && first.focus();
  });
}

export async function confirmDialog(title, message, okLabel = 'Ya', danger = false) {
  const v = await modal({
    title,
    body: `<p style="margin:0;color:var(--teks-2)">${message}</p>`,
    actions: [{ label: 'Batal', kind: 'plain', value: null }, { label: okLabel, kind: danger ? 'danger solid' : 'primary', value: true }],
  });
  return v === true;
}

// Menampilkan pesan galat di dalam modal tanpa menutupnya
export function showModalError(wrap, message) {
  let el = wrap.querySelector('.modal-err');
  if (!el) {
    el = document.createElement('div');
    el.className = 'err modal-err';
    el.setAttribute('role', 'alert');
    wrap.querySelector('.modal-body').appendChild(el);
  }
  el.textContent = message;
}

// ---------- cetak ----------
export function printHtml(html) {
  const area = document.getElementById('print-area');
  area.innerHTML = html;
  document.body.classList.add('printing-nota');
  const done = () => { document.body.classList.remove('printing-nota'); area.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(done, 1000);
}
