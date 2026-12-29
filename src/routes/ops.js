const router = require('express').Router();
const db = require('../db'), U = require('../util'), S = require('../settings');
const { role, scopeSite, siteSql, canSite } = require('../auth');
const STAFF = ['superadmin', 'admin', 'hr', 'manager', 'danru'];
const WRITE = ['superadmin', 'admin', 'hr'];
router.use((req, res, next) => (req.me ? next() : res.redirect('/login')));

const hoursOf = (a, b) => { const m = ((Number(b.slice(0, 2)) * 60 + Number(b.slice(3))) - (Number(a.slice(0, 2)) * 60 + Number(a.slice(3))) + 1440) % 1440; return Math.round(m / 60 * 100) / 100; };
async function sitesFor(req) { return db.all(`SELECT id,name FROM sites WHERE active ${siteSql(req.me, 'id')} ORDER BY name`); }
async function pickSite(req, sites) { const q = Number(req.query.site); return sites.find(s => s.id === q) ? q : sites[0]?.id; }
async function periodOf(q) {
  const set = await S.all(), now = U.todayStr();
  let y = Number(now.slice(0, 4)), m = Number(now.slice(5, 7));
  if (/^\d{4}-\d{2}$/.test(q.bulan || '')) { y = Number(q.bulan.slice(0, 4)); m = Number(q.bulan.slice(5)); }
  else if (Number(set.cutoff_day) > 1 && Number(now.slice(8)) >= Number(set.cutoff_day)) { m++; if (m > 12) { m = 1; y++; } }
  const [from, to] = U.periodRange(y, m, set.cutoff_day);
  return { y, m, from, to, label: `${U.MONTHS[m - 1]} ${y}`, key: `${y}-${String(m).padStart(2, '0')}` };
}
async function canTouch(req, employeeId) {
  const sc = scopeSite(req.me); if (!sc) return true;
  return !!(await db.one('SELECT 1 FROM employees WHERE id=$1 AND site_id = ANY($2)', [employeeId, sc]));
}

// ---------- Jadwal ----------
router.get('/jadwal', role(...STAFF), async (req, res) => {
  const sites = await sitesFor(req), site = await pickSite(req, sites), per = await periodOf(req.query);
  const emps = site ? await db.all(`SELECT id,nik,full_name,position FROM employees WHERE site_id=$1 AND (active OR resign_date>=$2) ORDER BY CASE WHEN position ILIKE '%chief%' THEN 0 WHEN position ILIKE '%danru%' THEN 1 ELSE 2 END, full_name`, [site, per.from]) : [];
  const rows = emps.length ? await db.all('SELECT employee_id, work_date, shift_id, is_bko FROM schedules WHERE work_date BETWEEN $1 AND $2 AND employee_id=ANY($3::int[])', [per.from, per.to, emps.map(e => e.id)]) : [];
  const cell = {}; rows.forEach(r => { cell[r.employee_id + '|' + r.work_date] = r; });
  const leaves = emps.length ? await db.all(`SELECT employee_id,start_date,end_date FROM leave_requests WHERE status='approved' AND start_date<=$2 AND end_date>=$1 AND employee_id=ANY($3::int[])`, [per.from, per.to, emps.map(e => e.id)]) : [];
  res.render('admin/jadwal', { title: 'Penjadwalan', sites, site, per, emps, cell, leaves, shifts: await db.all('SELECT * FROM shifts ORDER BY sort_order'), days: U.dateRange(per.from, per.to), scripts: ['/js/jadwal.js'], today: U.todayStr() });
});
router.post('/jadwal/set', role(...STAFF), async (req, res) => {
  const { employee_id, date, shift_id, bko } = req.body;
  if (!(await canTouch(req, employee_id))) return res.status(403).json({ error: 'Di luar lokasi Anda' });
  const emp = await db.one('SELECT site_id FROM employees WHERE id=$1', [employee_id]);
  if (!shift_id) {
    await db.query('DELETE FROM schedules WHERE employee_id=$1 AND work_date=$2', [employee_id, date]);
    await db.query(`DELETE FROM overtime_requests WHERE employee_id=$1 AND work_date=$2 AND kind='BKO' AND status='pending'`, [employee_id, date]);
    return res.json({ ok: true });
  }
  const sh = await db.one('SELECT * FROM shifts WHERE id=$1', [shift_id]);
  if (!sh) return res.status(400).json({ error: 'Shift tidak ada' });
  const isBko = !!bko && !sh.is_off;
  await db.query(`INSERT INTO schedules(work_date,employee_id,shift_id,site_id,is_bko) VALUES($1,$2,$3,$4,$5) ON CONFLICT(work_date,employee_id) DO UPDATE SET shift_id=EXCLUDED.shift_id,is_bko=EXCLUDED.is_bko,site_id=EXCLUDED.site_id`, [date, employee_id, shift_id, emp.site_id, isBko]);
  if (isBko) await db.query(`INSERT INTO overtime_requests(employee_id,work_date,kind,shift_id,start_time,end_time,hours,reason) VALUES($1,$2,'BKO',$3,$4,$5,$6,'BKO dari penjadwalan') ON CONFLICT(employee_id,work_date,kind) DO UPDATE SET shift_id=EXCLUDED.shift_id,start_time=EXCLUDED.start_time,end_time=EXCLUDED.end_time,hours=EXCLUDED.hours WHERE overtime_requests.status='pending'`, [employee_id, date, sh.id, sh.start_time, sh.end_time, hoursOf(sh.start_time, sh.end_time)]);
  else await db.query(`DELETE FROM overtime_requests WHERE employee_id=$1 AND work_date=$2 AND kind='BKO' AND status='pending'`, [employee_id, date]);
  res.json({ ok: true });
});
// Terapkan pola rotasi: "P,P,M,M,L,L" mulai tanggal tertentu, geser offset per orang
router.post('/jadwal/pola', role(...STAFF), async (req, res) => {
  const { site, bulan, pattern, offset_step, only_empty } = req.body;
  let ids = [].concat(req.body.ids || []).map(Number).filter(Boolean);
  if (req.me.scope && ids.length) ids = (await db.all(`SELECT id FROM employees WHERE id = ANY($1) ${siteSql(req.me, 'site_id')}`, [ids])).map(r => r.id);
  const codes = String(pattern || '').toUpperCase().split(/[,\s]+/).filter(Boolean);
  const back = `/admin/jadwal?site=${site}&bulan=${bulan}`;
  if (!ids.length || !codes.length) return res.flashRedirect(back, 'Pilih pegawai dan isi pola (mis. P,P,M,M,L,L).', 'err');
  const shifts = Object.fromEntries((await db.all('SELECT * FROM shifts')).map(s => [s.code, s]));
  const bad = codes.find(c => !shifts[c.replace('*', '')]); if (bad) return res.flashRedirect(back, `Kode shift "${bad}" tidak dikenal.`, 'err');
  const per = await periodOf({ bulan }); let n = 0;
  for (let i = 0; i < ids.length; i++) {
    if (!(await canTouch(req, ids[i]))) continue;
    const emp = await db.one('SELECT site_id FROM employees WHERE id=$1', [ids[i]]);
    const off = i * (parseInt(offset_step, 10) || 0);
    for (const [di, d] of U.dateRange(per.from, per.to).entries()) {
      const code = codes[(di + off) % codes.length], sh = shifts[code.replace('*', '')];
      const r = await db.query(`INSERT INTO schedules(work_date,employee_id,shift_id,site_id,is_bko) VALUES($1,$2,$3,$4,false) ${only_empty ? 'ON CONFLICT DO NOTHING' : 'ON CONFLICT(work_date,employee_id) DO UPDATE SET shift_id=EXCLUDED.shift_id,site_id=EXCLUDED.site_id,is_bko=false'}`, [d, ids[i], sh.id, emp.site_id]);
      n += r.rowCount;
    }
  }
  res.flashRedirect(back, `Pola diterapkan (${n} sel jadwal).`);
});

// ---------- Presensi ----------
router.get('/presensi', role(...STAFF), async (req, res) => {
  const sites = await sitesFor(req), site = await pickSite(req, sites), date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.tanggal || '') ? req.query.tanggal : U.todayStr();
  const rows = site ? await db.all(`SELECT e.id, e.nik, e.full_name, e.position, sc.is_bko, sh.code shift_code, sh.name shift_name, sh.start_time, sh.end_time, sh.is_off, a.id att_id, a.check_in, a.check_out, a.late_minutes, a.method, a.note,
      EXISTS(SELECT 1 FROM leave_requests l WHERE l.employee_id=e.id AND l.status='approved' AND $2 BETWEEN l.start_date AND l.end_date) on_leave
    FROM employees e LEFT JOIN schedules sc ON sc.employee_id=e.id AND sc.work_date=$2 LEFT JOIN shifts sh ON sh.id=sc.shift_id LEFT JOIN attendance a ON a.employee_id=e.id AND a.work_date=$2
    WHERE e.site_id=$1 AND e.active ORDER BY e.full_name`, [site, date]) : [];
  res.render('admin/presensi', { title: 'Presensi', sites, site, date, rows, today: U.todayStr(), canQr: !!site });
});
router.post('/presensi/manual', role(...STAFF), async (req, res) => {
  const { employee_id, date, check_in, check_out, note, site, aksi } = req.body, back = `/admin/presensi?site=${site}&tanggal=${date}`;
  if (!(await canTouch(req, employee_id))) return res.flashRedirect(back, 'Di luar lokasi Anda.', 'err');
  if (aksi === 'hapus') { await db.query('DELETE FROM attendance WHERE employee_id=$1 AND work_date=$2', [employee_id, date]); return res.flashRedirect(back, 'Presensi dihapus.'); }
  const at = t => (t && /^\d\d:\d\d$/.test(t) ? new Date(`${date}T${t}:00+07:00`) : null);
  let ci = at(check_in), co = at(check_out);
  if (!ci) return res.flashRedirect(back, 'Jam masuk wajib diisi.', 'err');
  if (co && co <= ci) co = new Date(co.getTime() + 86400000);   // shift malam melewati tengah malam
  const sc = await db.one('SELECT sc.shift_id, sh.start_time FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id WHERE sc.employee_id=$1 AND sc.work_date=$2 AND NOT sh.is_off', [employee_id, date]);
  const set = await S.all();
  const late = sc ? Math.max(0, Math.floor((ci - new Date(`${date}T${sc.start_time}:00+07:00`)) / 60000) - Number(set.late_grace_min)) : 0;
  const emp = await db.one('SELECT site_id FROM employees WHERE id=$1', [employee_id]);
  await db.query(`INSERT INTO attendance(employee_id,work_date,site_id,shift_id,check_in,check_out,method,late_minutes,note) VALUES($1,$2,$3,$4,$5,$6,'manual',$7,$8)
    ON CONFLICT(employee_id,work_date) DO UPDATE SET check_in=EXCLUDED.check_in,check_out=EXCLUDED.check_out,method='manual',late_minutes=EXCLUDED.late_minutes,note=EXCLUDED.note,shift_id=EXCLUDED.shift_id`,
    [employee_id, date, emp.site_id, sc?.shift_id || null, ci, co, late, `Koreksi manual oleh ${req.me.username}${note ? ': ' + note : ''}`]);
  res.flashRedirect(back, 'Presensi disimpan.');
});

// ---------- Cuti ----------
const STATUS = ['pending', 'approved', 'rejected', 'cancelled'];
router.get('/cuti', role(...STAFF), async (req, res) => {
  const st = STATUS.includes(req.query.status) ? req.query.status : 'pending', sc = scopeSite(req.me);
  const rows = await db.all(`SELECT lr.*, lt.name type_name, e.full_name, e.nik, s.name site_name FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id JOIN employees e ON e.id=lr.employee_id LEFT JOIN sites s ON s.id=e.site_id
    WHERE lr.status=$1 ${siteSql(req.me, 'e.site_id')} ORDER BY lr.start_date DESC LIMIT 200`, [st]);
  res.render('admin/cuti', { title: 'Pengajuan Cuti', rows, st, types: await db.all('SELECT * FROM leave_types ORDER BY id'), canWrite: WRITE.includes(req.me.role) });
});
router.post('/cuti/:id(\\d+)/putusan', role(...STAFF), async (req, res) => {
  const lr = await db.one('SELECT * FROM leave_requests WHERE id=$1', [req.params.id]);
  if (!lr || lr.status !== 'pending') return res.flashRedirect('/admin/cuti', 'Pengajuan tidak dapat diproses.', 'err');
  if (lr.employee_id === req.me.employee_id) return res.flashRedirect('/admin/cuti', 'Tidak dapat menyetujui pengajuan sendiri.', 'err');
  if (!(await canTouch(req, lr.employee_id))) return res.flashRedirect('/admin/cuti', 'Di luar lokasi Anda.', 'err');
  const ok = req.body.aksi === 'setuju';
  await db.query('UPDATE leave_requests SET status=$2, reviewed_by=$3, reviewed_at=now(), review_note=$4 WHERE id=$1', [lr.id, ok ? 'approved' : 'rejected', req.me.id, String(req.body.note || '').slice(0, 200)]);
  res.flashRedirect('/admin/cuti', ok ? 'Cuti disetujui.' : 'Cuti ditolak.');
});
router.post('/cuti/jenis', role('superadmin'), async (req, res) => {
  const b = req.body, quota = b.annual_quota === '' ? null : parseInt(b.annual_quota, 10);
  try {
    if (b.id) await db.query('UPDATE leave_types SET name=$2,annual_quota=$3,paid=$4,min_tenure_months=$5,active=$6 WHERE id=$1', [b.id, b.name, quota, b.paid === '1', parseInt(b.min_tenure_months, 10) || 0, b.active === '1']);
    else await db.query('INSERT INTO leave_types(name,annual_quota,paid,min_tenure_months) VALUES($1,$2,$3,$4)', [b.name, quota, b.paid === '1', parseInt(b.min_tenure_months, 10) || 0]);
    res.flashRedirect('/admin/cuti', 'Jenis cuti disimpan.');
  } catch (e) { res.flashRedirect('/admin/cuti', e.message, 'err'); }
});

// ---------- Lembur / BKO ----------
router.get('/lembur', role(...STAFF), async (req, res) => {
  const st = ['pending', 'approved', 'rejected'].includes(req.query.status) ? req.query.status : 'pending', sc = scopeSite(req.me);
  const rows = await db.all(`SELECT o.*, e.full_name, e.nik, s.name site_name FROM overtime_requests o JOIN employees e ON e.id=o.employee_id LEFT JOIN sites s ON s.id=e.site_id
    WHERE o.status=$1 ${siteSql(req.me, 'e.site_id')} ORDER BY o.work_date DESC LIMIT 300`, [st]);
  const emps = await db.all(`SELECT id,nik,full_name FROM employees WHERE active ${siteSql(req.me, 'site_id')} ORDER BY full_name`);
  res.render('admin/lembur', { title: 'Lembur / BKO', rows, st, emps });
});
router.post('/lembur/:id(\\d+)/putusan', role(...STAFF), async (req, res) => {
  const o = await db.one('SELECT * FROM overtime_requests WHERE id=$1', [req.params.id]);
  if (!o || o.status !== 'pending') return res.flashRedirect('/admin/lembur', 'Tidak dapat diproses.', 'err');
  if (o.employee_id === req.me.employee_id) return res.flashRedirect('/admin/lembur', 'Tidak dapat menyetujui pengajuan sendiri.', 'err');
  if (!(await canTouch(req, o.employee_id))) return res.flashRedirect('/admin/lembur', 'Di luar lokasi Anda.', 'err');
  await db.query('UPDATE overtime_requests SET status=$2, reviewed_by=$3, reviewed_at=now() WHERE id=$1', [o.id, req.body.aksi === 'setuju' ? 'approved' : 'rejected', req.me.id]);
  res.flashRedirect('/admin/lembur', req.body.aksi === 'setuju' ? 'Disetujui.' : 'Ditolak.');
});
router.post('/lembur', role(...STAFF), async (req, res) => {
  const b = req.body;
  try {
    if (!(await canTouch(req, b.employee_id))) throw new Error('Di luar lokasi Anda.');
    if (!b.work_date || !/^\d\d:\d\d$/.test(b.start_time) || !/^\d\d:\d\d$/.test(b.end_time)) throw new Error('Tanggal dan jam wajib diisi.');
    await db.query('INSERT INTO overtime_requests(employee_id,work_date,kind,start_time,end_time,hours,reason) VALUES($1,$2,$3,$4,$5,$6,$7)', [b.employee_id, b.work_date, b.kind === 'BKO' ? 'BKO' : 'LEMBUR', b.start_time, b.end_time, hoursOf(b.start_time, b.end_time), String(b.reason || '').slice(0, 300)]);
    res.flashRedirect('/admin/lembur', 'Lembur dicatat (menunggu persetujuan).');
  } catch (e) { res.flashRedirect('/admin/lembur', e.code === '23505' ? 'Data lembur pada tanggal itu sudah ada.' : e.message, 'err'); }
});
module.exports = router;
