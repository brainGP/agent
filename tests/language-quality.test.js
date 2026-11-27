import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planFromText } from '../backend/services/planner.js';
import { understandAndPlan, trustedLanguageExamples } from '../backend/services/language-model.js';
import { validLearningPair } from '../backend/services/learning-quality.js';
import { cleanAssistantReply } from '../shared/assistant-reply.js';

const examples = JSON.parse(
  readFileSync(new URL('../backend/data/planning-examples.json', import.meta.url)),
);
for (const example of examples.filter((item) => item.starts || item.count !== undefined)) {
  test(`authored language example: ${example.input}`, () => {
    const result = planFromText(example.input);
    assert.equal(result.interpretation.intent, example.intent);
    assert.equal(result.tasks.length, example.count ?? example.starts.length);
    if (example.starts)
      assert.deepEqual(
        result.tasks.map((task) => task.start),
        example.starts,
      );
    assert.equal(result.interpretation.notes?.length || 0, 0);
  });
}

test('affection and greetings get one conversational reply and preserve existing tasks', async () => {
  const previous = planFromText('9 цагт ном унших').tasks;
  for (const text of [
    'Би сүндэрт хайр бай, сайн уу миний хайраа.',
    'bi sundert hairtai, sain uu minii hairaa',
  ]) {
    const result = await understandAndPlan(
      text,
      previous,
      {},
      { model: 'test', fetch: assert.fail },
    );
    assert.deepEqual(result.tasks, previous);
    assert.equal(result.interpretation.intent, 'social');
    assert(!result.reply.includes('тодруулна'));
    assert.equal(result.reply.split('\n').length, 1);
  }
});

test('unclear clauses ask one question while naming the unclear portions', () => {
  const result = planFromText('учир нь тэр зүйл, яг тэр тухай');
  assert.equal(result.tasks.length, 0);
  assert.equal((result.reply.match(/тодруулна уу/g) || []).length, 1);
  assert(result.reply.includes('учир нь тэр зүйл'));
  const invalid = planFromText('30 цагт ном унших, 40 цагт фитнес явах');
  assert.equal(invalid.interpretation.notes.length, 1);
});

test('repeated assistant lines are cleaned for new replies and old saved history', () => {
  const line = 'Ямар ажил, хэдэн цагаас хийхээ тодруулна уу.';
  assert.equal(cleanAssistantReply(`${line}\n${line}`), line);
  assert.equal(
    cleanAssistantReply('10:00 · Ном унших\n11:00 · Багш руу залгах'),
    '10:00 · Ном унших\n11:00 · Багш руу залгах',
  );
});

test('long detailed lists retain task-specific titles, explicit durations and unknown durations', async () => {
  const text = Array.from(
    { length: 24 },
    (_, hour) =>
      `${hour + 1}. ${hour}:00 цагт судалгааны тайлангийн ${hour + 1} хэсгийг бичих судалгааны үр дүнг хүснэгтээр тайлбарлаж ашигласан эх сурвалжийн жагсаалтыг хавсаргах`,
  ).join('\n');
  assert(text.length > 2000 && text.length < 8000);
  const result = await understandAndPlan(text, [], {}, { model: 'test', fetch: assert.fail });
  assert.equal(result.tasks.length, 24);
  assert.deepEqual(
    result.tasks.map((task) => task.start),
    Array.from({ length: 24 }, (_, h) => h * 60),
  );
  assert(result.tasks.every((task) => task.minutes === null));
});

test('dirty snapshots and unapproved data never enter the private language examples', () => {
  const task = { title: 'Ном унших', start: 600, minutes: null };
  const valid = { text: '10 цагт ном унших', tasks: [task], source: 'correction' };
  const data = [
    valid,
    { ...valid, accepted: false },
    { ...valid, source: 'generated' },
    { ...valid, text: 'Сайн уу миний хайраа' },
    { ...valid, tasks: [task, task] },
  ];
  assert.deepEqual(trustedLanguageExamples({ examples: data }), [valid]);
  assert.deepEqual(trustedLanguageExamples({ examples: data, learningEnabled: false }), []);
  assert.equal(validLearningPair('Сайн уу!', [task]), false);
});

test('detailed task clauses retain parenthesized details and distinguish negation and conditional plans', () => {
  const result = planFromText(
    '9 цагт тайлан бичих (дүгнэлт, зураг болон хүснэгт) 30 минут. 10 цагт фитнес явахгүй. 11 цагт багш руу залгах. Хэрэв завтай бол 13 цагт ном унших.',
  );
  assert.equal(result.tasks.length, 2);
  assert.deepEqual(
    result.tasks.map((task) => task.start),
    [540, 660],
  );
  assert(result.tasks[0].title.includes('(дүгнэлт, зураг болон хүснэгт)'));
  assert.equal(result.tasks[0].minutes, 30);
  assert.equal(result.interpretation.notes.length, 2);
});

test('a model cannot swap activities between their explicit times', async () => {
  const result = await understandAndPlan(
    '9 цагт ном унших, 10 цагт фитнес явах',
    [],
    {},
    {
      model: 'test',
      fetch: async () => ({
        ok: true,
        json: async () => ({
          message: {
            content: JSON.stringify({
              intent: 'add',
              canonical: '9 цагт фитнес явах, 10 цагт ном унших',
              question: '',
            }),
          },
        }),
      }),
    },
  );
  assert.equal(result.interpretation.modelFallback, true);
  assert.equal(result.tasks[0].title, 'Ном унших');
  assert.equal(result.tasks[0].start, 540);
});
