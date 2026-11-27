import test from 'node:test';
import assert from 'node:assert/strict';
import { understandAndPlan, nearestLanguageExamples } from '../backend/services/language-model.js';
test('default rules handle Latin Mongolian with no model', async () => {
  const result = await understandAndPlan('bi 9 tsagaas biy tamirtai', [], {}, { model: '' });
  assert.equal(result.tasks[0].start, 540);
  assert.equal(result.interpretation.engine, 'mongolian-rules-v6');
});
test('local model rewrites are validated through the scheduler', async () => {
  const mock = async (_url, options) => {
    const body = JSON.parse(options.body);
    assert.equal(body.stream, false);
    assert(body.format.properties.intent);
    return {
      ok: true,
      json: async () => ({
        message: {
          content: JSON.stringify({
            intent: 'add',
            canonical: '09:00 цагаас биеийн тамир',
            question: '',
          }),
        },
      }),
    };
  };
  const result = await understandAndPlan(
    'bi 9 tsagaas biy tamirtai',
    [],
    {},
    { model: 'test-model', fetch: mock },
  );
  assert.equal(result.tasks[0].start, 540);
  assert.equal(result.interpretation.engine, 'ollama');
});
test('model cannot replace an explicitly stated clock time', async () => {
  const result = await understandAndPlan(
    'bi 9 tsagaas biy tamirtai',
    [],
    {},
    {
      model: 'test-model',
      fetch: async () => ({
        ok: true,
        json: async () => ({
          message: {
            content: JSON.stringify({
              intent: 'add',
              canonical: '11 цагт биеийн тамир',
              question: '',
            }),
          },
        }),
      }),
    },
  );
  assert.equal(result.tasks[0].start, 540);
  assert.equal(result.interpretation.modelFallback, true);
});
test('model failures keep the useful deterministic result', async () => {
  const result = await understandAndPlan(
    'oroi 7 tsagt gym',
    [],
    {},
    {
      model: 'test-model',
      fetch: async () => {
        throw new Error('offline');
      },
    },
  );
  assert.equal(result.tasks[0].start, 1140);
  assert.equal(result.interpretation.modelFallback, true);
});
test('training retrieval selects relevant examples without inventing slots', () => {
  const examples = [
    { text: 'би хичээлтэй', intent: 'calendar_set' },
    { text: 'кофе уумаар байна', intent: 'cooking_query' },
  ];
  assert.equal(nearestLanguageExamples('bi hicheeltei', examples)[0].intent, 'calendar_set');
});

test('an unavailable model keeps both shorthand tasks without a technical footer', async () => {
  const result = await understandAndPlan(
    '10 tsagt nom unshih, 11t bagsh ruu zalgah',
    [],
    {},
    {
      model: 'test-model',
      fetch: async () => {
        throw new Error('offline');
      },
    },
  );
  assert.equal(result.tasks.length, 2);
  assert.equal(result.interpretation.modelFallback, true);
  assert(!result.reply.includes('Локал хэлний загварт'));
});
test('accepted private examples reuse corrected titles but never their times or durations', async () => {
  const context = {
    examples: [
      {
        text: '10t deep work',
        source: 'correction',
        tasks: [{ title: 'Төвлөрч ажиллах', start: 600, minutes: 60 }],
      },
    ],
  };
  const result = await understandAndPlan('14t deep work', [], context, { model: '' });
  assert.equal(result.tasks[0].title, 'Төвлөрч ажиллах');
  assert.equal(result.tasks[0].start, 840);
  assert.equal(result.tasks[0].minutes, null);
  assert.equal(result.interpretation.personalized, true);
  const other = await understandAndPlan('14t deep work', [], {}, { model: '' });
  assert.notEqual(other.tasks[0].title, 'Төвлөрч ажиллах');
});

test('a model cannot discard the second explicit task while keeping its clock token', async () => {
  const result = await understandAndPlan(
    '10 tsagt nom unshih, 11t bagsh ruu zalgah',
    [],
    {},
    {
      model: 'test-model',
      fetch: async () => ({
        ok: true,
        json: async () => ({
          message: {
            content: JSON.stringify({
              intent: 'add',
              canonical: '10 цагт ном унших, 11 цагт',
              question: '',
            }),
          },
        }),
      }),
    },
  );
  assert.equal(result.tasks.length, 2);
  assert.equal(result.interpretation.modelFallback, true);
});
test('disabled or rejected learning examples do not personalize a task', async () => {
  const example = {
    text: '10t deep work',
    source: 'correction',
    tasks: [{ title: 'Хувийн нэр', start: 600, minutes: 60 }],
  };
  for (const context of [
    { learningEnabled: false, examples: [example] },
    { examples: [{ ...example, accepted: false }] },
  ]) {
    const result = await understandAndPlan('14t deep work', [], context, { model: '' });
    assert.notEqual(result.tasks[0].title, 'Хувийн нэр');
  }
});

test('model cannot turn a validated time edit into a deletion or invent its duration', async () => {
  const previous = [
    {
      id: 'book',
      title: 'Ном унших',
      start: 540,
      minutes: null,
      done: false,
      durationSource: 'unknown',
    },
  ];
  for (const output of [
    { intent: 'remove', canonical: '10 цагт ном унших хас', question: '' },
    { intent: 'update', canonical: 'ном унших 10 цагт 30 минут болго', question: '' },
  ]) {
    const result = await understandAndPlan(
      '10 tsagt bolgo',
      previous,
      {},
      {
        model: 'test-model',
        fetch: async () => ({
          ok: true,
          json: async () => ({ message: { content: JSON.stringify(output) } }),
        }),
      },
    );
    assert.equal(result.tasks.length, 1);
    assert.equal(result.tasks[0].start, 600);
    assert.equal(result.tasks[0].minutes, null);
    assert.equal(result.interpretation.modelFallback, true);
  }
});
