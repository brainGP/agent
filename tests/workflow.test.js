import test from 'node:test';
import assert from 'node:assert/strict';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';

test('settings, drafts and request idempotency persist safely', async () => {
  const app = await launchTestServer();
  try {
    const auth = await app.login();
    const request = (path, method = 'GET', data) => app.request(path, method, data, auth.cookie);
    const prefs = (await request('/api/settings')).data;
    const saved = await request('/api/settings', 'PUT', {
      ...prefs,
      dayStart: 480,
      breakMinutes: 15,
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.data.dayStart, 480);
    assert.equal((await request('/api/settings', 'PUT', prefs)).status, 409);
    assert.equal(
      (await request('/api/settings', 'PUT', { ...saved.data, timezone: 'invalid/zone' })).status,
      400,
    );
    const blank = (await request('/api/conversations', 'POST', { date: '2026-11-20' })).data;
    assert.equal((await request('/api/conversations')).data.length, 0);
    await request(`/api/conversations/${blank.id}/draft`, 'PUT', {
      draft: 'Хадгалах ноорог',
      revision: 0,
    });
    assert.equal((await request('/api/conversations')).data.length, 1);
    await request(`/api/conversations/${blank.id}/draft`, 'PUT', { draft: '', revision: 0 });
    assert.equal((await request('/api/conversations')).data.length, 0);
    const plan = (await request('/api/conversations', 'POST', { date: '2026-11-20' })).data;
    const path = `/api/conversations/${plan.id}`;
    assert.equal(
      (await request(path + '/draft', 'PUT', { draft: 'Миний бичиж байгаа ажил', revision: 0 }))
        .status,
      200,
    );
    assert.equal((await request(path)).data.draft, 'Миний бичиж байгаа ажил');
    const payload = { text: 'ном унших 20 минут', revision: 0, requestKey: 'same-request-123' };
    const [a, b] = await Promise.all([
      request(path + '/messages', 'POST', payload),
      request(path + '/messages', 'POST', payload),
    ]);
    assert.equal(a.status, 200);
    assert.equal(b.status, 200);
    const result = (await request(path)).data;
    assert.equal(result.messages.length, 2);
    assert.equal(result.tasks.length, 1);
    assert.equal(result.tasks[0].start, 480);
    assert.equal(result.draft, '');
    assert.equal(
      (await request(path + '/draft', 'PUT', { draft: 'stale', revision: 0 })).status,
      409,
    );
    const next = await request(path + '/messages', 'POST', {
      text: 'дасгал хийх 20 минут',
      revision: result.revision,
      requestKey: 'second-request-123',
    });
    assert.equal(next.data.tasks[1].start, 515);
    await app.restart();
    assert.equal((await request('/api/settings')).data.breakMinutes, 15);
    const named = (await request('/api/conversations', 'POST', { date: '2026-11-21' })).data;
    const namedPath = `/api/conversations/${named.id}`;
    const renamed = (await request(namedPath, 'PATCH', { title: 'Миний өдөр', revision: 0 })).data;
    const submitted = await request(namedPath + '/messages', 'POST', {
      text: '10 tsagt gym yvah',
      revision: renamed.revision,
    });
    assert.equal(submitted.data.title, 'Миний өдөр');
    assert.equal(submitted.data.messages[0].content, '10 tsagt gym yvah');
    const ready = await fetch(app.base + '/health/ready');
    assert.equal(ready.status, 200);
    assert.equal((await ready.json()).database, 'sqlite');
  } finally {
    await app.close();
  }
});

test('concurrent edits cannot overwrite each other and corrections stay account-private', async () => {
  const app = await launchTestServer();
  try {
    const user = await app.login();
    const request = (path, method = 'GET', data) => app.request(path, method, data, user.cookie);
    const plan = (await request('/api/conversations', 'POST', { date: '2026-11-20' })).data;
    const path = `/api/conversations/${plan.id}`;
    const created = (
      await request(path + '/messages', 'POST', {
        text: '10 tsagt gym yvah',
        requestKey: 'original-request-123',
        revision: 0,
      })
    ).data;
    const id = created.tasks[0].id;
    const edits = await Promise.all([
      request(path + '/tasks', 'PATCH', { id, title: 'Фитнес', revision: created.revision }),
      request(path + '/tasks', 'PATCH', { id, minutes: 30, revision: created.revision }),
    ]);
    assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409]);
    const current = (await request(path)).data;
    const exported = (await request('/api/export')).data;
    assert.equal(exported.learningExamples.length, 1);
    assert.equal(exported.learningExamples[0].accepted, true);
    const negative = await request(path + '/feedback', 'POST', {
      rating: 'unhelpful',
      revision: current.revision,
    });
    assert.equal(negative.status, 200);
    assert.equal((await request('/api/export')).data.learningExamples[0].accepted, false);
    const other = await app.login('account-two');
    assert.deepEqual(
      (await app.request('/api/export', 'GET', undefined, other.cookie)).data.learningExamples,
      [],
    );
    const prefs = (await request('/api/settings')).data;
    await request('/api/settings', 'PUT', { ...prefs, learningEnabled: false });
    const latest = (await request(path)).data;
    await request(path + '/tasks', 'PATCH', { id, title: 'Өөрийн нэр', revision: latest.revision });
    assert.equal((await request('/api/export')).data.learningExamples.length, 1);
  } finally {
    await app.close();
  }
});
test('long drafts, conversational replies and learning labels stay consistent through the API', async () => {
  const app = await launchTestServer();
  try {
    const user = await app.login();
    const request = (path, method = 'GET', data) => app.request(path, method, data, user.cookie);
    let plan = (await request('/api/conversations', 'POST', { date: '2026-11-20' })).data;
    const path = `/api/conversations/${plan.id}`;
    const longText = '9 цагт тайлан бичих ' + 'дэлгэрэнгүй тайлбартай '.repeat(140);
    assert(longText.length > 2000 && longText.length < 8000);
    assert.equal(
      (await request(`${path}/draft`, 'PUT', { draft: longText, revision: 0 })).status,
      200,
    );
    assert.equal(
      (await request(`${path}/draft`, 'PUT', { draft: 'а'.repeat(8001), revision: 0 })).status,
      400,
    );
    plan = (await request(`${path}/messages`, 'POST', { text: longText, revision: 0 })).data;
    assert.equal(plan.messages[0].content, longText);
    assert.equal(plan.tasks.length, 1);
    plan = (
      await request(`${path}/messages`, 'POST', {
        text: 'Би сүндэрт хайр бай, сайн уу миний хайраа.',
        revision: plan.revision,
      })
    ).data;
    assert.equal(plan.tasks.length, 1);
    const reply = plan.messages.at(-1);
    assert.equal(reply.role, 'assistant');
    assert(!reply.content.includes('тодруулна'));
    assert.equal(reply.content.split('\n').length, 1);
    plan = (
      await request(`${path}/feedback`, 'POST', { rating: 'helpful', revision: plan.revision })
    ).data;
    assert.equal((await request('/api/export')).data.learningExamples.length, 0);
    plan = (
      await request(`${path}/messages`, 'POST', {
        text: '11 цагт фитнес явах',
        revision: plan.revision,
      })
    ).data;
    await request(`${path}/feedback`, 'POST', { rating: 'helpful', revision: plan.revision });
    // The last message added one task, so the two-task snapshot is not a label.
    assert.equal((await request('/api/export')).data.learningExamples.length, 0);
  } finally {
    await app.close();
  }
});
