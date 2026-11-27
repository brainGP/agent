import { spawn } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function launchTestServer(options = {}) {
  const folder = await mkdtemp(join(tmpdir(), 'api-auth-test-'));
  const { publicKey, privateKey } =
    options.keys || generateKeyPairSync('rsa', { modulusLength: 2048 });
  const clientId = options.clientId ?? 'test-client.apps.googleusercontent.com';
  let child,
    base,
    errors = '';
  async function start() {
    await new Promise((resolve, reject) => {
      child = spawn(process.execPath, ['scripts/auth-fixture.mjs'], {
        env: {
          ...process.env,
          NODE_ENV: 'test',
          API_PROXY_TOKEN: options.proxyToken || '',
          BACKEND_URL: '',
          OLLAMA_MODEL: '',
          DB_POOL_SIZE: '1',
          MONGODB_URI: options.mongoUri || '',
          MONGO_URL: options.mongoUrl || '',
          MONGODB_DB: options.mongoDb || '',
          DATABASE_URL: options.databaseUrl || '',
          DB_PATH: options.dbPath || join(folder, 'test.sqlite'),
          AUTH_FIXTURE_FRONTEND: options.frontend ? '1' : '0',
          AUTH_FIXTURE_CLIENT_ID: clientId,
          AUTH_FIXTURE_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'pem' }),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      child.stderr.on('data', (d) => (errors += d));
      child.once('error', reject);
      let output = '',
        started = false;
      const ready = (d) => {
        output += d;
        let end;
        while ((end = output.indexOf('\n')) !== -1) {
          const line = output.slice(0, end);
          output = output.slice(end + 1);
          if (!line.startsWith('{')) continue;
          try {
            const value = JSON.parse(line);
            if (value.port) {
              started = true;
              base = `http://127.0.0.1:${value.port}`;
              child.stdout.off('data', ready);
              resolve();
            }
          } catch {}
        }
      };
      child.stdout.on('data', ready);
      child.once('exit', (code) => {
        if (!started) reject(new Error(errors || `Test server exited before listening (${code}).`));
      });
    });
  }
  async function stop() {
    if (child?.exitCode === null)
      await new Promise((resolve) => {
        child.once('exit', resolve);
        child.kill();
      });
  }
  async function request(path, method = 'GET', data, identity = '') {
    const response = await fetch(base + path, {
      method,
      headers: {
        Cookie: identity,
        Origin: base,
        ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    return {
      status: response.status,
      data: await response.json(),
      cookies: response.headers.getSetCookie(),
    };
  }
  function credential(nonce, subject = 'account-one', overrides = {}) {
    const header = Buffer.from(
      JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: 'local-test-key' }),
    ).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({
        sub: subject,
        aud: clientId,
        iss: 'https://accounts.google.com',
        iat: Math.floor(Date.now() / 1000) - 10,
        exp: Math.floor(Date.now() / 1000) + 3600,
        nonce,
        email: `${subject}@example.com`,
        email_verified: true,
        name: subject,
        ...overrides,
      }),
    ).toString('base64url');
    const input = `${header}.${payload}`;
    return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
  }
  async function challenge() {
    const result = await request('/api/auth/config');
    return {
      nonce: result.data.nonce,
      cookie: result.cookies[0].split(';')[0],
      config: result.data,
    };
  }
  async function login(subject = 'account-one', extraCookie = '') {
    const { nonce, cookie } = await challenge();
    const result = await request(
      '/api/auth/google',
      'POST',
      { credential: credential(nonce, subject) },
      [cookie, extraCookie].filter(Boolean).join('; '),
    );
    if (result.status !== 200) throw new Error(`Fixture login failed: ${result.data.error}`);
    return {
      ...result,
      cookie: result.cookies.find((c) => c.startsWith('api_session=')).split(';')[0],
    };
  }
  try {
    if (options.seed) await options.seed(join(folder, 'test.sqlite'));
    await start();
  } catch (e) {
    await stop();
    await rm(folder, { recursive: true, force: true });
    throw e;
  }
  return {
    get errors() {
      return errors;
    },
    get base() {
      return base;
    },
    clientId,
    request,
    credential,
    challenge,
    login,
    async restart() {
      await stop();
      await start();
    },
    async close() {
      await stop();
      await rm(folder, { recursive: true, force: true });
    },
  };
}
