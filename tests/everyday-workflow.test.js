import test from 'node:test';
import assert from 'node:assert/strict';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';

test('informal TV and haircut commands persist corrected titles without changing original messages or timing', async () => {
  const app = await launchTestServer();
  try {
    const user = await app.login();
    const request = (path, method = 'GET', data) => app.request(path, method, data, user.cookie);
    let plan = (await request('/api/conversations', 'POST', { date: '2026-11-22' })).data;
    const path = `/api/conversations/${plan.id}`;
    const first = '12 tsagaas show nevtruuleg uzne';
    const second = '14 tsagas usee tsasuulna';
    plan = (await request(`${path}/messages`, 'POST', { text: first, revision: plan.revision }))
      .data;
    const payload = { text: second, revision: plan.revision, requestKey: 'haircut-example-001' };
    plan = (await request(`${path}/messages`, 'POST', payload)).data;
    assert.deepEqual(
      plan.tasks.map(({ title, start, minutes }) => ({ title, start, minutes })),
      [
        { title: 'Шоу нэвтрүүлэг үзэх', start: 720, minutes: null },
        { title: 'Үсээ засуулах', start: 840, minutes: null },
      ],
    );
    assert.deepEqual(
      plan.messages.filter((message) => message.role === 'user').map((message) => message.content),
      [first, second],
    );
    const replay = await request(`${path}/messages`, 'POST', payload);
    assert.equal(replay.status, 200);
    assert.equal(replay.data.tasks.length, 2);
    await app.restart();
    const saved = (await request(path)).data;
    assert.deepEqual(saved.tasks, plan.tasks);
    assert(saved.messages.at(-1).content.includes('Үсээ засуулах'));
  } finally {
    await app.close();
  }
});
