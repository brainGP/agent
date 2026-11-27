import test from 'node:test';
import assert from 'node:assert/strict';
import { proxyRequest, validProxyToken } from '../backend/api-proxy.js';
import { deploymentProblems } from '../backend/deployment-check.js';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';

test('proxy rejects cross-origin requests and oversized audio before contacting backend', async () => {
  const env = {
    NODE_ENV: 'test',
    BACKEND_URL: 'http://backend.test',
    API_PROXY_TOKEN: 'a'.repeat(64),
  };
  const forbiddenFetch = () => assert.fail('Backend must not receive rejected requests');
  assert.equal(
    (
      await proxyRequest(
        new Request('https://app.test/api/auth/logout', {
          method: 'POST',
          headers: { Origin: 'https://evil.test' },
        }),
        env,
        forbiddenFetch,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await proxyRequest(
        new Request('https://app.test/api/voice/transcribe', {
          method: 'POST',
          body: new Uint8Array(4 * 1024 * 1024 + 1),
        }),
        env,
        forbiddenFetch,
      )
    ).status,
    413,
  );
  assert(!validProxyToken('a', env.API_PROXY_TOKEN));
  assert(!validProxyToken('x', 'x'));
  assert.deepEqual(
    deploymentProblems({ ...env, BACKEND_URL: 'https://backend.test', SERVICE_MODE: 'frontend' }),
    [],
  );
  assert(deploymentProblems({ ...env, SERVICE_MODE: 'frontend' }).length > 0);
});

test('separate frontend proxy preserves Google login, sessions, export and CSRF checks', async () => {
  const token = 'b'.repeat(64),
    backend = await launchTestServer({ proxyToken: token });
  const env = { NODE_ENV: 'test', BACKEND_URL: backend.base, API_PROXY_TOKEN: token };
  const request = (path, method = 'GET', value, cookie = '') =>
    proxyRequest(
      new Request('https://app.test' + path, {
        method,
        headers: {
          Origin: 'https://app.test',
          Cookie: cookie,
          'Content-Type': 'application/json',
          'x-api-proxy-token': 'spoofed',
        },
        body: value === undefined ? undefined : JSON.stringify(value),
      }),
      env,
    );
  try {
    assert.equal((await fetch(backend.base + '/api/auth/session')).status, 401);
    const challenge = await request('/api/auth/config');
    assert.equal(challenge.status, 200);
    const config = await challenge.json();
    const login = await request(
      '/api/auth/google',
      'POST',
      {
        credential: backend.credential(config.nonce),
      },
      challenge.headers.getSetCookie()[0].split(';')[0],
    );
    assert.equal(login.status, 200);
    const cookie = login.headers
      .getSetCookie()
      .find((c) => c.startsWith('api_session='))
      .split(';')[0];
    assert((await (await request('/api/auth/session', 'GET', undefined, cookie)).json()).user);
    assert.equal(
      (await request('/api/export?format=gzip', 'GET', undefined, cookie)).headers.get(
        'content-type',
      ),
      'application/gzip',
    );
    const spoof = await fetch(backend.base + '/api/auth/logout', {
      method: 'POST',
      headers: {
        Cookie: cookie,
        Origin: 'https://evil.test',
        'x-forwarded-host': 'app.test',
        'x-api-proxy-token': token,
      },
    });
    assert.equal(spoof.status, 403);
    assert.equal((await request('/api/auth/logout', 'POST', {}, cookie)).status, 200);
  } finally {
    await backend.close();
  }
});
