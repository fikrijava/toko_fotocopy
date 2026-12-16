// Halaman Laporan Penjualan (khusus pemilik): rekap per tanggal, per karyawan, per layanan.

import { get } from '../api.js';
import { esc, rupiah, angka, tanggal, isoDate, toast } from '../ui.js';

function presets() {
  const now = new Date();
  const d = (y, m, day) => isoDate(new Date(y, m, day));
  const y = now.getFullYear(), m = now.getMonth();
  const weekAgo = new Date(now); weekAgo.setDate(now.getDate() - 6);
  return [
    ['Hari ini', isoDate(now), isoDate(now)],
    ['7 hari terakhir', isoDate(weekAgo), isoDate(now)],
    ['Bulan ini', d(y, m, 1), isoDate(now)],
    ['Bulan lalu', d(y, m - 1, 1), d(y, m, 0)],
  ];
}

export async function render(main, ctx) {
  const list = presets();
  const state = { from: list[1][1], to: list[1][2] };

  main.innerHTML = `
    <div class="page-head"><h1>Laporan Penjualan</h1>
      <div class="toolbar no-print"><button class="btn plain" id="csv">Unduh CSV</button><button class="btn" id="print">Cetak</button></div></div>
    <div class="toolbar no-print">
      <div class="tabs">${list.map((p, i) => `<button type="button" class="tab" data-p="${i}" aria-pressed="${i === 1}">${p[0]}</button>`).join('')}</div>
    </div>
    <form class="toolbar no-print" id="range">
      <label class="label" for="from">Dari</label><input id="from" class="input" type="date" style="flex:0 1 180px" value="${state.from}">
      <label class="label" for="to">sampai</label><input id="to" class="input" type="date" style="flex:0 1 180px" value="${state.to}">
      <button class="btn primary" type="submit">Tampilkan</button>
    </form>
    <div id="report"><p class="muted">Memuat…</p></div>`;

  const box = main.querySelector('#report');
  let data;

  async function load() {
    try {
      data = await get(`/api/reports?from=${state.from}&to=${state.to}`);
    } catch (ex) { toast(ex.message, 'error'); return; }
    if (!ctx.stillHere()) return;
    const t = data.totals;
    const period = data.from === data.to ? tanggal(data.from) : `${tanggal(data.from)} – ${tanggal(data.to)}`;
    box.innerHTML = `
      <p class="muted" style="margin:0 0 12px">Periode: <b>${esc(period)}</b></p>
      <div class="cards">
        <div class="card"><div class="k">Jumlah pesanan</div><div class="v">${angka(t.orders)}</div><div class="s">${data.cancelled} dibatalkan (tidak dihitung)</div></div>
        <div class="card amber"><div class="k">Pendapatan</div><div class="v">${rupiah(t.revenue)}</div><div class="s">total nilai pesanan</div></div>
        <div class="card"><div class="k">Uang masuk</div><div class="v">${rupiah(t.paid)}</div><div class="s">tunai ${rupiah(t.cash)} · QRIS ${rupiah(t.qris)}</div></div>
        <div class="card ${t.unpaid ? 'alert' : ''}"><div class="k">Belum lunas</div><div class="v">${rupiah(t.unpaid)}</div><div class="s">piutang pelanggan</div></div>
      </div>
      <p class="muted small" style="margin:8px 0 0">Cocokkan uang tunai di laci dengan angka <b>tunai</b>, dan mutasi QRIS dengan angka <b>QRIS</b>.</p>
      <div class="section-title" style="margin-top:18px">Rekap per tanggal</div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th style="width:56px">No</th><th>Tanggal</th><th class="num">Jumlah Pesanan</th><th class="num">Pendapatan</th><th class="num">Sudah dibayar</th><th class="num">Belum lunas</th></tr></thead>
        <tbody>${data.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(tanggal(r.date))}</td><td class="num">${angka(r.orders)}</td><td class="num">${rupiah(r.revenue)}</td><td class="num">${rupiah(r.paid)}</td><td class="num">${rupiah(r.unpaid)}</td></tr>`).join('')
          || '<tr><td colspan="6" class="empty">Tidak ada penjualan pada periode ini.</td></tr>'}
          ${data.rows.length ? `<tr class="total"><td></td><td>TOTAL</td><td class="num">${angka(t.orders)}</td><td class="num">${rupiah(t.revenue)}</td><td class="num">${rupiah(t.paid)}</td><td class="num">${rupiah(t.unpaid)}</td></tr>` : ''}
        </tbody></table></div>
      <div class="row" style="margin-top:18px; gap:24px">
        <div style="flex:1 1 320px"><div class="section-title">Per karyawan</div>
          <div class="table-wrap"><table class="tbl"><thead><tr><th>Dicatat oleh</th><th class="num">Pesanan</th><th class="num">Pendapatan</th></tr></thead>
          <tbody>${data.byEmployee.map((r) => `<tr><td>${esc(r.name || '-')}</td><td class="num">${angka(r.orders)}</td><td class="num">${rupiah(r.revenue)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">–</td></tr>'}</tbody></table></div></div>
        <div style="flex:1 1 320px"><div class="section-title">Per layanan</div>
          <div class="table-wrap"><table class="tbl"><thead><tr><th>Layanan</th><th class="num">Pesanan</th><th class="num">Pendapatan</th></tr></thead>
          <tbody>${data.byService.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${angka(r.orders)}</td><td class="num">${rupiah(r.revenue)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">–</td></tr>'}</tbody></table></div></div>
      </div>`;
  }

  main.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-p]');
    if (!b) return;
    const p = list[Number(b.dataset.p)];
    state.from = p[1]; state.to = p[2];
    main.querySelector('#from').value = state.from;
    main.querySelector('#to').value = state.to;
    main.querySelectorAll('.tab').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    load();
  });
  main.querySelector('#range').addEventListener('submit', (e) => {
    e.preventDefault();
    state.from = main.querySelector('#from').value;
    state.to = main.querySelector('#to').value;
    main.querySelectorAll('.tab').forEach((x) => x.setAttribute('aria-pressed', 'false'));
    load();
  });
  main.querySelector('#print').addEventListener('click', () => window.print());
  main.querySelector('#csv').addEventListener('click', () => {
    if (!data) return;
    const lines = [['Tanggal', 'Jumlah pesanan', 'Pendapatan', 'Sudah dibayar', 'Belum lunas']];
    for (const r of data.rows) lines.push([r.date, r.orders, r.revenue, r.paid, r.unpaid]);
    lines.push(['TOTAL', data.totals.orders, data.totals.revenue, data.totals.paid, data.totals.unpaid]);
    const csv = lines.map((l) => l.join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = `laporan-cetakkilat-${data.from}_${data.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  await load();
}
