const db = require('./db');
const ALL = ['superadmin', 'admin', 'hr', 'finance', 'manager', 'danru'];
const MENU = [
  { href: '/admin', label: 'Dashboard', roles: ALL },
  { group: 'Data Master', href: '/admin/pegawai', label: 'Pegawai', roles: ['superadmin', 'admin', 'hr', 'manager', 'danru'] },
  { group: 'Data Master', href: '/admin/cabang', label: 'Cabang', roles: ['superadmin'] },
  { group: 'Data Master', href: '/admin/lokasi', label: 'Lokasi / Klien', roles: ['superadmin', 'admin', 'hr', 'manager'] },
  { group: 'Operasional', href: '/admin/jadwal', label: 'Penjadwalan', roles: ['superadmin', 'admin', 'hr', 'manager', 'danru'] },
  { group: 'Operasional', href: '/admin/checkpoint', label: 'Check Point', roles: ['superadmin', 'admin', 'hr', 'manager', 'danru'] },
  { group: 'Operasional', href: '/admin/presensi', label: 'Presensi', roles: ['superadmin', 'admin', 'hr', 'manager', 'danru'] },
  { group: 'Cuti & Lembur', href: '/admin/cuti', label: 'Cuti', roles: ['superadmin', 'admin', 'hr', 'manager', 'danru'] },
  { group: 'Cuti & Lembur', href: '/admin/lembur', label: 'Lembur / BKO', roles: ['superadmin', 'admin', 'hr', 'manager', 'danru'] },
  { group: 'Penggajian', href: '/admin/gaji', label: 'Penggajian', roles: ['superadmin', 'admin', 'hr', 'finance'] },
  { group: 'Penggajian', href: '/admin/komponen', label: 'Komponen Gaji', roles: ['superadmin', 'admin', 'hr', 'finance'] },
  { group: 'Penggajian', href: '/admin/pinjaman', label: 'Pinjaman', roles: ['superadmin', 'admin', 'hr', 'finance'] },
  { href: '/admin/laporan', label: 'Laporan', roles: ['superadmin', 'admin', 'hr', 'finance', 'manager', 'danru'] },
  { group: 'Sistem', href: '/admin/pengguna', label: 'Pengguna', roles: ['superadmin', 'admin', 'hr'] },
  { group: 'Sistem', href: '/admin/pengaturan', label: 'Pengaturan', roles: ['superadmin'] },
];
const PORTAL = [
  { href: '/saya', label: 'Beranda' }, { href: '/saya/absen', label: 'Presensi QR' }, { href: '/saya/checkpoint', label: 'Check Point' }, { href: '/saya/riwayat', label: 'Riwayat Presensi' },
  { href: '/saya/jadwal', label: 'Jadwal Saya' }, { href: '/saya/cuti', label: 'Cuti' }, { href: '/saya/lembur', label: 'Lembur / BKO' },
  { href: '/saya/slip', label: 'Slip Gaji' }, { href: '/saya/profil', label: 'Profil' },
];
async function attachScope(me) {
  if (me.role === 'superadmin') me.scope = null;
  else if (me.role === 'danru') me.scope = me.site_id ? [me.site_id] : [];
  else if (me.branch_id) me.scope = (await db.all('SELECT id FROM sites WHERE branch_id=$1', [me.branch_id])).map(r => r.id);
  else me.scope = me.role === 'admin' ? [] : null;   // admin cabang tanpa cabang = tidak punya akses data
  return me;
}
function nav(role) {
  const items = MENU.filter(m => m.roles.includes(role));
  // danru, manager, dll juga pegawai: beri akses portal pribadi bila terhubung ke data pegawai
  return role === 'pegawai' ? PORTAL : items;
}
function login(req, res, next) { if (!req.me) return res.redirect('/login'); next(); }
function role(...roles) {
  return (req, res, next) => {
    if (!req.me) return res.redirect('/login');
    if (req.me.role !== 'superadmin' && !roles.includes(req.me.role)) return res.status(403).render('error', { title: 'Akses ditolak', message: 'Anda tidak memiliki izin untuk halaman ini.' });
    next();
  };
}
// Danru dibatasi pada lokasinya sendiri
// null = semua lokasi; array = id lokasi yang boleh diakses (danru: lokasinya; admin cabang/peran lain ber-cabang: lokasi dalam cabang)
const scopeSite = me => me.scope || null;
const siteSql = (me, col) => (me.scope ? ` AND ${col} IN (${me.scope.length ? me.scope.map(Number).join(',') : 'NULL'})` : '');
const canSite = (me, id) => !me.scope || me.scope.includes(Number(id));
module.exports = { attachScope, nav, login, role, scopeSite, siteSql, canSite, ALL, PORTAL };
