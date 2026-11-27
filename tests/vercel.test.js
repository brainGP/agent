import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes, createHash } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import { gunzipSync } from 'node:zlib';
import { createRequestAdapter } from '../backend/vercel-handler.js';
import { deploymentProblems } from '../backend/deployment-check.js';

test('Web adapter preserves body streams, multiple cookies, binary responses and lazy reuse', async () => {
  let loads = 0;
  const adapter = createRequestAdapter(async () => {
    loads++;
    return async (req, res) => {
      assert.equal(req.headers.host, 'app.test');
      assert.equal(req.socket.encrypted, true);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      assert.equal(Buffer.concat(chunks).toString(), 'Монгол бичвэр');
      res.setHeader('Set-Cookie', ['a=1; HttpOnly; Secure', 'b=2; HttpOnly; Secure']);
      res.writeHead(201, { 'Content-Type': 'application/octet-stream' });
      res.end(Buffer.from([0, 1, 255]));
    };
  });
  for (let i = 0; i < 2; i++) {
    const result = await adapter(
      new Request('https://app.test/api/test', { method: 'POST', body: 'Монгол бичвэр' }),
    );
    assert.equal(result.status, 201);
    assert.equal(result.headers.getSetCookie().length, 2);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()), Buffer.from([0, 1, 255]));
  }
  assert.equal(loads, 1);
});

test('deployment checker rejects placeholders, localhost, unprotected workers and conflicting database URLs', () => {
  const env = {
    GOOGLE_CLIENT_ID: 'public.apps.googleusercontent.com',
    MONGODB_URI: 'mongodb+srv://account:encoded@cluster.test/app',
    VOICE_SERVICE_URL: 'https://workers.test/voice',
    VOICE_SERVICE_TOKEN: 'a'.repeat(64),
    OLLAMA_URL: 'https://workers.test/llm',
    OLLAMA_API_KEY: 'b'.repeat(64),
    OLLAMA_MODEL: 'qwen3.5:2b',
  };
  assert.deepEqual(deploymentProblems(env), []);
  for (const change of [
    { VOICE_SERVICE_URL: 'http://localhost:8080' },
    { VOICE_SERVICE_TOKEN: 'short' },
    { OLLAMA_URL: 'https://workers.your-domain.example/llm' },
    { MONGO_URL: 'mongodb://different/test' },
    { OLLAMA_API_KEY: env.VOICE_SERVICE_TOKEN },
  ])
    assert(deploymentProblems({ ...env, ...change }).length > 0);
});

test(
  'ordinary Next production server runs Vercel API routes, MongoDB, CSP and authenticated planning',
  { timeout: 90000 },
  async () => {
    const set = await MongoMemoryReplSet.create({
      binary: { version: '8.0.17', downloadDir: '.cache/mongodb' },
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    const uri = set.getUri('vercel_test'),
      client = new MongoClient(uri);
    let child,
      output = '';
    try {
      await client.connect();
      const token = randomBytes(32).toString('base64url');
      await client
        .db()
        .collection('users')
        .insertOne({
          _id: 'user:vercel',
          id: 'user:vercel',
          google_sub: 'fixture',
          email: 'vercel@example.com',
          name: 'Vercel test',
          created_at: new Date().toISOString(),
        });
      await client
        .db()
        .collection('auth_sessions')
        .insertOne({
          _id: createHash('sha256').update(token).digest('hex'),
          user_id: 'user:vercel',
          expires_at: new Date(Date.now() + 600000),
        });
      child = spawn(process.execPath, ['scripts/vercel-fixture.mjs'], {
        env: {
          ...process.env,
          NODE_ENV: 'test',
          VERCEL: '1',
          MONGODB_URI: uri,
          MONGO_URL: '',
          MONGODB_DB: 'vercel_test',
          DATABASE_URL: '',
          GOOGLE_CLIENT_ID: 'fixture.apps.googleusercontent.com',
          OLLAMA_MODEL: '',
          OLLAMA_URL: '',
          OLLAMA_API_KEY: '',
          VOICE_SERVICE_URL: '',
          VOICE_SERVICE_TOKEN: '',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.stdout.on('data', (data) => (output += data));
      child.stderr.on('data', (data) => (output += data));
      let port;
      for (let i = 0; i < 600; i++) {
        port = output.match(/"port":(\d+)/)?.[1];
        if (port) break;
        if (child.exitCode !== null) assert.fail(output.slice(-4000));
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert(port, output.slice(-4000));
      const base = `http://127.0.0.1:${port}`;
      for (const path of ['/', '/history', '/settings']) {
        const response = await fetch(base + path),
          html = await response.text();
        assert.equal(response.status, 200, path);
        const nonce = response.headers
          .get('content-security-policy')
          ?.match(/'nonce-([^']+)'/)?.[1];
        assert(nonce);
        assert(html.includes(`nonce="${nonce}"`));
      }
      const request = async (path, method = 'GET', value, auth = true) =>
        fetch(base + path, {
          method,
          headers: {
            Origin: base,
            ...(auth ? { Cookie: `api_session=${token}` } : {}),
            ...(value ? { 'Content-Type': 'application/json' } : {}),
          },
          body: value ? JSON.stringify(value) : undefined,
        });
      assert.equal((await request('/health/ready')).status, 200);
      const config = await request('/api/auth/config', 'GET', undefined, false);
      assert.equal(config.status, 200);
      assert(config.headers.getSetCookie()[0].includes('HttpOnly'));
      assert.equal((await request('/api/conversations', 'GET', undefined, false)).status, 401);
      assert.equal((await (await request('/api/auth/session')).json()).user.id, 'user:vercel');
      const prefs = await (await request('/api/settings')).json();
      assert.equal(
        (await request('/api/settings', 'PUT', { ...prefs, breakMinutes: 15 })).status,
        200,
      );
      let response = await request('/api/conversations', 'POST', { date: '2026-11-22' });
      assert.equal(response.status, 201);
      let plan = await response.json();
      response = await request(`/api/conversations/${plan.id}/messages`, 'POST', {
        text: '14 tsagas usee tsasuulna',
        revision: plan.revision,
        requestKey: 'vercel-request-001',
      });
      assert.equal(response.status, 200);
      plan = await response.json();
      assert.equal(plan.tasks[0].title, 'Үсээ засуулах');
      response = await request(`/api/conversations/${plan.id}/feedback`, 'POST', {
        rating: 'helpful',
        messageId: plan.messages.at(-1).id,
        revision: plan.revision,
      });
      assert.equal(response.status, 200);
      const archive = await request('/api/export?format=gzip');
      assert.equal(archive.status, 200);
      assert.equal(
        JSON.parse(gunzipSync(Buffer.from(await archive.arrayBuffer()))).conversations.length,
        1,
      );
      assert.equal((await (await request('/api/voice/status')).json()).ready, false);
      const rejected = await fetch(base + '/api/auth/logout', {
        method: 'POST',
        headers: { Cookie: `api_session=${token}`, Origin: 'https://attacker.test' },
      });
      assert.equal(rejected.status, 403);
      const logout = await request('/api/auth/logout', 'POST', {});
      assert.equal(logout.status, 200);
      assert(logout.headers.getSetCookie().some((cookie) => cookie.includes('Max-Age=0')));
      assert.equal((await request('/api/conversations')).status, 401);
      assert(!output.includes('Critical dependency'), output.slice(-2000));
    } finally {
      if (child?.exitCode === null) {
        const done = once(child, 'exit');
        child.kill('SIGTERM');
        await done;
      }
      await client.close();
      await set.stop();
    }
  },
);
