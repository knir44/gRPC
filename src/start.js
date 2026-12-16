// One command to run everything:  npm start
// 1) creates the database if missing  2) creates the table  3) starts gRPC server + gateway
require('dotenv').config();
const path = require('path');
const { spawn } = require('child_process');
const { Client } = require('pg');

async function ensureDatabase() {
  const db = process.env.PGDATABASE;
  const admin = new Client({
    host: process.env.PGHOST, port: Number(process.env.PGPORT),
    user: process.env.PGUSER, password: process.env.PGPASSWORD,
    database: 'postgres',
  });
  await admin.connect();
  const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [db]);
  if (!rowCount) {
    await admin.query(`CREATE DATABASE "${db.replace(/"/g, '""')}"`);
    console.log(`[start] created database "${db}"`);
  }
  await admin.end();
}

function run(name, file) {
  const p = spawn(process.execPath, [path.join(__dirname, file)], { stdio: 'inherit' });
  p.on('exit', (code) => {
    console.log(`[start] ${name} exited (${code}), shutting down`);
    shutdown(code || 1);
  });
  return p;
}

const children = [];
function shutdown(code = 0) {
  children.forEach((c) => c.kill());
  process.exit(code);
}

(async () => {
  await ensureDatabase();
  const pool = require('./db');
  const fs = require('fs');
  await pool.query(fs.readFileSync(path.join(__dirname, '..', 'sql', 'init.sql'), 'utf8'));
  await pool.end();
  console.log('[start] database ready');

  children.push(run('grpc-server', 'server.js'));
  children.push(run('gateway', 'gateway.js'));
  console.log('[start] open http://localhost:' + (process.env.HTTP_PORT || 3000));
})().catch((e) => {
  console.error('[start] failed:', e.message || e.code || (e.errors && e.errors[0].message) || e, '\nCheck Postgres is running and .env credentials are right.');
  process.exit(1);
});

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
