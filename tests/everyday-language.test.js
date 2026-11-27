import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planFromText } from '../backend/services/planner.js';
import { normalizeMongolian } from '../backend/services/mongolian.js';
import { understandAndPlan } from '../backend/services/language-model.js';

const cases = JSON.parse(
  readFileSync(new URL('./fixtures/everyday-planning.json', import.meta.url)),
);
for (const item of cases)
  test(`everyday wording: ${item.text}`, () => {
    const result = planFromText(item.text);
    assert.equal(result.tasks.length, 1);
    assert.equal(result.tasks[0].title, item.title);
    assert.equal(result.tasks[0].start, item.start ?? 600);
    assert.equal(result.tasks[0].minutes, null);
    const normalized = normalizeMongolian(item.text);
    assert.equal(normalizeMongolian(normalized), normalized);
  });

test('expanded verbs preserve negation and separate explicit times and durations', () => {
  for (const text of [
    '14 tsagt usee zasuulahgui',
    '14 цагт үсээ засуулахгүй',
    '12 tsagt kino uzehgui',
  ]) {
    assert.equal(planFromText(text).tasks.length, 0);
  }
  const result = planFromText('12 tsagaas show nevtruuleg uzne 30 minut, 14 tsagas usee tsasuulna');
  assert.deepEqual(
    result.tasks.map(({ title, start, minutes }) => ({ title, start, minutes })),
    [
      { title: 'Шоу нэвтрүүлэг үзэх', start: 720, minutes: 30 },
      { title: 'Үсээ засуулах', start: 840, minutes: null },
    ],
  );
});
test('unlisted words remain recognizable and unrelated names are not corrected as haircut commands', () => {
  assert.equal(normalizeMongolian('quuxword'), 'quuxword');
  const result = planFromText('14 tsagt Naraa ruu zalgana');
  assert.equal(result.tasks[0].title, 'Naraa руу залгах');
  assert.equal(normalizeMongolian('tsasuulna'), 'tsasuulna');
});
test('old positively rated typos are refreshed while explicit title corrections remain authoritative', async () => {
  const example = {
    text: '14 tsagas usee tsasuulna',
    source: 'feedback',
    tasks: [{ title: 'Усээ цасүүлна', start: 840, minutes: null }],
  };
  const refreshed = await understandAndPlan(
    '15 tsagas usee tsasuulna',
    [],
    { examples: [example] },
    { model: '' },
  );
  assert.equal(refreshed.tasks[0].title, 'Үсээ засуулах');
  assert.equal(refreshed.tasks[0].start, 900);
  const corrected = await understandAndPlan(
    '15 tsagas usee tsasuulna',
    [],
    {
      examples: [
        {
          ...example,
          source: 'correction',
          tasks: [{ title: 'Миний үсчний цаг', start: 840, minutes: null }],
        },
      ],
    },
    { model: '' },
  );
  assert.equal(corrected.tasks[0].title, 'Миний үсчний цаг');
});
