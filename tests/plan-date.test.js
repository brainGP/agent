import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePlanDate } from '../backend/services/plan-date.js';
import { planFromText } from '../backend/services/planner.js';
const context = { date: '2026-11-21', today: '2026-11-21' };
test('chat shorthand keeps both book and teacher call at their explicit times', () => {
  const result = planFromText('10 tsagt nom unshih, 11t bagsh ruu zalgah');
  assert.deepEqual(
    result.tasks.map(({ title, start, minutes }) => ({ title, start, minutes })),
    [
      { title: 'Ном унших', start: 600, minutes: null },
      { title: 'Багш руу залгах', start: 660, minutes: null },
    ],
  );
});
test('relative dates, that day, weekdays and explicit dates resolve without changing timezone days', () => {
  for (const [text, date] of [
    ['margaash 12 tsagaas nom unshina', '2026-11-22'],
    ['nuguudur 12t nom unshih', '2026-11-23'],
    ['ter udur 12t nom unshih', '2026-11-21'],
    ['3 honogiin daraa 12t gym', '2026-11-24'],
    ['ireh davaa garagt 12t gym', '2026-11-23'],
    ['2026-12-01 12t gym', '2026-12-01'],
  ])
    assert.equal(resolvePlanDate(text, context).date, date, text);
  assert.equal(resolvePlanDate('margaash 12t gym, nuguudur 13t nom', context).ambiguous, true);
  assert.equal(
    resolvePlanDate('margaash 12t gym', { today: '2026-12-31', date: '2026-12-31' }).date,
    '2027-01-01',
  );
  const planned = planFromText('ter udur 12t nom unshina', [], context);
  assert.equal(planned.tasks[0].title, 'Ном унших');
});

test('a person named Nyam is not mistaken for a Sunday date command', () => {
  const result = resolvePlanDate('12t Nyam ruu zalgah', context);
  assert.equal(result.explicit, false);
  assert.equal(result.date, context.date);
});
