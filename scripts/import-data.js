// Pakai: node scripts/import-data.js "DATA KARYAWAN CMB.xlsx"  -> membuat pegawai + akun, menulis kredensial-awal.csv
const fs = require('fs');
const db = require('../src/db');
const { importEmployees } = require('../src/importer');
(async () => {
  const f = process.argv[2];
  if (!f) { console.error('Sebutkan file Excel data karyawan.'); process.exit(1); }
  const r = await importEmployees(fs.readFileSync(f));
  console.log(`Baru: ${r.created}, diperbarui: ${r.updated}, dilewati: ${r.skipped}`);
  r.errors.forEach(e => console.log('! ' + e));
  if (r.credentials.length) {
    fs.writeFileSync('kredensial-awal.csv', 'nik,nama,role,kata_sandi_awal\n' + r.credentials.map(c => [c.nik, `"${c.name}"`, c.role, c.password].join(',')).join('\n') + '\n', { mode: 0o600 });
    console.log(`Kredensial awal ${r.credentials.length} akun -> kredensial-awal.csv (bagikan lalu hapus file).`);
  }
  await db.pool.end();
})().catch(e => { console.error(e); process.exit(1); });
