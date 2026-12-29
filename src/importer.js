const ExcelJS = require('exceljs');
const bcrypt = require('bcryptjs'), crypto = require('crypto');
const db = require('./db');

const WAGE = { 'jakarta 1': 5730000, 'jakarta 2': 5730000, tangerang: 5730000, limus: 5523000, bogor: 5523000, depok: 5523000, bekasi: 6000000, bandung: 4738000,
  serang: 4666000, pandeglang: 4666000, malingping: 4666000, cirebon: 3500000, majalengka: 3500000, indramayu: 3500000, 'pt spanset indonesia': 5950000 };
const val = c => { const v = c?.value; if (v == null) return ''; if (typeof v === 'object') return v.text ?? v.result ?? (v instanceof Date ? v : ''); return v; };
const str = c => String(val(c) instanceof Date ? '' : val(c)).trim();
const dt = c => { const v = val(c); if (v instanceof Date) return v.toISOString().slice(0, 10); if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10); return null; };
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'lokasi';
const pw = () => crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, 'x').slice(0, 8);

function roleFor(position) {
  const p = position.toLowerCase();
  if (/hr|hrd/.test(p) && p.length < 12) return 'hr';
  if (/keuangan|finance/.test(p)) return 'finance';
  if (/direktur|manager/.test(p)) return 'manager';
  if (/danru|chief/.test(p)) return 'danru';
  return 'pegawai';
}
function normPosition(p) {
  const t = p.trim();
  if (/^security$/i.test(t)) return 'Anggota Security';
  return t;
}

// Baca format "DATA KARYAWAN" (kolom B NIK, C nama, D jabatan, F wilayah, G status, H kawin, I anak, J tmp lahir, K tgl lahir, M tgl masuk, N alamat, O KTP, P HP, Q rek, R BPJS TK, S BPJS KES, T ibu)
async function importEmployees(buf) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  const ws = wb.worksheets[0];
  const result = { created: 0, updated: 0, skipped: 0, credentials: [], errors: [] };
  for (let r = 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const nik = str(row.getCell('B')).replace(/\.0$/, '');
    if (!/^\d{8,}$/.test(nik)) continue;
    const name = str(row.getCell('C'));
    if (!name) { result.skipped++; continue; }
    try {
      const position = normPosition(str(row.getCell('D')) || 'Anggota Security');
      let siteName = str(row.getCell('F')) || 'Kantor Pusat';
      const isPusat = /^pusat$/i.test(siteName);
      const code = isPusat ? 'HO' : slug(siteName);
      const label = isPusat ? 'Kantor Pusat (HO)' : /^pt /i.test(siteName) ? siteName : `PT 3M ${siteName}`;
      let site = await db.one('SELECT id FROM sites WHERE code=$1', [code]);
      if (!site) site = await db.one('INSERT INTO sites(code,name,client,region,base_wage,qr_secret) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',
        [code, label, isPusat ? '' : label.replace(/ \w+$/, ''), siteName, WAGE[siteName.toLowerCase()] || 0, crypto.randomBytes(24).toString('hex')]);
      const marital = /^k$/i.test(str(row.getCell('H'))) ? 'K' : 'TK';
      const dep = Math.min(3, parseInt(str(row.getCell('I')), 10) || 0);
      const f = {
        full_name: name, position, grp: /direktur|manager|hr|keuangan|admin/i.test(position) ? 'staff' : 'security', site_id: site.id,
        work_status: /^t$/i.test(str(row.getCell('G'))) ? 'PKWTT' : 'PKWT', marital, dependents: marital === 'K' ? dep : 0,
        birth_place: str(row.getCell('J')), birth_date: dt(row.getCell('K')), join_date: dt(row.getCell('M')), address: str(row.getCell('N')),
        ktp_no: str(row.getCell('O')), phone: str(row.getCell('P')), bank_account: str(row.getCell('Q')), bpjs_tk_no: str(row.getCell('R')), bpjs_ks_no: str(row.getCell('S')), mother_name: str(row.getCell('T')),
      };
      f.bpjs_tk = !!f.bpjs_tk_no; f.bpjs_ks = !!f.bpjs_ks_no;
      const ex = await db.one('SELECT id FROM employees WHERE nik=$1', [nik]);
      let id;
      if (ex) {
        id = ex.id;
        // Pembaruan hanya data pribadi/administrasi; penempatan lokasi, jabatan, PTKP, dan status BPJS yang sudah diatur tidak ditimpa.
        await db.query(`UPDATE employees SET full_name=$2,work_status=$3,birth_place=$4,birth_date=$5,join_date=$6,address=$7,ktp_no=$8,phone=$9,bank_account=$10,bpjs_tk_no=$11,bpjs_ks_no=$12,mother_name=$13 WHERE id=$1`,
          [id, f.full_name, f.work_status, f.birth_place, f.birth_date, f.join_date, f.address, f.ktp_no, f.phone, f.bank_account, f.bpjs_tk_no, f.bpjs_ks_no, f.mother_name]);
        result.updated++;
      } else {
        id = (await db.one(`INSERT INTO employees(nik,full_name,position,grp,site_id,work_status,marital,dependents,birth_place,birth_date,join_date,address,ktp_no,phone,bank_account,bpjs_tk_no,bpjs_ks_no,mother_name,bpjs_tk,bpjs_ks)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`,
          [nik, f.full_name, f.position, f.grp, f.site_id, f.work_status, f.marital, f.dependents, f.birth_place, f.birth_date, f.join_date, f.address, f.ktp_no, f.phone, f.bank_account, f.bpjs_tk_no, f.bpjs_ks_no, f.mother_name, f.bpjs_tk, f.bpjs_ks])).id;
        result.created++;
      }
      if (!(await db.one('SELECT 1 FROM users WHERE employee_id=$1', [id]))) {
        const p = pw();
        await db.query('INSERT INTO users(username,password_hash,role,employee_id,must_change) VALUES($1,$2,$3,$4,true) ON CONFLICT(username) DO NOTHING', [nik, await bcrypt.hash(p, 10), roleFor(position), id]);
        result.credentials.push({ nik, name, password: p, role: roleFor(position) });
      }
    } catch (e) { result.errors.push(`Baris ${r} (${nik}): ${e.message}`); }
  }
  return result;
}
module.exports = { importEmployees, pw, roleFor };
