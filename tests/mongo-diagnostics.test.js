import test from 'node:test';
import assert from 'node:assert/strict';
import { isAtlasLocalOverride, mongoDiagnostic } from '../backend/storage/diagnostics.js';

test('Atlas local replica override gets an actionable diagnostic without credentials', () => {
  const uri =
    'mongodb+srv://private-user:private-password@cluster.example.mongodb.net/planner?replicaSet=rs0&retryWrites=true';
  assert.equal(isAtlasLocalOverride(uri), true);
  const message = mongoDiagnostic(
    {
      name: 'MongoServerSelectionError',
      reason: { type: 'ReplicaSetNoPrimary', servers: new Map() },
    },
    uri,
  );
  assert.match(message, /Remove that query parameter/);
  assert(!message.includes('private-user'));
  assert(!message.includes('private-password'));
  assert(!message.includes('cluster.example'));
  assert.equal(isAtlasLocalOverride('mongodb://localhost/planner?replicaSet=rs0'), false);
  assert.equal(isAtlasLocalOverride('mongodb+srv://example.mongodb.net/planner'), false);
});

test('diagnostics distinguish denied network, authentication and missing primary', () => {
  assert.match(
    mongoDiagnostic(
      { reason: { servers: new Map([['secret-host', { error: { cause: { code: 'EPERM' } } }]]) } },
      '',
    ),
    /denied by this environment/,
  );
  assert.match(mongoDiagnostic({ code: 18 }, ''), /authentication failed/);
  assert.match(
    mongoDiagnostic({ reason: { type: 'ReplicaSetNoPrimary' } }, ''),
    /could not find a primary/,
  );
});

test('startup catches connection failure without emitting the driver topology or secret URL', async () => {
  const { execFile } = await import('node:child_process');
  const { promisify } = await import('node:util');
  await assert.rejects(
    promisify(execFile)(process.execPath, ['backend/start.js', '--dev'], {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        MONGODB_URI: '',
        MONGO_URL:
          'mongodb+srv://private-user:private-password@cluster.example.mongodb.net/planner?replicaSet=rs0&directConnection=true',
        DATABASE_URL: '',
      },
      timeout: 10000,
    }),
    (error) => {
      assert.match(error.stderr, /Database unavailable:/);
      assert(!error.stderr.includes('private-password'));
      assert(!error.stderr.includes('private-user'));
      assert(!error.stderr.includes('topology.js:'));
      assert(!error.stderr.includes('ExperimentalWarning: SQLite'));
      return true;
    },
  );
});
