# Cakra — Sistem Kepegawaian, Jadwal, Presensi QR, Cuti & Penggajian
PT Cakra Manggala Bhakti. Node.js (Express 4, EJS) + PostgreSQL.

## Memuat data perusahaan (contoh Nov 2026)
Setelah `npm run migrate && npm run seed`: `npm run load-data -- "<folder hasil ekstrak data petugas POSH>"` lalu `node scripts/load-pandeglang.js`. Folder itu harus berisi DATA KARYAWAN CMB.xlsx, GAJI NOVEMBER 2026.xls, dan rekap absen POSH.xlsx. Skrip membuat pegawai + akun (kredensial awal di `kredensial-awal.csv`), gaji/kontrak, cabang, jadwal & presensi, dan slip draft Nov 2026.

## Menjalankan
1. Buat database PostgreSQL, salin `.env.example` ke `.env`, isi `DATABASE_URL`, `SESSION_SECRET`, `ADMIN_PASSWORD`.
2. `npm install && npm run migrate && npm run seed`
3. Muat data perusahaan: `npm run load-data -- "<folder hasil ekstrak data petugas POSH>"` (membuat pegawai + akun, gaji, kontrak, jadwal, presensi, periode gaji Nov 2026). Kredensial awal ditulis ke `kredensial-awal.csv` (jangan dibagikan/commit; hapus setelah dibagikan).
4. `npm start` (port dari `PORT`, default 3000). Login admin: `admin` + `ADMIN_PASSWORD`; semua akun wajib ganti sandi saat login pertama. Pegawai: username = NIK.

## Peran dan cabang
- **Super Admin** (`superadmin`): semua data, menu Cabang, Pengaturan, master komponen gaji, finalisasi gaji.
- **Admin Cabang** (`admin`): hanya lokasi/pegawai/jadwal/presensi/cuti/lembur/check point/gaji/laporan di cabangnya. Wajib dipilihkan cabang (menu Pengguna). Tidak dapat membuat periode gaji, memfinalkan gaji, atau mengubah pengaturan/akun admin.
- HR, Keuangan, Manager: global bila akunnya tidak diberi cabang; bila diberi cabang, otomatis dibatasi cabang itu. Danru: hanya lokasinya.
- Pegawai (`pegawai`): portal `/saya` dan aplikasi mobile.
- Cabang dikelola di **Admin > Cabang** (lokasi ditempatkan ke cabang). `npm run load-data` membuat cabang bawaan (Pusat, Jakarta, Bodebek, Banten, Jawa Barat, Spanset) yang dapat diubah.

## Presensi QR
Layar QR per lokasi (`/admin/lokasi` → QR) berganti kode tiap 30 detik. Pegawai memindai dari ponsel (butuh HTTPS untuk kamera). Scan pertama = masuk, berikutnya (≥30 menit) = pulang. Geofence opsional per lokasi.

## Check point (patroli)
Admin membuat titik di **Admin > Check Point**, lalu mencetak QR (tetap, berbeda dari QR presensi: `CAKRA-CP.<id>.<tanda tangan>`). Petugas memindai di portal web (`/saya/checkpoint`) atau aplikasi mobile; tercatat waktu, lokasi, dan jarak (geofence opsional per titik). Lihat log di Check Point > Log scan dan laporan "Rekap check point".

## Komponen gaji
**Admin > Komponen Gaji**: THR, bonus, tunjangan makan, penggantian biaya (non-pajak), koperasi, DPLK (sebelum pajak), seragam, kasbon, atau komponen baru. Tetapkan per pegawai/lokasi (sekali atau berulang), tombol "Buat THR" (1 bulan gaji, proporsional masa kerja), lalu hitung ulang periode draft. Tarif BKO diatur di Pengaturan (umum) dan bisa diganti per lokasi.

## Aplikasi mobile (React Native / Expo)
Folder `mobile/`. `cd mobile && npm install && npx expo start`; isi alamat server (HTTPS) di layar login atau ubah `extra.apiUrl` di `mobile/app.json`. Fitur: login NIK, ganti sandi, beranda, scan QR presensi dan check point (kamera + GPS), riwayat, jadwal, cuti, lembur, slip gaji (lihat dan bagikan PDF). Terhubung ke API `/api/v1` (token Bearer, berlaku 30 hari). Build rilis dengan EAS (`eas build`).

## Gaji
Meniru berkas Excel GAJI NOVEMBER 2026: cut-off tanggal 21–20, JKK/JKM 0,54%, JP 2%, BPJS Kes 4% (perusahaan); JHT 2%, JP 1%, Kes 1% (pegawai); biaya jabatan 5% maks 500rb; PPh21 TER A/B/C (Desember: true-up tahunan). BKO Rp110.000/shift (pengaturan).

## Tabel & laporan
Setiap tabel: cari, filter per kolom, urut, paging, ekspor Excel/PDF. Kartu dasbor dapat diklik. Laporan: kehadiran, lembur, cuti, gaji per lokasi, PPh21, BPJS, pegawai.

## Catatan data
Pandeglang: jadwal resmi 21 Okt-20 Nov 2026 (4 petugas) dari berkas schedule, dimuat `node scripts/load-pandeglang.js` (setelah `load-data`); Raja Muharram ditempatkan di Pandeglang dengan jadwal rotasi dari timesheet Malingping. Jadwal 3M/Spanset direkonstruksi dari pola rotasi timesheet; presensi dibuat "hadir penuh" sesuai rekap. Periksa ulang sebelum dipakai produksi.
