// API JSON untuk aplikasi mobile (React Native). Autentikasi: header "Authorization: Bearer <token>".
const router = require('express').Router();
const crypto = require('crypto'), bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const db = require('../db'), U = require('../util'), S = require('../settings');
const { punch, PunchError } = require('../attendance');
const CP = require('../checkpoint'), Leave = require('../leave');
const { slipPdf } = require('../slip');

const SECRET = () => process.env.SESSION_SECRET || 'dev-secret-ubah-di-produksi';
const TTL = 30 * 24 * 3600 * 1000;
const b64 = s => Buffer.from(s).toString('base64url');
function sign(uid) { const body = b64(JSON.stringify({ u: uid, e: Date.now() + TTL })); return `${body}.${crypto.createHmac('sha256', SECRET()).update(body).digest('base64url')}`; }
function readToken(t) {
  const [body, sig] = String(t || '').split('.'); if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', SECRET()).update(body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.e > Date.now() ? p : null; } catch { return null; }
}
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const profile = async u => {
  const e = u.employee_id ? await db.one('SELECT e.id, e.nik, e.full_name, e.position, s.name site_name FROM employees e LEFT JOIN sites s ON s.id=e.site_id WHERE e.id=$1', [u.employee_id]) : null;
  return { id: u.id, username: u.username, role: u.role, roleLabel: U.ROLE_LABEL[u.role], mustChange: u.must_change, employee: e };
};

router.get('/ping', (req, res) => res.json({ ok: true, app: 'Cakra', time: new Date().toISOString() }));
router.post('/login', limiter, wrap(async (req, res) => {
  const u = await db.one('SELECT * FROM users WHERE lower(username)=lower($1) AND active', [String(req.body.username || '').trim()]);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password_hash))) return res.status(401).json({ ok: false, error: 'NIK/username atau kata sandi salah.' });
  res.json({ ok: true, token: sign(u.id), user: await profile(u) });
}));

router.use(wrap(async (req, res, next) => {
  const m = /^Bearer (.+)$/.exec(req.get('authorization') || ''), p = m && readToken(m[1]);
  const u = p && await db.one('SELECT * FROM users WHERE id=$1 AND active', [p.u]);
  if (!u) return res.status(401).json({ ok: false, error: 'Sesi berakhir. Silakan masuk lagi.' });
  req.user = u; req.empId = u.employee_id;
  if (u.must_change && req.path !== '/password' && req.path !== '/me') return res.status(403).json({ ok: false, mustChange: true, error: 'Anda harus mengganti kata sandi terlebih dahulu.' });
  next();
}));
const needEmp = (req, res, next) => (req.empId ? next() : res.status(403).json({ ok: false, error: 'Akun belum terhubung ke data pegawai.' }));
const monthRange = q => { const m = /^\d{4}-\d{2}$/.test(q.bulan || '') ? q.bulan : U.todayStr().slice(0, 7); const [y, mo] = m.split('-').map(Number); return { m, from: `${m}-01`, to: U.fmt(new Date(Date.UTC(y, mo, 0))) }; };

router.get('/me', wrap(async (req, res) => {
  const out = { ok: true, user: await profile(req.user) };
  if (req.empId) {
    const today = U.todayStr();
    out.today = {
      date: today,
      schedule: await db.one(`SELECT sc.work_date, sh.code, sh.name, sh.start_time, sh.end_time, sh.is_off, sc.is_bko FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id WHERE sc.employee_id=$1 AND sc.work_date=$2`, [req.empId, today]),
      attendance: await db.one(`SELECT work_date, check_in, check_out, late_minutes FROM attendance WHERE employee_id=$1 AND (work_date=$2 OR (check_in IS NOT NULL AND check_out IS NULL AND check_in>$3)) ORDER BY check_in DESC NULLS LAST LIMIT 1`, [req.empId, today, new Date(Date.now() - 20 * 3600e3)]),
    };
    out.pendingLeave = (await db.one(`SELECT COUNT(*)::int n FROM leave_requests WHERE employee_id=$1 AND status='pending'`, [req.empId])).n;
  }
  res.json(out);
}));
router.post('/password', wrap(async (req, res) => {
  const { current, next } = req.body;
  if (!(await bcrypt.compare(String(current || ''), req.user.password_hash))) return res.status(400).json({ ok: false, error: 'Kata sandi saat ini salah.' });
  if (String(next || '').length < 8) return res.status(400).json({ ok: false, error: 'Kata sandi baru minimal 8 karakter.' });
  if (next === current) return res.status(400).json({ ok: false, error: 'Kata sandi baru harus berbeda.' });
  await db.query('UPDATE users SET password_hash=$2, must_change=false WHERE id=$1', [req.user.id, await bcrypt.hash(next, 10)]);
  res.json({ ok: true });
}));

router.post('/presensi/scan', needEmp, wrap(async (req, res) => {
  try { res.json({ ok: true, ...(await punch(req.empId, req.body.token, { lat: req.body.lat, lng: req.body.lng })) }); }
  catch (e) { if (e instanceof PunchError) return res.status(400).json({ ok: false, error: e.message }); throw e; }
}));
router.post('/checkpoint/scan', needEmp, wrap(async (req, res) => {
  try { res.json({ ok: true, ...(await CP.scan(req.empId, req.body.token, { lat: req.body.lat, lng: req.body.lng, source: 'mobile', note: req.body.note })) }); }
  catch (e) { if (e instanceof CP.CheckpointError) return res.status(400).json({ ok: false, error: e.message }); throw e; }
}));
router.get('/checkpoint/riwayat', needEmp, wrap(async (req, res) => {
  res.json({ ok: true, rows: await db.all(`SELECT x.id, x.scanned_at, c.code, c.name, s.name site_name FROM checkpoint_scans x JOIN checkpoints c ON c.id=x.checkpoint_id JOIN sites s ON s.id=c.site_id WHERE x.employee_id=$1 ORDER BY x.scanned_at DESC LIMIT 100`, [req.empId]) });
}));
router.get('/presensi/riwayat', needEmp, wrap(async (req, res) => {
  const mp = monthRange(req.query);
  res.json({ ok: true, bulan: mp.m, rows: await db.all(`SELECT a.work_date, a.check_in, a.check_out, a.late_minutes, a.method, a.note, sh.name shift_name, s.name site_name FROM attendance a LEFT JOIN shifts sh ON sh.id=a.shift_id LEFT JOIN sites s ON s.id=a.site_id WHERE a.employee_id=$1 AND a.work_date BETWEEN $2 AND $3 ORDER BY a.work_date DESC`, [req.empId, mp.from, mp.to]) });
}));
router.get('/jadwal', needEmp, wrap(async (req, res) => {
  const mp = monthRange(req.query);
  res.json({ ok: true, bulan: mp.m, rows: await db.all(`SELECT sc.work_date, sc.is_bko, sh.code, sh.name, sh.start_time, sh.end_time, sh.is_off, s.name site_name FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id LEFT JOIN sites s ON s.id=sc.site_id WHERE sc.employee_id=$1 AND sc.work_date BETWEEN $2 AND $3 ORDER BY sc.work_date`, [req.empId, mp.from, mp.to]) });
}));
router.get('/cuti', needEmp, wrap(async (req, res) => {
  res.json({ ok: true, saldo: await Leave.balances(req.empId), rows: await db.all(`SELECT lr.id, lr.start_date, lr.end_date, lr.days, lr.status, lr.reason, lr.review_note, lt.name type_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id WHERE lr.employee_id=$1 ORDER BY lr.created_at DESC LIMIT 100`, [req.empId]) });
}));
router.post('/cuti', needEmp, wrap(async (req, res) => {
  try { res.json({ ok: true, id: await Leave.submit(req.empId, req.body) }); } catch (e) { res.status(400).json({ ok: false, error: e.message }); }
}));
router.post('/cuti/:id(\\d+)/batal', needEmp, wrap(async (req, res) => {
  await db.query(`UPDATE leave_requests SET status='cancelled' WHERE id=$1 AND employee_id=$2 AND status='pending'`, [req.params.id, req.empId]); res.json({ ok: true });
}));
router.get('/lembur', needEmp, wrap(async (req, res) => res.json({ ok: true, rows: await db.all('SELECT id, work_date, kind, start_time, end_time, hours, status, reason FROM overtime_requests WHERE employee_id=$1 ORDER BY work_date DESC LIMIT 60', [req.empId]) })));
router.post('/lembur', needEmp, wrap(async (req, res) => {
  const { work_date, start_time, end_time, reason } = req.body;
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(work_date || '') || !/^\d\d:\d\d$/.test(start_time || '') || !/^\d\d:\d\d$/.test(end_time || '')) throw new Error('Tanggal dan jam wajib diisi.');
    const [a, b] = [start_time, end_time].map(t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
    const hours = Math.round(((b - a + 1440) % 1440) / 60 * 100) / 100; if (!hours) throw new Error('Jam mulai dan selesai tidak boleh sama.');
    await db.query(`INSERT INTO overtime_requests(employee_id,work_date,kind,start_time,end_time,hours,reason) VALUES($1,$2,'LEMBUR',$3,$4,$5,$6)`, [req.empId, work_date, start_time, end_time, hours, String(reason || '').slice(0, 300)]);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ ok: false, error: e.code === '23505' ? 'Pengajuan lembur pada tanggal itu sudah ada.' : e.message }); }
}));
router.get('/slip', needEmp, wrap(async (req, res) => {
  res.json({ ok: true, rows: await db.all(`SELECT i.id, i.take_home, p.year, p.month, p.start_date, p.end_date FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id WHERE i.employee_id=$1 AND p.status='final' ORDER BY p.year DESC, p.month DESC`, [req.empId]) });
}));
const ownSlip = (req) => db.one(`SELECT i.*, p.year, p.month, p.start_date, p.end_date FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id WHERE i.id=$1 AND i.employee_id=$2 AND p.status='final'`, [req.params.id, req.empId]);
router.get('/slip/:id(\\d+)', needEmp, wrap(async (req, res) => { const it = await ownSlip(req); it ? res.json({ ok: true, slip: it }) : res.status(404).json({ ok: false, error: 'Slip tidak ditemukan.' }); }));
router.get('/slip/:id(\\d+)/pdf', needEmp, wrap(async (req, res) => {
  const it = await ownSlip(req); if (!it) return res.status(404).json({ ok: false, error: 'Slip tidak ditemukan.' });
  res.type('pdf').set('Content-Disposition', `inline; filename="slip-${it.nik}-${it.year}-${it.month}.pdf"`); slipPdf(res, it, it, await S.all());
}));
router.use((req, res) => res.status(404).json({ ok: false, error: 'Endpoint tidak ditemukan.' }));
router.use((err, req, res, next) => { console.error(err); res.status(500).json({ ok: false, error: 'Terjadi kesalahan pada server.' }); });
module.exports = router;
