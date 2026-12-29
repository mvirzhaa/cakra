const { Pool, types } = require('pg');
require('dotenv').config();
types.setTypeParser(1082, v => v);            // DATE -> 'YYYY-MM-DD'
types.setTypeParser(1700, v => parseFloat(v)); // NUMERIC
types.setTypeParser(20, v => parseInt(v, 10)); // BIGINT
const pool = new Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://cakra:cakra@localhost:5432/cakra',
  options: '-c TimeZone=Asia/Jakarta',
});
module.exports = {
  pool,
  query: (t, p) => pool.query(t, p),
  all: async (t, p) => (await pool.query(t, p)).rows,
  one: async (t, p) => (await pool.query(t, p)).rows[0] || null,
};
