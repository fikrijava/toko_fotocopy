// Halaman Input Pesanan: karyawan mencatat pesanan, total dihitung otomatis.

import { get, post } from '../api.js';
import { esc, rupiah, toast, modal, printHtml } from '../ui.js';
import { hitungHarga } from '../pricing.js';
import { notaHtml } from './order-detail.js';
import { go } from '../app.js';

const BAWAAN = { source: 'Datang langsung', service: 'Print', paper: 'A4', color: 'Hitam putih', sides: '1 sisi', binding: 'Tanpa jilid', payment_method: 'Tunai' };
const GROUPS = [
  ['source', 'Sumber pesanan'], ['service', 'Layanan'], ['paper', 'Ukuran kertas'], ['color', 'Warna'],
  ['sides', 'Sisi cetak'], ['binding', 'Jilid'], ['payment_method', 'Pembayaran'],
];
const LABEL_BAYAR = { 'Tunai': 'Tunai (lunas)', 'QRIS': 'QRIS (lunas)', 'Bayar saat ambil': 'Bayar saat ambil' };

export async function render(main, ctx) {
  const { prices, extras: extraServices, options } = await get('/api/prices');
  if (!ctx.stillHere()) return;

  main.innerHTML = `
    <div class="page-head"><h1>Input Pesanan</h1><span class="muted">Kolom bertanda <span class="req">*</span> wajib diisi</span></div>
    <form class="order-form" novalidate>
      <div class="order-fields">
        <div class="row">
          <div class="field"><label for="f-name">Nama pelanggan <span class="req">*</span></label>
            <input id="f-name" class="input" name="customer_name" maxlength="80" placeholder="Contoh: Bu Sari" autocomplete="off">
            <div class="err" id="name-err" role="alert" hidden>Nama pelanggan wajib diisi.</div></div>
          <div class="field"><label for="f-phone">No. WhatsApp (opsional)</label>
            <input id="f-phone" class="input" name="phone" inputmode="tel" maxlength="20" placeholder="08xx" autocomplete="off"></div>
        </div>
        <div class="opt-grid">
          ${GROUPS.map(([key, label]) => `
            <fieldset class="choices"><legend>${label}</legend>
              ${options[key].map((v) => `<label class="choice"><input type="radio" name="${key}" value="${esc(v)}" ${v === BAWAAN[key] ? 'checked' : ''}><span>${esc(LABEL_BAYAR[v] || v)}</span></label>`).join('')}
            </fieldset>`).join('')}
        </div>
        <div class="row">
          <div class="field" style="flex:0 1 auto"><label for="f-pages">Jumlah halaman</label>
            <div class="stepper"><button type="button" data-step="pages" data-d="-1" aria-label="Kurangi halaman">−</button>
            <input id="f-pages" class="input" name="pages" type="number" min="1" max="2000" value="1" inputmode="numeric">
            <button type="button" data-step="pages" data-d="1" aria-label="Tambah halaman">+</button></div></div>
          <div class="field" style="flex:0 1 auto"><label for="f-copies">Rangkap</label>
            <div class="stepper"><button type="button" data-step="copies" data-d="-1" aria-label="Kurangi rangkap">−</button>
            <input id="f-copies" class="input" name="copies" type="number" min="1" max="500" value="1" inputmode="numeric">
            <button type="button" data-step="copies" data-d="1" aria-label="Tambah rangkap">+</button></div></div>
        </div>
        ${extraServices.length ? `
        <div class="field"><span class="label">Layanan tambahan (opsional)</span>
          <div class="extras-list" id="extras"></div>
          <div><button type="button" class="btn plain" id="add-extra">+ Tambah layanan lain</button></div></div>` : ''}
        <div class="field"><label for="f-notes">Catatan (opsional)</label>
          <textarea id="f-notes" class="input" name="notes" maxlength="300" placeholder="Contoh: halaman 5–8 berwarna, ambil jam 15.00"></textarea></div>
      </div>

      <aside class="summary" aria-live="polite">
        <div class="section-title">Ringkasan pesanan</div>
        <div class="muted" id="s-opsi"></div>
        <div class="line"><span>Biaya cetak <span class="muted" id="s-unit"></span></span><span id="s-print"></span></div>
        <div class="line"><span>Jilid</span><span id="s-bind"></span></div>
        <div class="line" id="s-extra-line" hidden><span>Layanan tambahan</span><span id="s-extra"></span></div>
        <div class="grand"><span style="font-weight:700">Total</span><b id="s-total"></b></div>
        <div class="muted" id="s-pay"></div>
        <button class="btn primary big block" type="submit">Simpan Pesanan</button>
        <button class="btn plain block" type="button" id="kosongkan">Kosongkan form</button>
        <div class="muted small">Total dihitung otomatis dari Daftar Harga.</div>
      </aside>
    </form>`;

  const form = main.querySelector('form');
  const extrasBox = main.querySelector('#extras');

  const readSpec = () => {
    const fd = new FormData(form);
    const spec = Object.fromEntries(GROUPS.map(([k]) => [k, fd.get(k)]));
    spec.pages = Math.max(1, Math.floor(Number(form.pages.value) || 1));
    spec.copies = Math.max(1, Math.floor(Number(form.copies.value) || 1));
    return spec;
  };
  const readExtras = () => (extrasBox ? [...extrasBox.querySelectorAll('.extra-row')].map((row) => {
    const svc = extraServices.find((s) => s.id === Number(row.querySelector('select').value));
    return { service_id: svc.id, price: svc.price, qty: Math.max(1, Math.floor(Number(row.querySelector('input').value) || 1)) };
  }) : []);

  function update() {
    const spec = readSpec();
    const c = hitungHarga(spec, prices, readExtras());
    const parts = [spec.service, spec.paper, spec.color.toLowerCase(), spec.sides.toLowerCase(), `${spec.pages} hal × ${spec.copies}`];
    if (spec.binding !== 'Tanpa jilid') parts.push(`jilid ${spec.binding.toLowerCase()}`);
    main.querySelector('#s-opsi').textContent = parts.join(' · ');
    main.querySelector('#s-unit').textContent = `(${rupiah(c.perHalaman)}/hal)`;
    main.querySelector('#s-print').textContent = rupiah(c.printCost);
    main.querySelector('#s-bind').textContent = rupiah(c.bindingCost);
    main.querySelector('#s-extra-line').hidden = !c.extrasCost;
    main.querySelector('#s-extra').textContent = rupiah(c.extrasCost);
    main.querySelector('#s-total').textContent = rupiah(c.total);
    main.querySelector('#s-pay').textContent = spec.payment_method === 'Bayar saat ambil' ? 'Status bayar: belum lunas' : `Status bayar: lunas (${spec.payment_method})`;
  }

  function addExtraRow() {
    const row = document.createElement('div');
    row.className = 'extra-row';
    row.innerHTML = `
      <select class="input" aria-label="Layanan tambahan">${extraServices.map((s) => `<option value="${s.id}">${esc(s.name)} – ${rupiah(s.price)}/${esc(s.unit)}</option>`).join('')}</select>
      <input class="input" type="number" min="1" value="1" aria-label="Jumlah">
      <button type="button" class="link del">Hapus</button>`;
    row.querySelector('.del').addEventListener('click', () => { row.remove(); update(); });
    extrasBox.appendChild(row);
    update();
  }

  form.addEventListener('input', update);
  form.addEventListener('change', update);
  main.querySelector('#add-extra')?.addEventListener('click', addExtraRow);
  form.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const input = form[b.dataset.step];
    input.value = Math.min(Number(input.max), Math.max(1, (Number(input.value) || 1) + Number(b.dataset.d)));
    update();
  });
  form.customer_name.addEventListener('input', () => {
    form.customer_name.classList.remove('invalid');
    main.querySelector('#name-err').hidden = true;
  });
  main.querySelector('#kosongkan').addEventListener('click', () => {
    form.reset();
    if (extrasBox) extrasBox.innerHTML = '';
    update();
    form.customer_name.focus();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.customer_name.value.trim();
    if (!name) {
      form.customer_name.classList.add('invalid');
      main.querySelector('#name-err').hidden = false;
      form.customer_name.focus();
      return;
    }
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const body = { ...readSpec(), customer_name: name, phone: form.phone.value, notes: form.notes.value,
        extras: readExtras().map(({ service_id, qty }) => ({ service_id, qty })) };
      const { order, warnings } = await post('/api/orders', body);
      for (const w of warnings) toast(w, 'warn');
      form.reset();
      if (extrasBox) extrasBox.innerHTML = '';
      update();
      const next = await modal({
        title: 'Pesanan tersimpan',
        body: `<div class="notice info">✓ Pesanan <b>${esc(order.code)}</b> atas nama <b>${esc(order.customer_name)}</b> masuk antrean.</div>
          <div class="summary" style="position:static"><div class="grand"><span>Total</span><b>${rupiah(order.total)}</b></div>
          <div class="muted">${order.paid ? `Lunas (${esc(order.payment_method)})` : 'Belum lunas, dibayar saat diambil'}</div></div>`,
        actions: [{ label: 'Cetak nota', kind: 'plain', value: 'nota' }, { label: 'Lihat antrean', kind: '', value: 'antrean' }, { label: 'Input pesanan lain', kind: 'primary', value: 'baru' }],
      });
      if (next === 'nota') printHtml(notaHtml(order));
      if (next === 'antrean') go('antrean');
      else form.customer_name.focus();
    } catch (ex) {
      toast(ex.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  update();
  form.customer_name.focus();
}
