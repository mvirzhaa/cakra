const router = require('express').Router();
const db = require('../db');
const { role } = require('../auth');
router.use((req, res, next) => (req.me ? next() : res.redirect('/login')));
router.use('/cabang', role('superadmin'));
router.get('/cabang', async (req, res) => {
  const rows = await db.all(`SELECT b.*, (SELECT COUNT(*)::int FROM sites s WHERE s.branch_id=b.id) n_site,
      (SELECT COUNT(*)::int FROM employees e JOIN sites s ON s.id=e.site_id WHERE s.branch_id=b.id AND e.active) n_emp,
      (SELECT string_agg(u.username, ', ') FROM users u WHERE u.branch_id=b.id AND u.role='admin') admins
    FROM branches b ORDER BY b.name`);
  const free = await db.all('SELECT id,name FROM sites WHERE branch_id IS NULL AND active ORDER BY name');
  res.render('admin/cabang', { title: 'Cabang', rows, free, sites: await db.all('SELECT s.id, s.name, s.branch_id FROM sites s WHERE s.active ORDER BY s.name'), edit: req.query.edit ? await db.one('SELECT * FROM branches WHERE id=$1', [req.query.edit]) : null });
});
router.post('/cabang', async (req, res) => {
  const b = req.body, code = String(b.code || '').trim().toUpperCase(), name = String(b.name || '').trim();
  if (!code || !name) return res.flashRedirect('/admin/cabang', 'Kode dan nama cabang wajib diisi.', 'err');
  try {
    if (b.id) await db.query('UPDATE branches SET code=$2,name=$3,address=$4,active=$5 WHERE id=$1', [b.id, code, name, b.address || '', b.active === '1']);
    else await db.query('INSERT INTO branches(code,name,address) VALUES($1,$2,$3)', [code, name, b.address || '']);
    res.flashRedirect('/admin/cabang', 'Cabang disimpan.');
  } catch (e) { res.flashRedirect('/admin/cabang', e.code === '23505' ? 'Kode cabang sudah dipakai.' : e.message, 'err'); }
});
// tetapkan lokasi ke cabang
router.post('/cabang/lokasi', async (req, res) => {
  await db.query('UPDATE sites SET branch_id=$2 WHERE id=$1', [req.body.site_id, Number(req.body.branch_id) || null]);
  res.flashRedirect('/admin/cabang', 'Lokasi dipindahkan ke cabang.');
});
module.exports = router;
