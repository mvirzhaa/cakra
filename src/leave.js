const db = require('./db'), U = require('./util');
async function balances(empId, year = Number(U.todayStr().slice(0, 4))) {
  const e = await db.one('SELECT join_date FROM employees WHERE id=$1', [empId]);
  const tenure = e?.join_date ? U.monthsBetween(e.join_date, U.todayStr()) : 0;
  const types = await db.all('SELECT * FROM leave_types WHERE active ORDER BY id');
  const used = await db.all(`SELECT leave_type_id, SUM(days) d FROM leave_requests WHERE employee_id=$1 AND status IN ('approved','pending') AND EXTRACT(year FROM start_date)=$2 GROUP BY 1`, [empId, year]);
  const um = Object.fromEntries(used.map(r => [r.leave_type_id, r.d]));
  return types.map(t => ({ ...t, used: um[t.id] || 0, eligible: tenure >= t.min_tenure_months, remaining: t.annual_quota == null ? null : Math.max(0, t.annual_quota - (um[t.id] || 0)) }));
}
async function submit(empId, f) {
  const { leave_type_id, start_date, end_date, reason } = f;
  if (!start_date || !end_date || end_date < start_date) throw new Error('Rentang tanggal tidak valid.');
  const days = U.diffDays(start_date, end_date) + 1;
  if (days > 60) throw new Error('Rentang cuti terlalu panjang.');
  const b = (await balances(empId, Number(start_date.slice(0, 4)))).find(x => x.id === Number(leave_type_id));
  if (!b) throw new Error('Jenis cuti tidak ditemukan.');
  if (!b.eligible) throw new Error(`${b.name} baru dapat diambil setelah masa kerja ${b.min_tenure_months} bulan.`);
  if (b.remaining != null && days > b.remaining) throw new Error(`Sisa jatah ${b.name} hanya ${b.remaining} hari.`);
  const clash = await db.one(`SELECT 1 FROM leave_requests WHERE employee_id=$1 AND status IN ('pending','approved') AND start_date<=$3 AND end_date>=$2`, [empId, start_date, end_date]);
  if (clash) throw new Error('Sudah ada pengajuan cuti pada rentang tanggal tersebut.');
  return (await db.one('INSERT INTO leave_requests(employee_id,leave_type_id,start_date,end_date,days,reason) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [empId, leave_type_id, start_date, end_date, days, String(reason || '').slice(0, 500)])).id;
}
module.exports = { balances, submit };
