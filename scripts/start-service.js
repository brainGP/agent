import '../backend/config.js';
import { spawn } from 'node:child_process';
import { projectRoot } from '../backend/paths.js';

const mode = process.env.SERVICE_MODE || 'combined';
const entries = {
  combined: ['backend/start.js'],
  api: ['backend/api-start.js'],
  frontend: ['node_modules/next/dist/bin/next', 'start', 'frontend', '--hostname', '0.0.0.0'],
};
if (!entries[mode]) throw new Error('SERVICE_MODE must be combined, api or frontend');
if (mode === 'frontend' && (!process.env.BACKEND_URL || !process.env.API_PROXY_TOKEN))
  throw new Error('Frontend mode requires BACKEND_URL and API_PROXY_TOKEN');
if (process.env.NODE_ENV === 'production') process.env.REQUIRE_SHARED_DB = '1';
const child = spawn(process.execPath, entries[mode], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: process.env,
});
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => child.kill(signal));
child.on('error', () => {
  console.error('Service failed to start');
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  process.exitCode = signal ? 1 : (code ?? 1);
});
