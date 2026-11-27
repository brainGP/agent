import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';

test('plan deletion checks ownership and revisions and removes all linked data atomically', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'api-delete-'));
  const dbPath = join(folder, 'test.sqlite');
  const app = await launchTestServer({ dbPath });
  try {
    const owner = await app.login();
    const request = (path, method = 'GET', data) => app.request(path, method, data, owner.cookie);
    const plan = (await request('/api/conversations', 'POST', { date: '2026-11-21' })).data;
    const path = `/api/conversations/${plan.id}`;
    const response = await request(path + '/messages', 'POST', {
      text: '10 tsagt gym yvah',
      revision: 0,
      requestKey: 'delete-test-request',
    });
    const updated = await request(path + '/tasks', 'PATCH', {
      id: response.data.tasks[0].id,
      minutes: 30,
      revision: response.data.revision,
    });
    assert.equal((await request('/api/export')).data.learningExamples.length, 1);
    const other = await app.login('other-account');
    assert.equal(
      (await app.request(path, 'DELETE', { revision: updated.data.revision }, other.cookie)).status,
      404,
    );
    assert.equal((await request(path, 'DELETE', {})).status, 400);
    assert.equal((await request(path, 'DELETE', { revision: 0 })).status, 409);
    assert.equal((await request(path)).status, 200);
    assert.equal((await request(path, 'DELETE', { revision: updated.data.revision })).status, 200);
    assert.equal((await request(path)).status, 404);
    assert.equal((await request('/api/conversations')).data.length, 0);
    assert.equal((await request('/api/export')).data.learningExamples.length, 0);
    const db = new DatabaseSync(dbPath, { readOnly: true });
    try {
      for (const table of ['messages', 'events', 'learning_examples', 'message_requests'])
        assert.equal(
          db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE conversation_id=?`).get(plan.id).n,
          0,
          table,
        );
    } finally {
      db.close();
    }
    assert.equal((await request('/api/auth/session')).data.user.id, owner.data.user.id);
  } finally {
    await app.close();
    await rm(folder, { recursive: true, force: true });
  }
});
