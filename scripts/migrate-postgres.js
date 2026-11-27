import '../backend/config.js';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { runtimeDataRoot } from '../backend/paths.js';
import pg from 'pg';
if (!process.env.DATABASE_URL) {
  console.error(
    'Set DATABASE_URL for an empty PostgreSQL destination. The SQLite source is never deleted.',
  );
  process.exit(1);
}
// Initialize destination schema using the same migrations as the app.
const { database } = await import('../backend/database.js');
await import('../backend/repository.js');
const source = new DatabaseSync(process.env.DB_PATH || join(runtimeDataRoot, 'planner.sqlite'), {
  readOnly: true,
});
source.exec('BEGIN');
const tables = [
  'users',
  'user_settings',
  'conversations',
  'messages',
  'events',
  'auth_sessions',
  'auth_challenges',
  'learning_examples',
  'message_requests',
];
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  const names = source
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((row) => row.name);
  if (tables.some((table) => !names.includes(table)))
    throw new Error(
      'Start the updated app once in SQLite mode before migrating this old database.',
    );
  await client.connect();
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(734128901)');
  for (const table of tables) {
    if (Number((await client.query(`SELECT COUNT(*) AS count FROM ${table}`)).rows[0].count))
      throw new Error('Destination is not empty. No records were overwritten.');
  }
  const counts = {};
  for (const table of tables) {
    const data = source.prepare(`SELECT * FROM ${table}`).all();
    for (const row of data) {
      const columns = Object.keys(row);
      await client.query(
        `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map((_, i) => `$${i + 1}`).join(',')})`,
        Object.values(row),
      );
    }
    counts[table] = data.length;
  }
  await client.query('COMMIT');
  console.log(JSON.stringify({ copied: counts, sourcePreserved: true }, null, 2));
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  source.close();
  await client.end();
  await database.close();
}
