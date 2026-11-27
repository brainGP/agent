import '../backend/config.js';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { runtimeDataRoot } from '../backend/paths.js';
import { connectMongo } from '../backend/storage/mongo.js';
import { pack } from '../backend/storage/codec.js';
const { mongoConnection } = await import('../backend/storage/connection.js');
const uri = mongoConnection();
if (!uri) throw new Error('Set MONGODB_URI for an empty MongoDB replica-set destination.');
const destination = await connectMongo(uri);
const source = new DatabaseSync(process.env.DB_PATH || join(runtimeDataRoot, 'planner.sqlite'), {
  readOnly: true,
});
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
try {
  // Initialize indexes and the same storage format used by the application.
  // repository.js sees MONGODB_URI and uses a separate client, closed below.
  const { database } = await import('../backend/database.js');
  await import('../backend/repository.js');
  await database.close();
  source.exec('BEGIN');
  const counts = {};
  await destination.transaction(async () => {
    const options = destination.options();
    // The read-only SQLite snapshot is held until Mongo commits. Destination
    // emptiness checks and all inserts share one Mongo transaction.
    for (const name of tables)
      if (await destination.db.collection(name).findOne({}, options))
        throw new Error('Destination is not empty. No data was overwritten.');
    for (const name of tables) {
      const data = source.prepare(`SELECT * FROM ${name}`).all();
      for (const row of data) {
        const item = {
          ...row,
          _id: row.id || row.owner || row.token_hash || `${row.conversation_id}:${row.request_key}`,
        };
        if (name === 'conversations') item.tasks = JSON.parse(item.tasks);
        if (name === 'messages') item.content = pack(item.content);
        if (name === 'events') item.payload = pack(JSON.parse(item.payload));
        if (name === 'learning_examples') {
          item.tasks = pack(JSON.parse(item.tasks));
          item.accepted = !!item.accepted;
        }
        if (name === 'user_settings') item.value = JSON.parse(item.value);
        if (name.startsWith('auth_')) {
          item.expires_at = new Date(Number(item.expires_at));
          delete item.token_hash;
        }
        await destination.db.collection(name).insertOne(item, options);
      }
      counts[name] = data.length;
      if ((await destination.db.collection(name).countDocuments({}, options)) !== data.length)
        throw new Error(`Count mismatch in ${name}`);
    }
  });
  console.log(JSON.stringify({ copied: counts, sourcePreserved: true }, null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  source.close();
  await destination.close();
}
