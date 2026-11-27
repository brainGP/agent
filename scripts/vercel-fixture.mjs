// Isolated tests use Next's own production server, not the custom API server.
import { createServer } from 'node:http';
import next from 'next';
if (process.env.NODE_ENV !== 'test' || !process.env.MONGODB_URI?.includes('127.0.0.1'))
  throw new Error('Local test MongoDB required.');
const frontend = next({ dir: 'frontend', dev: false, hostname: '127.0.0.1', quiet: true });
await frontend.prepare();
const app = createServer(frontend.getRequestHandler());
app.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ port: app.address().port })));
process.on('SIGTERM', () => {
  app.close(async () => {
    await frontend.close();
    process.exit(0);
  });
  app.closeIdleConnections();
  setTimeout(() => process.exit(1), 10000).unref();
});
