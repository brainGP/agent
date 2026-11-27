import './config.js';
import next from 'next';
import { listen, startPort } from './listen.js';
import { frontendRoot } from './paths.js';

// scripts/dev.js watches explicit source paths. Node's watch dependency-report
// flag is unnecessary here and must not reach Next's forked workers: their IPC
// expects jest-worker arrays, not Node's watch:require/watch:import objects.
delete process.env.WATCH_REPORT_DEPENDENCIES;

const dev = process.argv.includes('--dev');
const hostname = process.env.HOST || (dev ? '127.0.0.1' : '0.0.0.0');
let frontend, database, server;
let resolveReady, rejectReady;
const ready = new Promise((resolve, reject) => {
  resolveReady = resolve;
  rejectReady = reject;
});
// Requests arriving during compilation wait for Next to finish preparing.
ready.catch(() => {});

let stopping = false;
for (const signal of ['SIGTERM', 'SIGINT'])
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    server?.close(async () => {
      await frontend?.close();
      await database.close();
      process.exit(0);
    });
    server?.closeIdleConnections();
    setTimeout(() => process.exit(1), 20000).unref();
  });
try {
  // Dynamic imports allow configuration/connection failures to reach this handler.
  ({ database } = await import('./database.js'));
  const { createApplication } = await import('./index.js');
  server = createApplication({}, async (req, res) => {
    await ready;
    return frontend.getRequestHandler()(req, res);
  });
  // Bind the real server first, avoiding the race between probing a free port
  // and binding it after compilation. Production retains its configured port.
  const port = await listen(server, {
    host: hostname,
    port: startPort(process.env.PORT ?? 3000),
    fallback: dev,
    onBusy: (port) => console.log(`Port ${port} is busy; trying ${port + 1}…`),
  });
  if (dev) process.env.API_NEXT_DEV_PORT = String(port);
  frontend = next({ dir: frontendRoot, dev, hostname, port, httpServer: server });
  await frontend.prepare();
  resolveReady();
  console.log(`API · Next.js · http://${hostname}:${port}`);
} catch (error) {
  rejectReady(error);
  server?.close();
  await frontend?.close();
  await database?.close();
  if (['DATABASE_UNAVAILABLE', 'DATABASE_INITIALIZATION_FAILED'].includes(error.code))
    console.error(`Database unavailable: ${error.message}`);
  else if (error.code === 'EADDRINUSE')
    console.error('Startup failed: the configured port is already in use.');
  else
    console.error(
      `Startup failed (${error.name}). Check the app configuration and run npm run db:check.`,
    );
  process.exitCode = 1;
}
