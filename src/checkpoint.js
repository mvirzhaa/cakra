const crypto = require('crypto');
const db = require('./db'), U = require('./util');
const { haversine } = require('./attendance');
class CheckpointError extends Error {}
// Isi QR check point (statis, dicetak admin): CAKRA-CP.<id>.<sig>  — berbeda dari QR presensi (CAKRA.*)
const sign = (cp) => crypto.createHmac('sha256', cp.secret).update('cp.' + cp.id).digest('base64url').slice(0, 20);
const makeToken = cp => `CAKRA-CP.${cp.id}.${sign(cp)}`;
function parse(t) { const m = /^CAKRA-CP\.(\d+)\.([A-Za-z0-9_-]{20})$/.exec(String(t || '').trim()); return m ? { id: Number(m[1]), sig: m[2] } : null; }
async function scan(employeeId, token, { lat, lng, source = 'web', note = '' } = {}) {
  const p = parse(token);
  if (!p) throw new CheckpointError(String(token || '').startsWith('CAKRA.') ? 'Ini QR presensi, bukan QR check point. Gunakan menu Presensi QR.' : 'Kode QR check point tidak dikenali.');
  const cp = await db.one('SELECT c.*, s.name site_name FROM checkpoints c JOIN sites s ON s.id=c.site_id WHERE c.id=$1', [p.id]);
  if (!cp) throw new CheckpointError('Check point tidak ditemukan.');
  const a = Buffer.from(sign(cp)), b = Buffer.from(p.sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new CheckpointError('QR check point tidak valid atau sudah diganti admin.');
  if (!cp.active) throw new CheckpointError('Check point ini sudah dinonaktifkan.');
  const emp = await db.one('SELECT id, active FROM employees WHERE id=$1', [employeeId]);
  if (!emp || !emp.active) throw new CheckpointError('Pegawai tidak aktif.');
  const hasGeo = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && lat !== '' && lng !== '' && lat != null && lng != null;
  let dist = null;
  if (cp.lat != null && cp.lng != null && hasGeo) dist = Math.round(haversine(cp.lat, cp.lng, Number(lat), Number(lng)));
  if (cp.lat != null && cp.lng != null && cp.radius_m > 0) {
    if (!hasGeo) throw new CheckpointError('Lokasi perangkat tidak terbaca. Izinkan akses lokasi lalu coba lagi.');
    if (dist > cp.radius_m) throw new CheckpointError(`Anda berada ${dist} m dari check point (maks ${cp.radius_m} m).`);
  }
  const dup = await db.one(`SELECT scanned_at FROM checkpoint_scans WHERE checkpoint_id=$1 AND employee_id=$2 AND scanned_at > now() - interval '60 seconds'`, [cp.id, employeeId]);
  if (dup) throw new CheckpointError('Check point ini baru saja Anda pindai. Tunggu semenit untuk memindai lagi.');
  const r = await db.one(`INSERT INTO checkpoint_scans(checkpoint_id,employee_id,lat,lng,distance_m,source,note) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id, scanned_at`,
    [cp.id, employeeId, hasGeo ? Number(lat) : null, hasGeo ? Number(lng) : null, dist, source, String(note || '').slice(0, 200)]);
  return { id: r.id, checkpoint: cp.name, code: cp.code, site: cp.site_name, time: U.timeStr(r.scanned_at), distance: dist };
}
module.exports = { scan, CheckpointError, makeToken, parse };
