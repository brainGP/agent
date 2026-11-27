import { Readable } from 'node:stream';
import { randomBytes } from 'node:crypto';
import { securityHeaders } from './security.js';
import { proxyRequest } from './api-proxy.js';

// Adapt Web Requests to the existing tested API without opening a port or
// starting a second server. Imports stay lazy so next build never opens a DB.
export function createRequestAdapter(loadHandler) {
  let handler;
  return async function handle(request) {
    try {
      if (process.env.BACKEND_URL) return await proxyRequest(request);
      const url = new URL(request.url);
      const headers = Object.fromEntries(request.headers);
      // Next may construct request.url with an internal server origin. Keep
      // the original Host for the existing same-origin/CSRF check.
      headers.host ||= url.host;
      const req = request.body ? Readable.fromWeb(request.body) : Readable.from([]);
      Object.assign(req, {
        method: request.method === 'HEAD' ? 'GET' : request.method,
        url: `${url.pathname}${url.search}`,
        headers,
        socket: { encrypted: url.protocol === 'https:' },
      });
      const responseHeaders = new Map();
      let status = 200,
        bytes = Buffer.alloc(0),
        ended = false;
      const res = {
        setHeader(name, value) {
          responseHeaders.set(name.toLowerCase(), value);
          return this;
        },
        getHeader(name) {
          return responseHeaders.get(name.toLowerCase());
        },
        writeHead(code, values = {}) {
          status = code;
          for (const [name, value] of Object.entries(values)) this.setHeader(name, value);
          return this;
        },
        end(value) {
          bytes =
            value === undefined
              ? Buffer.alloc(0)
              : Buffer.isBuffer(value)
                ? value
                : Buffer.from(value);
          ended = true;
        },
      };
      handler ||= await loadHandler();
      await handler(req, res);
      if (!ended) throw new Error('API did not finish its response');
      const outgoing = new Headers();
      for (const [name, value] of responseHeaders)
        for (const item of Array.isArray(value) ? value : [value])
          outgoing.append(name, String(item));
      return new Response(request.method === 'HEAD' ? null : bytes, { status, headers: outgoing });
    } catch (error) {
      // Deployment failures must never send driver topology/connection secrets.
      console.error('API unavailable:', error.code || error.name || 'Error');
      return Response.json(
        { error: 'Үйлчилгээ түр бэлэн биш байна. Дахин оролдоорой.' },
        {
          status: 503,
          headers: {
            ...securityHeaders(randomBytes(18).toString('base64')),
            'Cache-Control': 'no-store',
          },
        },
      );
    }
  };
}

export const handleVercelRequest = createRequestAdapter(async () => {
  if (process.env.VERCEL === '1') {
    if (!(process.env.MONGODB_URI || process.env.MONGO_URL || process.env.DATABASE_URL))
      throw Object.assign(new Error('Shared database required'), {
        code: 'DATABASE_NOT_CONFIGURED',
      });
    process.env.REQUIRE_SHARED_DB = '1';
  }
  return (await import('./index.js')).handleRequest;
});
