// Memuat data perusahaan dari berkas Excel (data karyawan, gaji, rekap POSH) + timesheet 3M/Spanset.
// Pakai: node scripts/load-company-data.js "<folder berisi file Excel>"
const fs = require('fs'), path = require('path'), XLSX = require('xlsx'), ExcelJS = require('exceljs');
const db = require('../src/db'), U = require('../src/util'), S = require('../src/settings');
const { importEmployees } = require('../src/importer');
const P = require('../src/payroll');
const dir = process.argv[2];
if (!dir) { console.error('Sebutkan folder data.'); process.exit(1); }
const find = (...names) => { for (const n of names) { const f = path.join(dir, n); if (fs.existsSync(f)) return f; } throw new Error('Berkas tidak ditemukan: ' + names[0]); };
const norm = s => String(s || '').toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const serial = n => (typeof n === 'number' && n > 40000 ? U.fmt(new Date(Date.UTC(1899, 11, 30) + n * 86400000)) : null);
const CYC = { '6': 'PPMMLL', '8': 'PPMMMMLL', '4': 'PMLL', '3x1': 'PPPL' };

function gen(cycle, phase, from, to) {
  const out = []; let i = 0;
  for (let d = from; d <= to; d = U.addDays(d, 1), i++) out.push({ date: d, code: cycle[(phase + i) % cycle.length] });
  return out;
}
const work = days => days.filter(d => d.code !== 'L');
function bestPhase(cycle, from, to, target) {
  let best = 0, bd = 1e9;
  for (let p = 0; p < cycle.length; p++) { const d = Math.abs(work(gen(cycle, p, from, to)).length - target); if (d < bd) { bd = d; best = p; } }
  return best;
}
// samakan jumlah shift dengan target; kelebihan -> libur di ujung, kekurangan -> BKO (atau shift biasa)
function reconcile(days, target, asNormal) {
  if (target == null) return days;
  const w = work(days);
  if (w.length > target) w.slice(target).forEach(d => { d.code = 'L'; });
  else if (w.length < target) {
    const offs = days.filter(d => d.code === 'L'), need = Math.min(target - w.length, offs.length), step = Math.max(1, Math.floor(offs.length / (need || 1)));
    for (let k = 0, j = 1; k < need; k++, j += step) { const d = offs[Math.min(j, offs.length - 1) % offs.length]; if (d.code !== 'L') { j++; k--; continue; } d.code = 'P'; d.bko = !asNormal; }
  }
  return days;
}
function addBko(days, n) {
  const offs = days.filter(d => d.code === 'L' && !d.bko), step = Math.max(1, Math.floor(offs.length / (n || 1)));
  for (let k = 0, j = 1; k < n && offs.length; k++, j += step) { const d = offs[Math.min(j, offs.length - 1)]; d.code = 'P'; d.bko = true; }
}

(async () => {
  const set = await S.all();
  // 1. pegawai + akun
  const r = await importEmployees(fs.readFileSync(find('DATA KARYAWAN CMB.xlsx')));
  console.log(`Pegawai: baru ${r.created}, diperbarui ${r.updated}`);
  if (r.credentials.length) { fs.writeFileSync('kredensial-awal.csv', 'nik,nama,role,kata_sandi_awal\n' + r.credentials.map(c => [c.nik, `"${c.name}"`, c.role, c.password].join(',')).join('\n') + '\n', { mode: 0o600 }); console.log('Kredensial awal -> kredensial-awal.csv'); }
  const emps = await db.all('SELECT id,nik,full_name,site_id FROM employees');
  const byNik = Object.fromEntries(emps.map(e => [e.nik, e])); const byName = {}; emps.forEach(e => { (byName[norm(e.full_name)] ||= []).push(e); });
  const siteBy = Object.fromEntries((await db.all('SELECT id,code FROM sites')).map(s => [s.code, s.id]));
  const shifts = Object.fromEntries((await db.all('SELECT * FROM shifts')).map(s => [s.code, s]));
  const findEmp = (name, siteId) => { const l = byName[norm(name)] || []; return l.find(e => e.site_id === siteId) || l[0] || [...Object.values(byName)].flat().find(e => norm(e.full_name).startsWith(norm(name))); };

  // 2. POSH dari rekap (jabatan, keterangan)
  const poshSite = (await db.one(`INSERT INTO sites(code,name,client,region,base_wage,qr_secret) VALUES('POSH','POSH Sentra Bisnis Harapan Indah','POSH Sentra Bisnis Harapan Indah','Bekasi',2850000,md5(random()::text)) ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name RETURNING id`)).id;
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(find('rekap absen POSH.xlsx')); const ws = wb.worksheets[0];
  const posh = [];
  ws.eachRow(row => {
    const v = row.values.slice(1).map(x => (x && x.text) || x); const nik = String(v[1] || '').trim();
    if (/^\d{10}$/.test(nik) && v[2]) posh.push({ nik, name: String(v[2]).trim(), jab: String(v[3] || '').trim(), rek: String(v[4] || '').trim(), ket: String(v[5] || '').toLowerCase() + ' ' + String(v[6] || '').toLowerCase() });
    else if (typeof v[0] === 'number' && v[2] && /anggota/i.test(String(v[3]))) posh.push({ nik: null, name: String(v[2]).trim(), jab: 'ANGGOTA', rek: '', ket: String(v[5] || '').toLowerCase() + ' ' + String(v[6] || '').toLowerCase() });
  });
  // 3. gaji, kontrak dari sheet ALL
  const gwb = XLSX.readFile(find('GAJI NOVEMBER 2026.xls')); const rows = XLSX.utils.sheet_to_json(gwb.Sheets['ALL'], { header: 1, defval: '' });
  let nSal = 0, nCon = 0;
  for (const g of rows.slice(8)) {
    const name = String(g[3] || '').trim(); if (!name || typeof g[0] !== 'number') continue;
    const e = (g[1] && byNik[String(Math.round(g[1]))]) || findEmp(name); if (!e) continue;
    const [nm, npwp, tk, ks] = [name, g[11] === 'Y', g[12] === 'Y', g[13] === 'Y'];
    const pt = /^(TK|K)\/([0-3])$/.exec(String(g[17] || '').trim());
    if (pt) await db.query('UPDATE employees SET marital=$2, dependents=$3 WHERE id=$1', [e.id, pt[1], +pt[2]]);
    await db.query('UPDATE employees SET base_salary=$2, allow_position=$3, allow_transport=$4, has_npwp=$5, bpjs_tk=$6, bpjs_ks=$7, bank_account=COALESCE(NULLIF($8,\'\'),bank_account) WHERE id=$1',
      [e.id, Math.round(g[25] || 0), Math.round(g[26] || 0), Math.round(g[27] || 0), npwp, tk, ks, String(g[4] || '').trim()]); nSal++;
    const [s, en] = [serial(g[21]), serial(g[22])];
    if (s && en && en >= s && !(await db.one('SELECT 1 FROM contracts WHERE employee_id=$1', [e.id]))) { await db.query('INSERT INTO contracts(employee_id,number,start_date,end_date,salary,note) VALUES($1,$2,$3,$4,$5,$6)', [e.id, '', s, en, Math.round(g[25] || 0), 'Dari berkas gaji Nov 2026']); nCon++; }
  }
  console.log(`Gaji/BPJS/NPWP: ${nSal} pegawai, kontrak: ${nCon}`);
  // pegawai tanpa baris gaji: kontrak PKWT HR (Supriatin) dari draft PKWT
  const sup = byNik['2026000145']; if (sup) await db.query(`INSERT INTO contracts(employee_id,number,start_date,end_date,salary,note) SELECT $1,'146/PKWT/CMB-HRD/X/2026','2026-10-05','2026-12-20',5500000,'Draft PKWT' WHERE NOT EXISTS (SELECT 1 FROM contracts WHERE employee_id=$1 AND number<>'')`, [sup.id]);

  // 4. Tetapkan lokasi POSH + jabatan
  const poshEmp = [];
  for (const p of posh) {
    if (!p.nik) p.nik = 'TMP-' + norm(p.name).replace(/ /g, '').toUpperCase().slice(0, 12);   // NIK sementara
    let e = byNik[p.nik];
    if (!e) { // tidak ada di data karyawan (mis. sudah resign): buat sebagai nonaktif
      const id = (await db.one(`INSERT INTO employees(nik,full_name,position,site_id,work_status,join_date,bank_account,active) VALUES($1,$2,'Anggota Security',$3,'PKWT','2026-10-21',$4,false) RETURNING id`, [p.nik, p.name, poshSite, p.rek])).id;
      e = { id, nik: p.nik, full_name: p.name }; byNik[p.nik] = e;
    }
    if (!e) continue;
    const jab = /chief/i.test(p.jab) ? 'Chief' : /danru/i.test(p.jab) ? 'Danru' : 'Anggota Security';
    await db.query('UPDATE employees SET site_id=$2, position=$3 WHERE id=$1', [e.id, poshSite, jab]);
    if (jab !== 'Anggota Security') await db.query(`UPDATE users SET role='danru' WHERE employee_id=$1 AND role='pegawai'`, [e.id]);
    poshEmp.push({ ...p, id: e.id });
  }
  console.log('POSH:', poshEmp.length, 'petugas');

  // 5. jadwal + presensi + BKO
  const ts = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'timesheet-nov2026.json'), 'utf8'));
  const [pFrom, pTo] = ts.period; const plan = [];
  for (const st of ts.sites) {
    const sid = siteBy[st.code]; if (!sid) { console.log('! lokasi tidak ada:', st.code); continue; }
    for (const row of st.rows) {
      const [name, a, b, c, d] = row; let cycleKey = st.cycle, phase, jml, opt;
      if (st.cycle) { phase = a; jml = b; opt = c || {}; } else { cycleKey = a; phase = b; jml = c; opt = d || {}; }
      const e = findEmp(name, sid); if (!e) { console.log('! pegawai tidak ketemu:', name); continue; }
      const cycle = CYC[cycleKey]; let from = opt.start || pFrom, to = opt.end || pTo;
      if (phase == null) phase = bestPhase(cycle, from, to, jml);
      else if (opt.start) phase = bestPhase(cycle, from, to, jml);
      const toGen = st.extendTo || to; let days = gen(cycle, phase, from, toGen);
      if (opt.bko) { days.forEach(x => { if (opt.bko.includes(x.date)) { x.code = 'P'; x.bko = true; } }); }
      else if (jml != null) { const head = days.filter(x => x.date <= to); reconcile(head, jml, false); }
      if (e.site_id !== sid) await db.query('UPDATE employees SET site_id=$2 WHERE id=$1', [e.id, sid]);
      plan.push({ emp: e, sid, days, resign: opt.resign ? to : null });
    }
  }
  // POSH: pola 6 hari, fase bergantian, target dari rekap
  poshEmp.forEach((p, i) => {
    const e = byNik[p.nik]; const emp = emps.find(x => x.id === e.id) || { id: e.id };
    const dbE = e; const joinRow = null;
    const full = /full absen/.test(p.ket), m = /(\d+)\s*hari kerja/.exec(p.ket), bko = Number((/(\d+)\s*bko/.exec(p.ket) || [])[1] || 0), resign = /resign/.test(p.ket);
    plan.push({ poshRow: { full, n: m ? +m[1] : null, bko, resign, idx: i }, emp: dbE, sid: poshSite });
  });
  await db.query('DELETE FROM schedules WHERE work_date BETWEEN $1 AND $2 AND employee_id=ANY($3::int[])', [pFrom, '2026-12-31', [...new Set(plan.map(p => p.emp.id))]]);
  const cycle6 = CYC['6']; let nSch = 0, nAtt = 0, nBko = 0; const today = U.todayStr();
  for (const p of plan) {
    let days = p.days, resignDate = p.resign;
    if (p.poshRow) {
      const pr = p.poshRow, jd = (await db.one('SELECT join_date FROM employees WHERE id=$1', [p.emp.id])).join_date || pFrom;
      const from = jd > pFrom ? jd : pFrom; let to = pTo;
      const phase = pr.n && !pr.full ? bestPhase(cycle6, from, to, pr.n) : (pr.idx % 6);
      days = gen(cycle6, phase, from, to);
      if (pr.n && !pr.full) { reconcile(days, pr.n, true); if (pr.resign) { const w = work(days), last = w[w.length - 1]; if (last) { to = last.date; days = days.filter(d => d.date <= to); resignDate = to; } } }
      if (pr.bko) addBko(days, pr.bko);
    }
    if (resignDate) await db.query('UPDATE employees SET active=false, resign_date=$2, resign_note=$3 WHERE id=$1', [p.emp.id, resignDate, 'Resign (rekap absen Nov 2026)']), await db.query('UPDATE users SET active=false WHERE employee_id=$1', [p.emp.id]);
    for (const d of days) {
      const sh = shifts[d.code]; if (!sh) continue;
      await db.query('INSERT INTO schedules(work_date,employee_id,shift_id,site_id,is_bko,note) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(work_date,employee_id) DO UPDATE SET shift_id=EXCLUDED.shift_id,is_bko=EXCLUDED.is_bko', [d.date, p.emp.id, sh.id, p.sid, !!d.bko, d.bko ? 'BKO / penebalan' : '']); nSch++;
      if (d.code === 'L' || d.date > today) continue;
      const ci = new Date(`${d.date}T${sh.start_time}:00+07:00`), co = new Date(`${d.date}T${sh.end_time}:00+07:00`); if (co <= ci) co.setDate(co.getDate() + 1);
      await db.query(`INSERT INTO attendance(employee_id,work_date,site_id,shift_id,check_in,check_out,method,note) VALUES($1,$2,$3,$4,$5,$6,'manual','Impor rekap timesheet (hadir penuh)') ON CONFLICT(employee_id,work_date) DO NOTHING`, [p.emp.id, d.date, p.sid, sh.id, ci, co]); nAtt++;
      if (d.bko) { await db.query(`INSERT INTO overtime_requests(employee_id,work_date,kind,shift_id,start_time,end_time,hours,reason,status) VALUES($1,$2,'BKO',$3,$4,$5,12,'BKO / penebalan (rekap timesheet)','approved') ON CONFLICT DO NOTHING`, [p.emp.id, d.date, sh.id, sh.start_time, sh.end_time]); nBko++; }
    }
  }
  console.log(`Jadwal: ${nSch} sel, presensi: ${nAtt}, BKO: ${nBko}`);
  await S.save({ bko_flat_per_shift: '110000' });   // "BKO dibayar Rp 110.000" (rekap POSH)
  // 6. gaji periode Nov 2026
  const pid = await P.createPeriod(2026, 11); const n = await P.generate(pid);
  console.log(`Periode gaji Nov 2026: ${n} slip (draft)`);
  await require("./setup-branches").run();
  await db.pool.end();
})().catch(e => { console.error(e); process.exit(1); });
