const bcrypt = require('bcryptjs'), crypto = require('crypto');
const db = require('../src/db');
(async () => {
  const shifts = [['P', 'Shift 1 (Pagi)', '08:00', '20:00', false, '#1f7a4d', 1], ['M', 'Shift 2 (Malam)', '20:00', '08:00', false, '#3b4a9c', 2],
    ['NS', 'Non-Shift (Kantor)', '08:00', '17:00', false, '#0f4c81', 3], ['L', 'Libur', '00:00', '00:00', true, '#9aa5b1', 4]];
  for (const s of shifts) await db.query('INSERT INTO shifts(code,name,start_time,end_time,is_off,color,sort_order) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(code) DO NOTHING', s);
  const lt = [['Cuti Tahunan', 12, true, 0], ['Sakit (dengan surat dokter)', null, true, 0], ['Izin (tidak dibayar)', null, false, 0], ['Cuti Menikah', 3, true, 0], ['Cuti Melahirkan', 90, true, 0], ['Cuti Duka (keluarga inti)', 2, true, 0]];
  for (const l of lt) await db.query('INSERT INTO leave_types(name,annual_quota,paid,min_tenure_months) VALUES($1,$2,$3,$4) ON CONFLICT(name) DO NOTHING', l);
  const pass = process.env.ADMIN_PASSWORD || 'admin12345';
  await db.query(`INSERT INTO users(username,password_hash,role,must_change) VALUES('admin',$1,'superadmin',true) ON CONFLICT(username) DO NOTHING`, [await bcrypt.hash(pass, 10)]);
  if (!(await db.one('SELECT 1 FROM sites LIMIT 1'))) await db.query('INSERT INTO sites(code,name,region,qr_secret) VALUES($1,$2,$3,$4)', ['HO', 'Kantor Pusat (HO)', 'Pusat', crypto.randomBytes(24).toString('hex')]);
  console.log('Seed selesai. Login awal: admin /', pass, '(wajib diganti saat login pertama)');
  await db.pool.end();
})().catch(e => { console.error(e); process.exit(1); });
