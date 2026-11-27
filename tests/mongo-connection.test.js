import test from 'node:test';
import assert from 'node:assert/strict';
import { mongoConnection } from '../backend/storage/connection.js';
test('Mongo URL aliases resolve without exposing credentials or hiding conflicts', () => {
  assert.equal(
    mongoConnection({ MONGO_URL: ' mongodb://localhost/planner ' }),
    'mongodb://localhost/planner',
  );
  assert.equal(mongoConnection({ MONGODB_URI: 'mongodb://localhost/a' }), 'mongodb://localhost/a');
  assert.equal(
    mongoConnection({ DATABASE_URL: 'mongodb+srv://example/a' }),
    'mongodb+srv://example/a',
  );
  assert.equal(mongoConnection({ DATABASE_URL: 'postgres://example/a' }), '');
  assert.throws(
    () =>
      mongoConnection({
        MONGO_URL: 'mongodb://secret-one/a',
        MONGODB_URI: 'mongodb://secret-two/a',
      }),
    (error) => !error.message.includes('secret-'),
  );
});
