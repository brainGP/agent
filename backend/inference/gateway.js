import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { WorkQueue } from '../services/work-queue.js';

export function createInferenceGateway({
  token,
  model,
  upstream = 'http://ollama:11434',
  fetcher = fetch,
}) {
  if (!token || token.length < 32)
    throw new Error('OLLAMA_API_KEY must be at least 32 characters.');
  if (!model) throw new Error('OLLAMA_MODEL is required.');
  const queue = new WorkQueue({ concurrency: 1, maxPending: 8, waitMs: 10000 });
  return createServer(async (req, res) => {
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(value));
    };
    try {
      if (req.url === '/health' && req.method === 'GET') {
        const response = await fetcher(`${upstream}/api/tags`, {
          signal: AbortSignal.timeout(2500),
        });
        const body = await response.json();
        const ready =
          response.ok && body.models?.some((item) => item.name === model || item.model === model);
        return send(ready ? 200 : 503, { ready: !!ready });
      }
      const actual = Buffer.from(req.headers.authorization || ''),
        expected = Buffer.from(`Bearer ${token}`);
      if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
        return send(401, { error: 'Unauthorized' });
      if (!(
        (req.url === '/api/tags' && req.method === 'GET') ||
        (req.url === '/api/chat' && req.method === 'POST')
      ))
        return send(404, { error: 'Not found' });
      let payload;
      if (req.method === 'POST') {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 256 * 1024) return send(413, { error: 'Request too large' });
          chunks.push(chunk);
        }
        try {
          payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch {
          return send(400, { error: 'Invalid JSON' });
        }
        if (payload.model !== model || payload.stream !== false || !Array.isArray(payload.messages))
          return send(400, { error: 'Unsupported inference request' });
        if (
          (payload.options?.num_ctx ?? 4096) > 12288 ||
          (payload.options?.num_predict ?? 768) > 4096
        )
          return send(400, { error: 'Inference limit exceeded' });
      }
      await queue.run(async () => {
        const response = await fetcher(`${upstream}${req.url}`, {
          method: req.method,
          headers: { 'Content-Type': 'application/json' },
          body: payload ? JSON.stringify(payload) : undefined,
          signal: AbortSignal.timeout(45000),
        });
        const value = await response.json();
        if (!response.ok)
          return send(response.status === 429 ? 429 : 503, { error: 'Inference unavailable' });
        send(200, value);
      });
    } catch (error) {
      if (error.status === 429) res.setHeader('Retry-After', '5');
      send(error.status === 429 ? 429 : 503, {
        error: error.status === 429 ? 'Inference busy' : 'Inference unavailable',
      });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = createInferenceGateway({
    token: process.env.OLLAMA_API_KEY,
    model: process.env.OLLAMA_MODEL,
    upstream: process.env.OLLAMA_UPSTREAM || 'http://ollama:11434',
  });
  app.listen(Number(process.env.PORT || 8081), '0.0.0.0');
}
