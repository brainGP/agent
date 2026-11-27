import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
const gzipAsync = promisify(gzip);
import { pathToFileURL } from 'node:url';
import { repository as repo } from './repository.js';
import { PLANNER_VERSION } from './services/planner.js';
import { voiceStatus, readAudio, transcribeAudio } from './services/voice.js';
import { authConfig, sessionUser, signInGoogle, signOut } from './services/auth.js';
import {
  submitMessage,
  editTask,
  saveFeedback,
  validateSettings,
  assertRevision,
} from './services/planning-workflow.js';
import { modelStatus, inferenceQueue } from './services/llm-runtime.js';
import { database } from './database.js';
import { MESSAGE_MAX_LENGTH } from '../shared/planner-limits.js';
import { securityHeaders } from './security.js';
import { StringDecoder } from 'node:string_decoder';
import { validProxyToken } from './api-proxy.js';

async function body(req) {
  let text = '';
  const decoder = new StringDecoder('utf8');
  for await (const chunk of req) {
    text += typeof chunk === 'string' ? chunk : decoder.write(chunk);
    if (text.length > 20000)
      throw Object.assign(new Error('Хүсэлт хэт урт байна.'), { status: 413 });
  }
  text += decoder.end();
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error('JSON хүсэлт буруу байна.'), { status: 400 });
  }
}
function assert(condition, message) {
  if (!condition) throw Object.assign(new Error(message), { status: 400 });
}
function validDate(date) {
  return (
    typeof date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    !isNaN(Date.parse(date)) &&
    new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date
  );
}
export async function handleRequest(req, res, authOptions = {}, frontendHandler = null) {
  const values = securityHeaders(
    randomBytes(18).toString('base64'),
    process.env.NODE_ENV === 'development',
  );
  for (const [name, value] of Object.entries(values)) res.setHeader(name, value);
  req.headers['content-security-policy'] = values['Content-Security-Policy'];
  const send = (status, data) => {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(data));
  };
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health/live') return send(200, { status: 'ok' });
    if (url.pathname === '/health/ready') {
      try {
        return send(200, { status: 'ok', ...(await repo.health()) });
      } catch {
        return send(503, { status: 'unavailable' });
      }
    }
    if (!url.pathname.startsWith('/api/')) {
      if (frontendHandler) return await frontendHandler(req, res);
      return send(404, { error: 'Олдсонгүй.' });
    }
    let originHost = req.headers.host;
    if (process.env.API_PROXY_TOKEN) {
      if (!validProxyToken(req.headers['x-api-proxy-token']))
        return send(401, { error: 'Backend access denied' });
      originHost = req.headers['x-forwarded-host'];
      if (typeof originHost !== 'string' || !/^[a-zA-Z0-9.:[\]-]+$/.test(originHost))
        return send(400, { error: 'Invalid forwarded host' });
    }
    if (
      req.headers.origin &&
      req.headers.origin !== `http://${originHost}` &&
      req.headers.origin !== `https://${originHost}`
    )
      return send(403, { error: 'Хүсэлтийн эх сурвалж зөвшөөрөгдөөгүй.' });
    if (url.pathname === '/api/auth/config' && req.method === 'GET')
      return send(200, await authConfig(req, res, authOptions.clientId));
    if (url.pathname === '/api/auth/session' && req.method === 'GET')
      return send(200, { user: await sessionUser(req) });
    if (url.pathname === '/api/auth/google' && req.method === 'POST') {
      assert(
        req.headers['content-type']?.startsWith('application/json'),
        'JSON хүсэлт шаардлагатай.',
      );
      return send(200, await signInGoogle(req, res, await body(req), authOptions));
    }
    const user = await sessionUser(req);
    if (!user) return send(401, { error: 'Google бүртгэлээрээ нэвтэрнэ үү.' });
    const owner = user.id;
    if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
      await signOut(req, res);
      return send(200, { ok: true });
    }
    if (url.pathname === '/api/settings' && req.method === 'GET')
      return send(200, await repo.settings(owner));
    if (url.pathname === '/api/settings' && req.method === 'PUT') {
      const data = await body(req);
      const value = validateSettings(data);
      if (!(await repo.saveSettings(owner, value, data.revision)))
        return send(409, { error: 'Тохиргоо өөрчлөгдсөн байна. Шинэчлээд дахин хадгална уу.' });
      return send(200, await repo.settings(owner));
    }
    if (url.pathname === '/api/system' && req.method === 'GET')
      return send(200, {
        model: await modelStatus(),
        ...(await repo.health()),
        queue: inferenceQueue.stats(),
      });
    if (url.pathname === '/api/voice/status' && req.method === 'GET')
      return send(200, await voiceStatus());
    if (url.pathname === '/api/voice/transcribe' && req.method === 'POST')
      return send(200, await transcribeAudio(await readAudio(req)));
    if (url.pathname === '/api/conversations' && req.method === 'GET')
      return send(200, await repo.list(owner));
    if (url.pathname === '/api/export' && req.method === 'GET') {
      const dataset = {
        version: 3,
        engine: PLANNER_VERSION,
        exportedAt: new Date().toISOString(),
        settings: await repo.settings(owner),
        learningExamples: await repo.exportExamples(owner),
        conversations: await repo.export(owner),
      };
      if (url.searchParams.get('format') === 'gzip') {
        const bytes = await gzipAsync(JSON.stringify(dataset));
        res.writeHead(200, {
          'Content-Type': 'application/gzip',
          'Content-Disposition': 'attachment; filename="api-dataset.json.gz"',
          'Cache-Control': 'no-store',
        });
        return res.end(bytes);
      }
      res.setHeader('Content-Disposition', 'attachment; filename="api-dataset.json"');
      return send(200, dataset);
    }
    if (url.pathname === '/api/conversations' && req.method === 'POST') {
      const { date } = await body(req);
      assert(validDate(date), 'Огноо буруу байна.');
      return send(201, await repo.create(owner, date));
    }
    const match = url.pathname.match(
      /^\/api\/conversations\/([a-f0-9-]+)(?:\/(messages|tasks|feedback|draft))?$/,
    );
    if (!match) return send(404, { error: 'Олдсонгүй.' });
    const current = await repo.get(owner, match[1]);
    if (!current) return send(404, { error: 'Төлөвлөгөө олдсонгүй.' });
    if (!match[2] && req.method === 'GET') return send(200, current);
    if (!match[2] && req.method === 'DELETE') {
      const data = await body(req);
      assert(
        Number.isInteger(data.revision) && data.revision >= 0,
        'Хуваарийг шинэчлээд дахин оролдоно уу.',
      );
      assertRevision(current, data.revision);
      await repo.transaction(async () => {
        if (!(await repo.bump(owner, current.id, current.revision)))
          throw Object.assign(
            new Error('Төлөвлөгөө өөрчлөгдсөн байна. Шинэчлээд дахин оролдоно уу.'),
            { status: 409 },
          );
        await repo.remove(owner, current.id);
      });
      return send(200, { ok: true, id: current.id });
    }
    if (!match[2] && req.method === 'PATCH') {
      const data = await body(req);
      assert(data.title !== undefined || data.date !== undefined, 'Нэр эсвэл огноо шаардлагатай.');
      if (data.title !== undefined)
        assert(
          typeof data.title === 'string' && data.title.trim().length > 0 && data.title.length <= 80,
          'Нэр 1–80 тэмдэгт байна.',
        );
      if (data.date !== undefined) assert(validDate(data.date), 'Огноо буруу байна.');
      assertRevision(current, data.revision);
      await repo.transaction(async () => {
        if (!(await repo.bump(owner, current.id, current.revision)))
          throw Object.assign(new Error('Төлөвлөгөө өөрчлөгдсөн байна.'), { status: 409 });
        if (data.title !== undefined) await repo.title(current.id, data.title.trim());
        if (data.date !== undefined) await repo.date(current.id, data.date);
        await repo.event(current.id, 'plan_edit', {
          before: { title: current.title, date: current.date },
          changes: data,
        });
      });
      return send(200, await repo.get(owner, current.id));
    }
    if (match[2] === 'draft' && req.method === 'PUT') {
      const { draft, revision } = await body(req);
      assert(
        typeof draft === 'string' && draft.length <= MESSAGE_MAX_LENGTH,
        'Ноорог хэт урт байна.',
      );
      assertRevision(current, revision);
      if (!(await repo.saveDraft(owner, current.id, draft, current.revision)))
        return send(409, { error: 'Ноорогийн хуваарь өөрчлөгдсөн байна.' });
      return send(200, { ok: true });
    }
    if (match[2] === 'messages' && req.method === 'POST')
      return send(200, await submitMessage(owner, current, await body(req)));
    if (match[2] === 'tasks' && req.method === 'PATCH')
      return send(200, await editTask(owner, current, await body(req)));
    if (match[2] === 'feedback' && req.method === 'POST')
      return send(200, await saveFeedback(owner, current, await body(req)));
    send(405, { error: 'Энэ үйлдэл зөвшөөрөгдөөгүй.' });
  } catch (error) {
    if (!error.status) console.error(error);
    if (error.status === 429) res.setHeader('Retry-After', '5');
    send(error.status || 500, {
      error: error.status ? error.message : 'Серверт алдаа гарлаа. Дахин оролдоно уу.',
    });
  }
}
export function createApplication(authOptions = {}, frontendHandler = null) {
  return createServer((req, res) => handleRequest(req, res, authOptions, frontendHandler));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createApplication();
  server.listen(Number(process.env.PORT) || 3000, process.env.HOST || '127.0.0.1', () =>
    console.log(`API · http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 3000}`),
  );
  for (const signal of ['SIGTERM', 'SIGINT'])
    process.on(signal, () => {
      server.close(async () => {
        await database.close();
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 20000).unref();
    });
}
