// Halaman Bantuan: kontak teknisi dan panduan singkat mengatasi masalah.
// Ubah data KONTAK di bawah ini sesuai nama dan nomor yang sebenarnya.

import { esc } from '../ui.js';

const KONTAK = [
  {
    judul: 'Teknisi Aplikasi',
    untuk: 'Website tidak bisa dibuka, error, data hilang, atau lupa password pemilik.',
    nama: '[Nama teknisi]',
    wa: '6281200000000', // format internasional tanpa + dan tanpa 0 di depan
    telp: '0812-0000-0000',
    jam: 'Senin–Sabtu, 08.00–20.00',
  },
  {
    judul: 'Pemilik Toko',
    untuk: 'Stok habis, harga perlu diubah, pembatalan pesanan, atau akun karyawan.',
    nama: 'Pak Hendra',
    wa: '6281300000000',
    telp: '0813-0000-0000',
    jam: 'Setiap jam buka toko',
  },
  {
    judul: 'Teknisi Mesin',
    untuk: 'Mesin fotokopi atau printer macet, hasil cetak bergaris, atau tidak menyala.',
    nama: '[Nama servis mesin]',
    wa: '6281400000000',
    telp: '0814-0000-0000',
    jam: 'Senin–Jumat, 09.00–17.00',
  },
];

// Masalah yang sering terjadi dan cara mengatasinya sendiri sebelum menghubungi teknisi.
const MASALAH = [
  {
    tanya: 'Halaman tidak bisa dibuka ("This site can\'t be reached" / ERR_CONNECTION_REFUSED)',
    langkah: [
      'Server belum berjalan. Buka folder aplikasi, lalu klik dua kali <b>jalankan.bat</b>.',
      'Atau buka Command Prompt di folder itu dan ketik <code>node server.js</code>.',
      'Biarkan jendela hitam (terminal) tetap terbuka selama toko buka, lalu muat ulang halaman.',
      'Jika muncul tulisan error di terminal, foto layarnya dan kirim ke Teknisi Aplikasi.',
    ],
  },
  {
    tanya: 'Tidak bisa masuk atau lupa password',
    langkah: [
      'Periksa huruf besar/kecil dan tombol Caps Lock.',
      'Setelah 5 kali salah, tunggu 1 menit sebelum mencoba lagi.',
      'Karyawan yang lupa password: minta pemilik memilih <b>Reset password</b> di menu <b>Pengguna</b>.',
      'Pemilik yang lupa password: hubungi Teknisi Aplikasi.',
    ],
  },
  {
    tanya: 'Muncul pesan "Sesi berakhir"',
    langkah: [
      'Aplikasi otomatis keluar jika tidak dipakai selama 30 menit, demi keamanan.',
      'Masuk kembali. Pesanan yang sudah disimpan tidak hilang.',
    ],
  },
  {
    tanya: 'Pesanan salah input',
    langkah: [
      'Buka <b>Antrean Pesanan</b>, klik pesanan yang salah, lalu pilih <b>Batalkan pesanan</b>.',
      'Pembatalan hanya bisa dilakukan selama status pesanan masih <b>Diterima</b> (belum dicetak). Jika sudah dicetak, laporkan ke pemilik.',
      'Buat pesanan baru dengan data yang benar di <b>Input Pesanan</b>.',
      'Stok bahan dari pesanan yang dibatalkan akan dikembalikan otomatis.',
    ],
  },
  {
    tanya: 'Pesanan tidak bisa ditandai selesai',
    langkah: [
      'Pesanan yang belum lunas tidak bisa diselesaikan.',
      'Terima pembayaran dulu, pilih <b>Tunai</b> atau <b>QRIS</b>, lalu tandai selesai.',
    ],
  },
  {
    tanya: 'Total harga tidak sesuai',
    langkah: [
      'Periksa kembali ukuran kertas, warna, jumlah halaman, dan jumlah rangkap.',
      'Cek harga per layanan di menu <b>Daftar Harga</b>.',
      'Jika harga di daftar sudah tidak berlaku, laporkan ke pemilik.',
    ],
  },
  {
    tanya: 'Jumlah stok di aplikasi berbeda dengan stok di rak',
    langkah: [
      'Hitung ulang stok di rak.',
      'Buka <b>Stok Bahan</b>, pilih bahan, lalu sesuaikan jumlahnya dan tulis alasannya.',
      'Jika selisihnya besar, beri tahu pemilik.',
    ],
  },
  {
    tanya: 'Mesin fotokopi atau printer bermasalah',
    langkah: [
      'Matikan mesin, buka penutup, dan keluarkan kertas yang tersangkut dengan hati-hati.',
      'Periksa tinta/toner dan posisi kertas di baki.',
      'Jika masih bermasalah, hubungi Teknisi Mesin dan beri tahu pelanggan bahwa pesanannya akan terlambat.',
    ],
  },
];

const SIAPKAN = [
  'Nama Anda dan menu yang sedang dibuka.',
  'Apa yang sedang dilakukan saat masalah muncul.',
  'Foto layar (screenshot) pesan error.',
  'Nomor pesanan (CK-xxxx) jika masalahnya pada pesanan tertentu.',
];

function kartuKontak(k) {
  const pesan = encodeURIComponent(`Halo ${k.nama}, saya dari CetakKilat. Ada masalah: `);
  return `
    <section class="help-contact">
      <h2>${esc(k.judul)}</h2>
      <p class="muted">${esc(k.untuk)}</p>
      <dl>
        <dt>Nama</dt><dd>${esc(k.nama)}</dd>
        <dt>Telepon</dt><dd>${esc(k.telp)}</dd>
        <dt>Jam layanan</dt><dd>${esc(k.jam)}</dd>
      </dl>
      <div class="help-actions">
        <a class="btn primary" href="https://wa.me/${esc(k.wa)}?text=${pesan}" target="_blank" rel="noopener">Chat WhatsApp</a>
        <a class="btn" href="tel:${esc(k.telp.replace(/[^0-9+]/g, ''))}">Telepon</a>
      </div>
    </section>`;
}

export async function render(main) {
  main.innerHTML = `
    <div class="page-head"><h1>Bantuan</h1></div>
    <p class="muted help-intro">Coba langkah di <b>Masalah yang sering terjadi</b> lebih dulu. Jika masalah belum selesai, hubungi kontak yang sesuai.</p>

    <h2 class="help-title">Hubungi</h2>
    <div class="help-grid">${KONTAK.map(kartuKontak).join('')}</div>

    <h2 class="help-title">Masalah yang sering terjadi</h2>
    <div class="help-faq">
      ${MASALAH.map((m) => `
        <details>
          <summary>${esc(m.tanya)}</summary>
          <ol>${m.langkah.map((l) => `<li>${l}</li>`).join('')}</ol>
        </details>`).join('')}
    </div>

    <div class="notice info help-prep">
      <b>Sebelum menghubungi teknisi, siapkan:</b>
      <ul>${SIAPKAN.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    </div>`;
}
