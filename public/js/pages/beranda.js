// Halaman Beranda: ringkasan hari ini, peringatan stok, dan pesanan terbaru.

import { get } from '../api.js';
import { esc, rupiah, angka, statusPill, payLabel, opsiCetak, tanggal, jam } from '../ui.js';
import { openOrder, advance, NEXT_ACTION } from './order-detail.js';

export async function render(main, ctx) {
  const d = await get('/api/dashboard');
  if (!ctx.stillHere()) return;

  const low = d.lowStock.length;
  main.innerHTML = `
    <div class="page-head"><h1>Beranda</h1><span class="muted">${esc(tanggal(d.today))}</span></div>
    <div class="cards">
      <a class="card" href="#/antrean"><div class="k">Pesanan hari ini</div><div class="v">${angka(d.orders)}</div><div class="s">tidak termasuk yang dibatalkan</div></a>
      <a class="card" href="#/antrean"><div class="k">Antrean aktif</div><div class="v">${angka(d.active)}</div><div class="s">belum selesai</div></a>
      <a class="card amber" href="${ctx.isOwner ? '#/laporan' : '#/antrean'}"><div class="k">Pendapatan hari ini</div><div class="v">${rupiah(d.revenue)}</div><div class="s">uang masuk ${rupiah(d.cash)}</div></a>
      <a class="card ${low ? 'alert' : ''}" href="#/stok"><div class="k">Stok hampir habis</div><div class="v">${low} bahan</div><div class="s">${low ? 'segera lapor pemilik' : 'semua aman'}</div></a>
    </div>
    <div class="toolbar"><a class="btn primary big" href="#/input">+ Input Pesanan Baru</a>
      ${d.unpaid.n ? `<a class="btn" href="#/antrean?unpaid=1">${d.unpaid.n} pesanan belum lunas (${rupiah(d.unpaid.total)})</a>` : ''}</div>
    ${low ? `<div class="notice warn" role="alert"><b>⚠</b><div><b>Stok hampir habis:</b> ${d.lowStock.map((m) => `${esc(m.name)} (sisa ${angka(m.stock)} ${esc(m.unit)}, minimum ${angka(m.min_stock)})`).join('; ')}.</div></div>` : ''}
    <div class="section-title">Pesanan terbaru</div>
    <div class="table-wrap"><table class="tbl">
      <thead><tr><th>Jam</th><th>No. Pesanan</th><th>Pelanggan</th><th>Opsi Cetak</th><th class="num">Total</th><th>Bayar</th><th>Status</th><th>Aksi</th></tr></thead>
      <tbody>${d.recent.map((o) => `
        <tr class="clickable" data-id="${o.id}">
          <td>${esc(jam(o.created_at))}</td><td class="nowrap"><b>${esc(o.code)}</b></td><td>${esc(o.customer_name)}</td>
          <td class="opsi">${esc(opsiCetak(o))}</td><td class="num">${rupiah(o.total)}</td><td>${payLabel(o.paid)}</td>
          <td>${statusPill(o.status)}</td>
          <td class="nowrap">${NEXT_ACTION[o.status] ? `<button class="link" data-next="${o.id}">${NEXT_ACTION[o.status]}</button>` : '—'}</td>
        </tr>`).join('') || '<tr><td colspan="8" class="empty">Belum ada pesanan.</td></tr>'}</tbody>
    </table></div>`;

  const refresh = () => render(main, ctx);
  main.querySelector('tbody').addEventListener('click', async (e) => {
    const nextBtn = e.target.closest('[data-next]');
    if (nextBtn) {
      e.stopPropagation();
      const o = d.recent.find((x) => x.id === Number(nextBtn.dataset.next));
      if (await advance(o)) refresh();
      return;
    }
    const row = e.target.closest('tr[data-id]');
    if (row) openOrder(Number(row.dataset.id), refresh);
  });
}
