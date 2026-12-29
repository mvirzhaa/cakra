const router = require('express').Router();
const db = require('../db'), U = require('../util');
const { role, siteSql, canSite } = require('../auth');
const ROLES = ['superadmin', 'admin', 'hr', 'finance'];
router.use((req, res, next) => (req.me ? next() : res.redirect('/login')));
router.use('/komponen', role(...ROLES));
const ym = v => (/^\d{4}-\d{2}$/.test(v || '') ? v : null);
const globalOnly = (req, res, next) => (req.me.scope ? res.flashRedirect('/admin/komponen', 'Master komponen hanya dapat diubah pusat.', 'err') : next());

router.get('/komponen', async (req, res) => {
  const comps = await db.all('SELECT * FROM pay_components ORDER BY kind, code');
  const sc = req.me.scope ? ` AND e.id IS NOT NULL ${siteSql(req.me, 'e.site_id')}` : '';
  const rows = await db.all(`SELECT ec.*, c.code, c.name comp_name, c.kind, e.nik, e.full_name, s.name site_name
    FROM employee_components ec JOIN pay_components c ON c.id=ec.component_id JOIN employees e ON e.id=ec.employee_id LEFT JOIN sites s ON s.id=e.site_id
    WHERE true ${sc} ORDER BY ec.start_ym DESC, e.full_name LIMIT 1500`);
  const emps = await db.all(`SELECT id,nik,full_name FROM employees WHERE active ${siteSql(req.me, 'site_id')} ORDER BY full_name`);
  res.render('admin/komponen', { title: 'Komponen Gaji', comps, rows, emps, canMaster: !req.me.scope, ymNow: U.todayStr().slice(0, 7) });
});
router.post('/komponen/master', globalOnly, async (req, res) => {
  const b = req.body, code = String(b.code || '').trim().toUpperCase(), name = String(b.name || '').trim();
  if (!code || !name || !['earning', 'deduction'].includes(b.kind)) return res.flashRedirect('/admin/komponen', 'Kode, nama, dan jenis wajib diisi.', 'err');
  const v = [code, name, b.kind, b.taxable === '1', parseInt(String(b.default_amount).replace(/\D/g, ''), 10) || 0, Number(b.percent_base) || 0, String(b.note || '').slice(0, 200), b.active !== '0'];
  try {
    if (b.id) await db.query('UPDATE pay_components SET code=$2,name=$3,kind=$4,taxable=$5,default_amount=$6,percent_base=$7,note=$8,active=$9 WHERE id=$1', [b.id, ...v]);
    else await db.query('INSERT INTO pay_components(code,name,kind,taxable,default_amount,percent_base,note,active) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', v);
    res.flashRedirect('/admin/komponen', 'Komponen disimpan.');
  } catch (e) { res.flashRedirect('/admin/komponen', e.code === '23505' ? 'Kode komponen sudah dipakai.' : e.message, 'err'); }
});
// penetapan ke pegawai (satu pegawai, atau semua pegawai aktif di satu lokasi)
router.post('/komponen/penetapan', async (req, res) => {
  const b = req.body, start = ym(b.start_ym), end = b.end_ym ? ym(b.end_ym) : null;
  if (!b.component_id || !start || (b.end_ym && !end) || (end && end < start)) return res.flashRedirect('/admin/komponen', 'Komponen dan bulan berlaku wajib diisi dengan benar.', 'err');
  const amount = b.amount === '' || b.amount == null ? null : parseInt(String(b.amount).replace(/\D/g, ''), 10) || 0;
  let ids = [];
  if (b.target === 'site') { if (!canSite(req.me, b.site_id)) return res.flashRedirect('/admin/komponen', 'Lokasi di luar cabang Anda.', 'err'); ids = (await db.all('SELECT id FROM employees WHERE active AND site_id=$1', [b.site_id])).map(r => r.id); }
  else ids = (await db.all(`SELECT id FROM employees WHERE id=$1 ${siteSql(req.me, 'site_id')}`, [b.employee_id || 0])).map(r => r.id);
  if (!ids.length) return res.flashRedirect('/admin/komponen', 'Pegawai tidak ditemukan.', 'err');
  for (const id of ids) await db.query('INSERT INTO employee_components(employee_id,component_id,amount,start_ym,end_ym,note) VALUES($1,$2,$3,$4,$5,$6)', [id, b.component_id, amount, start, end, String(b.note || '').slice(0, 200)]);
  res.flashRedirect('/admin/komponen', `Komponen ditetapkan untuk ${ids.length} pegawai. Hitung ulang periode gaji draft untuk menerapkan.`);
});
router.post('/komponen/penetapan/:id(\\d+)/hapus', async (req, res) => {
  await db.query(`DELETE FROM employee_components WHERE id=$1 AND employee_id IN (SELECT id FROM employees WHERE true ${siteSql(req.me, 'site_id')})`, [req.params.id]);
  res.flashRedirect('/admin/komponen', 'Penetapan dihapus.');
});
// Buat THR: 1 bulan gaji pokok x min(masa kerja bulan, 12)/12 pada tanggal acuan; pegawai dengan masa kerja >= 1 bulan
router.post('/komponen/thr', async (req, res) => {
  const month = ym(req.body.ym), ref = /^\d{4}-\d{2}-\d{2}$/.test(req.body.ref_date || '') ? req.body.ref_date : null;
  if (!month || !ref) return res.flashRedirect('/admin/komponen', 'Isi bulan pembayaran dan tanggal acuan masa kerja.', 'err');
  const thr = await db.one(`SELECT id FROM pay_components WHERE code='THR'`);
  if (!thr) return res.flashRedirect('/admin/komponen', 'Komponen THR tidak ditemukan.', 'err');
  const emps = await db.all(`SELECT id, base_salary, join_date FROM employees WHERE active AND join_date IS NOT NULL ${siteSql(req.me, 'site_id')}`);
  await db.query(`DELETE FROM employee_components WHERE component_id=$1 AND start_ym=$2 AND end_ym=$2 AND note LIKE 'THR otomatis%' AND employee_id = ANY($3::int[])`, [thr.id, month, emps.map(e => e.id)]);
  let n = 0;
  for (const e of emps) {
    const months = U.monthsBetween(e.join_date, ref); if (months < 1 || !e.base_salary) continue;
    const amt = Math.round(e.base_salary * Math.min(months, 12) / 12);
    await db.query(`INSERT INTO employee_components(employee_id,component_id,amount,start_ym,end_ym,note) VALUES($1,$2,$3,$4,$4,$5)`, [e.id, thr.id, amt, month, `THR otomatis (masa kerja ${Math.min(months, 12)} bln, acuan ${ref})`]); n++;
  }
  res.flashRedirect('/admin/komponen', `THR dibuat untuk ${n} pegawai (bulan ${month}). Hitung ulang periode gaji draft untuk menerapkan.`);
});
module.exports = router;
