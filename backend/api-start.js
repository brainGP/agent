import './config.js';
import { listen, startPort } from './listen.js';
import { validProxyToken } from './api-proxy.js';

process.env.REQUIRE_SHARED_DB = '1';
let server,
  database,
  stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    server?.close(async () => {
      await database?.close();
      process.exit(0);
    });
    server?.closeIdleConnections();
    setTimeout(() => process.exit(1), 20000).unref();
  });
try {
  if (!validProxyToken(process.env.API_PROXY_TOKEN))
    throw Object.assign(new Error('API_PROXY_TOKEN required'), {
      code: 'API_PROXY_TOKEN_REQUIRED',
    });
  ({ database } = await import('./database.js'));
  const { createApplication } = await import('./index.js');
  server = createApplication();
  const port = await listen(server, {
    host: process.env.HOST || '0.0.0.0',
    port: startPort(process.env.PORT ?? 3000),
    fallback: false,
  });
  console.log(`API ready on port ${port}`);
} catch (error) {
  console.error(`API startup failed (${error.code || error.name}). Run npm run db:check.`);
  await database?.close();
  process.exitCode = 1;
}
