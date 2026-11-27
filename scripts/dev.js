import { spawn } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { projectRoot } from '../backend/paths.js';
process.chdir(projectRoot);
// Watch source only: SQLite/WAL writes and Next output must not restart the server.
const sources = [
  ...(existsSync('.env') ? ['.env'] : []),
  ...readdirSync('backend')
    .filter((name) => name.endsWith('.js'))
    .map((name) => `backend/${name}`),
  'backend/services',
  'backend/repositories',
  'backend/storage',
  'backend/data/mongolian-lexicon.js',
  'backend/data/everyday-mongolian.js',
  'backend/data/scheduling-vocabulary.js',
  'shared',
  'backend/data/planning-examples.json',
];
const child = spawn(
  process.execPath,
  ['--watch', ...sources.map((path) => `--watch-path=${path}`), 'backend/start.js', '--dev'],
  {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'development' },
  },
);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('error', (error) => {
  console.error(error);
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code || 0;
});
