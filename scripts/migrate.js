const fs = require('fs'), path = require('path');
const db = require('../src/db');
(async () => {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY)');
  const dir = path.join(__dirname, '..', 'migrations');
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (await db.one('SELECT 1 FROM schema_migrations WHERE name=$1', [f])) continue;
    await db.query(fs.readFileSync(path.join(dir, f), 'utf8'));
    await db.query('INSERT INTO schema_migrations(name) VALUES($1)', [f]);
    console.log('migrasi:', f);
  }
  await db.pool.end();
})().catch(e => { console.error(e); process.exit(1); });
