import { MongoClient } from 'mongodb';
import { AsyncLocalStorage } from 'node:async_hooks';
import { integerSetting } from '../config.js';
import { mongoDiagnostic } from './diagnostics.js';
export async function connectMongo(uri) {
  let client;
  try {
    client = new MongoClient(uri, {
      maxPoolSize: integerSetting('DB_POOL_SIZE', 5, 1, 50),
      maxIdleTimeMS: 60000,
      waitQueueTimeoutMS: 5000,
      serverSelectionTimeoutMS: 8000,
      compressors: ['zlib'],
    });
    await client.connect();
    const db = client.db(process.env.MONGODB_DB || undefined);
    const hello = await db.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid')
      throw new Error(
        'MongoDB requires a replica set for atomic login and planning. Run npm run setup:mongodb or use Atlas.',
      );
    const scope = new AsyncLocalStorage();
    return {
      kind: 'mongodb',
      client,
      db,
      options: () => (scope.getStore() ? { session: scope.getStore() } : {}),
      async transaction(fn) {
        if (scope.getStore()) return fn();
        // Concurrent first-time upserts can raise duplicate-key instead of a
        // transient label. Retry the whole aborted transaction on a fresh snapshot.
        for (let attempt = 0; attempt < 3; attempt++) {
          const session = client.startSession();
          try {
            return await session.withTransaction(() => scope.run(session, fn), {
              readConcern: { level: 'snapshot' },
              writeConcern: { w: 'majority' },
              readPreference: 'primary',
            });
          } catch (error) {
            if (error.code !== 11000 || attempt === 2) throw error;
          } finally {
            await session.endSession();
          }
        }
      },
      async close() {
        await client.close();
      },
    };
  } catch (error) {
    await client?.close();
    const failure = new Error(mongoDiagnostic(error, uri), { cause: error });
    failure.name = 'DatabaseConnectionError';
    failure.code = 'DATABASE_UNAVAILABLE';
    throw failure;
  }
}
