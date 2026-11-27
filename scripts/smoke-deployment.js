const origin = process.argv.find((arg) => arg.startsWith('--origin='))?.slice(9);
if (!origin || !/^https:\/\//.test(origin))
  throw new Error('Pass --origin=https://your-app.vercel.app');
const base = new URL(origin).origin;
for (const path of ['/', '/history', '/settings', '/plan/new']) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(15000) });
  const html = await response.text(),
    nonce = response.headers.get('content-security-policy')?.match(/'nonce-([^']+)'/)?.[1];
  if (!response.ok || !nonce || !html.includes(`nonce="${nonce}"`))
    throw new Error(`Page/CSP check failed: ${path}`);
  console.log(`${path}: page and CSP ready.`);
}
for (const [path, status] of [
  ['/api/auth/config', 200],
  ['/api/auth/session', 200],
  ['/api/conversations', 401],
  ['/health/ready', 200],
]) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(15000) });
  if (response.status !== status) throw new Error(`Endpoint check failed: ${path}`);
  if (path === '/api/auth/config' && !(await response.json()).configured)
    throw new Error('Google Client ID missing.');
  console.log(`${path}: expected response.`);
}
console.log(
  'Public HTTP checks passed. Complete a real Google login and microphone test in the browser.',
);
