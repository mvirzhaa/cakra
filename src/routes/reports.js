const router = require('express').Router();
const ExcelJS = require('exceljs'), B = require('../brand'), { tablePdf } = require('../pdfTable');
const db = require('../db'), U = require('../util'), S = require('../settings');
const { role, scopeSite, siteSql } = require('../auth');
router.use((req, res, next) => (req.me ? next() : res.redirect('/login')));
router.use('/laporan', role('superadmin', 'admin', 'hr', 'finance', 'manager', 'danru'));

const KINDS = {
  kehadiran: { label: 'Rekap kehadiran', period: true, site: true },
  lembur: { label: 'Rekap lembur & BKO', period: true, site: true },
  cuti: { label: 'Rekap cuti', year: true, site: true },
  'gaji-lokasi': { label: 'Rekap gaji per lokasi', period: true, money: true },
  pph21: { label: 'Rekap PPh 21', period: true, money: true },
  bpjs: { label: 'Rekap BPJS', period: true, money: true },
  pegawai: { label: 'Komposisi pegawai & kontrak', site: true },
  patroli: { label: 'Rekap check point (patroli)', period: true, site: true },
};
const MONEY = ['superadmin', 'admin', 'hr', 'finance'];
async function periodOf(q) {
  const set = await S.all(), now = U.todayStr();
  let y = Number(now.slice(0, 4)), m = Number(now.slice(5, 7));
  if (/^\d{4}-\d{2}$/.test(q.bulan || '')) { y = Number(q.bulan.slice(0, 4)); m = Number(q.bulan.slice(5)); }
  else if (Number(set.cutoff_day) > 1 && Number(now.slice(8)) >= Number(set.cutoff_day)) { m++; if (m > 12) { m = 1; y++; } }
  const [from, to] = U.periodRange(y, m, set.cutoff_day);
  return { y, m, from, to, key: `${y}-${String(m).padStart(2, '0')}`, label: `${U.MONTHS[m - 1]} ${y}` };
}
const inS = site => (site ? ` AND i.employee_id IN (SELECT id FROM employees WHERE site_id IN (${site.length ? site.map(Number).join(',') : 'NULL'}))` : '');
const N = { fmt: 'num' }, M = { fmt: 'idr' };

const builders = {
  async kehadiran(q, site) {
    const per = await periodOf(q), today = U.todayStr(), upto = per.to < today ? per.to : today;
    const emps = await db.all(`SELECT e.id,e.nik,e.full_name,e.position,s.name site FROM employees e LEFT JOIN sites s ON s.id=e.site_id WHERE (e.active OR e.resign_date>=$1) ${site ? 'AND e.site_id IN (' + (site.length ? site.map(Number).join(',') : 'NULL') + ')' : ''} ORDER BY s.name, e.full_name`, [per.from]);
    const sc = await db.all(`SELECT sc.employee_id, sc.work_date FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id WHERE sc.work_date BETWEEN $1 AND $2 AND NOT sh.is_off`, [per.from, upto]);
    const at = await db.all('SELECT employee_id, work_date, late_minutes FROM attendance WHERE work_date BETWEEN $1 AND $2 AND check_in IS NOT NULL', [per.from, per.to]);
    const lv = await db.all(`SELECT l.employee_id,l.start_date,l.end_date,t.name FROM leave_requests l JOIN leave_types t ON t.id=l.leave_type_id WHERE l.status='approved' AND l.start_date<=$2 AND l.end_date>=$1`, [per.from, per.to]);
    const by = (arr) => { const m = {}; arr.forEach(r => (m[r.employee_id] ||= []).push(r)); return m; };
    const S1 = by(sc), A1 = by(at), L1 = by(lv);
    const rows = emps.map(e => {
      const s = S1[e.id] || [], a = A1[e.id] || [], aset = new Set(a.map(x => x.work_date));
      let cuti = 0, alpha = 0;
      s.forEach(d => { if (aset.has(d.work_date)) return; if ((L1[e.id] || []).some(l => l.start_date <= d.work_date && l.end_date >= d.work_date)) cuti++; else alpha++; });
      const late = a.filter(x => x.late_minutes > 0);
      return { nik: e.nik, name: e.full_name, position: e.position, site: e.site, sched: s.length, hadir: a.length, late: late.length, lateMin: late.reduce((x, y) => x + y.late_minutes, 0), cuti, alpha, pct: s.length ? Math.round(a.length / s.length * 1000) / 10 : null };
    });
    return { title: `Rekap kehadiran ${per.label}`, sub: `Periode ${U.dmy(per.from)} s.d. ${U.dmy(per.to)} (hari terjadwal dihitung s.d. ${U.dmy(upto)})`,
      columns: [['nik', 'NIK'], ['name', 'Nama'], ['position', 'Jabatan'], ['site', 'Lokasi'], ['sched', 'Hari Jadwal', N], ['hadir', 'Hadir', N], ['late', 'Terlambat (x)', N], ['lateMin', 'Menit Telat', N], ['cuti', 'Cuti/Izin', N], ['alpha', 'Tanpa Keterangan', N], ['pct', '% Hadir']],
      rows, totals: ['sched', 'hadir', 'late', 'lateMin', 'cuti', 'alpha'] };
  },
  async lembur(q, site) {
    const per = await periodOf(q);
    const rows = await db.all(`SELECT e.nik, e.full_name name, e.position, s.name site,
        COALESCE(SUM(o.hours) FILTER (WHERE o.kind='LEMBUR' AND o.status='approved'),0) lembur_h,
        COUNT(*) FILTER (WHERE o.kind='BKO' AND o.status='approved')::int bko_n,
        COALESCE(SUM(o.hours) FILTER (WHERE o.kind='BKO' AND o.status='approved'),0) bko_h,
        COUNT(*) FILTER (WHERE o.status='pending')::int pending
      FROM overtime_requests o JOIN employees e ON e.id=o.employee_id LEFT JOIN sites s ON s.id=e.site_id
      WHERE o.work_date BETWEEN $1 AND $2 ${site ? 'AND e.site_id IN (' + (site.length ? site.map(Number).join(',') : 'NULL') + ')' : ''} GROUP BY e.id, s.name ORDER BY s.name, e.full_name`, [per.from, per.to]);
    return { title: `Rekap lembur & BKO ${per.label}`, sub: `Periode ${U.dmy(per.from)} s.d. ${U.dmy(per.to)} (hanya yang disetujui kecuali kolom Menunggu)`,
      columns: [['nik', 'NIK'], ['name', 'Nama'], ['position', 'Jabatan'], ['site', 'Lokasi'], ['lembur_h', 'Jam Lembur', N], ['bko_n', 'Hari BKO', N], ['bko_h', 'Jam BKO', N], ['pending', 'Menunggu', N]], rows, totals: ['lembur_h', 'bko_n', 'bko_h', 'pending'] };
  },
  async cuti(q, site) {
    const y = Number(q.tahun) || Number(U.todayStr().slice(0, 4));
    const rows = await db.all(`SELECT e.nik, e.full_name name, s.name site, t.name tipe, COUNT(*)::int n, SUM(l.days)::int days
      FROM leave_requests l JOIN employees e ON e.id=l.employee_id JOIN leave_types t ON t.id=l.leave_type_id LEFT JOIN sites s ON s.id=e.site_id
      WHERE l.status='approved' AND EXTRACT(year FROM l.start_date)=$1 ${site ? 'AND e.site_id IN (' + (site.length ? site.map(Number).join(',') : 'NULL') + ')' : ''} GROUP BY e.id,s.name,t.name ORDER BY s.name,e.full_name,t.name`, [y]);
    return { title: `Rekap cuti tahun ${y}`, sub: 'Cuti yang disetujui', columns: [['nik', 'NIK'], ['name', 'Nama'], ['site', 'Lokasi'], ['tipe', 'Jenis'], ['n', 'Pengajuan', N], ['days', 'Total Hari', N]], rows, totals: ['n', 'days'] };
  },
  async 'gaji-lokasi'(q, site) {
    const per = await periodOf(q);
    const rows = await db.all(`SELECT i.site_name site, COUNT(*)::int n, SUM(i.base_salary+i.allow_position+i.allow_transport+i.allow_other)::bigint pokok, SUM(i.overtime_pay)::bigint lembur, SUM(i.absent_deduction)::bigint absen,
        SUM(i.jkk_jkm_er+i.jp_er+i.ks_er)::bigint bpjs_er, SUM(i.jht_ee+i.jp_ee+i.ks_ee)::bigint bpjs_ee, SUM(i.pph21)::bigint pph, SUM(i.loan_deduction+i.other_deduction)::bigint pot, SUM(i.take_home)::bigint thp
      FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id WHERE p.year=$1 AND p.month=$2 ${inS(site)} GROUP BY i.site_name ORDER BY i.site_name`, [per.y, per.m]);
    return { title: `Rekap gaji per lokasi ${per.label}`, sub: 'Dari slip gaji periode terkait', columns: [['site', 'Lokasi'], ['n', 'Pegawai', N], ['pokok', 'Gaji + Tunjangan', M], ['lembur', 'Lembur/BKO', M], ['absen', 'Pot. Absen', M], ['bpjs_er', 'Iuran BPJS Perusahaan', M], ['bpjs_ee', 'Iuran BPJS Pegawai', M], ['pph', 'PPh 21', M], ['pot', 'Pinjaman & Pot. Lain', M], ['thp', 'Total Ditransfer', M]],
      rows, totals: ['n', 'pokok', 'lembur', 'absen', 'bpjs_er', 'bpjs_ee', 'pph', 'pot', 'thp'] };
  },
  async pph21(q, site) {
    const per = await periodOf(q);
    const rows = await db.all(`SELECT i.nik, i.full_name name, i.ptkp, i.ter_cat, i.gross, i.tax_rate, i.pph21 FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id WHERE p.year=$1 AND p.month=$2 ${inS(site)} ORDER BY i.nik`, [per.y, per.m]);
    return { title: `Rekap PPh 21 ${per.label}`, sub: 'Tarif efektif rata-rata (TER) PMK 168/2023; Desember memakai tarif Pasal 17', columns: [['nik', 'NIK'], ['name', 'Nama'], ['ptkp', 'PTKP'], ['ter_cat', 'Kategori TER'], ['gross', 'Penghasilan Bruto', M], ['tax_rate', 'Tarif'], ['pph21', 'PPh 21', M]], rows, totals: ['gross', 'pph21'] };
  },
  async bpjs(q, site) {
    const per = await periodOf(q);
    const rows = await db.all(`SELECT i.nik, i.full_name name, i.site_name site, e.bpjs_tk_no tk, e.bpjs_ks_no ks, i.base_salary, i.jkk_jkm_er, i.jp_er, i.jht_ee, i.jp_ee, i.ks_er, i.ks_ee,
        (i.jkk_jkm_er+i.jp_er+i.jht_ee+i.jp_ee) tk_total, (i.ks_er+i.ks_ee) ks_total
      FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id JOIN employees e ON e.id=i.employee_id WHERE p.year=$1 AND p.month=$2 ${inS(site)} ORDER BY i.site_name, i.nik`, [per.y, per.m]);
    return { title: `Rekap BPJS ${per.label}`, sub: 'Ketenagakerjaan (JKK/JKM, JHT, JP) dan Kesehatan', columns: [['nik', 'NIK'], ['name', 'Nama'], ['site', 'Lokasi'], ['tk', 'No. BPJS TK'], ['ks', 'No. BPJS Kes'], ['base_salary', 'Upah', M], ['jkk_jkm_er', 'JKK/JKM PT', M], ['jp_er', 'JP PT', M], ['jht_ee', 'JHT Pegawai', M], ['jp_ee', 'JP Pegawai', M], ['tk_total', 'Total BPJS TK', M], ['ks_er', 'Kes PT', M], ['ks_ee', 'Kes Pegawai', M], ['ks_total', 'Total BPJS Kes', M]],
      rows, totals: ['jkk_jkm_er', 'jp_er', 'jht_ee', 'jp_ee', 'tk_total', 'ks_er', 'ks_ee', 'ks_total'] };
  },
  async patroli(q, site) {
    const per = await periodOf(q);
    const rows = await db.all(`SELECT e.nik, e.full_name name, s.name site, COUNT(x.id)::int scans, COUNT(DISTINCT x.checkpoint_id)::int titik, COUNT(DISTINCT (x.scanned_at AT TIME ZONE 'Asia/Jakarta')::date)::int hari,
        to_char(MAX(x.scanned_at) AT TIME ZONE 'Asia/Jakarta', 'DD-MM-YYYY HH24:MI') terakhir
      FROM checkpoint_scans x JOIN employees e ON e.id=x.employee_id JOIN checkpoints c ON c.id=x.checkpoint_id JOIN sites s ON s.id=c.site_id
      WHERE x.scanned_at >= $1::date AND x.scanned_at < ($2::date + 1) ${site ? 'AND c.site_id IN (' + (site.length ? site.map(Number).join(',') : 'NULL') + ')' : ''}
      GROUP BY e.id, s.name ORDER BY s.name, e.full_name`, [per.from, per.to]);
    return { title: `Rekap check point ${per.label}`, sub: `Periode ${U.dmy(per.from)} s.d. ${U.dmy(per.to)}`, columns: [['nik', 'NIK'], ['name', 'Nama'], ['site', 'Lokasi'], ['scans', 'Jumlah Scan', N], ['titik', 'Titik Berbeda', N], ['hari', 'Hari Aktif', N], ['terakhir', 'Scan Terakhir']], rows, totals: ['scans'] };
  },
  async pegawai(q, site) {
    const rows = await db.all(`SELECT e.nik, e.full_name name, e.position, s.name site, e.work_status, e.join_date, (SELECT MAX(end_date) FROM contracts c WHERE c.employee_id=e.id) kontrak_akhir, e.active
      FROM employees e LEFT JOIN sites s ON s.id=e.site_id ${site ? 'WHERE e.site_id IN (' + (site.length ? site.map(Number).join(',') : 'NULL') + ')' : ''} ORDER BY s.name, e.full_name`);
    const today = U.todayStr();
    rows.forEach(r => { r.join_date = U.dmy(r.join_date); r.sisa = r.kontrak_akhir ? U.diffDays(today, r.kontrak_akhir) : null; r.kontrak_akhir = U.dmy(r.kontrak_akhir); r.active = r.active ? 'Aktif' : 'Nonaktif'; });
    return { title: 'Daftar pegawai & masa kontrak', sub: `Per ${U.longDate(today)}`, columns: [['nik', 'NIK'], ['name', 'Nama'], ['position', 'Jabatan'], ['site', 'Lokasi'], ['work_status', 'Status'], ['join_date', 'Tgl Masuk'], ['kontrak_akhir', 'Kontrak Berakhir'], ['sisa', 'Sisa Hari', N], ['active', 'Aktif']], rows, totals: [] };
  },
};
const cellVal = (c, r) => { const v = r[c[0]]; if (v == null) return ''; return v; };
const show = (c, v) => (v === '' ? '' : c[2]?.fmt === 'idr' ? U.idr(v) : c[2]?.fmt === 'num' ? U.num(v) : c[0] === 'tax_rate' ? (v * 100).toFixed(2) + '%' : c[0] === 'pct' ? v + '%' : v);

router.get('/laporan', async (req, res) => {
  const sites = await db.all(`SELECT id,name FROM sites WHERE active ${siteSql(req.me, 'id')} ORDER BY name`);
  res.render('admin/laporan', { title: 'Laporan', KINDS: Object.fromEntries(Object.entries(KINDS).filter(([, k]) => !k.money || MONEY.includes(req.me.role))), sites, per: await periodOf({}), year: U.todayStr().slice(0, 4) });
});
router.get('/laporan/:kind', async (req, res) => {
  const k = KINDS[req.params.kind]; if (!k) return res.redirect('/admin/laporan');
  if (k.money && !MONEY.includes(req.me.role)) return res.status(403).render('error', { title: 'Akses ditolak', message: 'Laporan keuangan hanya untuk Admin, HR, dan Keuangan.' });
  const sc = scopeSite(req.me), qs = Number(req.query.site) || null;
  const site = sc ? (qs && sc.includes(qs) ? [qs] : sc) : (qs ? [qs] : null);
  const rep = await builders[req.params.kind](req.query, site);
  const total = rep.totals.length ? rep.columns.map((c, i) => (rep.totals.includes(c[0]) ? rep.rows.reduce((a, r) => a + (Number(r[c[0]]) || 0), 0) : i === 0 ? 'TOTAL' : '')) : null;
  if (req.query.format === 'pdf') {
    const rows = rep.rows.map((r, i) => [String(i + 1), ...rep.columns.map(c => String(show(c, cellVal(c, r)) ?? ''))]);
    const footer = total ? [['', ...rep.columns.map((c, i) => (typeof total[i] === 'number' ? String(show(c, total[i])) : String(total[i])))]] : [];
    return tablePdf(res, await S.all(), { title: rep.title, subtitle: rep.sub, columns: ['No', ...rep.columns.map(c => c[1])], rows, footer, filename: `laporan-${req.params.kind}.pdf` });
  }
  if (req.query.format === 'xlsx') {
    const set = await S.all(), wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(rep.title.slice(0, 31));
    ws.addRow(['No', ...rep.columns.map(c => c[1])]);
    rep.rows.forEach((r, i) => ws.addRow([i + 1, ...rep.columns.map(c => cellVal(c, r))]));
    if (total) ws.addRow(['', ...total]);
    rep.columns.forEach((c, i) => { const col = ws.getColumn(i + 2); col.width = Math.max(12, c[1].length + 3); if (c[2]?.fmt) col.numFmt = '#,##0'; if (['nik', 'tk', 'ks'].includes(c[0])) col.numFmt = '@'; });
    ws.getColumn(1).width = 6; ws.getColumn(1).alignment = { horizontal: 'center' }; ws.getColumn(3).width = Math.max(ws.getColumn(3).width, 28);
    B.decorateSheet(wb, ws, set, { title: rep.title, subtitle: `${rep.sub || ''}`, headerRow: 1, ncols: rep.columns.length + 1, landscape: rep.columns.length > 5, footerRows: total ? 1 : 0 });
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="laporan-${req.params.kind}.xlsx"`);
    await wb.xlsx.write(res); return res.end();
  }
  const tot = rep.columns.map(c => (rep.totals.includes(c[0]) ? rep.rows.reduce((a, r) => a + (Number(r[c[0]]) || 0), 0) : null));
  res.render('admin/laporan-hasil', { title: rep.title, rep, kind: req.params.kind, tot, show, cellVal, query: req.query });
});
module.exports = router;
