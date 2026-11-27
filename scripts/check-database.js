import '../backend/config.js';
import { mongoConnection } from '../backend/storage/connection.js';
import { mongoDiagnostic } from '../backend/storage/diagnostics.js';
let database, uri;
try {
  uri = mongoConnection();
  ({ database } = await import('../backend/database.js'));
  if (database.kind === 'mongodb') await database.db.command({ ping: 1 });
  else await database.query('SELECT 1');
  console.log(`Database connected: ${database.kind}`);
  // Verify the same collection/index initialization performed by startup.
  await import('../backend/repository.js');
  console.log('Database collections and indexes are ready.');
} catch (error) {
  console.error(
    ['DATABASE_UNAVAILABLE', 'DATABASE_INITIALIZATION_FAILED'].includes(error.code)
      ? error.message
      : error.message?.includes('MONGO_URL and MONGODB_URI conflict')
        ? 'MONGO_URL and MONGODB_URI conflict. Configure just one MongoDB URL.'
        : mongoDiagnostic(error, uri),
  );
  process.exitCode = 1;
} finally {
  await database?.close();
}
