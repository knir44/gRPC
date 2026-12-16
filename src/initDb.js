const fs = require('fs');
const path = require('path');
const pool = require('./db');

(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'sql', 'init.sql'), 'utf8');
  await pool.query(sql);
  console.log('Table "todos" is ready.');
  await pool.end();
})().catch((e) => {
  console.error('DB init failed:', e.message);
  process.exit(1);
});
