const db = require('./db'), U = require('./util'), S = require('./settings'), QR = require('./qr');
function haversine(a, b, c, d) {
  const R = 6371000, t = x => x * Math.PI / 180, dLat = t(c - a), dLng = t(d - b);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+07:00`);
class PunchError extends Error {}

async function punch(empId, token, geo = {}, now = new Date()) {
  const set = await S.all();
  const p = QR.parseToken(token);
  if (!p) throw new PunchError('Kode QR tidak dikenali. Pindai QR presensi di lokasi tugas.');
  const site = await db.one('SELECT * FROM sites WHERE id=$1 AND active', [p.siteId]);
  if (!site || !QR.verify(site, p, Number(set.qr_window_sec))) throw new PunchError('Kode QR sudah kedaluwarsa atau tidak valid. Pindai ulang QR yang sedang tampil.');
  const lat = Number(geo.lat), lng = Number(geo.lng);
  const hasGeo = Number.isFinite(lat) && Number.isFinite(lng) && geo.lat !== null && geo.lat !== '';
  if (site.lat != null && site.lng != null && site.radius_m > 0 && set.require_geofence === '1') {
    if (!hasGeo) throw new PunchError('Lokasi perangkat tidak terbaca. Izinkan akses lokasi lalu coba lagi.');
    const dist = haversine(site.lat, site.lng, lat, lng);
    if (dist > site.radius_m) throw new PunchError(`Anda berada ${Math.round(dist)} m dari lokasi (maks ${site.radius_m} m).`);
  }
  const today = U.todayStr(now);
  const open = await db.one(`SELECT * FROM attendance WHERE employee_id=$1 AND check_in IS NOT NULL AND check_out IS NULL AND check_in > $2 ORDER BY check_in DESC LIMIT 1`, [empId, new Date(now - 20 * 3600e3)]);
  if (open) {
    const mins = (now - new Date(open.check_in)) / 60000;
    if (mins < 30) throw new PunchError(`Anda baru presensi masuk pukul ${U.timeStr(open.check_in)}. Presensi pulang bisa dilakukan setelah 30 menit.`);
    await db.query('UPDATE attendance SET check_out=$2, out_lat=$3, out_lng=$4 WHERE id=$1', [open.id, now, hasGeo ? lat : null, hasGeo ? lng : null]);
    return { type: 'pulang', time: U.timeStr(now), site: site.name, late: 0 };
  }
  if (await db.one('SELECT 1 FROM attendance WHERE employee_id=$1 AND work_date=$2 AND check_out IS NOT NULL', [empId, today]))
    throw new PunchError('Presensi hari ini sudah lengkap (masuk dan pulang).');
  const sc = await db.one(`SELECT sc.*, sh.start_time, sh.is_off FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id WHERE sc.employee_id=$1 AND sc.work_date=$2`, [empId, today]);
  let late = 0, note = '', shiftId = null;
  if (sc && !sc.is_off) {
    shiftId = sc.shift_id;
    late = Math.max(0, Math.floor((now - at(today, sc.start_time)) / 60000) - Number(set.late_grace_min));
    if (sc.site_id && sc.site_id !== site.id) note = 'Lokasi presensi berbeda dari jadwal';
  } else note = sc ? 'Presensi pada hari libur terjadwal' : 'Tanpa jadwal';
  const upd = await db.one('SELECT id FROM attendance WHERE employee_id=$1 AND work_date=$2', [empId, today]);
  if (upd) await db.query('UPDATE attendance SET check_in=$2, site_id=$3, shift_id=$4, in_lat=$5, in_lng=$6, late_minutes=$7, note=$8, method=$9 WHERE id=$1', [upd.id, now, site.id, shiftId, hasGeo ? lat : null, hasGeo ? lng : null, late, note, 'qr']);
  else await db.query('INSERT INTO attendance(employee_id,work_date,site_id,shift_id,check_in,in_lat,in_lng,late_minutes,note) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [empId, today, site.id, shiftId, now, hasGeo ? lat : null, hasGeo ? lng : null, late, note]);
  return { type: 'masuk', time: U.timeStr(now), site: site.name, late, note };
}
module.exports = { punch, PunchError, haversine };
