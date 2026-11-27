import { verifyDateWorkflow } from '../scripts/test-support/date-workflow.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { pack, unpack } from '../backend/storage/codec.js';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';

test('lossless packing preserves Unicode and only compresses useful payloads', () => {
  const value = {
    text: 'Монгол хэлний өгөгдөл '.repeat(500),
    tasks: [{ start: 600, minutes: null }],
  };
  const packed = pack(value);
  assert.equal(packed.encoding, 'br-json-v1');
  assert.deepEqual(unpack(packed), value);
  assert.equal(pack('богино'), 'богино');
});

test('Mongo replica set preserves auth, plan revisions, replay safety, compressed history and account privacy', async () => {
  const set = await MongoMemoryReplSet.create({
    binary: { version: '8.0.17', downloadDir: '.cache/mongodb' },
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  const uri = set.getUri('planner_test');
  let a, b;
  const client = new MongoClient(uri);
  try {
    await client.connect();
    a = await launchTestServer({ mongoUrl: uri });
    b = await launchTestServer({ mongoUri: uri });
    const account = await a.login();
    const request = (path, method = 'GET', data) => a.request(path, method, data, account.cookie);
    assert.equal(
      (await b.request('/api/auth/session', 'GET', undefined, account.cookie)).data.user.id,
      account.data.user.id,
    );
    const plan = (await request('/api/conversations', 'POST', { date: '2026-11-21' })).data;
    assert.equal((await request('/api/conversations')).data.length, 0);
    const path = `/api/conversations/${plan.id}`;
    await request(path + '/draft', 'PUT', { draft: 'Хадгалах ноорог', revision: 0 });
    assert.equal((await request('/api/conversations')).data.length, 1);
    await request(path + '/draft', 'PUT', { draft: '', revision: 0 });
    assert.equal((await request('/api/conversations')).data.length, 0);
    const largeDraft = 'Ном унших, ажлаа төлөвлөх. '.repeat(200);
    await request(path + '/draft', 'PUT', { draft: largeDraft, revision: 0 });
    assert.equal((await request(path)).data.draft, largeDraft);
    assert.equal((await request('/api/conversations')).data.length, 1);
    assert.equal(
      (await client.db().collection('conversations').findOne({ _id: plan.id })).draft.encoding,
      'br-json-v1',
    );
    await request(path + '/draft', 'PUT', { draft: '', revision: 0 });
    // Legacy raw drafts still appear, whitespace-only drafts stay hidden.
    await client
      .db()
      .collection('conversations')
      .updateOne({ _id: plan.id }, { $unset: { hasDraft: '' }, $set: { draft: 'Legacy Монгол' } });
    assert.equal((await request('/api/conversations')).data.length, 1);
    await request(path + '/draft', 'PUT', { draft: '   ', revision: 0 });
    assert.equal((await request('/api/conversations')).data.length, 0);
    for (const [name, filter, sort, hint] of [
      [
        'conversations',
        { owner: account.data.user.id, date: plan.date },
        { created_at: -1, id: -1 },
        { owner: 1, date: 1, created_at: -1, id: -1 },
      ],
      [
        'events',
        { conversation_id: plan.id, kind: 'feedback' },
        { position: 1 },
        { conversation_id: 1, kind: 1, position: 1 },
      ],
    ]) {
      const explanation = await client
        .db()
        .collection(name)
        .find(filter)
        .sort(sort)
        .hint(hint)
        .explain('executionStats');
      const stages = JSON.stringify(explanation.queryPlanner.winningPlan);
      assert(stages.includes('IXSCAN'), name);
      assert(!stages.includes('"SORT"'), name);
    }
    const payload = { text: '10 tsagt gym yvah', revision: 0, requestKey: 'mongo-request-001' };
    const [first, replay] = await Promise.all([
      request(path + '/messages', 'POST', payload),
      b.request(path + '/messages', 'POST', payload, account.cookie),
    ]);
    assert.equal(first.status, 200, JSON.stringify(first.data));
    assert.equal(replay.status, 200, JSON.stringify(replay.data));
    assert.equal(first.data.tasks[0].minutes, null);
    const current = (await request(path)).data;
    assert.equal(current.messages.length, 2);
    const [edit, stale] = await Promise.all([
      request(path + '/tasks', 'PATCH', {
        id: current.tasks[0].id,
        minutes: 30,
        revision: current.revision,
      }),
      b.request(
        path + '/tasks',
        'PATCH',
        { id: current.tasks[0].id, minutes: 40, revision: current.revision },
        account.cookie,
      ),
    ]);
    assert.deepEqual([edit.status, stale.status].sort(), [200, 409]);
    const prefs = (await request('/api/settings')).data;
    const settingsValue = { ...prefs, timezone: 'Asia/Hovd', dayStart: 480 };
    const settingsWrites = await Promise.all([
      request('/api/settings', 'PUT', settingsValue),
      b.request('/api/settings', 'PUT', settingsValue, account.cookie),
    ]);
    assert.deepEqual(settingsWrites.map((result) => result.status).sort(), [200, 409]);
    assert.equal((await request('/api/settings', 'PUT', prefs)).status, 409);
    const updated = (await request(path)).data;
    assert.equal(
      (
        await request(path + '/draft', 'PUT', {
          draft: 'Хадгалсан ноорог',
          revision: updated.revision,
        })
      ).status,
      200,
    );
    await a.restart();
    assert.equal((await request(path)).data.draft, 'Хадгалсан ноорог');
    const exported = (await request('/api/export')).data;
    assert.equal(exported.conversations[0].events.length, 2);
    assert.equal(exported.learningExamples.length, 1);
    const other = await b.login('other-account');
    assert.equal((await b.request(path, 'GET', undefined, other.cookie)).status, 404);
    const packed = pack({ text: 'хадгалсан түүх '.repeat(500) });
    await client.db().collection('events').insertOne({
      _id: 'compression-test',
      id: 'compression-test',
      conversation_id: plan.id,
      position: 100,
      kind: 'test',
      payload: packed,
      created_at: new Date().toISOString(),
    });
    const final = (await request('/api/export')).data;
    assert.deepEqual(final.conversations[0].events.at(-1).payload, unpack(packed));
    const indexes = await client.db().collection('auth_sessions').indexes();
    assert(indexes.some((i) => i.expireAfterSeconds === 0));
    assert.equal((await request('/health/ready')).data.database, 'mongodb');
    const compressed = await fetch(a.base + '/api/export?format=gzip', {
      headers: { Cookie: account.cookie },
    });
    assert.equal(compressed.headers.get('content-type'), 'application/gzip');
    const unzipped = JSON.parse(gunzipSync(Buffer.from(await compressed.arrayBuffer())));
    assert.deepEqual(unzipped.conversations, final.conversations);
    // Copy a real existing SQLite account, session, draft, correction and replay key.
    const folder = await mkdtemp(join(tmpdir(), 'mongo-migration-'));
    let source, target;
    try {
      const dbPath = join(folder, 'source.sqlite');
      source = await launchTestServer({ dbPath });
      const identity = await source.login('migrated-account');
      const sourceRequest = (path, method = 'GET', data) =>
        source.request(path, method, data, identity.cookie);
      const original = (await sourceRequest('/api/conversations', 'POST', { date: '2026-11-21' }))
        .data;
      const originalPath = `/api/conversations/${original.id}`;
      const message = {
        text: '10 tsagt gym yvah',
        revision: 0,
        requestKey: 'migrated-request-001',
      };
      const response = (await sourceRequest(originalPath + '/messages', 'POST', message)).data;
      assert.equal(response.title, 'Фитнес явах');
      await sourceRequest(originalPath + '/tasks', 'PATCH', {
        id: response.tasks[0].id,
        minutes: 25,
        revision: response.revision,
      });
      const expected = (await sourceRequest('/api/export')).data;
      await source.close();
      source = null;
      const destination = set.getUri('migrated');
      const env = {
        ...process.env,
        MONGODB_URI: destination,
        MONGO_URL: '',
        MONGODB_DB: '',
        DATABASE_URL: '',
        DB_PATH: dbPath,
      };
      const run = () =>
        promisify(execFile)(process.execPath, ['scripts/migrate-mongodb.js'], {
          env,
          timeout: 30000,
        });
      const imported = await run();
      assert.match(imported.stdout, /sourcePreserved/);
      target = await launchTestServer({ mongoUri: destination });
      const actual = (await target.request('/api/export', 'GET', undefined, identity.cookie)).data;
      assert.deepEqual(actual.conversations, expected.conversations);
      assert.deepEqual(actual.learningExamples, expected.learningExamples);
      assert.equal(
        (await target.request(originalPath + '/messages', 'POST', message, identity.cookie)).data
          .messages.length,
        2,
      );
      await assert.rejects(run(), /Destination is not empty/);
    } finally {
      await source?.close();
      await target?.close();
      await rm(folder, { recursive: true, force: true });
    }
    const beforeDelete = (await request(path)).data;
    assert.equal(
      (await b.request(path, 'DELETE', { revision: beforeDelete.revision }, other.cookie)).status,
      404,
    );
    assert.equal((await request(path, 'DELETE', { revision: 0 })).status, 409);
    assert.equal((await request(path, 'DELETE', { revision: beforeDelete.revision })).status, 200);
    assert.equal((await request(path)).status, 404);
    for (const name of ['messages', 'events', 'learning_examples', 'message_requests'])
      assert.equal(
        await client.db().collection(name).countDocuments({ conversation_id: plan.id }),
        0,
        name,
      );
    await verifyDateWorkflow(a);
  } finally {
    await a?.close();
    await b?.close();
    await client.close();
    await set.stop();
  }
});
