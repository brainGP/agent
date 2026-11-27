import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { listen, startPort } from '../backend/listen.js';

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}
async function occupy(port = 0) {
  const server = createServer();
  await listen(server, { host: '127.0.0.1', port, fallback: true });
  return server;
}
test('development skips busy ports without stopping the existing server', async () => {
  const occupied = await occupy(14000);
  const candidate = createServer((req, res) => res.end('ready'));
  const start = occupied.address().port;
  const skipped = [];
  try {
    const port = await listen(candidate, {
      host: '127.0.0.1',
      port: start,
      fallback: true,
      onBusy: (p) => skipped.push(p),
    });
    assert(port > start);
    assert(skipped.includes(start));
    assert.equal(await (await fetch(`http://127.0.0.1:${port}`)).text(), 'ready');
    assert.equal(occupied.listening, true);
  } finally {
    await close(candidate);
    await close(occupied);
  }
});
test('production reports a busy configured port instead of silently moving', async () => {
  const occupied = await occupy();
  const candidate = createServer();
  try {
    await assert.rejects(listen(candidate, { host: '127.0.0.1', port: occupied.address().port }), {
      code: 'EADDRINUSE',
    });
  } finally {
    await close(candidate);
    await close(occupied);
  }
});
test('configured starting port rejects invalid values', () => {
  assert.equal(startPort(), 3000);
  assert.equal(startPort('3001'), 3001);
  for (const value of [0, 65536, 3.5, 'bad', '']) assert.throws(() => startPort(value));
});

test(
  'two actual Next dev instances use separate ports and lock directories',
  { timeout: 60000 },
  async () => {
    const { spawn } = await import('node:child_process');
    const { mkdtemp, rm, access } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const folder = await mkdtemp(join(tmpdir(), 'api-dev-ports-'));
    const occupied = await occupy(14000);
    const start = occupied.address().port;
    const children = [];
    const ports = [];
    async function launch(index) {
      const child = spawn(process.execPath, ['backend/start.js', '--dev'], {
        env: {
          ...process.env,
          NODE_ENV: 'development',
          HOST: '127.0.0.1',
          PORT: String(start),
          API_NEXT_DEV_PORT: '',
          MONGODB_URI: '',
          MONGO_URL: '',
          DATABASE_URL: '',
          DB_PATH: join(folder, `app-${index}.sqlite`),
          OLLAMA_MODEL: '',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      children.push(child);
      return new Promise((resolve, reject) => {
        let output = '';
        child.stdout.on('data', (data) => {
          output += data;
          const match = output.match(/API · Next.js · http:\/\/127\.0\.0\.1:(\d+)/);
          if (match) resolve(Number(match[1]));
        });
        child.stderr.on('data', (data) => (output += data));
        child.once('error', reject);
        child.once('exit', (code) => reject(new Error(`Next dev exited (${code}): ${output}`)));
      });
    }
    try {
      const first = await launch(1);
      ports.push(first);
      const second = await launch(2);
      ports.push(second);
      assert(first > start);
      assert(second > start);
      assert.notEqual(second, first);
      for (const port of ports) {
        await access(`frontend/.next-dev/instances/${port}/dev/lock`);
        const response = await fetch(`http://127.0.0.1:${port}/history`);
        assert.equal(response.status, 200);
        assert.match(await response.text(), /<title>API<\/title>/);
      }
    } finally {
      for (const child of children)
        if (child.exitCode === null) {
          await new Promise((resolve) => {
            child.once('exit', resolve);
            child.kill('SIGINT');
          });
        }
      await close(occupied);
      await rm(folder, { recursive: true, force: true });
      for (const port of ports)
        await rm(`frontend/.next-dev/instances/${port}`, { recursive: true, force: true });
    }
  },
);
