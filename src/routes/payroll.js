const router = require('express').Router();
const ExcelJS = require('exceljs'), B = require('../brand');
const db = require('../db'), U = require('../util'), S = require('../settings'), P = require('../payroll');
const { role, siteSql, scopeSite } = require('../auth');
const { slipPdf } = require('../slip');
const ROLES = ['superadmin', 'admin', 'hr', 'finance'];
const GLOBAL = (req, res, next) => (req.me.scope ? res.flashRedirect('/admin/gaji', 'Aksi ini hanya untuk pusat (Super Admin / HR / Keuangan pusat).', 'err') : next());
router.use((req, res, next) => (req.me ? next() : res.redirect('/login')));
router.use('/gaji', role(...ROLES));

router.get('/gaji', async (req, res) => {
  const rows = await db.all(`SELECT p.*, (SELECT COUNT(*)::int FROM payroll_items i WHERE i.period_id=p.id ${scopeF(req.me).replace(/employee_id/g, 'i.employee_id')}) n, (SELECT COALESCE(SUM(take_home),0) FROM payroll_items i WHERE i.period_id=p.id ${scopeF(req.me).replace(/employee_id/g, 'i.employee_id')}) total FROM payroll_periods p ORDER BY year DESC, month DESC`);
  res.render('admin/gaji', { title: 'Penggajian', rows, today: U.todayStr() });
});
router.post('/gaji/buat', GLOBAL, async (req, res) => {
  const m = /^(\d{4})-(\d{2})$/.exec(req.body.bulan || ''); if (!m) return res.flashRedirect('/admin/gaji', 'Pilih bulan.', 'err');
  const id = await P.createPeriod(Number(m[1]), Number(m[2]));
  const n = await P.generate(id).catch(e => { throw e; });
  res.flashRedirect('/admin/gaji/' + id, `Periode dibuat dan ${n} slip dihitung.`);
});
const scopeF = me => (me.scope ? ` AND employee_id IN (SELECT id FROM employees WHERE true ${siteSql(me, 'site_id')})` : '');
async function load(id, me) {
  const p = await db.one('SELECT * FROM payroll_periods WHERE id=$1', [id]); if (!p) return {};
  return { p, items: await db.all(`SELECT * FROM payroll_items WHERE period_id=$1 ${scopeF(me)} ORDER BY site_name, nik`, [id]) };
}
const sum = (items, k) => items.reduce((a, i) => a + (Number(i[k]) || 0), 0);
router.get('/gaji/:id(\\d+)', async (req, res) => {
  const { p, items } = await load(req.params.id, req.me); if (!p) return res.redirect('/admin/gaji');
  res.render('admin/gaji-detail', { title: `Gaji ${U.MONTHS[p.month - 1]} ${p.year}`, p, items, sum: k => sum(items, k) });
});
router.post('/gaji/:id(\\d+)/hitung', GLOBAL, async (req, res) => {
  try { const n = await P.generate(req.params.id); res.flashRedirect('/admin/gaji/' + req.params.id, `${n} slip dihitung ulang (penyesuaian manual dipertahankan).`); }
  catch (e) { res.flashRedirect('/admin/gaji/' + req.params.id, e.message, 'err'); }
});
router.post('/gaji/:id(\\d+)/final', GLOBAL, async (req, res) => {
  try { await P.finalize(req.params.id); res.flashRedirect('/admin/gaji/' + req.params.id, 'Periode difinalkan. Slip kini terlihat oleh pegawai.'); }
  catch (e) { res.flashRedirect('/admin/gaji/' + req.params.id, e.message, 'err'); }
});
router.post('/gaji/:id(\\d+)/hapus', role('superadmin'), async (req, res) => {
  await db.query(`DELETE FROM payroll_periods WHERE id=$1 AND status='draft'`, [req.params.id]);
  res.flashRedirect('/admin/gaji', 'Periode draft dihapus.');
});
router.use('/gaji/item/:iid(\\d+)', async (req, res, next) => {
  if (!req.me.scope) return next();
  const ok = await db.one(`SELECT 1 FROM payroll_items WHERE id=$1 ${scopeF(req.me)}`, [req.params.iid]);
  return ok ? next() : res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Slip di luar cabang Anda.' });
});
router.get('/gaji/item/:iid(\\d+)', async (req, res) => {
  const it = await db.one('SELECT i.*, p.status, p.month, p.year, p.start_date, p.end_date FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id WHERE i.id=$1', [req.params.iid]);
  if (!it) return res.redirect('/admin/gaji');
  res.render('admin/gaji-item', { title: 'Slip ' + it.full_name, it });
});
router.post('/gaji/item/:iid(\\d+)', async (req, res) => {
  const it = await db.one('SELECT period_id FROM payroll_items WHERE id=$1', [req.params.iid]);
  try { await P.updateItem(req.params.iid, req.body); res.flashRedirect('/admin/gaji/item/' + req.params.iid, 'Slip dihitung ulang.'); }
  catch (e) { res.flashRedirect('/admin/gaji/' + (it?.period_id || ''), e.message, 'err'); }
});
router.get('/gaji/item/:iid(\\d+)/slip', async (req, res) => {
  const it = await db.one('SELECT i.*, p.year, p.month, p.start_date, p.end_date FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id WHERE i.id=$1', [req.params.iid]);
  if (!it) return res.redirect('/admin/gaji');
  res.render('slip', { title: 'Slip Gaji', it, back: '/admin/gaji/item/' + it.id + '/slip', pdf: '/admin/gaji/item/' + it.id + '/slip.pdf' });
});
router.get('/gaji/item/:iid(\\d+)/slip.pdf', async (req, res) => {
  const it = await db.one('SELECT i.*, p.year, p.month, p.start_date, p.end_date FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id WHERE i.id=$1', [req.params.iid]);
  if (!it) return res.status(404).end();
  res.type('pdf').set('Content-Disposition', `inline; filename="slip-${it.nik}-${it.year}-${it.month}.pdf"`);
  slipPdf(res, it, it, await S.all());
});
async function sendXlsx(res, wb, name) {
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', `attachment; filename="${name}"`);
  await wb.xlsx.write(res); res.end();
}
router.get('/gaji/:id(\\d+)/rekap.xlsx', async (req, res) => {
  const { p, items } = await load(req.params.id, req.me); if (!p) return res.redirect('/admin/gaji');
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet(`Gaji ${U.MONTHS[p.month - 1]} ${p.year}`);
  const cols = [['nik', 'NIK', 13], ['full_name', 'Nama', 28], ['position', 'Jabatan', 18], ['site_name', 'Lokasi', 20], ['ptkp', 'PTKP', 7], ['base_salary', 'Gaji Pokok', 13], ['allow_position', 'Tunj. Jabatan', 12], ['allow_transport', 'Tunj. Transport', 12], ['allow_other', 'Tunj. Lain', 11],
    ['overtime_pay', 'Lembur/BKO', 12], ['other_addition', 'Tambahan Lain', 12], ['absent_days', 'Hari Absen', 9], ['absent_deduction', 'Pot. Absen', 12], ['jkk_jkm_er', 'JKK/JKM (PT)', 11], ['jp_er', 'JP (PT)', 10], ['ks_er', 'BPJS Kes (PT)', 11], ['gross', 'Penghasilan Bruto', 14],
    ['position_cost', 'Biaya Jabatan', 12], ['jht_ee', 'JHT 2%', 10], ['jp_ee', 'JP 1%', 10], ['ks_ee', 'BPJS Kes 1%', 11], ['tax_rate', 'Tarif TER', 8], ['pph21', 'PPh 21', 10], ['loan_deduction', 'Pinjaman', 11], ['other_deduction', 'Pot. Lain', 11], ['take_home', 'Gaji Diterima', 14]];
  ws.columns = cols.map(([key, header, width]) => ({ key, header, width }));
  items.forEach(i => ws.addRow(i));
  const t = {}; cols.slice(5).forEach(([k]) => { if (!['absent_days', 'tax_rate'].includes(k)) t[k] = sum(items, k); }); t.full_name = 'TOTAL';
  const tr = ws.addRow(t); tr.font = { bold: true };
  cols.forEach(([k], ci) => { if (ci >= 5 && k !== 'tax_rate' && k !== 'absent_days') ws.getColumn(k).numFmt = '#,##0'; }); ws.getColumn('nik').numFmt = '@';
  B.decorateSheet(wb, ws, await S.all(), { title: `Rekap Gaji ${U.MONTHS[p.month - 1]} ${p.year}`, subtitle: `Periode ${U.dmy(p.start_date)} s.d. ${U.dmy(p.end_date)}`, headerRow: 1, ncols: cols.length, landscape: true, freezeCols: 2, footerRows: 1 });
  await sendXlsx(res, wb, `gaji-${p.year}-${String(p.month).padStart(2, '0')}.xlsx`);
});
router.get('/gaji/:id(\\d+)/transfer.xlsx', async (req, res) => {
  const { p, items } = await load(req.params.id, req.me); if (!p) return res.redirect('/admin/gaji');
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Transfer');
  ws.columns = [{ header: 'NO', key: 'no', width: 5 }, { header: 'NIK', key: 'nik', width: 14 }, { header: 'NAMA', key: 'name', width: 30 }, { header: 'NOMOR REKENING', key: 'rek', width: 20 }, { header: 'JUMLAH', key: 'amt', width: 16 }, { header: 'KETERANGAN', key: 'ket', width: 30 }];
  let no = 0, total = 0;
  items.filter(i => i.take_home > 0).forEach(i => { ws.addRow({ no: ++no, nik: i.nik, name: i.full_name, rek: i.bank_account || '(belum ada rekening)', amt: i.take_home, ket: `Gaji ${U.MONTHS[p.month - 1]} ${p.year}` }); total += i.take_home; });
  ws.addRow({ name: 'TOTAL', amt: total }).font = { bold: true };
  ws.getColumn('amt').numFmt = '#,##0'; ws.getColumn('rek').numFmt = '@'; ws.getColumn('nik').numFmt = '@';
  B.decorateSheet(wb, ws, await S.all(), { title: `Daftar Transfer Gaji ${U.MONTHS[p.month - 1]} ${p.year}`, subtitle: `Periode ${U.dmy(p.start_date)} s.d. ${U.dmy(p.end_date)}`, headerRow: 1, ncols: 5, landscape: false, footerRows: 1 });
  await sendXlsx(res, wb, `transfer-gaji-${p.year}-${String(p.month).padStart(2, '0')}.xlsx`);
});
module.exports = router;
