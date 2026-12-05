// Key-value store: Turso (libSQL over HTTPS) when configured, local JSON file otherwise.
const fs = require('fs');
const path = require('path');

const TURSO_URL = (process.env.TURSO_DATABASE_URL || '').replace(/^libsql:\/\//, 'https://').replace(/\/$/, '');
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN || '';
const DATA_DIR = path.join(__dirname, 'data');
const FILE = path.join(DATA_DIR, 'kv.json');

const useTurso = !!(TURSO_URL && TURSO_TOKEN);
let ready = null;

async function pipeline(requests) {
  const r = await fetch(`${TURSO_URL}/v2/pipeline`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TURSO_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [...requests, { type: 'close' }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`turso ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  for (const res of j.results || []) {
    if (res.type === 'error') throw new Error('turso sql: ' + JSON.stringify(res.error).slice(0, 200));
  }
  return j.results || [];
}

function init() {
  if (!ready) {
    ready = useTurso
      ? pipeline([{ type: 'execute', stmt: { sql: 'CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at INTEGER NOT NULL)' } }])
      : Promise.resolve();
  }
  return ready;
}

function readFile() {
  try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return {}; }
}

async function get(key, fallback = null) {
  await init();
  if (useTurso) {
    const res = await pipeline([{ type: 'execute', stmt: { sql: 'SELECT v FROM kv WHERE k = ?', args: [{ type: 'text', value: key }] } }]);
    const rows = res[0]?.response?.result?.rows || [];
    if (!rows.length) return fallback;
    try { return JSON.parse(rows[0][0].value); } catch { return fallback; }
  }
  const all = readFile();
  return key in all ? all[key] : fallback;
}

async function set(key, value) {
  await init();
  const json = JSON.stringify(value);
  if (useTurso) {
    await pipeline([{ type: 'execute', stmt: {
      sql: 'INSERT INTO kv (k, v, updated_at) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, updated_at = excluded.updated_at',
      args: [{ type: 'text', value: key }, { type: 'text', value: json }, { type: 'integer', value: String(Date.now()) }],
    } }]);
    return;
  }
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const all = readFile();
  all[key] = value;
  fs.writeFileSync(FILE, JSON.stringify(all));
}

module.exports = { get, set, init, mode: () => (useTurso ? 'turso' : 'file') };
