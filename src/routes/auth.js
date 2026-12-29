const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const { login } = require('../auth');
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false });

router.get('/login', (req, res) => req.me ? res.redirect('/') : res.render('login', { title: 'Masuk', error: null }));
router.post('/login', limiter, async (req, res) => {
  const u = await db.one('SELECT * FROM users WHERE lower(username)=lower($1) AND active', [String(req.body.username || '').trim()]);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.password_hash)))
    return res.status(401).render('login', { title: 'Masuk', error: 'NIK/username atau kata sandi salah.' });
  req.session = { uid: u.id, csrf: req.session.csrf };
  res.redirect(u.must_change ? '/akun/password' : '/');
});
router.post('/logout', (req, res) => { req.session = null; res.redirect('/login'); });
router.get('/akun/password', login, (req, res) => res.render('password', { title: 'Ganti Kata Sandi', error: null }));
router.post('/akun/password', login, async (req, res) => {
  const u = await db.one('SELECT * FROM users WHERE id=$1', [req.me.id]);
  const { current, next, confirm } = req.body;
  let err = null;
  if (!(await bcrypt.compare(String(current || ''), u.password_hash))) err = 'Kata sandi saat ini salah.';
  else if (String(next || '').length < 8) err = 'Kata sandi baru minimal 8 karakter.';
  else if (next !== confirm) err = 'Konfirmasi kata sandi tidak sama.';
  else if (next === current) err = 'Kata sandi baru harus berbeda.';
  if (err) return res.status(400).render('password', { title: 'Ganti Kata Sandi', error: err });
  await db.query('UPDATE users SET password_hash=$2, must_change=false WHERE id=$1', [u.id, await bcrypt.hash(next, 10)]);
  res.flashRedirect('/', 'Kata sandi berhasil diganti.');
});
module.exports = router;
