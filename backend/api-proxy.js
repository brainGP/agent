import { timingSafeEqual } from 'node:crypto';

export function validProxyToken(value, expected = process.env.API_PROXY_TOKEN) {
  if (typeof value !== 'string' || typeof expected !== 'string' || expected.length < 32)
    return false;
  const a = Buffer.from(value),
    b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Browser traffic stays same-origin. Only the frontend server knows this token.
export async function proxyRequest(request, env = process.env, fetcher = fetch) {
  const url = new URL(request.url);
  const host = request.headers.get('host') || url.host;
  const origin = request.headers.get('origin');
  if (origin && origin !== `https://${host}` && origin !== `http://${host}`)
    return Response.json({ error: 'Origin rejected' }, { status: 403 });
  const upstream = new URL(env.BACKEND_URL);
  if (
    (upstream.protocol !== 'https:' && env.NODE_ENV !== 'test') ||
    !['https:', 'http:'].includes(upstream.protocol) ||
    upstream.username ||
    upstream.password ||
    upstream.pathname !== '/' ||
    upstream.search ||
    upstream.hash ||
    !validProxyToken(env.API_PROXY_TOKEN, env.API_PROXY_TOKEN)
  )
    throw new Error('Invalid backend proxy configuration');
  const headers = new Headers();
  for (const name of ['cookie', 'content-type', 'origin', 'accept']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('x-api-proxy-token', env.API_PROXY_TOKEN);
  headers.set('x-forwarded-host', host);
  headers.set('x-forwarded-proto', url.protocol.slice(0, -1));
  let body;
  if (request.body) {
    const reader = request.body.getReader(),
      chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4 * 1024 * 1024) {
        await reader.cancel();
        return Response.json({ error: 'Request too large' }, { status: 413 });
      }
      chunks.push(value);
    }
    body = Buffer.concat(chunks);
  }
  const result = await fetcher(new URL(url.pathname + url.search, upstream), {
    method: request.method,
    headers,
    body,
    redirect: 'manual',
    signal: AbortSignal.timeout(url.pathname === '/api/voice/transcribe' ? 170000 : 55000),
  });
  const outgoing = new Headers();
  for (const name of ['content-type', 'content-disposition', 'cache-control', 'retry-after']) {
    const value = result.headers.get(name);
    if (value) outgoing.set(name, value);
  }
  for (const cookie of result.headers.getSetCookie()) outgoing.append('set-cookie', cookie);
  outgoing.set('cache-control', 'no-store');
  // fetch decodes Content-Encoding, so do not relay encoded lengths/headers.
  return new Response(result.body, { status: result.status, headers: outgoing });
}
