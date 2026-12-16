// Halaman Antrean Pesanan: daftar pesanan, filter status, dan tombol aksi per pesanan.

import { get } from '../api.js';
import { esc, rupiah, statusPill, payLabel, opsiCetak, tanggal, jam, isoDate } from '../ui.js';
import { openOrder, advance, NEXT_ACTION } from './order-detail.js';

const FILTERS = ['Aktif', 'Diterima', 'Dicetak', 'Siap diambil', 'Selesai', 'Dibatalkan', 'Semua'];

export async function render(main, ctx) {
  const hashQuery = new URLSearchParams(location.hash.split('?')[1] || '');
  const state = { status: 'Aktif', q: '', unpaid: hashQuery.get('unpaid') === '1' };

  main.innerHTML = `
    <div class="page-head"><h1>Antrean Pesanan</h1><a class="btn primary" href="#/input">+ Input Pesanan</a></div>
    <div class="tabs" role="tablist" aria-label="Filter status">
      ${FILTERS.map((f) => `<button type="button" class="tab" role="tab" data-f="${f}" aria-selected="${f === state.status}">${f === 'Aktif' ? 'Aktif (belum selesai)' : f}</button>`).join('')}
    </div>
    <div class="toolbar">
      <input class="input" type="search" id="cari" placeholder="Cari nomor pesanan, nama, atau no. WhatsApp" aria-label="Cari pesanan">
      <label class="check"><input type="checkbox" id="unpaid" ${state.unpaid ? 'checked' : ''}> Hanya yang belum lunas</label>
    </div>
    <div id="list"><p class="muted">Memuat…</p></div>
    <p class="muted small">Antrean aktif diurutkan dari pesanan yang paling lama masuk. Klik baris untuk melihat detail, mencetak nota, mencatat pembayaran, atau membatalkan.</p>`;

  const list = main.querySelector('#list');
  let orders = [];

  async function load() {
    const p = new URLSearchParams({ status: state.status });
    if (state.q) p.set('q', state.q);
    if (state.unpaid) p.set('unpaid', '1');
    ({ orders } = await get(`/api/orders?${p}`));
    if (!ctx.stillHere()) return;
    const todayStr = isoDate();
    list.innerHTML = `<div class="table-wrap"><table class="tbl">
      <thead><tr><th>No</th><th>No. Pesanan</th><th>Masuk</th><th>Pelanggan</th><th>Opsi Cetak</th><th class="num">Total</th><th>Bayar</th><th>Status</th><th>Aksi</th></tr></thead>
      <tbody>${orders.map((o, i) => `
        <tr class="clickable" data-id="${o.id}">
          <td>${i + 1}</td><td class="nowrap"><b>${esc(o.code)}</b></td>
          <td class="nowrap">${o.created_at.startsWith(todayStr) ? esc(jam(o.created_at)) : esc(tanggal(o.created_at))}</td>
          <td>${esc(o.customer_name)}${o.source === 'WhatsApp' ? ' <span class="tag">WA</span>' : ''}</td>
          <td class="opsi">${esc(opsiCetak(o))}${o.extras_count ? ' · + layanan lain' : ''}</td>
          <td class="num">${rupiah(o.total)}</td><td>${payLabel(o.paid)}</td><td>${statusPill(o.status)}</td>
          <td class="nowrap">${NEXT_ACTION[o.status] ? `<button type="button" class="link" data-next="${o.id}">${NEXT_ACTION[o.status]}</button>` : '—'}</td>
        </tr>`).join('') || `<tr><td colspan="9" class="empty">Tidak ada pesanan${state.status === 'Aktif' ? ' di antrean. Semua pesanan sudah selesai.' : '.'}</td></tr>`}
      </tbody></table></div>`;
  }

  main.querySelector('.tabs').addEventListener('click', (e) => {
    const t = e.target.closest('[data-f]');
    if (!t) return;
    state.status = t.dataset.f;
    main.querySelectorAll('.tab').forEach((b) => b.setAttribute('aria-selected', String(b === t)));
    load();
  });
  let timer;
  main.querySelector('#cari').addEventListener('input', (e) => {
    clearTimeout(timer);
    timer = setTimeout(() => { state.q = e.target.value.trim(); load(); }, 250);
  });
  main.querySelector('#unpaid').addEventListener('change', (e) => { state.unpaid = e.target.checked; load(); });
  list.addEventListener('click', async (e) => {
    const nextBtn = e.target.closest('[data-next]');
    if (nextBtn) {
      const o = orders.find((x) => x.id === Number(nextBtn.dataset.next));
      if (await advance(o)) load();
      return;
    }
    const row = e.target.closest('tr[data-id]');
    if (row) openOrder(Number(row.dataset.id), load);
  });

  await load();
}
