const router = require('express').Router();
const crypto = require('crypto'), bcrypt = require('bcryptjs'), ExcelJS = require('exceljs');
const db = require('../db'), U = require('../util'), S = require('../settings'), QR = require('../qr');
const { role, scopeSite, siteSql, canSite } = require('../auth');
const { importEmployees, pw, roleFor } = require('../importer');
const { PTKP } = require('../payroll');

const STAFF = ['superadmin', 'admin', 'hr', 'manager', 'danru'];
const WRITE = ['superadmin', 'admin', 'hr'];
router.use((req, res, next) => (req.me ? next() : res.redirect('/login')));
router.use((req, res, next) => (req.me.role === 'pegawai' ? res.status(403).render('error', { title: 'Akses ditolak', message: 'Halaman ini untuk pengelola. Gunakan menu Portal Pegawai.' }) : next()));

// ---------- Dashboard ----------
router.get('/', async (req, res) => {
  const today = U.todayStr(), site = scopeSite(req.me), sp = site ? [site] : [];
  const sf = (a) => (site ? ` AND ${a}.site_id = ANY($1)` : '');
  const [emp, sched, present, late, leaves, ot, ending, bySite] = await Promise.all([
    db.one(`SELECT COUNT(*)::int n FROM employees e WHERE active${sf('e')}`, sp),
    db.one(`SELECT COUNT(*)::int n FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id JOIN employees e ON e.id=sc.employee_id WHERE sc.work_date='${today}' AND NOT sh.is_off${sf('e')}`, sp),
    db.one(`SELECT COUNT(*)::int n FROM attendance a JOIN employees e ON e.id=a.employee_id WHERE a.work_date='${today}' AND a.check_in IS NOT NULL${sf('e')}`, sp),
    db.one(`SELECT COUNT(*)::int n FROM attendance a JOIN employees e ON e.id=a.employee_id WHERE a.work_date='${today}' AND a.late_minutes>0${sf('e')}`, sp),
    db.one(`SELECT COUNT(*)::int n FROM leave_requests l JOIN employees e ON e.id=l.employee_id WHERE l.status='pending'${sf('e')}`, sp),
    db.one(`SELECT COUNT(*)::int n FROM overtime_requests o JOIN employees e ON e.id=o.employee_id WHERE o.status='pending'${sf('e')}`, sp),
    db.all(`SELECT e.id,e.full_name,e.nik,c.end_date, s.name site FROM (SELECT DISTINCT ON (employee_id) * FROM contracts ORDER BY employee_id, end_date DESC) c JOIN employees e ON e.id=c.employee_id LEFT JOIN sites s ON s.id=e.site_id
      WHERE e.active AND c.end_date<=$${site ? 2 : 1} ${site ? 'AND e.site_id = ANY($1)' : ''} ORDER BY c.end_date LIMIT 15`, [...sp, U.addDays(today, 30)]),
    db.all(`SELECT s.id, s.name, COUNT(e.id)::int n FROM sites s LEFT JOIN employees e ON e.site_id=s.id AND e.active WHERE s.active${site ? ' AND s.id = ANY($1)' : ''} GROUP BY s.id ORDER BY n DESC LIMIT 12`, sp),
  ]);
  res.render('admin/dashboard', { title: 'Dashboard', emp, sched, present, late, leaves, ot, ending, bySite, today });
});

// ---------- Detail kartu dashboard ----------
router.get('/detail/:kind', role(...STAFF), async (req, res) => {
  const today = U.todayStr(), site = scopeSite(req.me), sp = site ? [site] : [], sw = site ? ' AND e.site_id = ANY($1)' : '';
  const K = {
    hadir: ['Hadir hari ini', `SELECT e.nik, e.full_name, e.position, s.name site, sh.code shift, a.check_in, a.check_out, a.late_minutes FROM attendance a JOIN employees e ON e.id=a.employee_id LEFT JOIN sites s ON s.id=e.site_id LEFT JOIN shifts sh ON sh.id=a.shift_id WHERE a.work_date='${today}' AND a.check_in IS NOT NULL${sw} ORDER BY s.name, e.full_name`],
    terlambat: ['Terlambat hari ini', `SELECT e.nik, e.full_name, e.position, s.name site, sh.code shift, a.check_in, a.check_out, a.late_minutes FROM attendance a JOIN employees e ON e.id=a.employee_id LEFT JOIN sites s ON s.id=e.site_id LEFT JOIN shifts sh ON sh.id=a.shift_id WHERE a.work_date='${today}' AND a.late_minutes>0${sw} ORDER BY a.late_minutes DESC`],
    belum: ['Terjadwal tetapi belum presensi hari ini', `SELECT e.nik, e.full_name, e.position, s.name site, sh.code shift, NULL::timestamptz check_in, NULL::timestamptz check_out, 0 late_minutes FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id AND NOT sh.is_off JOIN employees e ON e.id=sc.employee_id LEFT JOIN sites s ON s.id=e.site_id WHERE sc.work_date='${today}'${sw} AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.employee_id=e.id AND a.work_date='${today}' AND a.check_in IS NOT NULL) ORDER BY s.name, e.full_name`],
  };
  if (req.params.kind === 'kontrak') {
    const rows = await db.all(`SELECT e.id, e.nik, e.full_name, e.position, s.name site, c.number, c.end_date FROM (SELECT DISTINCT ON (employee_id) * FROM contracts ORDER BY employee_id, end_date DESC) c JOIN employees e ON e.id=c.employee_id LEFT JOIN sites s ON s.id=e.site_id WHERE e.active AND c.end_date<=$${site ? 2 : 1}${sw} ORDER BY c.end_date`, [...sp, U.addDays(today, 30)]);
    return res.render('admin/detail', { title: 'Kontrak berakhir ≤ 30 hari', back: '/admin', cols: ['NIK', 'Nama', 'Jabatan', 'Lokasi', 'No. kontrak', 'Berakhir', 'Sisa hari'], rows: rows.map(r => [r.nik, { t: r.full_name, h: '/admin/pegawai/' + r.id }, r.position, r.site, r.number, U.dmy(r.end_date), U.diffDays(today, r.end_date)]) });
  }
  const k = K[req.params.kind]; if (!k) return res.redirect('/admin');
  const rows = await db.all(k[1], sp);
  res.render('admin/detail', { title: k[0], back: '/admin', cols: ['NIK', 'Nama', 'Jabatan', 'Lokasi', 'Shift', 'Masuk', 'Pulang', 'Telat (mnt)'], rows: rows.map(r => [r.nik, r.full_name, r.position, r.site, r.shift || '', U.timeStr(r.check_in), U.timeStr(r.check_out), r.late_minutes || 0]) });
});

// Penjaga lingkup cabang: pegawai/lokasi/pinjaman di luar cabang tidak dapat diakses
router.use('/pegawai/:id(\\d+)', async (req, res, next) => {
  if (!req.me.scope) return next();
  const e = await db.one('SELECT site_id FROM employees WHERE id=$1', [req.params.id]);
  if (!e || !canSite(req.me, e.site_id)) return res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Pegawai tidak ditemukan di cabang Anda.' });
  next();
});
router.use('/lokasi/:id(\\d+)', (req, res, next) => (!req.me.scope || canSite(req.me, req.params.id) ? next() : res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Lokasi di luar cabang Anda.' })));
// ---------- Pegawai ----------
const PER = 3000;
function empFilter(req) {
  const q = req.query, w = [], p = [];
  const sc = scopeSite(req.me), qs = q.site ? Number(q.site) : null;
  if (sc) { p.push(qs && sc.includes(qs) ? [qs] : sc); w.push(`e.site_id = ANY($${p.length})`); }
  else if (qs) { p.push(qs); w.push(`e.site_id=$${p.length}`); }
  if (q.q) { p.push('%' + q.q + '%'); w.push(`(e.full_name ILIKE $${p.length} OR e.nik ILIKE $${p.length})`); }
  if (q.status === 'nonaktif') w.push('NOT e.active'); else if (q.status !== 'semua') w.push('e.active');
  return { where: w.length ? 'WHERE ' + w.join(' AND ') : '', p };
}
router.get('/pegawai', role(...STAFF), async (req, res) => {
  const { where, p } = empFilter(req), page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const total = (await db.one(`SELECT COUNT(*)::int n FROM employees e ${where}`, p)).n;
  const rows = await db.all(`SELECT e.*, s.name site_name, (SELECT MAX(end_date) FROM contracts c WHERE c.employee_id=e.id) contract_end FROM employees e LEFT JOIN sites s ON s.id=e.site_id ${where} ORDER BY e.nik LIMIT ${PER} OFFSET ${(page - 1) * PER}`, p);
  res.render('admin/pegawai', { title: 'Pegawai', rows, total, page, pages: Math.ceil(total / PER), query: req.query, sites: await db.all(`SELECT id,name FROM sites WHERE active ${siteSql(req.me, 'id')} ORDER BY name`), canWrite: WRITE.includes(req.me.role), today: U.todayStr() });
});
router.get('/pegawai.xlsx', role(...STAFF), async (req, res) => {
  const { where, p } = empFilter(req);
  const rows = await db.all(`SELECT e.*, s.name site_name FROM employees e LEFT JOIN sites s ON s.id=e.site_id ${where} ORDER BY e.nik`, p);
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('Pegawai');
  ws.columns = [['nik', 'NIK', 14], ['full_name', 'Nama', 30], ['position', 'Jabatan', 20], ['site_name', 'Penempatan', 24], ['work_status', 'Status', 8], ['marital', 'Kawin', 7], ['dependents', 'Anak', 6], ['birth_place', 'Tempat lahir', 14], ['birth_date', 'Tgl lahir', 12], ['join_date', 'Tgl masuk', 12], ['ktp_no', 'No. KTP', 18], ['phone', 'HP', 14], ['bank_account', 'Rekening', 16], ['bpjs_tk_no', 'BPJS TK', 14], ['bpjs_ks_no', 'BPJS Kes', 16], ['address', 'Alamat', 50], ['active', 'Aktif', 7]].map(([key, header, width]) => ({ key, header, width }));
  rows.forEach(r => ws.addRow({ ...r, active: r.active ? 'Ya' : 'Tidak' }));
  ws.getColumn('nik').numFmt = '@';
  require('../brand').decorateSheet(wb, ws, await require('../settings').all(), { title: 'Data Pegawai', subtitle: `${rows.length} pegawai`, headerRow: 1, ncols: ws.columns.length, landscape: true, freezeCols: 2 });
  res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').set('Content-Disposition', 'attachment; filename="pegawai.xlsx"');
  await wb.xlsx.write(res); res.end();
});
router.get('/pegawai/impor', role(...WRITE), (req, res) => res.render('admin/impor', { title: 'Impor Pegawai', result: null, scripts: ['/js/import.js'] }));
router.post('/pegawai/impor', role(...WRITE), require('express').raw({ type: '*/*', limit: '10mb' }), async (req, res) => {
  const r = await importEmployees(req.body);
  res.json({ created: r.created, updated: r.updated, skipped: r.skipped, errors: r.errors, credentials: r.credentials });
});
router.post('/pegawai/massal', role(...WRITE), async (req, res) => {
  const ids = [].concat(req.body.ids || []).map(Number).filter(Boolean);
  if (!canSite(req.me, req.body.site_id)) return res.flashRedirect('/admin/pegawai', 'Lokasi tujuan di luar cabang Anda.', 'err');
  if (ids.length && req.body.site_id) await db.query(`UPDATE employees SET site_id=$1 WHERE id=ANY($2::int[]) ${siteSql(req.me, 'site_id')}`, [Number(req.body.site_id), ids]);
  res.flashRedirect('/admin/pegawai', `${ids.length} pegawai dipindahkan lokasi.`);
});
const EMP_FIELDS = ['nik', 'full_name', 'position', 'grp', 'site_id', 'work_status', 'marital', 'dependents', 'birth_place', 'birth_date', 'join_date', 'address', 'ktp_no', 'phone', 'mother_name', 'bank_name', 'bank_account', 'bpjs_tk_no', 'bpjs_ks_no', 'base_salary', 'allow_position', 'allow_transport', 'allow_other'];
function empData(b) {
  const o = {};
  for (const f of EMP_FIELDS) o[f] = typeof b[f] === 'string' ? b[f].trim() : (b[f] ?? '');
  ['site_id', 'birth_date', 'join_date'].forEach(k => { if (!o[k]) o[k] = null; });
  ['dependents', 'base_salary', 'allow_position', 'allow_transport', 'allow_other'].forEach(k => { o[k] = Math.max(0, parseInt(String(o[k]).replace(/\D/g, ''), 10) || 0); });
  o.dependents = Math.min(3, o.dependents);
  o.has_npwp = b.has_npwp === '1'; o.bpjs_tk = b.bpjs_tk === '1'; o.bpjs_ks = b.bpjs_ks === '1';
  return o;
}
async function empForm(res, e, error, extra = {}) {
  res.status(error ? 400 : 200).render('admin/pegawai-form', { title: e.id ? 'Pegawai: ' + e.full_name : 'Pegawai baru', e, error, sites: await db.all(`SELECT id,name FROM sites WHERE active ${siteSql(res.req.me, 'id')} ORDER BY name`), contracts: [], user: null, ...extra });
}
router.get('/pegawai/baru', role(...WRITE), (req, res) => empForm(res, { work_status: 'PKWT', marital: 'TK', dependents: 0, grp: 'security', bank_name: 'Bank Mandiri', bpjs_tk: true, bpjs_ks: true, active: true, join_date: U.todayStr() }, null, { canWrite: true }));
router.post('/pegawai/baru', role(...WRITE), async (req, res) => {
  const d = empData(req.body);
  if (req.me.scope && !canSite(req.me, d.site_id)) return empForm(res, d, 'Lokasi harus berada dalam cabang Anda.', { canWrite: true });
  if (!d.nik || !d.full_name) return empForm(res, d, 'NIK dan nama wajib diisi.', { canWrite: true });
  try {
    const cols = [...EMP_FIELDS, 'has_npwp', 'bpjs_tk', 'bpjs_ks'];
    const id = (await db.one(`INSERT INTO employees(${cols.join(',')}) VALUES(${cols.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING id`, cols.map(c => d[c]))).id;
    const p = pw();
    await db.query('INSERT INTO users(username,password_hash,role,employee_id,must_change) VALUES($1,$2,$3,$4,true)', [d.nik, await bcrypt.hash(p, 10), roleFor(d.position), id]);
    req.session.flash = { msg: `Pegawai dibuat. Akun login: ${d.nik} / kata sandi awal: ${p} (catat, hanya tampil sekarang).`, type: 'ok' };
    res.redirect('/admin/pegawai/' + id);
  } catch (e) { empForm(res, d, e.code === '23505' ? 'NIK sudah terdaftar.' : e.message, { canWrite: true }); }
});
router.get('/pegawai/:id(\\d+)', role(...STAFF), async (req, res) => {
  const e = await db.one('SELECT * FROM employees WHERE id=$1', [req.params.id]);
  const sc = scopeSite(req.me);
  if (!e || (sc && !sc.includes(e.site_id))) return res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Pegawai tidak ditemukan.' });
  const contracts = await db.all('SELECT * FROM contracts WHERE employee_id=$1 ORDER BY start_date DESC', [e.id]);
  const user = await db.one('SELECT id,username,role,active FROM users WHERE employee_id=$1', [e.id]);
  empForm(res, e, null, { contracts, user, canWrite: WRITE.includes(req.me.role) });
});
router.post('/pegawai/:id(\\d+)', role(...WRITE), async (req, res) => {
  const d = empData(req.body), id = Number(req.params.id);
  if (req.me.scope && !canSite(req.me, d.site_id)) return empForm(res, { ...d, id }, 'Lokasi harus berada dalam cabang Anda.', { canWrite: true });
  if (!d.nik || !d.full_name) return empForm(res, { ...d, id }, 'NIK dan nama wajib diisi.', { canWrite: true });
  const cols = [...EMP_FIELDS, 'has_npwp', 'bpjs_tk', 'bpjs_ks'];
  try {
    await db.query(`UPDATE employees SET ${cols.map((c, i) => `${c}=$${i + 2}`).join(',')} WHERE id=$1`, [id, ...cols.map(c => d[c])]);
    res.flashRedirect('/admin/pegawai/' + id, 'Data pegawai disimpan.');
  } catch (e) { empForm(res, { ...d, id }, e.code === '23505' ? 'NIK sudah dipakai.' : e.message, { canWrite: true }); }
});
router.post('/pegawai/:id(\\d+)/kontrak', role(...WRITE), async (req, res) => {
  const { number, start_date, end_date, salary, note } = req.body;
  if (!start_date || !end_date || end_date < start_date) return res.flashRedirect('/admin/pegawai/' + req.params.id, 'Tanggal kontrak tidak valid.', 'err');
  await db.query('INSERT INTO contracts(employee_id,number,start_date,end_date,salary,note) VALUES($1,$2,$3,$4,$5,$6)', [req.params.id, number || '', start_date, end_date, parseInt(salary, 10) || 0, note || '']);
  res.flashRedirect('/admin/pegawai/' + req.params.id, 'Kontrak ditambahkan.');
});
router.post('/pegawai/:id(\\d+)/kontrak/:cid/hapus', role(...WRITE), async (req, res) => {
  await db.query('DELETE FROM contracts WHERE id=$1 AND employee_id=$2', [req.params.cid, req.params.id]);
  res.flashRedirect('/admin/pegawai/' + req.params.id, 'Kontrak dihapus.');
});
router.post('/pegawai/:id(\\d+)/resign', role(...WRITE), async (req, res) => {
  const id = Number(req.params.id);
  if (req.body.aksi === 'aktifkan') { await db.query('UPDATE employees SET active=true,resign_date=NULL,resign_note=$2 WHERE id=$1', [id, '']); await db.query('UPDATE users SET active=true WHERE employee_id=$1', [id]); }
  else { await db.query('UPDATE employees SET active=false,resign_date=$2,resign_note=$3 WHERE id=$1', [id, req.body.resign_date || U.todayStr(), req.body.resign_note || '']); await db.query('UPDATE users SET active=false WHERE employee_id=$1', [id]); }
  res.flashRedirect('/admin/pegawai/' + id, req.body.aksi === 'aktifkan' ? 'Pegawai diaktifkan kembali.' : 'Pegawai dinonaktifkan (resign) dan akun dikunci.');
});
router.post('/pegawai/:id(\\d+)/reset-sandi', role(...WRITE), async (req, res) => {
  const p = pw();
  await db.query('UPDATE users SET password_hash=$2, must_change=true WHERE employee_id=$1', [req.params.id, await bcrypt.hash(p, 10)]);
  res.flashRedirect('/admin/pegawai/' + req.params.id, `Kata sandi sementara: ${p} (hanya tampil sekarang; wajib diganti saat login).`);
});

// ---------- Lokasi ----------
router.get('/lokasi', role('superadmin', 'admin', 'hr', 'manager'), async (req, res) => {
  const rows = await db.all(`SELECT s.*, b.name branch_name, (SELECT COUNT(*)::int FROM employees e WHERE e.site_id=s.id AND e.active) n FROM sites s LEFT JOIN branches b ON b.id=s.branch_id WHERE true ${siteSql(req.me, 's.id')} ORDER BY s.name`);
  res.render('admin/lokasi', { title: 'Lokasi / Klien', rows, canWrite: WRITE.includes(req.me.role) });
});
const siteForm = async (res, s, error) => res.status(error ? 400 : 200).render('admin/lokasi-form', { title: s.id ? 'Ubah lokasi' : 'Lokasi baru', s, error, branches: await db.all('SELECT id,name FROM branches WHERE active ORDER BY name') });
router.get('/lokasi/baru', role('superadmin'), (req, res) => siteForm(res, { active: true, radius_m: 0, base_wage: 0 }));
router.get('/lokasi/:id(\\d+)', role(...WRITE), async (req, res) => { const s = await db.one('SELECT * FROM sites WHERE id=$1', [req.params.id]); s ? siteForm(res, s) : res.redirect('/admin/lokasi'); });
router.post('/lokasi/:id(\\d+|baru)', role('superadmin'), async (req, res) => {
  const b = req.body, nn = v => (v === '' || v == null ? null : Number(v));
  const v = [String(b.code || '').trim().toUpperCase(), String(b.name || '').trim(), b.client || '', b.region || '', b.address || '', nn(b.lat), nn(b.lng), parseInt(b.radius_m, 10) || 0, parseInt(String(b.base_wage).replace(/\D/g, ''), 10) || 0, b.active === '1', Number(b.branch_id) || null, b.bko_rate === '' || b.bko_rate == null ? null : parseInt(String(b.bko_rate).replace(/\D/g, ''), 10) || 0];
  if (!v[0] || !v[1]) return siteForm(res, { ...b, id: req.params.id === 'baru' ? null : req.params.id }, 'Kode dan nama wajib diisi.');
  try {
    if (req.params.id === 'baru') await db.query('INSERT INTO sites(code,name,client,region,address,lat,lng,radius_m,base_wage,active,branch_id,bko_rate,qr_secret) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [...v, crypto.randomBytes(24).toString('hex')]);
    else await db.query('UPDATE sites SET code=$2,name=$3,client=$4,region=$5,address=$6,lat=$7,lng=$8,radius_m=$9,base_wage=$10,active=$11,branch_id=$12,bko_rate=$13 WHERE id=$1', [req.params.id, ...v]);
    res.flashRedirect('/admin/lokasi', 'Lokasi disimpan.');
  } catch (e) { siteForm(res, { ...b, id: req.params.id === 'baru' ? null : req.params.id }, e.code === '23505' ? 'Kode lokasi sudah dipakai.' : e.message); }
});
router.post('/lokasi/:id(\\d+)/qr-baru', role('superadmin', 'admin'), async (req, res) => {
  await db.query('UPDATE sites SET qr_secret=$2 WHERE id=$1', [req.params.id, crypto.randomBytes(24).toString('hex')]);
  res.flashRedirect('/admin/lokasi', 'Kunci QR diganti; QR lama tidak berlaku lagi.');
});
async function qrSite(req, res) {
  const sc = scopeSite(req.me);
  const s = await db.one('SELECT * FROM sites WHERE id=$1 AND active', [req.params.id]);
  if (!s || (sc && !sc.includes(s.id))) { res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Lokasi tidak ditemukan.' }); return null; }
  return s;
}
router.get('/lokasi/:id(\\d+)/qr', role(...STAFF), async (req, res) => {
  const s = await qrSite(req, res); if (!s) return;
  res.render('admin/qr', { title: 'QR Presensi ' + s.name, s, scripts: ['/js/qrscreen.js'] });
});
router.get('/lokasi/:id(\\d+)/qr.json', role(...STAFF), async (req, res) => {
  const s = await qrSite(req, res); if (!s) return;
  const sec = Number((await S.all()).qr_window_sec), token = QR.makeToken(s, sec);
  res.json({ token, img: await QR.toDataURL(token), refresh: sec });
});

// ---------- Shift ----------
router.get('/shift', role(...WRITE), async (req, res) => res.render('admin/shift', { title: 'Shift', rows: await db.all('SELECT * FROM shifts ORDER BY sort_order,id') }));
router.post('/shift', role(...WRITE), async (req, res) => {
  const b = req.body;
  if (!/^\d\d:\d\d$/.test(b.start_time) || !/^\d\d:\d\d$/.test(b.end_time) || !b.code || !b.name) return res.flashRedirect('/admin/shift', 'Isian shift tidak lengkap.', 'err');
  try {
    if (b.id) await db.query('UPDATE shifts SET code=$2,name=$3,start_time=$4,end_time=$5,is_off=$6,color=$7 WHERE id=$1', [b.id, b.code.toUpperCase(), b.name, b.start_time, b.end_time, b.is_off === '1', b.color || '#2f7d4f']);
    else await db.query('INSERT INTO shifts(code,name,start_time,end_time,is_off,color,sort_order) VALUES($1,$2,$3,$4,$5,$6,(SELECT COALESCE(MAX(sort_order),0)+1 FROM shifts))', [b.code.toUpperCase(), b.name, b.start_time, b.end_time, b.is_off === '1', b.color || '#2f7d4f']);
    res.flashRedirect('/admin/shift', 'Shift disimpan.');
  } catch (e) { res.flashRedirect('/admin/shift', e.code === '23505' ? 'Kode shift sudah ada.' : e.message, 'err'); }
});

// ---------- Pengguna ----------
router.get('/pengguna', role(...WRITE), async (req, res) => {
  const rows = await db.all(`SELECT u.*, e.full_name, e.nik, b.name branch_name FROM users u LEFT JOIN employees e ON e.id=u.employee_id LEFT JOIN branches b ON b.id=u.branch_id WHERE true ${req.me.scope ? ' AND e.id IS NOT NULL ' + siteSql(req.me, 'e.site_id') : ''} ORDER BY u.role, u.username LIMIT 400`);
  const isSuper = req.me.role === 'superadmin';
  const roles = isSuper ? U.ROLE_LABEL : Object.fromEntries(Object.entries(U.ROLE_LABEL).filter(([k]) => !['superadmin', 'admin'].includes(k)));
  res.render('admin/pengguna', { title: 'Pengguna', rows, roles, allRoles: U.ROLE_LABEL, isAdmin: isSuper, isSuper, branches: await db.all('SELECT id,name FROM branches WHERE active ORDER BY name') });
});
router.post('/pengguna/:id(\\d+)', role(...WRITE), async (req, res) => {
  const u = await db.one('SELECT * FROM users WHERE id=$1', [req.params.id]);
  if (!u) return res.redirect('/admin/pengguna');
  if (req.me.scope) {
    const ue = u.employee_id && await db.one('SELECT site_id FROM employees WHERE id=$1', [u.employee_id]);
    if (!ue || !canSite(req.me, ue.site_id)) return res.flashRedirect('/admin/pengguna', 'Pengguna di luar cabang Anda.', 'err');
  }
  if (req.body.branch_id !== undefined && req.me.role === 'superadmin') await db.query('UPDATE users SET branch_id=$2 WHERE id=$1', [u.id, Number(req.body.branch_id) || null]);
  if (req.body.role && U.ROLE_LABEL[req.body.role]) {
    if (req.me.role !== 'superadmin' && ['superadmin', 'admin'].includes(req.body.role)) return res.flashRedirect('/admin/pengguna', 'Hanya Super Admin yang dapat menetapkan peran Admin / Super Admin.', 'err');
    if (req.me.role !== 'superadmin' && ['superadmin', 'admin'].includes(u.role)) return res.flashRedirect('/admin/pengguna', 'Hanya Super Admin yang dapat mengubah akun admin.', 'err');
    if (u.id === req.me.id && req.body.role !== u.role) return res.flashRedirect('/admin/pengguna', 'Tidak dapat mengubah peran akun sendiri.', 'err');
    await db.query('UPDATE users SET role=$2 WHERE id=$1', [u.id, req.body.role]);
  }
  if (req.body.toggle && u.id !== req.me.id) await db.query('UPDATE users SET active=NOT active WHERE id=$1', [u.id]);
  res.flashRedirect('/admin/pengguna', 'Pengguna diperbarui.');
});
router.post('/pengguna', role('superadmin'), async (req, res) => {
  const { username, role: r, password } = req.body, branch = Number(req.body.branch_id) || null;
  if (!username || !U.ROLE_LABEL[r] || String(password || '').length < 8) return res.flashRedirect('/admin/pengguna', 'Username, peran, dan kata sandi (min. 8) wajib diisi.', 'err');
  if (r === 'admin' && !branch) return res.flashRedirect('/admin/pengguna', 'Admin Cabang wajib dipilihkan cabang.', 'err');
  try { await db.query('INSERT INTO users(username,password_hash,role,must_change,branch_id) VALUES($1,$2,$3,true,$4)', [username.trim(), await bcrypt.hash(password, 10), r, branch]);
    res.flashRedirect('/admin/pengguna', 'Pengguna dibuat.'); }
  catch (e) { res.flashRedirect('/admin/pengguna', e.code === '23505' ? 'Username sudah dipakai.' : e.message, 'err'); }
});

// ---------- Pengaturan ----------
router.get('/pengaturan', role('superadmin'), async (req, res) => res.render('admin/pengaturan', { title: 'Pengaturan', set: await S.all(), defaults: S.DEFAULTS }));
router.post('/pengaturan', role('superadmin'), async (req, res) => { await S.save(req.body); res.flashRedirect('/admin/pengaturan', 'Pengaturan disimpan.'); });

// ---------- Pinjaman ----------
router.get('/pinjaman', role('admin', 'hr', 'finance'), async (req, res) => {
  const rows = await db.all(`SELECT l.*, e.full_name, e.nik FROM loans l JOIN employees e ON e.id=l.employee_id WHERE true ${siteSql(req.me, 'e.site_id')} ORDER BY l.active DESC, l.id DESC LIMIT 200`);
  res.render('admin/pinjaman', { title: 'Pinjaman Pegawai', rows, emps: await db.all(`SELECT id,nik,full_name FROM employees WHERE active ${siteSql(req.me, 'site_id')} ORDER BY full_name`) });
});
router.post('/pinjaman', role('admin', 'hr', 'finance'), async (req, res) => {
  const t = parseInt(req.body.total, 10), m = parseInt(req.body.monthly, 10);
  if (req.me.scope && !(await db.one(`SELECT 1 FROM employees WHERE id=$1 ${siteSql(req.me, 'site_id')}`, [req.body.employee_id]))) return res.flashRedirect('/admin/pinjaman', 'Pegawai di luar cabang Anda.', 'err');
  if (!req.body.employee_id || !(t > 0) || !(m > 0)) return res.flashRedirect('/admin/pinjaman', 'Isian pinjaman tidak valid.', 'err');
  await db.query('INSERT INTO loans(employee_id,note,total,monthly) VALUES($1,$2,$3,$4)', [req.body.employee_id, req.body.note || '', t, Math.min(m, t)]);
  res.flashRedirect('/admin/pinjaman', 'Pinjaman dicatat; angsuran dipotong otomatis dari gaji.');
});
router.post('/pinjaman/:id(\\d+)/tutup', role('admin', 'hr', 'finance'), async (req, res) => { await db.query(`UPDATE loans SET active=false WHERE id=$1 AND employee_id IN (SELECT id FROM employees WHERE true ${siteSql(req.me, 'site_id')})`, [req.params.id]); res.flashRedirect('/admin/pinjaman', 'Pinjaman ditutup.'); });
module.exports = router;
