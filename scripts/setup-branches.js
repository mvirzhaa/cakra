// Membuat cabang bawaan dan menempatkan lokasi (idempoten). Dapat diubah di menu Admin > Cabang.
const db = require('../src/db');
const MAP = {
  PUSAT: ['Kantor Pusat', ['HO']],
  JKT: ['Cabang Jakarta', ['jakarta-1', 'jakarta-2']],
  BDB: ['Cabang Bodebek', ['bogor', 'depok', 'bekasi', 'limus', 'POSH']],
  BTN: ['Cabang Banten', ['tangerang', 'serang', 'pandeglang', 'malingping']],
  JBR: ['Cabang Jawa Barat', ['bandung', 'cirebon', 'majalengka', 'indramayu']],
  SPN: ['Cabang Spanset', ['pt-spanset-indonesia']],
};
async function run() {
  for (const [code, [name, sites]] of Object.entries(MAP)) {
    const b = await db.one('INSERT INTO branches(code,name) VALUES($1,$2) ON CONFLICT(code) DO UPDATE SET name=branches.name RETURNING id', [code, name]);
    await db.query('UPDATE sites SET branch_id=$1 WHERE code=ANY($2) AND branch_id IS NULL', [b.id, sites]);
  }
}
module.exports = { run };
if (require.main === module) run().then(() => db.pool.end()).catch(e => { console.error(e); process.exit(1); });
