// Jadwal & presensi PT 3M Pandeglang, periode 21 Okt - 20 Nov 2026 (idempoten).
// Sumber jadwal resmi: "SCHEDULE SECURITY PT. CAKRA MANGGALA BHAKTI - PT. Merapi Maju Makmur UW Pandeglang" (ditandatangani Danru, Menop, AM Banten).
// Presensi: rekap absen = "Full Absen" untuk keempat petugas. Divalidasi silang dengan Laporan Harian Pelaksanaan Tugas (tanggal & shift cocok).
// Kode: P = shift 1 (08-20), M = shift 2 (20-08), L = OF (libur). 31 hari: 21 Okt s.d. 20 Nov.
const db = require('../src/db'), U = require('../src/util');
const FROM = '2026-10-21', TO = '2026-11-20';
const ROWS = [
  // nik, jabatan, jadwal 21 Okt .. 20 Nov
  ['2026000105', 'Danru', 'PMMMMLLPPMMMMLLPPMMMMLLPPMMMMLL'],      // Fahmi Firmansyah
  ['2026000107', 'Anggota Security', 'MLLPPMMMMLLPPMMMMLLPPMMMMLLPPMM'], // Heri Okyadi
  ['2026000113', 'Anggota Security', 'MMMLLPPMMMMLLPPMMMMLLPPMMMMLLPP'], // Yana Mulyana
  ['2026000111', 'Anggota Security', 'LPPMMMMLLPPMMMMLLPPMMMMLLPPMMMM'], // Safe'i
];
(async () => {
  const site = await db.one(`SELECT id FROM sites WHERE code='pandeglang'`);
  const shifts = Object.fromEntries((await db.all('SELECT * FROM shifts')).map(s => [s.code, s]));
  // Raja Muharram: PKWT menyebut Pandeglang (dikonfirmasi pengelola); jadwal rotasi dari timesheet Malingping dipertahankan
  await db.query(`UPDATE employees SET site_id=$1 WHERE nik='2026000108'`, [site.id]);
  await db.query(`UPDATE schedules SET site_id=$1 WHERE employee_id=(SELECT id FROM employees WHERE nik='2026000108')`, [site.id]);
  await db.query(`UPDATE attendance SET site_id=$1 WHERE employee_id=(SELECT id FROM employees WHERE nik='2026000108')`, [site.id]);
  const today = U.todayStr(); let ns = 0, na = 0;
  for (const [nik, jab, pat] of ROWS) {
    if (pat.length !== 31) throw new Error('Pola ' + nik + ' bukan 31 hari');
    const e = await db.one('SELECT id FROM employees WHERE nik=$1', [nik]); if (!e) { console.log('NIK tidak ada', nik); continue; }
    await db.query('UPDATE employees SET site_id=$2, position=$3 WHERE id=$1', [e.id, site.id, jab]);
    if (jab === 'Danru') await db.query(`UPDATE users SET role='danru' WHERE employee_id=$1 AND role='pegawai'`, [e.id]);
    await db.query('DELETE FROM schedules WHERE employee_id=$1 AND work_date BETWEEN $2 AND $3', [e.id, FROM, TO]);
    await db.query('DELETE FROM attendance WHERE employee_id=$1 AND work_date BETWEEN $2 AND $3', [e.id, FROM, TO]);
    let i = 0;
    for (let d = FROM; d <= TO; d = U.addDays(d, 1), i++) {
      const sh = shifts[pat[i]];
      await db.query(`INSERT INTO schedules(work_date,employee_id,shift_id,site_id,note) VALUES($1,$2,$3,$4,'Jadwal resmi Pandeglang')`, [d, e.id, sh.id, site.id]); ns++;
      if (sh.is_off || d > today) continue;
      const ci = new Date(`${d}T${sh.start_time}:00+07:00`), co = new Date(`${d}T${sh.end_time}:00+07:00`); if (co <= ci) co.setDate(co.getDate() + 1);
      await db.query(`INSERT INTO attendance(employee_id,work_date,site_id,shift_id,check_in,check_out,method,note) VALUES($1,$2,$3,$4,$5,$6,'manual','Impor rekap absen (full absen)')`, [e.id, d, site.id, sh.id, ci, co]); na++;
    }
  }
  const per = await db.one(`SELECT id FROM payroll_periods WHERE status='draft' ORDER BY year DESC, month DESC LIMIT 1`);
  if (per) await require('../src/payroll').generate(per.id);
  console.log('Pandeglang: jadwal', ns, 'presensi', na);
  await db.pool.end();
})().catch(e => { console.error(e); process.exit(1); });
