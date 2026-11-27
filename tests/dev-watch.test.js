import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, readFile, access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash } from 'node:crypto';
import { listen } from '../backend/listen.js';

// Run explicitly in isolation: a real build must not race other tests that use
// production output. npm test --ignore-scripts -- tests/dev-build.integration.mjs
const checkBuild = process.env.API_VERIFY_BUILD_ISOLATION === '1';
test(
  `actual watch-mode dev startup compiles pages and handles voice without worker IPC errors${checkBuild ? ' during a production build' : ''}`,
  { timeout: checkBuild ? 180000 : 60000 },
  async () => {
    const folder = await mkdtemp(join(tmpdir(), 'api-watch-'));
    const dbPath = join(folder, 'test.sqlite');
    const reservation = createServer();
    await listen(reservation, { host: '127.0.0.1', port: 16000, fallback: true });
    const port = reservation.address().port;
    await new Promise((resolve) => reservation.close(resolve));
    const child = spawn(process.execPath, ['../scripts/dev.js'], {
      cwd: 'frontend',
      env: {
        ...process.env,
        MONGODB_URI: '',
        MONGO_URL: '',
        DATABASE_URL: '',
        VOICE_SERVICE_URL: '',
        DB_PATH: dbPath,
        PORT: String(port),
        HOST: '127.0.0.1',
        NODE_ENV: 'development',
        API_NEXT_DEV_PORT: '',
        OLLAMA_MODEL: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    let actual;
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    try {
      for (let i = 0; i < 200; i++) {
        const match = output.match(/API · Next.js · http:\/\/127\.0\.0\.1:(\d+)/);
        if (match) {
          actual = Number(match[1]);
          break;
        }
        if (child.exitCode !== null) assert.fail(output);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert(actual, output);
      const response = await fetch(`http://127.0.0.1:${actual}/plan/new`);
      assert.equal(response.status, 200);
      await response.text();
      const devDir = `frontend/.next-dev/instances/${actual}/dev`;
      await access(`${devDir}/routes-manifest.json`);
      if (checkBuild) {
        const sentinel = `${devDir}/build-isolation-check`;
        await writeFile(sentinel, 'active dev output');
        await promisify(execFile)(
          process.execPath,
          ['node_modules/next/dist/bin/next', 'build', 'frontend', '--webpack'],
          {
            env: { ...process.env, NODE_ENV: 'production', API_NEXT_DEV_PORT: String(actual) },
            timeout: 120000,
            maxBuffer: 2 * 1024 * 1024,
          },
        );
        assert.equal(await readFile(sentinel, 'utf8'), 'active dev output');
        await access(`${devDir}/routes-manifest.json`);
        for (const path of ['/settings', '/history', '/plan/new']) {
          const afterBuild = await fetch(`http://127.0.0.1:${actual}${path}`);
          assert.equal(afterBuild.status, 200);
          await afterBuild.text();
        }
      }
      const token = randomBytes(32).toString('base64url');
      const db = new DatabaseSync(dbPath);
      try {
        db.prepare('INSERT INTO users VALUES (?,?,?,?,?)').run(
          'user:watch-test',
          'watch-test',
          'test@example.com',
          'Watch test',
          new Date().toISOString(),
        );
        db.prepare('INSERT INTO auth_sessions VALUES (?,?,?)').run(
          createHash('sha256').update(token).digest('hex'),
          'user:watch-test',
          Date.now() + 60000,
        );
      } finally {
        db.close();
      }
      const voice = await fetch(`http://127.0.0.1:${actual}/api/voice/status`, {
        headers: { Cookie: `api_session=${token}` },
      });
      assert.equal(voice.status, 200);
      assert.equal((await voice.json()).language, 'mn');
      await new Promise((resolve) => setTimeout(resolve, 300));
      assert(!output.includes('Unexpected response from worker'), output.slice(-3000));
      assert(!output.includes('uncaughtException'), output.slice(-3000));
      assert(!output.includes('ENOENT'), output.slice(-3000));
      assert(!output.includes('Persisting failed'), output.slice(-3000));
    } finally {
      if (child.exitCode === null) {
        const done = once(child, 'exit');
        child.kill('SIGINT');
        await done;
      }
      await rm(folder, { recursive: true, force: true });
      if (actual)
        await rm(`frontend/.next-dev/instances/${actual}`, { recursive: true, force: true });
    }
  },
);
