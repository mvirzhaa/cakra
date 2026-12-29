const db = require('./db');
const DEFAULTS = {
  company_name: 'PT Cakra Manggala Bhakti',
  company_address: 'Jl. Sungai Rokan Blok F No 36, Kota Bekasi',
  cutoff_day: '21',            // 21 = periode gaji 21 s.d. 20; 1 = bulan kalender
  late_grace_min: '10',        // toleransi terlambat (menit)
  absence_divisor: '30',       // pembagi potongan absen per hari
  require_geofence: '1',       // wajib dalam radius bila lokasi punya koordinat
  qr_window_sec: '30',         // masa berlaku QR lokasi
  overtime_mode: 'statutory',  // statutory (Kepmenakertrans 102/2004: 1,5x jam pertama, 2x berikutnya, upah/173) | flat (tarif per jam tetap)
  overtime_flat_per_hour: '0', // tarif/jam bila mode flat
  bko_flat_per_shift: '0',     // tarif BKO per shift 12 jam (jika > 0 menggantikan perhitungan jam)
  jkk_jkm_rate: '0.0054',
  jp_er_rate: '0.02', jp_ee_rate: '0.01',
  jht_ee_rate: '0.02',
  ks_er_rate: '0.04', ks_ee_rate: '0.01',
  jp_cap: '10547400',          // batas upah JP
  ks_cap: '12000000',          // batas upah BPJS Kesehatan
  position_cost_rate: '0.05', position_cost_max_month: '500000',
  npwp_surcharge: '1',         // tarif PPh21 +20% bila tanpa NPWP
  annual_leave_days: '12',
};
let cache = null, at = 0;
async function all() {
  if (cache && Date.now() - at < 5000) return cache;
  const rows = await db.all('SELECT key,value FROM settings');
  cache = { ...DEFAULTS }; rows.forEach(r => cache[r.key] = r.value); at = Date.now();
  return cache;
}
async function save(obj) {
  for (const [k, v] of Object.entries(obj)) {
    if (!(k in DEFAULTS)) continue;
    await db.query('INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value', [k, String(v)]);
  }
  cache = null;
}
module.exports = { all, save, DEFAULTS };
