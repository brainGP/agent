import './config.js';
import { mongoConnection } from './storage/connection.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { integerSetting } from './config.js';
import { runtimeDataRoot } from './paths.js';

const scope = new AsyncLocalStorage();
const mongoUri = mongoConnection();
const connection = mongoUri ? '' : process.env.DATABASE_URL;
const kind = mongoUri ? 'mongodb' : connection ? 'postgres' : 'sqlite';
if (
  (process.env.REQUIRE_SHARED_DB === '1' || process.env.VERCEL === '1') &&
  !connection &&
  !mongoUri
)
  throw new Error('Autoscaled API instances require a shared MongoDB or PostgreSQL connection.');
let sqlite,
  pool,
  tail = Promise.resolve();
let mongo;
if (mongoUri) {
  const { connectMongo } = await import('./storage/mongo.js');
  mongo = await connectMongo(mongoUri);
} else if (connection) {
  const { Pool } = await import('pg');
  pool = new Pool({
    connectionString: connection,
    max: integerSetting('DB_POOL_SIZE', 5, 1, 50),
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  });
  pool.on('error', () => console.error('Database pool connection failed.'));
} else {
  const { DatabaseSync } = await import('node:sqlite');
  const path = process.env.DB_PATH || join(runtimeDataRoot, 'planner.sqlite');
  mkdirSync(dirname(path), { recursive: true });
  sqlite = new DatabaseSync(path);
  sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
}
async function exclusive(fn) {
  const previous = tail;
  let release;
  tail = new Promise((resolve) => (release = resolve));
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}
function placeholders(sql) {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}
function sqliteQuery(sql, values) {
  const statement = sqlite.prepare(sql);
  if (/^\s*(?:SELECT|PRAGMA|WITH)/i.test(sql))
    return { rows: statement.all(...values), rowCount: 0 };
  const result = statement.run(...values);
  return { rows: [], rowCount: Number(result.changes) };
}
export const database = mongo || {
  kind,
  async query(sql, values = []) {
    if (pool) return (scope.getStore()?.client || pool).query(placeholders(sql), values);
    if (scope.getStore()) return sqliteQuery(sql, values);
    return exclusive(() => sqliteQuery(sql, values));
  },
  async transaction(fn) {
    if (scope.getStore()) return fn();
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const value = await scope.run({ client }, fn);
        await client.query('COMMIT');
        return value;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
    return exclusive(async () => {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const value = await scope.run({ sqlite: true }, fn);
        sqlite.exec('COMMIT');
        return value;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    });
  },
  async columns(table) {
    return kind === 'sqlite'
      ? (await this.query(`PRAGMA table_info(${table})`)).rows.map((row) => row.name)
      : (
          await this.query(
            'SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=?',
            [table],
          )
        ).rows.map((row) => row.column_name);
  },
  async close() {
    if (pool) await pool.end();
    else sqlite.close();
  },
};
