const db = require('./db');
// Komponen gaji tambahan untuk satu pegawai pada bulan periode (ym = 'YYYY-MM')
async function forPeriod(employeeId, ym, base) {
  const rows = await db.all(`SELECT ec.amount, ec.note, c.code, c.name, c.kind, c.taxable, c.default_amount, c.percent_base
    FROM employee_components ec JOIN pay_components c ON c.id=ec.component_id
    WHERE ec.employee_id=$1 AND c.active AND ec.start_ym<=$2 AND (ec.end_ym IS NULL OR ec.end_ym>=$2) ORDER BY c.kind, c.code`, [employeeId, ym]);
  const out = { taxable: 0, nontax: 0, pretax: 0, ded: 0, detail: [] };
  for (const r of rows) {
    let amt = r.amount != null ? Number(r.amount) : Number(r.default_amount) > 0 ? Number(r.default_amount) : Math.round(Number(base) * Number(r.percent_base) / 100);
    if (!(amt > 0)) continue;
    if (r.kind === 'earning') { if (r.taxable) out.taxable += amt; else out.nontax += amt; }
    else if (r.taxable) out.pretax += amt; else out.ded += amt;
    out.detail.push({ code: r.code, name: r.name, kind: r.kind, taxable: r.taxable, amount: amt });
  }
  return out;
}
module.exports = { forPeriod };
