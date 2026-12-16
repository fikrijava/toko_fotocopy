// Detail pesanan, perubahan status, pembayaran, pembatalan, dan cetak nota.
// Dipakai oleh halaman Beranda dan Antrean Pesanan.

import { get, post } from '../api.js';
import { esc, rupiah, modal, confirmDialog, toast, statusPill, payLabel, opsiCetak, tanggal, printHtml, showModalError } from '../ui.js';

export const NEXT_ACTION = { 'Diterima': 'Mulai cetak', 'Dicetak': 'Tandai siap', 'Siap diambil': 'Tandai selesai' };

// Menggeser status pesanan ke tahap berikutnya. Jika pesanan akan diselesaikan
// tetapi belum lunas, karyawan diminta memilih cara pembayaran terlebih dahulu.
export async function advance(order) {
  let body = {};
  if (order.status === 'Siap diambil' && !order.paid) {
    const method = await askPayment(order, 'Pesanan belum lunas. Terima pembayaran sebelum diselesaikan.');
    if (!method) return null;
    body = { payment_method: method };
  }
  try {
    const { order: updated } = await post(`/api/orders/${order.id}/next`, body);
    toast(`${updated.code} diubah ke "${updated.status}".`);
    return updated;
  } catch (ex) {
    toast(ex.message, 'error');
    return null;
  }
}

async function askPayment(order, note) {
  return modal({
    title: `Terima pembayaran ${order.code}`,
    body: `<p style="margin:0">${esc(note)}</p>
      <div class="summary" style="position:static"><div class="grand"><span>Total dibayar</span><b>${rupiah(order.total)}</b></div></div>
      <p class="muted" style="margin:0">Pilih cara pembayaran yang diterima:</p>`,
    actions: [{ label: 'Batal', kind: 'plain', value: null }, { label: 'QRIS', kind: '', value: 'QRIS' }, { label: 'Tunai', kind: 'primary', value: 'Tunai' }],
  });
}

export function notaHtml(o) {
  const l = (a, b) => `<div class="l"><span>${esc(a)}</span><span>${esc(b)}</span></div>`;
  return `<div class="nota">
    <h2>CETAKKILAT</h2><div class="c">Jasa Fotokopi &amp; Print</div><hr>
    ${l('No. pesanan', o.code)}${l('Tanggal', o.created_at.slice(0, 16))}${l('Pelanggan', o.customer_name)}${l('Kasir', o.created_by_name || '-')}<hr>
    <div>${esc(opsiCetak(o))}</div>
    ${l('Biaya cetak', rupiah(o.print_cost))}
    ${o.binding_cost ? l('Jilid', rupiah(o.binding_cost)) : ''}
    ${(o.extras || []).map((e) => l(`${e.name} ×${e.qty}`, rupiah(e.subtotal))).join('')}
    <hr>${l('TOTAL', rupiah(o.total))}${l('Pembayaran', o.paid ? `${o.payment_method} (lunas)` : 'Belum lunas')}<hr>
    <div class="c">Tunjukkan nota ini saat mengambil pesanan.<br>Terima kasih.</div></div>`;
}

// Membuka detail pesanan. onChange dipanggil setiap kali pesanan berubah.
export async function openOrder(id, onChange = () => {}) {
  let o;
  try { ({ order: o } = await get(`/api/orders/${id}`)); }
  catch (ex) { toast(ex.message, 'error'); return; }

  const extras = o.extras.length
    ? `<div><div class="label">Layanan tambahan</div>${o.extras.map((e) => `<div>${esc(e.name)} × ${e.qty} = ${rupiah(e.subtotal)}</div>`).join('')}</div>` : '';
  const actions = [{ label: 'Cetak nota', kind: 'plain', value: 'nota' }];
  if (o.status === 'Diterima') actions.push({ label: 'Batalkan pesanan', kind: 'danger', value: 'cancel' });
  if (!o.paid && o.status !== 'Dibatalkan') actions.push({ label: 'Terima pembayaran', kind: '', value: 'pay' });
  if (NEXT_ACTION[o.status]) actions.push({ label: NEXT_ACTION[o.status], kind: 'primary', value: 'next' });

  const choice = await modal({
    title: `Pesanan ${o.code}`,
    wide: true,
    body: `
      <div class="toolbar">${statusPill(o.status)} ${payLabel(o.paid)} <span class="tag">${esc(o.source)}</span></div>
      <dl class="info">
        <dt>Pelanggan</dt><dd>${esc(o.customer_name)}${o.phone ? ` · ${esc(o.phone)}` : ''}</dd>
        <dt>Opsi cetak</dt><dd>${esc(opsiCetak(o))}</dd>
        <dt>Biaya cetak</dt><dd>${rupiah(o.print_cost)}</dd>
        <dt>Biaya jilid</dt><dd>${rupiah(o.binding_cost)}</dd>
        <dt>Total</dt><dd style="font-size:20px;color:var(--primer)">${rupiah(o.total)}</dd>
        <dt>Pembayaran</dt><dd>${esc(o.payment_method)}${o.paid ? ' (lunas)' : ' (belum lunas)'}</dd>
        <dt>Dicatat oleh</dt><dd>${esc(o.created_by_name || '-')}, ${esc(tanggal(o.created_at, true))}</dd>
        ${o.notes ? `<dt>Catatan</dt><dd>${esc(o.notes)}</dd>` : ''}
      </dl>
      ${extras}
      <div><div class="label">Riwayat</div><ul class="timeline">${o.logs.map((l) => `<li>${esc(l.created_at.slice(11, 16))} · ${esc(l.action)} <span class="muted">(${esc(l.user_name || '-')})</span></li>`).join('')}</ul></div>`,
    actions,
  });

  if (choice === 'nota') { printHtml(notaHtml(o)); return openOrder(id, onChange); }
  if (choice === 'next') { const u = await advance(o); if (u) onChange(u); return; }
  if (choice === 'pay') {
    const method = await askPayment(o, 'Catat pembayaran untuk pesanan ini.');
    if (!method) return openOrder(id, onChange);
    try {
      const { order: u } = await post(`/api/orders/${o.id}/pay`, { payment_method: method });
      toast(`Pembayaran ${u.code} (${method}) dicatat.`);
      onChange(u);
    } catch (ex) { toast(ex.message, 'error'); }
    return;
  }
  if (choice === 'cancel') {
    let reason = '';
    const ok = await modal({
      title: `Batalkan ${o.code}?`,
      body: `<p style="margin:0;color:var(--teks-2)">Pesanan dibatalkan dan bahan yang sudah dikurangi dikembalikan ke stok.</p>
        <div class="field"><label for="alasan">Alasan pembatalan</label><input id="alasan" class="input" maxlength="120" placeholder="Contoh: pelanggan membatalkan"></div>`,
      actions: [{ label: 'Kembali', kind: 'plain', value: null }, { label: 'Ya, batalkan', kind: 'danger solid', value: true }],
      onAction: (v, wrap) => { reason = wrap.querySelector('#alasan').value; return false; },
    });
    if (!ok) return openOrder(id, onChange);
    try {
      const { order: u } = await post(`/api/orders/${o.id}/cancel`, { reason });
      toast(`${u.code} dibatalkan. Stok bahan dikembalikan.`);
      onChange(u);
    } catch (ex) { toast(ex.message, 'error'); }
  }
}

export { confirmDialog, showModalError };
