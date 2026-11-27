import '../backend/config.js';
import { mongoConnection } from '../backend/storage/connection.js';
import { MongoBinary } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { runtimeDataRoot } from '../backend/paths.js';
const folder = resolve(runtimeDataRoot, 'mongodb');
mkdirSync(folder, { recursive: true });
const uri = 'mongodb://127.0.0.1:27017/api_planner?replicaSet=rs0';
if (process.argv.includes('--migrate') && mongoConnection() && mongoConnection() !== uri)
  throw new Error('A different MONGODB_URI is already configured. It was not changed.');
// Download a pinned native binary once; it runs as a persistent local database.
const binary = await MongoBinary.getPath({
  version: '8.0.17',
  downloadDir: resolve('.cache/mongodb'),
});
let client = new MongoClient(uri, { serverSelectionTimeoutMS: 1500 });
try {
  await client.connect();
  console.log('Local MongoDB replica set is already running.');
} catch {
  await client.close();
  const result = spawnSync(
    binary,
    [
      '--nounixsocket',
      '--replSet',
      'rs0',
      '--dbpath',
      folder,
      '--bind_ip',
      '127.0.0.1',
      '--port',
      '27017',
      '--wiredTigerCollectionBlockCompressor',
      'zstd',
      '--logpath',
      resolve(folder, 'mongod.log'),
      '--fork',
    ],
    { stdio: 'inherit' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error('Could not start local MongoDB. Check backend/data/mongodb/mongod.log.');
  const direct = new MongoClient('mongodb://127.0.0.1:27017/?directConnection=true', {
    serverSelectionTimeoutMS: 5000,
  });
  try {
    await direct.connect();
    await direct
      .db('admin')
      .command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: '127.0.0.1:27017' }] } });
  } finally {
    await direct.close();
  }
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 20000 });
  await client.connect();
}
try {
  await client.db().command({ ping: 1 });
  console.log(
    'MongoDB is ready. Set MONGODB_URI to the local replica-set URL and run npm run migrate:mongodb before switching an existing database.',
  );
} finally {
  await client.close();
}
if (process.argv.includes('--migrate')) {
  const result = spawnSync(process.execPath, ['scripts/migrate-mongodb.js'], {
    env: { ...process.env, MONGODB_URI: uri, MONGO_URL: '', MONGODB_DB: '', DATABASE_URL: '' },
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0)
    throw new Error('Import did not complete. Your .env and SQLite source are unchanged.');
  const envFile = resolve('.env');
  let text = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
  text = text.replace(
    /^(?:export[ \t]+)?(?:MONGODB_(?:URI|DB)|MONGO_URL)[ \t]*=.*(?:\r?\n|$)/gm,
    '',
  );
  writeFileSync(envFile, `${text.trimEnd()}\nMONGODB_URI=${uri}\n`, { mode: 0o600 });
  console.log(
    'Migration complete. .env now selects MongoDB; SQLite remains intact. Restart npm run dev.',
  );
}
