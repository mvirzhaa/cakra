const TZ = 'Asia/Jakarta';
const idr = n => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const num = n => Math.round(Number(n) || 0).toLocaleString('id-ID');
const MONTHS = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const DAYS = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
function todayStr(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function timeStr(d) {
  if (!d) return '';
  return new Intl.DateTimeFormat('id-ID', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d)).replace('.', ':');
}
function parseD(s) { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
function fmt(dt) { return dt.toISOString().slice(0, 10); }
function addDays(s, n) { const d = parseD(s); d.setUTCDate(d.getUTCDate() + n); return fmt(d); }
function diffDays(a, b) { return Math.round((parseD(b) - parseD(a)) / 86400000); }
function dmy(s) { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return `${d}/${m}/${y}`; }
function longDate(s) { if (!s) return ''; const d = parseD(s); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
function dayName(s) { return DAYS[parseD(s).getUTCDay()]; }
function dateRange(a, b) { const out = []; for (let d = a; d <= b; d = addDays(d, 1)) out.push(d); return out; }
function monthsBetween(a, b) {
  const x = parseD(a), y = parseD(b);
  let m = (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth();
  if (y.getUTCDate() < x.getUTCDate()) m--;
  return Math.max(0, m);
}
// periode gaji: cutoff_day=21 -> 21 bulan sebelumnya s.d. 20 bulan berjalan
function periodRange(year, month, cutoff) {
  cutoff = Number(cutoff) || 1;
  const pad = n => String(n).padStart(2, '0');
  if (cutoff <= 1) {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return [`${year}-${pad(month)}-01`, `${year}-${pad(month)}-${pad(last)}`];
  }
  const py = month === 1 ? year - 1 : year, pm = month === 1 ? 12 : month - 1;
  return [`${py}-${pad(pm)}-${pad(cutoff)}`, `${year}-${pad(month)}-${pad(cutoff - 1)}`];
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROLE_LABEL = { superadmin: 'Super Admin', admin: 'Admin Cabang', hr: 'HR', finance: 'Keuangan', manager: 'Manager', danru: 'Danru', pegawai: 'Pegawai' };
module.exports = { idr, num, MONTHS, DAYS, todayStr, timeStr, parseD, fmt, addDays, diffDays, dmy, longDate, dayName, dateRange, monthsBetween, periodRange, esc, ROLE_LABEL, TZ };
