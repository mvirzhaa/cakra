const router = require('express').Router();
const crypto = require('crypto');
const db = require('../db'), U = require('../util');
const CP = require('../checkpoint'), QR = require('../qr');
const { role, scopeSite, siteSql, canSite } = require('../auth');
const STAFF = ['superadmin', 'admin', 'hr', 'manager', 'danru'], WRITE = ['superadmin', 'admin', 'hr'];
router.use((req, res, next) => (req.me ? next() : res.redirect('/login')));

const sitesFor = req => db.all(`SELECT id,name FROM sites WHERE active ${siteSql(req.me, 'id')} ORDER BY name`);
const form = async (req, res, c, error) => res.status(error ? 400 : 200).render('admin/checkpoint-form', { title: c.id ? 'Ubah check point' : 'Check point baru', c, error, sites: await sitesFor(req) });

router.get('/checkpoint', role(...STAFF), async (req, res) => {
  const sc = scopeSite(req.me);
  const rows = await db.all(`SELECT c.*, s.name site_name, (SELECT COUNT(*)::int FROM checkpoint_scans x WHERE x.checkpoint_id=c.id) scans,
      (SELECT MAX(scanned_at) FROM checkpoint_scans x WHERE x.checkpoint_id=c.id) last_scan
    FROM checkpoints c JOIN sites s ON s.id=c.site_id WHERE true ${siteSql(req.me, 'c.site_id')} ORDER BY s.name, c.code`);
  res.render('admin/checkpoint', { title: 'Check Point Petugas', rows, canWrite: WRITE.includes(req.me.role) });
});
router.use('/checkpoint/:id(\\d+)', async (req, res, next) => {
  if (!req.me.scope) return next();
  const c = await db.one('SELECT site_id FROM checkpoints WHERE id=$1', [req.params.id]);
  return c && canSite(req.me, c.site_id) ? next() : res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Check point di luar cabang Anda.' });
});
router.get('/checkpoint/baru', role(...WRITE), (req, res) => form(req, res, { active: true, radius_m: 0 }));
router.get('/checkpoint/:id(\\d+)', role(...WRITE), async (req, res) => { const c = await db.one('SELECT * FROM checkpoints WHERE id=$1', [req.params.id]); c ? form(req, res, c) : res.redirect('/admin/checkpoint'); });
router.post('/checkpoint/:id(\\d+|baru)', role(...WRITE), async (req, res) => {
  const b = req.body, nn = v => (v === '' || v == null ? null : Number(v)), isNew = req.params.id === 'baru';
  const code = String(b.code || '').trim().toUpperCase(), name = String(b.name || '').trim();
  const keep = { ...b, id: isNew ? null : req.params.id, active: b.active === '1' };
  if (!code || !name || !Number(b.site_id)) return form(req, res, keep, 'Lokasi, kode, dan nama wajib diisi.');
  if (!canSite(req.me, b.site_id)) return form(req, res, keep, 'Lokasi tidak diizinkan.');
  const v = [Number(b.site_id), code, name, String(b.description || '').slice(0, 300), nn(b.lat), nn(b.lng), parseInt(b.radius_m, 10) || 0, b.active === '1'];
  try {
    if (isNew) await db.query('INSERT INTO checkpoints(site_id,code,name,description,lat,lng,radius_m,active,secret,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [...v, crypto.randomBytes(24).toString('hex'), req.me.id]);
    else await db.query('UPDATE checkpoints SET site_id=$2,code=$3,name=$4,description=$5,lat=$6,lng=$7,radius_m=$8,active=$9 WHERE id=$1', [req.params.id, ...v]);
    res.flashRedirect('/admin/checkpoint', 'Check point disimpan.');
  } catch (e) { form(req, res, keep, e.code === '23505' ? 'Kode check point sudah dipakai di lokasi ini.' : e.message); }
});
router.post('/checkpoint/:id(\\d+)/qr-baru', role(...WRITE), async (req, res) => {
  await db.query('UPDATE checkpoints SET secret=$2 WHERE id=$1', [req.params.id, crypto.randomBytes(24).toString('hex')]);
  res.flashRedirect('/admin/checkpoint', 'Kunci QR diganti; QR lama yang sudah dicetak tidak berlaku lagi.');
});
// Halaman cetak QR (satu atau semua titik di sebuah lokasi)
router.get('/checkpoint/cetak', role(...STAFF), async (req, res) => {
  const sc = scopeSite(req.me), ids = String(req.query.id || '').split(',').map(Number).filter(Boolean), site = Number(req.query.site) || null;
  const where = [], args = [];
  if (ids.length) { args.push(ids); where.push(`c.id = ANY($${args.length})`); }
  if (site) { args.push(site); where.push(`c.site_id=$${args.length}`); }
  if (sc) { args.push(sc); where.push(`c.site_id = ANY($${args.length})`); }
  where.push('c.active');
  const cps = await db.all(`SELECT c.*, s.name site_name FROM checkpoints c JOIN sites s ON s.id=c.site_id WHERE ${where.join(' AND ')} ORDER BY s.name, c.code`, args);
  const items = [];
  for (const c of cps) { const token = CP.makeToken(c); items.push({ c, token, img: await QR.toDataURL(token, { width: 420 }) }); }
  res.render('admin/checkpoint-cetak', { title: 'Cetak QR Check Point', items });
});
router.get('/checkpoint/log', role(...STAFF), async (req, res) => {
  const sc = scopeSite(req.me), from = /^\d{4}-\d{2}-\d{2}$/.test(req.query.dari || '') ? req.query.dari : U.addDays(U.todayStr(), -6), to = /^\d{4}-\d{2}-\d{2}$/.test(req.query.sampai || '') ? req.query.sampai : U.todayStr();
  const qs = Number(req.query.site) || null, site = qs && canSite(req.me, qs) ? qs : null, args = [from, to]; let w = siteSql(req.me, 'c.site_id');
  if (site) { args.push(site); w += ` AND c.site_id=$${args.length}`; }
  const rows = await db.all(`SELECT x.id, x.scanned_at, x.distance_m, x.source, e.nik, e.full_name, s.name site_name, c.code, c.name cp_name
    FROM checkpoint_scans x JOIN checkpoints c ON c.id=x.checkpoint_id JOIN sites s ON s.id=c.site_id JOIN employees e ON e.id=x.employee_id
    WHERE x.scanned_at >= $1::date AND x.scanned_at < ($2::date + 1) ${w} ORDER BY x.scanned_at DESC LIMIT 5000`, args);
  res.render('admin/checkpoint-log', { title: 'Log Check Point', rows, from, to, site, sites: await sitesFor(req) });
});
module.exports = router;
