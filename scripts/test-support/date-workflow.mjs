import assert from 'node:assert/strict';
export async function verifyDateWorkflow(app) {
  const login = await app.login('date-routing-account');
  const request = (path, method = 'GET', data) => app.request(path, method, data, login.cookie);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ulaanbaatar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const day = (offset) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  const source = (await request('/api/conversations', 'POST', { date: today })).data;
  const path = `/api/conversations/${source.id}`;
  const first = await request(path + '/messages', 'POST', {
    text: '10 tsagt nom unshih, 11t bagsh ruu zalgah',
    revision: 0,
    requestKey: 'date-initial-request',
  });
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data.tasks.length, 2);
  assert.deepEqual(
    first.data.tasks.map((t) => t.start),
    [600, 660],
  );
  assert(first.data.tasks.every((t) => t.minutes === null));
  const payload = {
    text: 'margaash 12 tsagaas nom unshina',
    revision: first.data.revision,
    requestKey: 'date-tomorrow-request',
  };
  const [tomorrow, concurrentReplay] = await Promise.all([
    request(path + '/messages', 'POST', payload),
    request(path + '/messages', 'POST', payload),
  ]);
  assert.equal(concurrentReplay.status, 200, JSON.stringify(concurrentReplay.data));
  assert.equal(concurrentReplay.data.id, tomorrow.data.id);
  assert.equal(tomorrow.status, 200, JSON.stringify(tomorrow.data));
  assert.equal(tomorrow.data.date, day(1));
  assert.notEqual(tomorrow.data.id, source.id);
  assert.equal(tomorrow.data.tasks[0].title, 'Ном унших');
  assert.equal(tomorrow.data.tasks[0].start, 720);
  assert.deepEqual((await request(path)).data.tasks, first.data.tasks);
  const replay = await request(path + '/messages', 'POST', payload);
  assert.equal(replay.data.id, tomorrow.data.id);
  assert.equal(replay.data.messages.length, 2);
  const nextPath = `/api/conversations/${tomorrow.data.id}`;
  const thatDay = await request(nextPath + '/messages', 'POST', {
    text: 'ter udur 13t bagsh ruu zalgah',
    revision: tomorrow.data.revision,
    requestKey: 'date-reference-request',
  });
  assert.equal(thatDay.status, 200, JSON.stringify(thatDay.data));
  assert.equal(thatDay.data.date, day(1));
  assert.equal(thatDay.data.tasks.length, 2);
  const after = await request(nextPath + '/messages', 'POST', {
    text: 'nuguudur 14t gym yvah',
    revision: thatDay.data.revision,
    requestKey: 'date-after-request',
  });
  assert.equal(after.status, 200, JSON.stringify(after.data));
  assert.equal(after.data.date, day(2));
  assert.equal(after.data.tasks[0].start, 840);
  const fresh = (await request(path)).data;
  const count = (await request('/api/conversations')).data.length;
  const ambiguous = await request(path + '/messages', 'POST', {
    text: 'margaash 15t gym, nuguudur 16t nom unshih',
    revision: fresh.revision,
    requestKey: 'date-ambiguous-request',
  });
  assert.equal(ambiguous.data.id, source.id);
  assert.deepEqual(ambiguous.data.tasks, first.data.tasks);
  assert.match(ambiguous.data.messages.at(-1).content, /Аль өдөр/);
  assert.equal((await request('/api/conversations')).data.length, count);
  const target = (await request(nextPath)).data;
  await request(nextPath + '/draft', 'PUT', {
    draft: 'Дуусаагүй ноорог',
    revision: target.revision,
  });
  const sourceNow = (await request(path)).data;
  const reused = await request(path + '/messages', 'POST', {
    text: 'margaash 15t nom unshih',
    revision: sourceNow.revision,
    requestKey: 'date-reuse-request',
  });
  assert.equal(reused.data.id, tomorrow.data.id);
  assert.equal(reused.data.tasks.length, 3);
  assert.equal(reused.data.draft, 'Дуусаагүй ноорог');
  const blank = (await request('/api/conversations', 'POST', { date: today })).data;
  const retarget = await request(`/api/conversations/${blank.id}/messages`, 'POST', {
    text: 'nuguudur 9t nom unshina',
    revision: 0,
    requestKey: 'date-blank-request',
  });
  assert.equal(retarget.data.id, blank.id);
  assert.equal(retarget.data.date, day(2));
  assert.equal(retarget.data.tasks[0].start, 540);
  const other = await app.login('date-other-account');
  assert.equal((await app.request(nextPath, 'GET', undefined, other.cookie)).status, 404);
}
