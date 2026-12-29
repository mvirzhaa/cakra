const router = require('express').Router();
const db = require('../db'), U = require('../util'), S = require('../settings');
const { punch, PunchError } = require('../attendance');
const Leave = require('../leave');
const CP = require('../checkpoint');
const { slipPdf } = require('../slip');

router.use('/saya', (req, res, next) => {
  if (!req.me) return res.redirect('/login');
  if (!req.me.employee_id) return res.status(403).render('error', { title: 'Akun belum terhubung', message: 'Akun ini belum terhubung ke data pegawai. Hubungi HR.' });
  res.locals.nav = require('../auth').nav('pegawai');
  next();
});
const monthParam = q => { const m = /^\d{4}-\d{2}$/.test(q.bulan || '') ? q.bulan : U.todayStr().slice(0, 7); const [y, mo] = m.split('-').map(Number); return { m, y, mo, from: `${m}-01`, to: U.fmt(new Date(Date.UTC(y, mo, 0))) }; };

router.get('/saya', async (req, res) => {
  const id = req.me.employee_id, today = U.todayStr();
  const emp = await db.one('SELECT e.*, s.name site_name FROM employees e LEFT JOIN sites s ON s.id=e.site_id WHERE e.id=$1', [id]);
  const sched = await db.all(`SELECT sc.*, sh.name, sh.start_time, sh.end_time, sh.is_off, s.name site_name FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id LEFT JOIN sites s ON s.id=sc.site_id
    WHERE sc.employee_id=$1 AND sc.work_date BETWEEN $2 AND $3 ORDER BY sc.work_date LIMIT 4`, [id, today, U.addDays(today, 6)]);
  const att = await db.one('SELECT * FROM attendance WHERE employee_id=$1 AND work_date=$2', [id, today]);
  const open = await db.one(`SELECT * FROM attendance WHERE employee_id=$1 AND check_in IS NOT NULL AND check_out IS NULL AND check_in>$2 ORDER BY check_in DESC LIMIT 1`, [id, new Date(Date.now() - 20 * 3600e3)]);
  const pend = await db.one(`SELECT COUNT(*)::int n FROM leave_requests WHERE employee_id=$1 AND status='pending'`, [id]);
  const contract = await db.one('SELECT * FROM contracts WHERE employee_id=$1 ORDER BY end_date DESC LIMIT 1', [id]);
  res.render('portal/home', { title: 'Beranda', emp, sched, att: open || att, today, pend: pend.n, contract });
});

router.get('/saya/absen', (req, res) => res.render('portal/absen', { title: 'Presensi QR', scripts: ['/vendor/jsQR.js', '/js/scan.js'] }));
router.post('/saya/absen/scan', async (req, res) => {
  try { res.json({ ok: true, ...(await punch(req.me.employee_id, req.body.token, { lat: req.body.lat, lng: req.body.lng })) }); }
  catch (e) { if (e instanceof PunchError) return res.status(400).json({ ok: false, error: e.message }); throw e; }
});

router.get('/saya/checkpoint', async (req, res) => {
  const rows = await db.all(`SELECT x.scanned_at, c.code, c.name, s.name site_name FROM checkpoint_scans x JOIN checkpoints c ON c.id=x.checkpoint_id JOIN sites s ON s.id=c.site_id WHERE x.employee_id=$1 ORDER BY x.scanned_at DESC LIMIT 100`, [req.me.employee_id]);
  res.render('portal/checkpoint', { title: 'Check Point', rows, scripts: ['/vendor/jsQR.js', '/js/scan.js'] });
});
router.post('/saya/checkpoint/scan', async (req, res) => {
  try { res.json({ ok: true, ...(await CP.scan(req.me.employee_id, req.body.token, { lat: req.body.lat, lng: req.body.lng, source: 'web' })) }); }
  catch (e) { if (e instanceof CP.CheckpointError) return res.status(400).json({ ok: false, error: e.message }); throw e; }
});
router.get('/saya/riwayat', async (req, res) => {
  const mp = monthParam(req.query);
  const rows = await db.all(`SELECT a.*, s.name site_name, sh.name shift_name FROM attendance a LEFT JOIN sites s ON s.id=a.site_id LEFT JOIN shifts sh ON sh.id=a.shift_id
    WHERE a.employee_id=$1 AND a.work_date BETWEEN $2 AND $3 ORDER BY a.work_date DESC`, [req.me.employee_id, mp.from, mp.to]);
  res.render('portal/riwayat', { title: 'Riwayat Presensi', rows, mp });
});
router.get('/saya/jadwal', async (req, res) => {
  const mp = monthParam(req.query);
  const rows = await db.all(`SELECT sc.*, sh.name, sh.start_time, sh.end_time, sh.is_off, s.name site_name FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id LEFT JOIN sites s ON s.id=sc.site_id
    WHERE sc.employee_id=$1 AND sc.work_date BETWEEN $2 AND $3 ORDER BY sc.work_date`, [req.me.employee_id, mp.from, mp.to]);
  res.render('portal/jadwal', { title: 'Jadwal Saya', rows, mp });
});

router.get('/saya/cuti', async (req, res) => {
  const bal = await Leave.balances(req.me.employee_id);
  const jenis = Number(req.query.jenis) || null;
  const rows = await db.all(`SELECT lr.*, lt.name type_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id WHERE lr.employee_id=$1 ${jenis ? 'AND lr.leave_type_id=' + jenis : ''} ORDER BY lr.created_at DESC LIMIT 200`, [req.me.employee_id]);
  res.render('portal/cuti', { title: 'Cuti', bal, rows, error: null, form: {}, jenis });
});
router.post('/saya/cuti', async (req, res) => {
  try { await Leave.submit(req.me.employee_id, req.body); res.flashRedirect('/saya/cuti', 'Pengajuan cuti terkirim dan menunggu persetujuan.'); }
  catch (e) {
    const bal = await Leave.balances(req.me.employee_id);
    const rows = await db.all(`SELECT lr.*, lt.name type_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id WHERE lr.employee_id=$1 ORDER BY lr.created_at DESC LIMIT 50`, [req.me.employee_id]);
    res.status(400).render('portal/cuti', { title: 'Cuti', bal, rows, error: e.message, form: req.body });
  }
});
router.post('/saya/cuti/:id/batal', async (req, res) => {
  await db.query(`UPDATE leave_requests SET status='cancelled' WHERE id=$1 AND employee_id=$2 AND status='pending'`, [req.params.id, req.me.employee_id]);
  res.flashRedirect('/saya/cuti', 'Pengajuan dibatalkan.');
});

router.get('/saya/lembur', async (req, res) => {
  const rows = await db.all('SELECT * FROM overtime_requests WHERE employee_id=$1 ORDER BY work_date DESC LIMIT 60', [req.me.employee_id]);
  res.render('portal/lembur', { title: 'Lembur / BKO', rows, error: null });
});
router.post('/saya/lembur', async (req, res) => {
  const { work_date, start_time, end_time, reason } = req.body;
  try {
    if (!work_date || !/^\d\d:\d\d$/.test(start_time || '') || !/^\d\d:\d\d$/.test(end_time || '')) throw new Error('Tanggal dan jam wajib diisi.');
    const [a, b] = [start_time, end_time].map(t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
    const hours = Math.round(((b - a + 1440) % 1440) / 60 * 100) / 100;
    if (!hours) throw new Error('Jam mulai dan selesai tidak boleh sama.');
    await db.query(`INSERT INTO overtime_requests(employee_id,work_date,kind,start_time,end_time,hours,reason) VALUES($1,$2,'LEMBUR',$3,$4,$5,$6)`, [req.me.employee_id, work_date, start_time, end_time, hours, String(reason || '').slice(0, 300)]);
    res.flashRedirect('/saya/lembur', 'Pengajuan lembur terkirim.');
  } catch (e) {
    const rows = await db.all('SELECT * FROM overtime_requests WHERE employee_id=$1 ORDER BY work_date DESC LIMIT 60', [req.me.employee_id]);
    res.status(400).render('portal/lembur', { title: 'Lembur / BKO', rows, error: e.code === '23505' ? 'Pengajuan lembur pada tanggal itu sudah ada.' : e.message });
  }
});

router.get('/saya/slip', async (req, res) => {
  const rows = await db.all(`SELECT i.id, i.take_home, p.year, p.month, p.start_date, p.end_date FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id
    WHERE i.employee_id=$1 AND p.status='final' ORDER BY p.year DESC, p.month DESC`, [req.me.employee_id]);
  res.render('portal/slip', { title: 'Slip Gaji', rows });
});
async function ownSlip(req) {
  return db.one(`SELECT i.*, p.year, p.month, p.start_date, p.end_date FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id WHERE i.id=$1 AND i.employee_id=$2 AND p.status='final'`, [req.params.id, req.me.employee_id]);
}
router.get('/saya/slip/:id', async (req, res) => {
  const it = await ownSlip(req); if (!it) return res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Slip tidak ditemukan.' });
  res.render('slip', { title: 'Slip Gaji', it, back: '/saya/slip', pdf: '/saya/slip/' + it.id + '/pdf' });
});
router.get('/saya/slip/:id/pdf', async (req, res) => {
  const it = await ownSlip(req); if (!it) return res.status(404).end();
  res.type('pdf').set('Content-Disposition', `inline; filename="slip-${it.nik}-${it.year}-${it.month}.pdf"`);
  slipPdf(res, it, it, await S.all());
});
router.get('/saya/profil', async (req, res) => {
  const emp = await db.one('SELECT e.*, s.name site_name FROM employees e LEFT JOIN sites s ON s.id=e.site_id WHERE e.id=$1', [req.me.employee_id]);
  const contracts = await db.all('SELECT * FROM contracts WHERE employee_id=$1 ORDER BY start_date DESC', [req.me.employee_id]);
  res.render('portal/profil', { title: 'Profil', emp, contracts });
});
router.post('/saya/profil', async (req, res) => {
  await db.query('UPDATE employees SET phone=$2, address=$3 WHERE id=$1', [req.me.employee_id, String(req.body.phone || '').slice(0, 30), String(req.body.address || '').slice(0, 300)]);
  res.flashRedirect('/saya/profil', 'Profil diperbarui.');
});
module.exports = router;
