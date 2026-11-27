import { readFile, stat } from 'node:fs/promises';
import { resolve, dirname, relative } from 'node:path';

const root = process.cwd();
const manifest = JSON.parse(
  await readFile('frontend/.next/server/app-paths-manifest.json', 'utf8'),
);
for (const route of [
  '/api/[...path]/route',
  '/api/voice/transcribe/route',
  '/health/[status]/route',
]) {
  if (!manifest[route]) throw new Error(`Missing Vercel API route: ${route}`);
  const entry = resolve('frontend/.next/server', manifest[route]);
  const trace = JSON.parse(await readFile(`${entry}.nft.json`, 'utf8'));
  let size = 0;
  for (const file of trace.files) {
    const path = resolve(dirname(entry), file),
      local = relative(root, path).replaceAll('\\', '/');
    if (
      /(?:^|\/)(?:\.env[^/]*|\.venv|\.cache|\.vercel)(?:\/|$)|(?:server|backend)\/data\/(?:whisper-model|mongodb|[^/]+\.sqlite)/.test(
        local,
      )
    )
      throw new Error(`Private/local artifact included in function: ${local}`);
    size += (await stat(path)).size;
  }
  if (size > 240 * 1024 * 1024) throw new Error('Function bundle is too large.');
  console.log(
    `${route}: ${(size / 1024 / 1024).toFixed(1)} MiB traced; no private/local artifacts.`,
  );
}
