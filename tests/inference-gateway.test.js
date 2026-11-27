import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createInferenceGateway } from '../backend/inference/gateway.js';

test('public inference gateway authenticates, restricts models/routes and hides upstream failures', async () => {
  const key = 'test-key-'.repeat(8),
    calls = [];
  let fail = false;
  const app = createInferenceGateway({
    token: key,
    model: 'test:2b',
    fetcher: async (url, options = {}) => {
      calls.push({ url, options });
      assert.equal(options.headers?.Authorization, undefined);
      return {
        ok: !fail,
        status: fail ? 500 : 200,
        json: async () =>
          fail
            ? { error: 'internal-private-details' }
            : url.endsWith('/api/tags')
              ? { models: [{ name: 'test:2b' }] }
              : { message: { content: '{"ok":true}' } },
      };
    },
  });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const base = `http://127.0.0.1:${app.address().port}`;
  const send = (path, body, authorized = true) =>
    fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        ...(authorized ? { Authorization: `Bearer ${key}` } : {}),
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    assert.equal((await send('/api/tags', undefined, false)).status, 401);
    assert.equal(calls.length, 0);
    assert.equal((await send('/health', undefined, false)).status, 200);
    assert.equal((await send('/api/delete', {})).status, 404);
    assert.equal(
      (await send('/api/chat', { model: 'another', stream: false, messages: [] })).status,
      400,
    );
    assert.equal(
      (await send('/api/chat', { model: 'test:2b', stream: true, messages: [] })).status,
      400,
    );
    assert.equal(
      (
        await send('/api/chat', {
          model: 'test:2b',
          stream: false,
          messages: [],
          options: { num_ctx: 1000000 },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await send('/api/chat', {
          model: 'test:2b',
          stream: false,
          messages: [{ role: 'user', content: 'Сайн уу' }],
        })
      ).status,
      200,
    );
    fail = true;
    const rejected = await send('/api/tags');
    assert.equal(rejected.status, 503);
    assert(!(await rejected.text()).includes('internal-private-details'));
  } finally {
    await new Promise((resolve) => app.close(resolve));
  }
});

test('voice client uses the worker token and Vercel refuses an insecure local worker', async () => {
  const keys = ['VOICE_SERVICE_URL', 'VOICE_SERVICE_TOKEN', 'VERCEL'];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  try {
    process.env.VOICE_SERVICE_URL = 'https://workers.test/voice';
    process.env.VOICE_SERVICE_TOKEN = 'a'.repeat(64);
    process.env.VERCEL = '1';
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(options.headers.Authorization, `Bearer ${process.env.VOICE_SERVICE_TOKEN}`);
      return {
        ok: true,
        json: async () =>
          url.endsWith('/health')
            ? { ready: true, language: 'mn', version: 2 }
            : { text: 'Үсээ засуулах', language: 'mn' },
      };
    };
    const remote = await import('../backend/services/voice.js?authenticated-worker');
    assert.equal((await remote.voiceStatus()).ready, true);
    assert.equal((await remote.transcribeAudio(Buffer.from('audio'))).text, 'Үсээ засуулах');
    assert.equal(calls, 2);
    process.env.VOICE_SERVICE_URL = 'http://127.0.0.1:8080';
    const unsafe = await import('../backend/services/voice.js?insecure-worker');
    assert.equal((await unsafe.voiceStatus()).ready, false);
    await assert.rejects(
      unsafe.transcribeAudio(Buffer.from('audio')),
      (error) => error.status === 503,
    );
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test('LLM readiness and normalization authenticate to the protected Ollama gateway', async () => {
  const keys = ['OLLAMA_URL', 'OLLAMA_MODEL', 'OLLAMA_API_KEY', 'VERCEL'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const original = globalThis.fetch;
  try {
    process.env.OLLAMA_URL = 'https://workers.test/llm';
    process.env.OLLAMA_MODEL = 'test:2b';
    process.env.OLLAMA_API_KEY = 'c'.repeat(64);
    process.env.VERCEL = '1';
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(options.headers.Authorization, `Bearer ${process.env.OLLAMA_API_KEY}`);
      return {
        ok: true,
        json: async () =>
          url.endsWith('/api/tags')
            ? { models: [{ name: 'test:2b' }] }
            : {
                message: {
                  content: JSON.stringify({
                    intent: 'add',
                    canonical: '12 цагт шоу нэвтрүүлэг үзэх',
                    question: '',
                  }),
                },
              },
      };
    };
    const { modelStatus } = await import('../backend/services/llm-runtime.js');
    const { understandAndPlan } = await import('../backend/services/language-model.js');
    assert.equal((await modelStatus()).available, true);
    const result = await understandAndPlan('12 tsagt show nevtruuleg uzne', [], {});
    assert.equal(result.interpretation.engine, 'ollama');
    assert.equal(result.tasks[0].start, 720);
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = original;
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});
