process.env.TZ = 'Asia/Jakarta';
require('dotenv').config();
const path = require('path'), crypto = require('crypto');
const express = require('express'), helmet = require('helmet'), cookieSession = require('cookie-session');
const db = require('./db'), U = require('./util'), S = require('./settings');
const { nav, attachScope } = require('./auth');

const app = express();
const BASE_PATH = (process.env.BASE_PATH || '').replace(/\/+$/, '');
const url = p => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') && BASE_PATH && p !== BASE_PATH && !p.startsWith(BASE_PATH + '/') ? BASE_PATH + p : p);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:', 'blob:'], connectSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'self'"], upgradeInsecureRequests: null } },
  crossOriginEmbedderPolicy: false,
}));
app.use((req, res, next) => { res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self)'); next(); });

const sub = express.Router();
sub.use((req, res, next) => {
  if (BASE_PATH) {
    const origRedirect = res.redirect.bind(res);
    res.redirect = function (a, b) {
      return b !== undefined ? origRedirect(a, url(b)) : origRedirect(url(a));
    };
  }
  res.locals.base = BASE_PATH;
  res.locals.u = url;
  res.locals.me = null;
  res.locals.path = req.path;
  res.locals.flash = null;
  res.locals.csrf = '';
  res.locals.U = U;
  res.locals.set = S.DEFAULTS;
  next();
});
sub.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h' }));
sub.use(express.urlencoded({ extended: true, limit: '1mb' }));
sub.use(express.json({ limit: '2mb' }));
sub.use('/api/v1', require('./routes/api'));
sub.use(cookieSession({
  name: 'cakra',
  keys: [process.env.SESSION_SECRET || 'dev-secret-ubah-di-produksi'],
  maxAge: 12 * 3600 * 1000,
  path: BASE_PATH || '/',
  sameSite: 'lax',
  httpOnly: true,
  secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : process.env.NODE_ENV === 'production',
}));

sub.use(async (req, res, next) => {
  try {
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(16).toString('hex');
    res.locals.csrf = req.session.csrf; res.locals.U = U; res.locals.me = null; res.locals.path = req.path; res.locals.flash = req.session.flash || null; delete req.session.flash;
    if (req.session.uid) {
      const me = await db.one(`SELECT u.id, u.username, u.role, u.must_change, u.active, u.employee_id, u.branch_id, e.full_name, e.site_id, e.nik, e.position, b.name branch_name
        FROM users u LEFT JOIN employees e ON e.id=u.employee_id LEFT JOIN branches b ON b.id=u.branch_id WHERE u.id=$1`, [req.session.uid]);
      if (me && me.active) {
        await attachScope(me); req.me = res.locals.me = me; res.locals.nav = nav(me.role); } else req.session = null;
    }
    res.locals.set = await S.all();
    if (req.method === 'POST') {
      const tok = req.body?._csrf || req.get('x-csrf');
      if (!tok || tok !== req.session.csrf) return res.status(403).render('error', { title: 'Ditolak', message: 'Sesi formulir tidak valid. Muat ulang halaman lalu coba lagi.' });
    }
    next();
  } catch (e) { next(e); }
});
sub.use((req, res, next) => {
  res.flashRedirect = (target, msg, type = 'ok') => { req.session.flash = { msg, type }; res.redirect(target); };
  if (req.me?.must_change && !req.path.startsWith('/akun') && req.path !== '/logout' && !req.path.includes('.')) return res.redirect('/akun/password');
  next();
});

sub.use(require('./routes/auth'));
sub.use(require('./routes/portal'));
sub.use(require('./routes/export'));
sub.use('/admin', require('./routes/admin'));
sub.use('/admin', require('./routes/ops'));
sub.use('/admin', require('./routes/payroll'));
sub.use('/admin', require('./routes/reports'));
sub.use('/admin', require('./routes/checkpoint'));
sub.use('/admin', require('./routes/components'));
sub.use('/admin', require('./routes/branches'));
sub.get('/', (req, res) => res.redirect(!req.me ? '/login' : req.me.role === 'pegawai' ? '/saya' : '/admin'));
sub.use((req, res) => res.status(404).render('error', { title: 'Tidak ditemukan', message: 'Halaman tidak ditemukan.' }));
sub.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  if (req.path.startsWith('/api') || req.get('accept')?.includes('json')) return res.status(500).json({ error: err.message });
  res.status(500).render('error', { title: 'Kesalahan', message: process.env.NODE_ENV === 'production' ? 'Terjadi kesalahan pada server.' : err.message });
});

if (BASE_PATH) {
  app.use(BASE_PATH, sub);
  // Fallback bila reverse proxy memotong prefix BASE_PATH (mis. proxy_pass dengan trailing slash)
  app.use('/', sub);
} else {
  app.use('/', sub);
}
if (require.main === module) app.listen(process.env.PORT || 3000, () => console.log('Cakra berjalan di port', process.env.PORT || 3000));
module.exports = app;
