import test from 'node:test';
import assert from 'node:assert/strict';
import { launchTestServer } from '../scripts/test-support/http-harness.mjs';

test('Next App Router serves deep links, assets and nonce-protected scripts alongside authenticated API', async () => {
  const app = await launchTestServer({ frontend: true });
  try {
    const account = await app.login();
    const plan = await app.request(
      '/api/conversations',
      'POST',
      { date: '2026-11-20' },
      account.cookie,
    );
    const paths = ['/', '/history', '/settings', `/plan/${plan.data.id}`];
    let assets;
    for (const path of paths) {
      const response = await fetch(app.base + path);
      assert.equal(response.status, 200, path);
      assert.match(response.headers.get('content-type'), /text\/html/);
      const html = await response.text();
      assert.match(html, /<html lang="mn"/);
      assert.match(html, /<title>API<\/title>/);
      const nonce = response.headers.get('content-security-policy').match(/'nonce-([^']+)'/)[1];
      assert(nonce);
      const scripts = [...html.matchAll(/<script\b([^>]*)>/g)];
      assert(scripts.length > 0, 'Next hydration scripts must be present');
      for (const [, attributes] of scripts)
        assert(attributes.includes(`nonce="${nonce}"`), attributes);
      assets ||= [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^\"]+)"/g)].map(
        (match) => match[1],
      );
    }
    assert(assets.length > 0);
    for (const path of new Set(assets))
      assert.equal((await fetch(app.base + path)).status, 200, path);
    assert.equal((await fetch(app.base + '/does-not-exist')).status, 404);
    assert.equal((await app.request('/health/ready')).status, 200);
    assert.equal(
      (await app.request(`/api/conversations/${plan.data.id}`, 'GET', undefined, account.cookie))
        .status,
      200,
    );
    assert.equal((await app.request('/api/conversations')).status, 401);
  } finally {
    await app.close();
  }
});
