const Comp = require('./components');
const db = require('./db');
const S = require('./settings');
const TER = require('./ter.json');
const U = require('./util');

const PTKP = { 'TK/0': 54000000, 'TK/1': 58500000, 'TK/2': 63000000, 'TK/3': 67500000, 'K/0': 58500000, 'K/1': 63000000, 'K/2': 67500000, 'K/3': 72000000 };
const TER_CAT = { 'TK/0': 'A', 'TK/1': 'A', 'K/0': 'A', 'TK/2': 'B', 'TK/3': 'B', 'K/1': 'B', 'K/2': 'B', 'K/3': 'C' };
const PASAL17 = [[60000000, 0.05], [250000000, 0.15], [500000000, 0.25], [5000000000, 0.30], [Infinity, 0.35]];

const ptkpOf = e => `${e.marital === 'K' ? 'K' : 'TK'}/${Math.min(3, Math.max(0, e.dependents || 0))}`;
function terRate(cat, gross) {
  let r = 0;
  for (const [lo, rate] of TER[cat]) { if (gross >= lo) r = rate; else break; }
  return r;
}
function progressive(pkp) {
  let tax = 0, prev = 0;
  for (const [lim, rate] of PASAL17) { if (pkp > prev) tax += (Math.min(pkp, lim) - prev) * rate; prev = lim; }
  return Math.floor(tax);
}
function overtimePay(set, kind, hours, base, siteRate) {
  if (!hours) return 0;
  const bko = siteRate != null && Number(siteRate) > 0 ? Number(siteRate) : Number(set.bko_flat_per_shift);
  if (kind === 'BKO' && bko > 0) return Math.round(bko * (hours / 12));
  if (set.overtime_mode === 'statutory') {
    const hr = base / 173;
    const first = Math.min(1, hours), rest = Math.max(0, hours - 1);
    return Math.round(hr * (first * 1.5 + rest * 2));
  }
  return Math.round(Number(set.overtime_flat_per_hour) * hours);
}

// Hitung satu slip. x: field input; ytd: {gross, position_cost, ee, pph} bulan sebelumnya pada tahun yang sama
function calc(x, set, month, ytd) {
  const base = Math.round(x.base_salary);
  const absent_deduction = Math.round(base / Number(set.absence_divisor) * Number(x.absent_days || 0));
  const jpBase = Math.min(base, Number(set.jp_cap)), ksBase = Math.min(base, Number(set.ks_cap));
  const jkk_jkm_er = x.bpjs_tk ? Math.round(base * Number(set.jkk_jkm_rate)) : 0;
  const jp_er = x.bpjs_tk ? Math.round(jpBase * Number(set.jp_er_rate)) : 0;
  const ks_er = x.bpjs_ks ? Math.round(ksBase * Number(set.ks_er_rate)) : 0;
  const allow = Math.round(x.allow_position + x.allow_transport + x.allow_other);
  const pretax = Math.round(x.comp_pretax || 0);
  const gross = base - absent_deduction + allow + Math.round(x.overtime_pay || 0) + Math.round(x.other_addition || 0) + Math.round(x.comp_taxable || 0) + jkk_jkm_er + jp_er + ks_er - pretax;
  const position_cost = Math.min(Math.round(gross * Number(set.position_cost_rate)), Number(set.position_cost_max_month));
  const jht_ee = x.bpjs_tk ? Math.round(base * Number(set.jht_ee_rate)) : 0;
  const jp_ee = x.bpjs_tk ? Math.round(jpBase * Number(set.jp_ee_rate)) : 0;
  const ks_ee = x.bpjs_ks ? Math.round(ksBase * Number(set.ks_ee_rate)) : 0;
  const ptkp = x.ptkp, cat = TER_CAT[ptkp] || 'A';
  const surcharge = (!x.has_npwp && set.npwp_surcharge === '1') ? 1.2 : 1;
  let tax_rate = 0, pph21 = 0;
  if (month === 12) {
    const sy = ytd || { gross: 0, position_cost: 0, ee: 0, pph: 0 };
    const annualGross = sy.gross + gross;
    const annualPC = Math.min(sy.position_cost + position_cost, 6000000);
    const net = annualGross - annualPC - sy.ee - (jht_ee + jp_ee);
    const pkp = Math.max(0, Math.floor((net - (PTKP[ptkp] || 54000000)) / 1000) * 1000);
    pph21 = Math.max(0, Math.round(progressive(pkp) * surcharge) - sy.pph);
    tax_rate = gross ? +(pph21 / gross).toFixed(4) : 0;
  } else {
    tax_rate = terRate(cat, gross);
    pph21 = Math.floor(gross * tax_rate * surcharge);
  }
  const take_home = base - absent_deduction + allow + Math.round(x.overtime_pay || 0) + Math.round(x.other_addition || 0) + Math.round(x.comp_taxable || 0) + Math.round(x.comp_nontax || 0)
    - pretax - Math.round(x.comp_ded || 0) - jht_ee - jp_ee - ks_ee - pph21 - Math.round(x.loan_deduction || 0) - Math.round(x.other_deduction || 0);
  return { absent_deduction, jkk_jkm_er, jp_er, ks_er, gross, position_cost, jht_ee, jp_ee, ks_ee, tax_rate, pph21, take_home, ter_cat: cat };
}

async function ytdFor(employeeId, year, month, periodId) {
  const r = await db.one(`SELECT COALESCE(SUM(i.gross),0) g, COALESCE(SUM(i.position_cost),0) pc, COALESCE(SUM(i.jht_ee+i.jp_ee),0) ee, COALESCE(SUM(i.pph21),0) pph
    FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id
    WHERE i.employee_id=$1 AND p.year=$2 AND p.month<$3 AND p.id<>$4`, [employeeId, year, month, periodId]);
  return { gross: r.g, position_cost: r.pc, ee: r.ee, pph: r.pph };
}

async function createPeriod(year, month) {
  const set = await S.all();
  const [s, e] = U.periodRange(year, month, set.cutoff_day);
  const ex = await db.one('SELECT id FROM payroll_periods WHERE year=$1 AND month=$2', [year, month]);
  if (ex) return ex.id;
  return (await db.one('INSERT INTO payroll_periods(year,month,start_date,end_date) VALUES($1,$2,$3,$4) RETURNING id', [year, month, s, e])).id;
}

// (Re)generate semua slip untuk periode draft; penyesuaian manual dipertahankan.
async function generate(periodId) {
  const set = await S.all();
  const p = await db.one('SELECT * FROM payroll_periods WHERE id=$1', [periodId]);
  if (!p || p.status !== 'draft') throw new Error('Periode sudah final / tidak ditemukan');
  const emps = await db.all(`SELECT e.*, s.name site_name, s.base_wage, s.bko_rate FROM employees e LEFT JOIN sites s ON s.id=e.site_id
    WHERE (e.join_date IS NULL OR e.join_date<=$2) AND (e.active OR (e.resign_date IS NOT NULL AND e.resign_date>=$1))
    ORDER BY e.nik`, [p.start_date, p.end_date]);
  const today = U.todayStr();
  const upto = p.end_date < today ? p.end_date : today;
  const periodDays = U.diffDays(p.start_date, p.end_date) + 1;
  let n = 0;
  for (const e of emps) {
    const old = await db.one('SELECT other_addition,other_deduction,note FROM payroll_items WHERE period_id=$1 AND employee_id=$2', [periodId, e.id]);
    // hari kerja terjadwal & absen
    const sched = await db.all(`SELECT sc.work_date FROM schedules sc JOIN shifts sh ON sh.id=sc.shift_id
      WHERE sc.employee_id=$1 AND sc.work_date BETWEEN $2 AND $3 AND NOT sh.is_off`, [e.id, p.start_date, p.end_date]);
    const att = new Set((await db.all('SELECT work_date FROM attendance WHERE employee_id=$1 AND work_date BETWEEN $2 AND $3 AND check_in IS NOT NULL', [e.id, p.start_date, p.end_date])).map(r => r.work_date));
    const leaves = await db.all(`SELECT lr.start_date,lr.end_date,lt.paid FROM leave_requests lr JOIN leave_types lt ON lt.id=lr.leave_type_id
      WHERE lr.employee_id=$1 AND lr.status='approved' AND lr.start_date<=$3 AND lr.end_date>=$2`, [e.id, p.start_date, p.end_date]);
    let absent = 0;
    for (const sc of sched) {
      if (sc.work_date > upto || att.has(sc.work_date)) continue;
      const lv = leaves.find(l => l.start_date <= sc.work_date && l.end_date >= sc.work_date);
      if (lv && lv.paid) continue;
      absent++;
    }
    // unpaid leave tanpa jadwal tidak dihitung ganda (hanya dari jadwal)
    let base = e.base_salary || e.base_wage || 0;
    // prorata masuk / keluar di tengah periode
    let from = p.start_date, to = p.end_date;
    if (e.join_date && e.join_date > from) from = e.join_date;
    if (e.resign_date && e.resign_date < to) to = e.resign_date;
    if (from !== p.start_date || to !== p.end_date) base = Math.round(base * (U.diffDays(from, to) + 1) / periodDays);
    const ot = await db.all(`SELECT kind, SUM(hours) h FROM overtime_requests WHERE employee_id=$1 AND status='approved' AND work_date BETWEEN $2 AND $3 GROUP BY kind`, [e.id, p.start_date, p.end_date]);
    let otHours = 0, otPay = 0;
    for (const r of ot) { otHours += r.h; otPay += overtimePay(set, r.kind, r.h, e.base_salary || e.base_wage || 0, e.bko_rate); }
    const comp = await Comp.forPeriod(e.id, `${p.year}-${String(p.month).padStart(2, '0')}`, e.base_salary || e.base_wage || 0);
    const loans = await db.all('SELECT * FROM loans WHERE employee_id=$1 AND active', [e.id]);
    const loanDed = loans.reduce((a, l) => a + Math.min(l.monthly, l.total - l.paid), 0);
    const x = {
      base_salary: base, allow_position: e.allow_position, allow_transport: e.allow_transport, allow_other: e.allow_other,
      absent_days: absent, overtime_pay: otPay, other_addition: old?.other_addition || 0, other_deduction: old?.other_deduction || 0,
      comp_taxable: comp.taxable, comp_nontax: comp.nontax, comp_pretax: comp.pretax, comp_ded: comp.ded,
      loan_deduction: loanDed, bpjs_tk: e.bpjs_tk, bpjs_ks: e.bpjs_ks, has_npwp: e.has_npwp, ptkp: ptkpOf(e),
    };
    const y = p.month === 12 ? await ytdFor(e.id, p.year, p.month, periodId) : null;
    const c = calc(x, set, p.month, y);
    await db.query(`INSERT INTO payroll_items(period_id,employee_id,nik,full_name,position,site_name,bank_account,ptkp,ter_cat,base_salary,allow_position,allow_transport,allow_other,
        work_days,absent_days,absent_deduction,overtime_hours,overtime_pay,jkk_jkm_er,jp_er,ks_er,gross,position_cost,jht_ee,jp_ee,ks_ee,tax_rate,pph21,loan_deduction,other_deduction,other_addition,take_home,note,comp_taxable,comp_nontax,comp_pretax,comp_ded,comp_detail)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38)
      ON CONFLICT(period_id,employee_id) DO UPDATE SET nik=EXCLUDED.nik,full_name=EXCLUDED.full_name,position=EXCLUDED.position,site_name=EXCLUDED.site_name,bank_account=EXCLUDED.bank_account,
        ptkp=EXCLUDED.ptkp,ter_cat=EXCLUDED.ter_cat,base_salary=EXCLUDED.base_salary,allow_position=EXCLUDED.allow_position,allow_transport=EXCLUDED.allow_transport,allow_other=EXCLUDED.allow_other,
        work_days=EXCLUDED.work_days,absent_days=EXCLUDED.absent_days,absent_deduction=EXCLUDED.absent_deduction,overtime_hours=EXCLUDED.overtime_hours,overtime_pay=EXCLUDED.overtime_pay,
        jkk_jkm_er=EXCLUDED.jkk_jkm_er,jp_er=EXCLUDED.jp_er,ks_er=EXCLUDED.ks_er,gross=EXCLUDED.gross,position_cost=EXCLUDED.position_cost,jht_ee=EXCLUDED.jht_ee,jp_ee=EXCLUDED.jp_ee,ks_ee=EXCLUDED.ks_ee,
        tax_rate=EXCLUDED.tax_rate,pph21=EXCLUDED.pph21,loan_deduction=EXCLUDED.loan_deduction,take_home=EXCLUDED.take_home,comp_taxable=EXCLUDED.comp_taxable,comp_nontax=EXCLUDED.comp_nontax,comp_pretax=EXCLUDED.comp_pretax,comp_ded=EXCLUDED.comp_ded,comp_detail=EXCLUDED.comp_detail`,
      [periodId, e.id, e.nik, e.full_name, e.position, e.site_name || '', e.bank_account, x.ptkp, c.ter_cat, base, e.allow_position, e.allow_transport, e.allow_other,
        sched.length, absent, c.absent_deduction, otHours, otPay, c.jkk_jkm_er, c.jp_er, c.ks_er, c.gross, c.position_cost, c.jht_ee, c.jp_ee, c.ks_ee, c.tax_rate, c.pph21,
        loanDed, x.other_deduction, x.other_addition, c.take_home, old?.note || '', comp.taxable, comp.nontax, comp.pretax, comp.ded, JSON.stringify(comp.detail)]);
    n++;
  }
  // buang slip pegawai yang tidak lagi memenuhi syarat
  await db.query('DELETE FROM payroll_items WHERE period_id=$1 AND employee_id<>ALL($2::int[])', [periodId, emps.map(e => e.id)]);
  return n;
}

// Edit manual satu slip lalu hitung ulang.
async function updateItem(itemId, f) {
  const set = await S.all();
  const it = await db.one('SELECT i.*, p.month, p.year, p.status, e.bpjs_tk, e.bpjs_ks, e.has_npwp FROM payroll_items i JOIN payroll_periods p ON p.id=i.period_id JOIN employees e ON e.id=i.employee_id WHERE i.id=$1', [itemId]);
  if (!it || it.status !== 'draft') throw new Error('Slip tidak dapat diubah');
  const n = (v, d) => (v === undefined || v === '' ? d : Number(v) || 0);
  const x = {
    base_salary: it.base_salary, allow_position: n(f.allow_position, it.allow_position), allow_transport: n(f.allow_transport, it.allow_transport),
    allow_other: n(f.allow_other, it.allow_other), absent_days: n(f.absent_days, it.absent_days), overtime_pay: n(f.overtime_pay, it.overtime_pay),
    other_addition: n(f.other_addition, it.other_addition), other_deduction: n(f.other_deduction, it.other_deduction), loan_deduction: n(f.loan_deduction, it.loan_deduction),
    comp_taxable: it.comp_taxable, comp_nontax: it.comp_nontax, comp_pretax: it.comp_pretax, comp_ded: it.comp_ded,
    bpjs_tk: it.bpjs_tk, bpjs_ks: it.bpjs_ks, has_npwp: it.has_npwp, ptkp: it.ptkp,
  };
  const y = it.month === 12 ? await ytdFor(it.employee_id, it.year, it.month, it.period_id) : null;
  const c = calc(x, set, it.month, y);
  await db.query(`UPDATE payroll_items SET allow_position=$2,allow_transport=$3,allow_other=$4,absent_days=$5,absent_deduction=$6,overtime_pay=$7,other_addition=$8,other_deduction=$9,loan_deduction=$10,
    jkk_jkm_er=$11,jp_er=$12,ks_er=$13,gross=$14,position_cost=$15,jht_ee=$16,jp_ee=$17,ks_ee=$18,tax_rate=$19,pph21=$20,take_home=$21,note=$22 WHERE id=$1`,
    [itemId, x.allow_position, x.allow_transport, x.allow_other, x.absent_days, c.absent_deduction, x.overtime_pay, x.other_addition, x.other_deduction, x.loan_deduction,
      c.jkk_jkm_er, c.jp_er, c.ks_er, c.gross, c.position_cost, c.jht_ee, c.jp_ee, c.ks_ee, c.tax_rate, c.pph21, c.take_home, f.note ?? it.note]);
}

async function finalize(periodId) {
  const p = await db.one('SELECT * FROM payroll_periods WHERE id=$1', [periodId]);
  if (!p || p.status !== 'draft') throw new Error('Periode tidak dapat difinalkan');
  const items = await db.all('SELECT employee_id, loan_deduction FROM payroll_items WHERE period_id=$1 AND loan_deduction>0', [periodId]);
  for (const it of items) {
    let left = it.loan_deduction;
    for (const l of await db.all('SELECT * FROM loans WHERE employee_id=$1 AND active ORDER BY id', [it.employee_id])) {
      if (left <= 0) break;
      const pay = Math.min(left, l.monthly, l.total - l.paid);
      await db.query('UPDATE loans SET paid=paid+$2, active=(paid+$2<total) WHERE id=$1', [l.id, pay]);
      left -= pay;
    }
  }
  await db.query("UPDATE payroll_periods SET status='final', finalized_at=now() WHERE id=$1", [periodId]);
}

module.exports = { calc, generate, updateItem, finalize, createPeriod, ptkpOf, terRate, progressive, overtimePay, PTKP, TER_CAT };
